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
    "sharedPot",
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
    '"fxRateLocked"',
    '"sharedPotConfigJSON"',
    '"perPersonContributionSGD"',
    '"cashPouchTargetJPY"',
    '"Shared_Pot"',
    '"ZY_Car_Expense"',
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


AIRPORT_CITY_MAP = {
    "SIN": "Singapore (SIN)",
    "HND": "Tokyo (HND)",
    "NRT": "Tokyo (NRT)",
    "TYO": "Tokyo (TYO)",
    "CTS": "Sapporo (CTS)",
}


def _safe_json_loads(val, fallback):
    if isinstance(val, (dict, list)):
        return val
    if not val:
        return fallback
    try:
        parsed = json.loads(str(val))
        return parsed if isinstance(parsed, type(fallback)) else fallback
    except Exception:
        return fallback


def _load_optional_json(path: str):
    if not path or not os.path.exists(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _apply_hotel_room_overrides(safe_hotels: list, overrides_raw):
    overrides = _safe_json_loads(overrides_raw, {})
    if not overrides:
        return
    for h in safe_hotels:
        bk = str(h.get("BookingKey") or "").strip()
        ov = overrides.get(bk)
        if isinstance(ov, dict) and ov.get("mode") == "option" and ov.get("optionName"):
            h["RoomType"] = strip_currency(ov["optionName"])


def _apply_flight_selection(safe_transport: list, flight_sel_raw, flight_win: dict):
    if not isinstance(flight_win, dict) or not isinstance(flight_win.get("legs"), list):
        return
    sel = _safe_json_loads(flight_sel_raw, {})
    if sel.get("mode") == "manual":
        return
    picked_legs = sel.get("legs") if isinstance(sel.get("legs"), dict) else {}

    by_leg_id = {str(t.get("LegID") or ""): t for t in safe_transport}
    for leg in flight_win.get("legs") or []:
        leg_id = str(leg.get("leg_id") or "")
        row = by_leg_id.get(leg_id)
        if not row:
            continue
        if row.get("Status") == "Confirmed" and row.get("FlightOrModel"):
            continue
        opts = [o for o in (leg.get("options") or []) if isinstance(o, dict)]
        if not opts:
            continue
        want_id = str(picked_legs.get(leg_id) or "")
        opt = next((o for o in opts if str(o.get("option_id") or "") == want_id), None) if want_id else None
        if not opt:
            opt = next((o for o in opts if o.get("is_base")), None) or opts[0]

        dep_code = str(opt.get("dep_airport") or leg.get("origin") or "").upper()
        arr_code = str(opt.get("arr_airport") or leg.get("destination") or "").upper()
        dep_city = AIRPORT_CITY_MAP.get(dep_code, dep_code)
        arr_city = AIRPORT_CITY_MAP.get(arr_code, arr_code)
        if dep_city and arr_city:
            row["Route"] = f"{dep_city} → {arr_city}"

        dep_tz = f" {opt['dep_tz']}" if opt.get("dep_tz") else ""
        arr_tz = f" {opt['arr_tz']}" if opt.get("arr_tz") else ""
        next_day = " (+1d)" if opt.get("next_day") else ""
        if opt.get("dep_time"):
            row["DepTime"] = strip_currency(f"{opt['dep_time']}{dep_tz}")
        if opt.get("arr_time"):
            row["ArrTime"] = strip_currency(f"{opt['arr_time']}{arr_tz}{next_day}")

        parts = [str(opt.get("flight_number") or opt.get("option_id") or "").strip()]
        if opt.get("aircraft"):
            parts.append(str(opt["aircraft"]).strip())
        dur = f" ({opt['duration']})" if opt.get("duration") else ""
        row["FlightOrModel"] = strip_currency(f"{' · '.join(p for p in parts if p)}{dur}")

        if opt.get("carrier"):
            row["CarrierOrVendor"] = clean_carrier(opt["carrier"])
        if opt.get("dep_terminal"):
            row["TerminalOrPickup"] = strip_currency(opt["dep_terminal"])
        if opt.get("arr_terminal"):
            row["Dropoff"] = strip_currency(opt["arr_terminal"])


def _apply_car_selection(safe_transport: list, car_pick_raw, car_win: dict):
    if not isinstance(car_win, dict) or not isinstance(car_win.get("providers"), dict):
        return
    car_row = next((t for t in safe_transport if t.get("LegID") == "CAR_1" or t.get("Type") == "RentalCar"), None)
    if not car_row:
        return
    if car_row.get("Status") == "Confirmed" and car_row.get("FlightOrModel"):
        return
    pick = _safe_json_loads(car_pick_raw, {})
    if pick.get("mode") == "manual":
        return

    providers = car_win.get("providers") or {}
    pid = str(pick.get("providerId") or "toyota")
    prov = providers.get(pid) or providers.get("toyota")
    if not isinstance(prov, dict):
        return

    all_vars = []
    for portal_key in ("jp", "en"):
        portal_obj = prov.get(portal_key)
        if not isinstance(portal_obj, dict):
            continue
        for v in portal_obj.get("variants") or []:
            if isinstance(v, dict):
                item = dict(v)
                item.setdefault("portal", portal_key)
                all_vars.append(item)
    if not all_vars:
        return

    all_vars.sort(key=lambda v: (0 if v.get("available", True) else 1, float(v.get("totalJpy") or 1e12)))
    vkey = str(pick.get("variantKey") or "")
    chosen = next((v for v in all_vars if str(v.get("key") or "") == vkey), None) if vkey else None
    if not chosen:
        chosen = next((v for v in all_vars if v.get("available", True)), None) or all_vars[0]

    prov_name = clean_carrier(prov.get("name") or pid)
    var_name = clean_carrier(chosen.get("name") or "")
    seats = strip_currency(chosen.get("seats") or "7–8 seats")
    if prov_name:
        car_row["CarrierOrVendor"] = prov_name
    if var_name:
        car_row["FlightOrModel"] = strip_currency(f"{var_name} · {seats} (5 adults + 6 suitcases · 2WD)")


def sanitize_payload(raw: dict, selection_settings: dict = None, flight_win: dict = None, car_win: dict = None) -> dict:
    if not isinstance(raw, dict) or not raw.get("ok") or raw.get("view") != "parents":
        raise ValueError("Apps Script did not return a valid { ok: true, view: 'parents' } payload")

    raw_settings = raw.get("settings") or {}
    sel_src = dict(raw_settings)
    if isinstance(selection_settings, dict):
        for sk in ("hotelRoomOverridesJSON", "flightSelectionJSON", "carRentalPickJSON"):
            if not sel_src.get(sk) and selection_settings.get(sk):
                sel_src[sk] = selection_settings[sk]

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

    _apply_hotel_room_overrides(safe_hotels, sel_src.get("hotelRoomOverridesJSON"))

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

    _apply_flight_selection(safe_transport, sel_src.get("flightSelectionJSON"), flight_win)
    _apply_car_selection(safe_transport, sel_src.get("carRentalPickJSON"), car_win)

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


def fetch_apps_script_action(api_url: str, action: str) -> dict:
    sep = "&" if "?" in api_url else "?"
    url = f"{api_url}{sep}action={urllib.parse.quote(action)}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Hokkaido2027-ParentsSnapshot/1.0"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = resp.read().decode("utf-8")
    return json.loads(body)


def fetch_parents_from_apps_script(api_url: str) -> dict:
    return fetch_apps_script_action(api_url, "parents")


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Publish sanitized zero-cost Parents View snapshot JSON")
    ap.add_argument(
        "--apps-script-url",
        default=os.environ.get("DASHBOARD_APPS_SCRIPT_URL", ""),
        help="Private Apps Script /exec URL (defaults to env DASHBOARD_APPS_SCRIPT_URL)",
    )
    ap.add_argument(
        "--flights",
        default=os.path.join(script_dir, "flight_windows_2027.json"),
        help="Path to flight_windows_2027.json for resolving flight leg selections",
    )
    ap.add_argument(
        "--cars",
        default=os.path.join(script_dir, "car_rental_windows_2027.json"),
        help="Path to car_rental_windows_2027.json for resolving rental car variant selections",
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

    # Extract only the 3 non-financial Master selection keys if older ?action=parents did not return them
    raw_settings = raw.get("settings") or {}
    selection_settings = {}
    need_selection_fallback = not any(
        raw_settings.get(k) for k in ("hotelRoomOverridesJSON", "flightSelectionJSON", "carRentalPickJSON")
    )
    if need_selection_fallback:
        try:
            boot = fetch_apps_script_action(api_url, "bootstrap")
            b_set = (boot or {}).get("settings") or {}
            for sk in ("hotelRoomOverridesJSON", "flightSelectionJSON", "carRentalPickJSON"):
                if b_set.get(sk):
                    selection_settings[sk] = str(b_set[sk])
        except Exception as e:
            print(f"[WARN] Could not fetch Master selection settings fallback: {e}")

    flight_win = _load_optional_json(args.flights)
    car_win = _load_optional_json(args.cars)
    sanitized = sanitize_payload(
        raw,
        selection_settings=selection_settings,
        flight_win=flight_win,
        car_win=car_win,
    )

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
