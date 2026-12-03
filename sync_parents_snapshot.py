#!/usr/bin/env python3
"""
Hokkaido + Tokyo 2027 — Zero-Cost Parents View Snapshot Publisher

Fetches the server-sanitized `?action=parents` JSON payload from the private
Google Apps Script endpoint (supplied via env var DASHBOARD_APPS_SCRIPT_URL in
GitHub Actions Secrets), runs a second strict zero-cost allow-list & currency
sanitization pass, and writes `parents_snapshot_2027.json` for GitHub Pages.

This lets `hokkaido_tokyo_2027_parents.html` stay 1:1 in sync with Master's
selected hotel rooms, flights, car rental, and Wanderlog itinerary on EVERY
device without ever sharing an `#api=` link or exposing any private URL/cost.
"""

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

FORBIDDEN_TOP_KEYS = {
    "expenses",
    "settlements",
    "fxLockins",
    "paymentModes",
    "bookingRadar",
}

FORBIDDEN_FIELD_TOKENS = [
    '"PlannedJPY"',
    '"ActualJPY"',
    '"ActualSGD"',
    '"CostAmount"',
    '"CostSGD"',
    '"PaymentMode"',
    '"OnsiteTaxEstJPY"',
    '"fxRate"',
    '"DoubleBenchmarkJPY"',
    '"PNR"',
    "script.google.com/macros/s/",
    "AKfycb",
]

FORBIDDEN_CURRENCY_TOKENS = ["S$", "¥", "￥", "SGD", "JPY"]

SETTINGS_ALLOWLIST = [
    "tripTitle",
    "tripDates",
    "meName",
    "bro2Name",
    "sisterName",
    "parent1Name",
    "parent2Name",
    "stop7ActiveCode",
    "wanderlogShareUrl",
]

HOTEL_ALLOWLIST = [
    "BookingKey",
    "StopID",
    "City",
    "HotelName",
    "HotelNameJP",
    "AddressJP",
    "MapCode",
    "PhoneJP",
    "RoomGroup",
    "RoomType",
    "MealPlan",
    "Status",
    "CheckIn",
    "CheckOut",
    "CheckInTime",
    "CheckOutTime",
    "OfficialURL",
    "Notes",
]

TRANSPORT_ALLOWLIST = [
    "LegID",
    "Type",
    "Route",
    "Date",
    "DepTime",
    "ArrTime",
    "CarrierOrVendor",
    "FlightOrModel",
    "TerminalOrPickup",
    "Dropoff",
    "Status",
    "BaggageOrLuggage",
    "SeatOrOptions",
    "Notes",
]

ITINERARY_ALLOWLIST = [
    "Day",
    "Date",
    "Location",
    "HotelStopID",
    "SunsetJST",
    "CheckInOut",
    "MealTimings",
    "Activities",
    "StopsJSON",
    "ReservationTarget",
    "ResStatus",
    "DriveLegMapCode",
    "Notes",
]

RE_CURRENCY_NUM = re.compile(r"(?:S\$|¥|￥)\s*[0-9,]+(?:\.[0-9]+)?(?:\s*/\s*\w+)?", re.I)
RE_CURRENCY_CODE = re.compile(r"\b(?:SGD|JPY)\s*[0-9,]+(?:\.[0-9]+)?", re.I)
RE_CURRENCY_BARE = re.compile(r"(?:S\$|¥|￥|\bSGD\b|\bJPY\b)", re.I)
RE_PORTAL_PAREN = re.compile(r"\(\s*(?:JP|EN)\s+(?:Website|Official)[^)]*\)", re.I)
RE_PORTAL_BRACKET = re.compile(r"\s*\[(?:JP|EN)[^\]]*\]", re.I)


