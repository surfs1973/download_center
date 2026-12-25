#!/usr/bin/env python3
"""
Wanderlog Free -> Hokkaido + Tokyo 2027 Trip Master Dashboard Sync Bridge

Works with Wanderlog FREE (no Wanderlog Pro needed!):
  1. Accepts a Wanderlog "Anyone with the link can view" share URL (https://wanderlog.com/view/...)
     OR a local text file pasted from Wanderlog's "Print this trip".
  2. Uses headless Chrome + Selenium (or plain-text parser) to extract Days 1-17,
     place names, times, notes, and any embedded coordinates.
  3. Outputs:
     - wanderlog_imported_itinerary.json (structured 17-day stops)
     - hokkaido_2027_itinerary.kml (import directly into FREE Google My Maps!)
     - Optional direct sync into your Google Sheet's `Itinerary` tab via `gsheets` CLI.

Usage:
  python3 sync_wanderlog.py --url "https://wanderlog.com/view/..." --sync-sheet
  python3 sync_wanderlog.py --text-file wanderlog_paste.txt --out-kml hokkaido_2027.kml
"""

import argparse
import datetime as dt
import html
import json
import os
import re
import subprocess
import time

TRIP_START = dt.date(2027, 10, 15)
TRIP_DAYS = 17

DAY_COLORS_KML = [
    "ff354a9e",  # maple
    "ff475a2e",  # pine
    "ff714e6b",  # plum
    "ff24639a",  # amberWarm
    "ff575b57",  # inkSoft
]


def _classify_stop(name, note="", place_types=None):
    types_str = " ".join(place_types or []).lower()
    if re.search(r"hotel|lodging|ryokan|resort|inn|hostel", types_str):
        return "hotel"
    if re.search(r"airport|train_station|transit|car_rental|subway|bus_station|ferry", types_str):
        return "transit"
    if re.search(r"restaurant|cafe|coffee|bakery|food|bar|meal|ramen|sushi|izakaya|market", types_str):
        return "food"

    low = f"{name} {note}".lower()
    if re.search(r"ramen|sushi|izakaya|kaiseki|cafe|coffee|dinner|lunch|breakfast|market|curry|soup|restaurant|bar|bakery|letao|nijo|asaichi", low):
        return "food"
    if re.search(r"hotel|ryokan|check-?in|check-?out|la vista|tamanoyu|nonokaze|tokyu|gate hotel|gracery|sotetsu", low):
        return "hotel"
    if re.search(r"flight|sq\s*63|nh\s*5|train|hokuto|drive|car|airport|cts|haneda|changi|terminal|station|toyota rent", low):
        return "transit"
    return "sight"


def extract_mobx_state(html_text):
    """Extracts the embedded window.__MOBX_STATE__ JSON object from Wanderlog shared-plan HTML."""
    if not html_text:
        return None
    idx = html_text.find("window.__MOBX_STATE__")
    if idx == -1:
        return None
    start = html_text.find("{", idx)
    if start == -1:
        return None
    try:
        data, _ = json.JSONDecoder().raw_decode(html_text, start)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def parse_wanderlog_mobx_state(state):
    """
    Parses Wanderlog's structured __MOBX_STATE__ tripPlan itinerary sections (mode == 'dayPlan').
    Returns dict mapping day_num (1..17) -> list of {name, time, note, category, mapsQuery, lat?, lng?}.
    """
    days = {d: [] for d in range(1, TRIP_DAYS + 1)}
    if not isinstance(state, dict):
        return days

    sections = (
        state.get("tripPlanStore", {})
        .get("data", {})
        .get("tripPlan", {})
        .get("itinerary", {})
        .get("sections", [])
    )
    if not isinstance(sections, list):
        return days

    for sec in sections:
        if not isinstance(sec, dict):
            continue
        if sec.get("mode") != "dayPlan":
            continue
        date_str = str(sec.get("date") or "").strip()
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
            continue
        try:
            sec_date = dt.date.fromisoformat(date_str)
        except ValueError:
            continue
        day_num = (sec_date - TRIP_START).days + 1
        if not (1 <= day_num <= TRIP_DAYS):
            continue

        for blk in sec.get("blocks") or []:
            if not isinstance(blk, dict):
                continue
            place = blk.get("place")
            if not isinstance(place, dict):
                continue
            name = str(place.get("name") or "").strip()
            if not name:
                continue

            start_t = str(blk.get("startTime") or "").strip()
            end_t = str(blk.get("endTime") or "").strip()
            if start_t and end_t and end_t != start_t:
                time_str = f"{start_t}–{end_t}"
            else:
                time_str = start_t or end_t

            ops = (blk.get("text") or {}).get("ops") or []
            raw_note = "".join(
                op.get("insert", "")
                for op in ops
                if isinstance(op, dict) and isinstance(op.get("insert"), str)
            )
            note = re.sub(r"\s+", " ", raw_note).strip()

            addr = str(place.get("formatted_address") or place.get("address") or "").strip()
            if addr:
                if addr.lower().startswith(name.lower()):
                    maps_query = addr
                else:
                    maps_query = f"{name}, {addr}"
            else:
                maps_query = f"{name} Japan"

            stop = {
                "name": name,
                "time": time_str,
                "note": note,
                "category": _classify_stop(name, note, place.get("types")),
                "mapsQuery": maps_query,
            }

            loc = (place.get("geometry") or {}).get("location") or {}
            if isinstance(loc.get("lat"), (int, float)) and isinstance(loc.get("lng"), (int, float)):
                stop["lat"] = round(float(loc["lat"]), 6)
                stop["lng"] = round(float(loc["lng"]), 6)

            days[day_num].append(stop)

    return days


