#!/usr/bin/env python3
"""
Hokkaido + Tokyo 2027 — Price History Recorder & Git Backfill Utility
=====================================================================
Maintains `price_history_2027.json` as an append-only, JST-date-deduplicated
time-series registry for:
  1. All locked hotel rate keys & EVERY individual Official room option (`3p` & `2p`)
     from `booking_windows_2027.json`
  2. All 5 car rental providers (`best_jp`, `best_en`) & EVERY scraped vehicle variant
     from `car_rental_windows_2027.json`
  3. SIA Multi-City Economy Value 5-adult base fare from `flight_windows_2027.json`

Every data point stores `{ "d": "YYYY-MM-DD", "v": <number>, "s": "live"|"estimate", "p": "<proxyDates>" }`
so the Dashboard can strictly separate LIVE Oct 2027 ATH/ATL baselines from sliding
proxy-date estimates.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_HISTORY_PATH = SCRIPT_DIR / "price_history_2027.json"


def now_jst_stamp() -> str:
    utc_now = dt.datetime.now(dt.timezone.utc)
    return (utc_now + dt.timedelta(hours=9)).strftime("%Y-%m-%d %H:%M JST")


def today_jst_date() -> str:
    utc_now = dt.datetime.now(dt.timezone.utc)
    return (utc_now + dt.timedelta(hours=9)).strftime("%Y-%m-%d")


def empty_history() -> Dict[str, Any]:
    return {
        "schema_version": 1,
        "updated_at_jst": now_jst_stamp(),
        "hotels": {},
        "cars": {},
        "flights": {},
    }


def load_history(path: Path) -> Dict[str, Any]:
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault("schema_version", 1)
                data.setdefault("hotels", {})
                data.setdefault("cars", {})
                data.setdefault("flights", {})
                return data
        except Exception:
            pass
    return empty_history()


def upsert_point(
    series: Dict[str, Any],
    date_str: str,
    value: float,
    status: str,
    proxy_dates: str = "",
) -> None:
    """Insert or update a single JST-day price point, keeping points chronologically sorted."""
    if not date_str or value is None or value <= 0:
        return
    st = "live" if str(status or "").strip().lower() == "live" else "estimate"
    px = "" if st == "live" else str(proxy_dates or "").strip()
    num_val: Any = int(round(value)) if abs(value - round(value)) < 1e-6 else round(float(value), 2)

    pts: List[Dict[str, Any]] = series.setdefault("points", [])
    point = {"d": date_str, "v": num_val, "s": st, "p": px}

    for i, existing in enumerate(pts):
        if existing.get("d") == date_str:
            pts[i] = point
            break
    else:
        pts.append(point)

    pts.sort(key=lambda x: str(x.get("d") or ""))


def ingest_hotels(history: Dict[str, Any], bw: Dict[str, Any], fallback_date: str = "") -> int:
    """Ingest per-room and default hotel totals from `booking_windows_2027.json`."""
    rates = bw.get("rates")
    if not isinstance(rates, dict) or not rates:
        return 0

    probe_date = str(bw.get("probe_date_jst") or fallback_date or today_jst_date()).strip()[:10]
    hotels_store = history.setdefault("hotels", {})
    count = 0

    for rate_key, r in rates.items():
        if not isinstance(r, dict):
            continue
        rooms = r.get("rooms")
        if not isinstance(rooms, dict):
            continue

        # Only record rate keys that actually have probed room options or live official data
        # (skip unprobed static catalog placeholders like 7B..7E)
        has_probed = str(r.get("status") or "").lower() == "live"
        for pax_key in ("3p", "2p"):
            rm = rooms.get(pax_key)
            if isinstance(rm, dict) and (
                str(rm.get("status") or "").lower() == "live"
                or (isinstance(rm.get("options"), list) and len(rm["options"]) > 0)
            ):
                has_probed = True
                break
        if not has_probed:
            continue

        h_entry = hotels_store.setdefault(
            rate_key,
            {
                "stopId": r.get("stopId"),
                "hotelCode": r.get("hotelCode") or rate_key,
                "nights": r.get("nights"),
                "meal": r.get("meal") or "",
                "rooms": {},
            },
        )
        if r.get("stopId") is not None:
            h_entry["stopId"] = r.get("stopId")
        if r.get("nights") is not None:
            h_entry["nights"] = r.get("nights")

        rooms_store = h_entry.setdefault("rooms", {})

        for pax_key in ("3p", "2p"):
            rm = rooms.get(pax_key)
            if not isinstance(rm, dict):
                continue
            rm_status = str(rm.get("status") or r.get("status") or "estimate").lower()
            rm_proxy = str(rm.get("proxyDates") or r.get("proxyDates") or "").strip()
            pax_store = rooms_store.setdefault(pax_key, {})

            def_jpy = rm.get("defaultJpy")
            if rm_status != "sold_out" and isinstance(def_jpy, (int, float)) and def_jpy > 0:
                def_series = pax_store.setdefault(
                    "__default__",
                    {"label": str(rm.get("defaultLabel") or "Auto Target")},
                )
                if rm.get("defaultLabel"):
                    def_series["label"] = str(rm.get("defaultLabel"))
                upsert_point(def_series, probe_date, float(def_jpy), rm_status, rm_proxy)
                count += 1

            opt_status = "live" if (rm_status == "sold_out" and r.get("windowClosed") is False) else rm_status
            opt_proxy = "" if opt_status == "live" else rm_proxy
            opts = rm.get("options")
            if isinstance(opts, list):
                for opt in opts:
                    if not isinstance(opt, dict):
                        continue
                    opt_name = str(opt.get("name") or "").strip()
                    opt_total = opt.get("total_jpy")
                    if not opt_name or not isinstance(opt_total, (int, float)) or opt_total <= 0:
                        continue
                    opt_series = pax_store.setdefault(
                        opt_name,
                        {
                            "label": opt_name,
                            "plan": str(opt.get("plan_note") or "").strip(),
                        },
                    )
                    if opt.get("plan_note"):
                        opt_series["plan"] = str(opt.get("plan_note")).strip()
                    upsert_point(opt_series, probe_date, float(opt_total), opt_status, opt_proxy)
                    count += 1

    history["updated_at_jst"] = str(bw.get("generated_at_jst") or now_jst_stamp())
    return count


def ingest_cars(history: Dict[str, Any], cw: Dict[str, Any], fallback_date: str = "") -> int:
    """Ingest best JP/EN and every scraped car variant from `car_rental_windows_2027.json`."""
    provs = cw.get("providers")
    if not provs:
        return 0

    probe_date = str(cw.get("probe_date_jst") or fallback_date or today_jst_date()).strip()[:10]
    cars_store = history.setdefault("cars", {})
    count = 0

    items = provs.items() if isinstance(provs, dict) else [
        (str(p.get("id") or idx), p) for idx, p in enumerate(provs) if isinstance(p, dict)
    ]

    for pid, p in items:
        if not isinstance(p, dict):
            continue
        prov_id = str(p.get("id") or pid)
        prov_name = str(p.get("name") or prov_id)
        prov_status = str(p.get("status") or "estimate").lower()

        c_entry = cars_store.setdefault(
            prov_id,
            {
                "name": prov_name,
                "best_jp": {"label": f"{prov_name} · Best JP Official", "portal": "jp", "points": []},
                "best_en": {"label": f"{prov_name} · Best EN Official", "portal": "en", "points": []},
                "variants": {},
            },
        )
        c_entry["name"] = prov_name
        vars_store = c_entry.setdefault("variants", {})

        for portal in ("jp", "en"):
            pdata = p.get(portal)
            if not isinstance(pdata, dict):
                continue
            p_status = str(pdata.get("status") or prov_status or "estimate").lower()
            p_proxy = str(pdata.get("proxyDates") or "").strip()

            cheapest = pdata.get("cheapestTotalJpy")
            if isinstance(cheapest, (int, float)) and cheapest > 0:
                best_key = f"best_{portal}"
                best_series = c_entry.setdefault(
                    best_key,
                    {"label": f"{prov_name} · Best {portal.upper()} Official", "portal": portal},
                )
                upsert_point(best_series, probe_date, float(cheapest), p_status, p_proxy)
                count += 1

            variants = pdata.get("variants")
            if isinstance(variants, list):
                for v in variants:
                    if not isinstance(v, dict):
                        continue
                    v_key = str(v.get("key") or "").strip()
                    v_total = v.get("totalJpy")
                    if not v_key or not isinstance(v_total, (int, float)) or v_total <= 0:
                        continue
                    v_series = vars_store.setdefault(
                        v_key,
                        {
                            "label": str(v.get("name") or v_key),
                            "portal": str(v.get("portal") or portal),
                        },
                    )
                    if v.get("name"):
                        v_series["label"] = str(v.get("name"))
                    upsert_point(v_series, probe_date, float(v_total), p_status, p_proxy)
                    count += 1

    history["updated_at_jst"] = str(cw.get("generated_at_jst") or now_jst_stamp())
    return count


def ingest_flights(history: Dict[str, Any], fw: Dict[str, Any], fallback_date: str = "") -> int:
    """Ingest SIA Multi-City Economy Value 5-adult base fare from `flight_windows_2027.json`."""
    base_sgd = fw.get("base_total_sgd")
    if not isinstance(base_sgd, (int, float)) or base_sgd <= 0:
        return 0
    probe_date = str(fw.get("probe_date_sgt") or fallback_date or today_jst_date()).strip()[:10]
    src_mode = str(fw.get("source_mode") or "").lower()
    st = "live" if src_mode == "live_probe" else "estimate"

    flights_store = history.setdefault("flights", {})
    base_series = flights_store.setdefault(
        "base_5pax",
        {
            "label": "SIA Multi-City Economy Value (5 Adults · Base)",
            "currency": str(fw.get("currency") or "SGD"),
            "points": [],
        },
    )
    upsert_point(base_series, probe_date, float(base_sgd), st, "")
    history["updated_at_jst"] = str(fw.get("generated_at_jst") or now_jst_stamp())
    return 1


def backfill_from_git(history: Dict[str, Any], repo_dir: Path) -> Dict[str, int]:
    """Replay historical git commits of the 3 SSOT JSONs in chronological order."""
    totals = {"hotels": 0, "cars": 0, "flights": 0}
    specs = [
        ("booking_windows_2027.json", ingest_hotels, "hotels"),
        ("car_rental_windows_2027.json", ingest_cars, "cars"),
        ("flight_windows_2027.json", ingest_flights, "flights"),
    ]
    for fname, fn, key in specs:
        try:
            out = subprocess.check_output(
                ["git", "log", "--reverse", "--format=%H %cs", "--", fname],
                cwd=str(repo_dir),
                text=True,
            ).strip()
        except Exception:
            continue
        if not out:
            continue
        for line in out.splitlines():
            parts = line.split()
            if len(parts) < 2:
                continue
            sha, cdate = parts[0], parts[1]
            try:
                raw = subprocess.check_output(
                    ["git", "show", f"{sha}:{fname}"],
                    cwd=str(repo_dir),
                    text=True,
                )
                data = json.loads(raw)
                totals[key] += fn(history, data, fallback_date=cdate)
            except Exception:
                continue
    return totals


def main() -> int:
    parser = argparse.ArgumentParser(description="Record daily hotel, car, and flight prices into price_history_2027.json")
    parser.add_argument("--out", default=str(DEFAULT_HISTORY_PATH), help="Output price history JSON path")
    parser.add_argument("--hotels", help="Path to booking_windows_2027.json to ingest")
    parser.add_argument("--cars", help="Path to car_rental_windows_2027.json to ingest")
    parser.add_argument("--flights", help="Path to flight_windows_2027.json to ingest")
    parser.add_argument("--backfill-git", action="store_true", help="Backfill history from existing git commits in repo")
    args = parser.parse_args()

    out_path = Path(args.out)
    history = load_history(out_path)
    total_ingested = 0

    if args.backfill_git:
        bf = backfill_from_git(history, SCRIPT_DIR)
        print(f"[BACKFILL] Replayed git commits: hotels={bf['hotels']} pts, cars={bf['cars']} pts, flights={bf['flights']} pts")
        total_ingested += sum(bf.values())

    if args.hotels:
        p = Path(args.hotels)
        if p.exists():
            n = ingest_hotels(history, json.loads(p.read_text(encoding="utf-8")))
            print(f"[OK] Recorded {n} hotel room price point(s) from {p.name}")
            total_ingested += n

    if args.cars:
        p = Path(args.cars)
        if p.exists():
            n = ingest_cars(history, json.loads(p.read_text(encoding="utf-8")))
            print(f"[OK] Recorded {n} car variant price point(s) from {p.name}")
            total_ingested += n

    if args.flights:
        p = Path(args.flights)
        if p.exists():
            n = ingest_flights(history, json.loads(p.read_text(encoding="utf-8")))
            print(f"[OK] Recorded {n} flight price point(s) from {p.name}")
            total_ingested += n

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"[OK] Wrote {out_path} ({out_path.stat().st_size:,} bytes; total points processed={total_ingested})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