def strip_currency(val) -> str:
    if val is None:
        return ""
    s = str(val)
    s = RE_CURRENCY_NUM.sub("", s)
    s = RE_CURRENCY_CODE.sub("", s)
    s = RE_CURRENCY_BARE.sub("", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def clean_carrier(val) -> str:
    s = strip_currency(val)
    s = RE_PORTAL_PAREN.sub("", s)
    s = RE_PORTAL_BRACKET.sub("", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def clean_stops_json(raw_stops) -> str:
    if not raw_stops:
        return "[]"
    try:
        parsed = json.loads(raw_stops) if isinstance(raw_stops, str) else raw_stops
    except Exception:
        return "[]"
    if not isinstance(parsed, list):
        return "[]"
    cleaned = []
    for st in parsed:
        if not isinstance(st, dict):
            continue
        item = {
            "name": strip_currency(st.get("name", "")),
            "time": strip_currency(st.get("time", "")),
            "note": strip_currency(st.get("note", "")),
            "category": strip_currency(st.get("category", "sight")) or "sight",
            "mapsQuery": strip_currency(st.get("mapsQuery", "")),
        }
        if isinstance(st.get("lat"), (int, float)) and isinstance(st.get("lng"), (int, float)):
            item["lat"] = round(float(st["lat"]), 6)
            item["lng"] = round(float(st["lng"]), 6)
        if item["name"]:
            cleaned.append(item)
    return json.dumps(cleaned, ensure_ascii=False)


def sanitize_payload(raw: dict) -> dict:
    if not isinstance(raw, dict) or not raw.get("ok") or raw.get("view") != "parents":
        raise ValueError("Apps Script did not return a valid { ok: true, view: 'parents' } payload")

    raw_settings = raw.get("settings") or {}
    safe_settings = {}
    for k in SETTINGS_ALLOWLIST:
        safe_settings[k] = strip_currency(raw_settings.get(k, ""))

    safe_hotels = []
    for h in raw.get("hotels") or []:
        if not isinstance(h, dict):
            continue
        row = {}
        for k in HOTEL_ALLOWLIST:
            val = h.get(k, "")
            if k == "StopID":
                try:
                    row[k] = int(val)
                except Exception:
                    row[k] = val
            elif k == "Status":
                s_val = str(val or "").strip()
                row[k] = "Confirmed" if s_val in {"Confirmed", "BookedFreeCancel", "BookedNonRefund", "Rechecked", "PaidLocked"} else "Planned"
            elif k == "OfficialURL":
                row[k] = str(val or "").strip()
            else:
                row[k] = strip_currency(val)
        safe_hotels.append(row)

    safe_transport = []
    for t in raw.get("transport") or []:
        if not isinstance(t, dict):
            continue
        row = {}
        for k in TRANSPORT_ALLOWLIST:
            val = t.get(k, "")
            if k in ("CarrierOrVendor", "FlightOrModel"):
                row[k] = clean_carrier(val)
            elif k == "Status":
                s_val = str(val or "").strip()
                row[k] = "Confirmed" if s_val in {"Confirmed", "Booked"} else "Planned"
            else:
                row[k] = strip_currency(val)
        safe_transport.append(row)

    safe_itinerary = []
    for d in raw.get("itinerary") or []:
        if not isinstance(d, dict):
            continue
        row = {}
        for k in ITINERARY_ALLOWLIST:
            val = d.get(k, "")
            if k in ("Day", "HotelStopID"):
                try:
                    row[k] = int(val) if str(val).strip() != "" else ""
                except Exception:
                    row[k] = strip_currency(val)
            elif k == "StopsJSON":
                row[k] = clean_stops_json(val)
            else:
                row[k] = strip_currency(val)
        safe_itinerary.append(row)

    jst = dt.timezone(dt.timedelta(hours=9))
    now_jst = dt.datetime.now(jst).strftime("%Y-%m-%d %H:%M JST")

    out = {
        "ok": True,
        "view": "parents",
        "generated_at_jst": now_jst,
        "serverTimeIso": str(raw.get("serverTimeIso") or dt.datetime.now(dt.timezone.utc).isoformat()),
        "settings": safe_settings,
        "hotels": safe_hotels,
        "transport": safe_transport,
        "itinerary": safe_itinerary,
    }

    # Final strict privacy verification before writing to public repo
    serialized = json.dumps(out, ensure_ascii=False)
    for fk in FORBIDDEN_TOP_KEYS:
        if fk in out:
            raise AssertionError(f"Privacy violation: forbidden top key {fk}")
    for tok in FORBIDDEN_FIELD_TOKENS:
        if tok in serialized:
            raise AssertionError(f"Privacy violation: forbidden token {tok} found in parents snapshot")
    for cur in FORBIDDEN_CURRENCY_TOKENS:
        if cur in serialized:
            raise AssertionError(f"Privacy violation: currency token {cur} found in parents snapshot")

    return out


def fetch_parents_from_apps_script(api_url: str) -> dict:
    sep = "&" if "?" in api_url else "?"
    url = f"{api_url}{sep}action=parents"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Hokkaido2027-ParentsSnapshot/1.0"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = resp.read().decode("utf-8")
    return json.loads(body)


def main():
    ap = argparse.ArgumentParser(description="Publish sanitized zero-cost Parents View snapshot JSON")
    ap.add_argument(
        "--apps-script-url",
        default=os.environ.get("DASHBOARD_APPS_SCRIPT_URL", ""),
        help="Private Apps Script /exec URL (defaults to env DASHBOARD_APPS_SCRIPT_URL)",
    )
    ap.add_argument(
        "--out",
        default="parents_snapshot_2027.json",
        help="Output JSON path (default: parents_snapshot_2027.json)",
    )
    args = ap.parse_args()

    api_url = (args.apps_script_url or "").strip()
    if not api_url:
        print("[SKIP] DASHBOARD_APPS_SCRIPT_URL not set; skipping parents snapshot update.")
        return 0

    try:
        raw = fetch_parents_from_apps_script(api_url)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            print(
                "[ERROR] DASHBOARD_APPS_SCRIPT_URL returned HTTP 404 Not Found. "
                "Update the GitHub repository secret DASHBOARD_APPS_SCRIPT_URL "
                "(Settings -> Secrets and variables -> Actions) to match your active Apps Script /exec Web App URL.",
                file=sys.stderr,
            )
        else:
            print(f"[ERROR] Failed to fetch ?action=parents (HTTP {e.code}): {e}", file=sys.stderr)
        return 1
    sanitized = sanitize_payload(raw)

    # Preserve existing generated_at_jst if content is semantically identical to avoid noisy commits
    if os.path.exists(args.out):
        try:
            with open(args.out, "r", encoding="utf-8") as f:
                prev = json.load(f)
            prev_cmp = {k: v for k, v in prev.items() if k not in ("generated_at_jst", "serverTimeIso")}
            next_cmp = {k: v for k, v in sanitized.items() if k not in ("generated_at_jst", "serverTimeIso")}
            if prev_cmp == next_cmp:
                print(
                    f"[UNCHANGED] {args.out} already matches live Google Sheet "
                    f"({len(sanitized['hotels'])} hotel rooms, {len(sanitized['transport'])} transport legs, "
                    f"{len(sanitized['itinerary'])} itinerary days)."
                )
                return 0
        except Exception:
            pass

    tmp_path = f"{args.out}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(sanitized, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp_path, args.out)

    print(
        f"[OK] Wrote {args.out} ({os.path.getsize(args.out):,} bytes): "
        f"{len(sanitized['hotels'])} hotel rooms, {len(sanitized['transport'])} transport legs, "
        f"{len(sanitized['itinerary'])} itinerary days (strict zero-cost verified)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