def parse_wanderlog_text(raw_text):
    """
    Parses text copied from Wanderlog 'Print this trip' (or fallback plain text).
    Returns dict mapping day_num (1..17) -> list of {name, time, note, category, mapsQuery}.
    """
    lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    days = {d: [] for d in range(1, TRIP_DAYS + 1)}

    # Match headings like "Day 1", "Fri, Oct 15", "Friday, October 15", "Oct 15", "10/15"
    date_to_day = {}
    for d in range(1, TRIP_DAYS + 1):
        cur = TRIP_START + dt.timedelta(days=d - 1)
        date_to_day[cur.strftime("%b %d").replace(" 0", " ").lower()] = d
        date_to_day[cur.strftime("%B %d").replace(" 0", " ").lower()] = d
        date_to_day[f"10/{cur.day}"] = d

    current_day = None
    skip_ui_noise = {
        "add a place", "notes", "directions", "view on map", "sign up", "log in",
        "wanderlog", "itinerary", "overview", "explore", "budget", "checklist",
        "show more", "read more", "open in google maps", "book", "save",
        "delete", "reorder", "add another lodging", "find hotels", "add another flight",
    }

    for ln in lines:
        low = ln.lower()
        if low in skip_ui_noise or len(ln) <= 1:
            continue

        # Detect Day heading
        m_day = re.match(r"^(?:day\s*(\d{1,2}))\b", low)
        if m_day:
            dn = int(m_day.group(1))
            if 1 <= dn <= TRIP_DAYS:
                current_day = dn
                continue

        matched_date_day = None
        for dk, dn in date_to_day.items():
            if re.search(rf"\b{re.escape(dk)}\b", low) and len(ln) <= 45:
                matched_date_day = dn
                break
        if matched_date_day is not None:
            current_day = matched_date_day
            continue

        if current_day is None:
            continue

        # Extract optional time prefix like "09:30" or "9:30 AM"
        m_time = re.match(r"^(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\s*[-\u2013\u2014:]?\s*(.+)$", ln)
        time_str = ""
        body = ln
        if m_time:
            time_str = m_time.group(1).strip()
            body = m_time.group(2).strip()

        # Heuristic: split "Place Name - note" or "Place Name | note"
        parts = re.split(r"\s+[\u2014\u2013|]\s+|\s+-\s+", body, maxsplit=1)
        name = parts[0].strip("•*-0123456789. \t")
        note = parts[1].strip() if len(parts) > 1 else ""
        if not name or len(name) < 2:
            continue

        days[current_day].append({
            "name": name,
            "time": time_str,
            "note": note,
            "category": _classify_stop(name, note),
            "mapsQuery": f"{name} Japan",
        })

    return days


def scrape_wanderlog_url(url):
    from selenium import webdriver
    from selenium.webdriver.chrome.options import Options

    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--window-size=1440,2400")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
    d = webdriver.Chrome(options=opts)
    try:
        d.get(url)
        time.sleep(6)
        state_json = d.execute_script(
            "return window.__MOBX_STATE__ ? JSON.stringify(window.__MOBX_STATE__) : null;"
        )
        if state_json:
            return {"mobx_state": json.loads(state_json)}
        # Scroll to load lazy day sections if __MOBX_STATE__ unavailable
        for _ in range(6):
            d.execute_script("window.scrollTo(0, document.body.scrollHeight);")
            time.sleep(1.0)
        txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
        return {"raw_text": txt}
    finally:
        d.quit()


def fetch_wanderlog_days(url):
    """
    Fetches structured Wanderlog day plans directly via HTTP (__MOBX_STATE__ JSON).
    Falls back to headless Chrome (Selenium) only if static HTML lacks __MOBX_STATE__.
    """
    import urllib.request

    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                )
            },
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            page_html = resp.read().decode("utf-8", errors="replace")
        state = extract_mobx_state(page_html)
        if state:
            days = parse_wanderlog_mobx_state(state)
            if sum(len(v) for v in days.values()) > 0:
                print("Parsed Wanderlog structured __MOBX_STATE__ directly via HTTP.")
                return days
    except Exception as e:
        print(f"Direct HTTP fetch fallback to Selenium: {e}")

    scraped = scrape_wanderlog_url(url)
    if scraped.get("mobx_state"):
        print("Parsed Wanderlog structured __MOBX_STATE__ via Selenium.")
        return parse_wanderlog_mobx_state(scraped["mobx_state"])
    print("Parsed Wanderlog plain text via Selenium fallback.")
    return parse_wanderlog_text(scraped.get("raw_text", ""))


def build_google_mymaps_kml(days_dict, trip_name="Hokkaido + Tokyo 2027"):
    """Generates a valid KML 2.2 file importable into FREE Google My Maps (up to 10 folders/layers)."""
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<kml xmlns="http://www.opengis.net/kml/2.2">',
        "<Document>",
        f"  <name>{html.escape(trip_name)}</name>",
        "  <description>Exported from Hokkaido + Tokyo 2027 Trip Master Dashboard (Zero-Pro Wanderlog Bridge)</description>",
    ]
    for idx, col in enumerate(DAY_COLORS_KML):
        lines.extend([
            f'  <Style id="dayStyle{idx}">',
            f"    <IconStyle><color>{col}</color><scale>1.1</scale></IconStyle>",
            "  </Style>",
        ])

    # Group into 7 city-stop folders (fits neatly inside Google My Maps' 10-layer limit!)
    for d in range(1, TRIP_DAYS + 1):
        stops = days_dict.get(d) or []
        if not stops:
            continue
        cur = TRIP_START + dt.timedelta(days=d - 1)
        style_id = f"dayStyle{(d - 1) % len(DAY_COLORS_KML)}"
        lines.append("  <Folder>")
        lines.append(f"    <name>Day {d} ({cur.strftime('%a %b %d')})</name>")
        for s in stops:
            nm = html.escape(s.get("name", "Stop"))
            desc_parts = []
            if s.get("time"):
                desc_parts.append(f"Time: {s['time']}")
            if s.get("note"):
                desc_parts.append(s["note"])
            desc = html.escape(" · ".join(desc_parts))
            addr = html.escape(s.get("mapsQuery") or f"{s.get('name', '')}, Japan")
            lines.append("    <Placemark>")
            lines.append(f"      <name>{nm}</name>")
            if desc:
                lines.append(f"      <description>{desc}</description>")
            lines.append(f"      <styleUrl>#{style_id}</styleUrl>")
            lines.append(f"      <address>{addr}</address>")
            if s.get("lng") is not None and s.get("lat") is not None:
                lines.append(f"      <Point><coordinates>{s['lng']},{s['lat']},0</coordinates></Point>")
            lines.append("    </Placemark>")
        lines.append("  </Folder>")

    lines.extend(["</Document>", "</kml>"])
    return "\n".join(lines)


def push_itinerary_to_apps_script(api_url, days_dict):
    import urllib.request
    items = []
    for day_num, stops in sorted(days_dict.items()):
        if not stops:
            continue
        items.append({
            "sheet": "Itinerary",
            "keyCol": "Day",
            "keyVal": day_num,
            "row": {
                "Day": day_num,
                "StopsJSON": json.dumps(stops, ensure_ascii=False),
            },
        })
    if not items:
        print("No Wanderlog stops parsed; skipping Apps Script push.")
        return
    req = urllib.request.Request(
        api_url,
        data=json.dumps({"action": "batchUpsert", "items": items}).encode("utf-8"),
        headers={"Content-Type": "text/plain;charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        print("Apps Script Itinerary sync response:", resp.read().decode("utf-8")[:200])


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Import Wanderlog Free trip into Dashboard JSON + Google My Maps KML")
    ap.add_argument("--url", default=os.environ.get("WANDERLOG_SHARE_URL", ""), help="Wanderlog public/view share URL (https://wanderlog.com/view/...)")
    ap.add_argument("--text-file", help="Path to text file copied from Wanderlog 'Print this trip'")
    ap.add_argument("--out-json", default=os.path.join(script_dir, "wanderlog_imported_itinerary.json"))
    ap.add_argument("--out-kml", default=os.path.join(script_dir, "hokkaido_2027_itinerary.kml"))
    ap.add_argument("--apps-script-url", default=os.environ.get("DASHBOARD_APPS_SCRIPT_URL", ""), help="Optional Apps Script /exec URL to push stops to Google Sheet")
    args = ap.parse_args()

    if args.url:
        days = fetch_wanderlog_days(args.url)
    elif args.text_file:
        with open(args.text_file, encoding="utf-8") as f:
            raw = f.read()
        days = parse_wanderlog_text(raw)
    else:
        print("No WANDERLOG_SHARE_URL or --text-file provided; skipping Wanderlog sync cleanly.")
        return

    total_stops = sum(len(v) for v in days.values())

    with open(args.out_json, "w", encoding="utf-8") as f:
        json.dump({"imported_at": dt.datetime.now().isoformat(), "days": days}, f, ensure_ascii=False, indent=2)

    kml = build_google_mymaps_kml(days)
    with open(args.out_kml, "w", encoding="utf-8") as f:
        f.write(kml)

    print(f"Parsed {total_stops} stops across {sum(1 for v in days.values() if v)} days.")
    print(f"JSON: {args.out_json}")
    print(f"KML (for free Google My Maps): {args.out_kml}")

    if args.apps_script_url and total_stops > 0:
        try:
            push_itinerary_to_apps_script(args.apps_script_url, days)
        except Exception as e:
            print(f"WARN: Apps Script Itinerary push failed: {e}")


if __name__ == "__main__":
    main()
