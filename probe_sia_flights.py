#!/usr/bin/env python3
"""
Hokkaido + Tokyo 2027 — Singapore Airlines Multi-City Economy Value Flight Probe
================================================================================
Cross-platform runner (GitHub Actions Ubuntu/Xvfb + local Windows/macOS/Linux)
using SeleniumBase's Chrome DevTools Protocol (`sb_cdp.Chrome`) with Google
Chrome or Chromium-based Microsoft Edge in an isolated temporary profile so it
NEVER touches personal browser windows, tabs, cookies, or profiles.

Key Design Rules:
  - Uses Chrome DevTools Protocol (`from seleniumbase import sb_cdp`) with an
    isolated temporary profile (NO CAPTCHA solving or automated gate bypass).
    * Local interactive mode: if Singapore Airlines / Akamai shows a
      verification or access screen, pauses cleanly so the user can complete
      it directly in the visible isolated browser window.
    * GitHub Actions / `--ci` mode: fails fast with a diagnostic DOM snapshot
      and screenshot without modifying `flight_windows_2027.json`.
  - Strictly filters to NON-STOP flights on a single SIA Multi-City itinerary
    (SIN -> HND -> CTS -> HND -> SIN) for 5 Adults.
  - Captures ECONOMY VALUE fare family ONLY (ignores Lite, Standard, Flexi,
    Premium Economy, Business, and First).
  - Builds `flight_windows_2027.json` with exact base fare + per-leg +/- SGD
    deltas, validates schema sanity, and either writes `--out` for GitHub
    Actions commit/push (`--ci` / `--no-upload`) or publishes directly via
    the GitHub REST Contents API when run locally with a Fine-Grained PAT.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import getpass
import json
import os
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
CONFIG_EXAMPLE_PATH = SCRIPT_DIR / "config.example.json"
CONFIG_LOCAL_PATH = SCRIPT_DIR / "config.local.json"
OUTPUT_JSON_PATH = SCRIPT_DIR / "flight_windows_2027.json"

SIA_BOOKING_URL = "https://www.singaporeair.com/en_UK/sg/plan-travel/yourbooking/book-flights/"


def is_ci_environment() -> bool:
    return (
        os.environ.get("GITHUB_ACTIONS", "").strip().lower() == "true"
        or os.environ.get("CI", "").strip().lower() in ("1", "true", "yes")
    )


def default_browser_name() -> str:
    return "edge" if sys.platform == "win32" else "chrome"


DEFAULT_CONFIG: Dict[str, Any] = {
    "github_repo": "surfs1973/download_center",
    "github_branch": "main",
    "github_target_path": "flight_windows_2027.json",
    "github_pat": "",
    "browser": default_browser_name(),
    "browser_executable_path": "",
    "headless": False,
    "adults": 5,
    "fare_family": "Economy Value",
    "non_stop_only": True,
    "legs": [
        {
            "leg_id": "FLT_1",
            "date": "2027-10-15",
            "origin": "SIN",
            "destination": "HND",
            "preferred_flight": "SQ 634",
            "dep_tz": "SGT",
            "arr_tz": "JST",
        },
        {
            "leg_id": "FLT_2",
            "date": "2027-10-16",
            "origin": "HND",
            "destination": "CTS",
            "preferred_flight": "NH 53",
            "dep_tz": "JST",
            "arr_tz": "JST",
        },
        {
            "leg_id": "FLT_3",
            "date": "2027-10-28",
            "origin": "CTS",
            "destination": "HND",
            "preferred_flight": "NH 54",
            "dep_tz": "JST",
            "arr_tz": "JST",
        },
        {
            "leg_id": "FLT_4",
            "date": "2027-10-31",
            "origin": "HND",
            "destination": "SIN",
            "preferred_flight": "SQ 633",
            "dep_tz": "JST",
            "arr_tz": "SGT",
        },
    ],
}

TERMINAL_DEFAULTS = {
    ("SIN", "dep"): "Changi Terminal 2",
    ("SIN", "arr"): "Singapore Changi Airport",
    ("HND", "dep_intl"): "Haneda Terminal 3",
    ("HND", "arr_intl"): "Haneda Terminal 3",
    ("HND", "dep_dom"): "Haneda Terminal 2",
    ("HND", "arr_dom"): "Haneda Terminal 2",
    ("NRT", "dep_intl"): "Narita Terminal 1",
    ("NRT", "arr_intl"): "Narita Terminal 1",
    ("CTS", "dep_dom"): "New Chitose Domestic Terminal (T-D)",
    ("CTS", "arr_dom"): "New Chitose Domestic Terminal (T-D)",
}

RE_FLIGHT_NO = re.compile(r"\b(SQ|NH)\s*0*(\d{2,4})\b", re.IGNORECASE)
RE_TIME = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
RE_DURATION = re.compile(r"\b(\d{1,2})\s*h(?:rs?|ours?)?\s*(?:(\d{1,2})\s*m(?:ins?)?)?\b", re.IGNORECASE)
RE_AIRPORT = re.compile(r"\b(SIN|HND|NRT|CTS|TYO)\b")
RE_AIRCRAFT = re.compile(
    r"\b(A350(?:-\d{3})?|A380(?:-\d{3})?|A321(?:neo)?|A320(?:neo)?|"
    r"(?:Boeing\s*)?787(?:-\d{1,2})?|(?:Boeing\s*)?777(?:-\d{3}(?:ER)?)?|(?:Boeing\s*)?737(?:-\d{3}|MAX\s*\d)?)\b",
    re.IGNORECASE,
)
RE_SIGNED_SGD = re.compile(
    r"(?P<sign1>[+\-\u2212])?\s*(?:SGD|S\$)\s*(?P<sign2>[+\-\u2212])?\s*(?P<num>[0-9][0-9,]*(?:\.[0-9]{1,2})?)",
    re.IGNORECASE,
)
RE_STOPS_BAD = re.compile(r"\b([1-9]\s*stops?|connecting|layover|via\s+[A-Z]{3})\b", re.IGNORECASE)
RE_NONSTOP_GOOD = re.compile(r"\b(non[\s\-]?stop|direct|0\s*stops?)\b", re.IGNORECASE)
RE_ACCESS_GATE = re.compile(
    r"(access\s+(?:denied|blocked)|reference\s*#|verify\s+you\s+are\s+human|"
    r"robot\s+or\s+human|not\s+a\s+robot|unusual\s+(?:browsing\s+)?activity|"
    r"security\s+check|temporarily\s+blocked|complete\s+the\s+captcha|recaptcha)",
    re.IGNORECASE,
)


def now_sgt_jst() -> Tuple[str, str, str]:
    utc_now = dt.datetime.now(dt.timezone.utc)
    sgt = utc_now + dt.timedelta(hours=8)
    jst = utc_now + dt.timedelta(hours=9)
    return (
        sgt.strftime("%Y-%m-%d %H:%M SGT"),
        jst.strftime("%Y-%m-%d %H:%M JST"),
        sgt.strftime("%Y-%m-%d"),
    )


def round2(val: float) -> float:
    return round(float(val) + 1e-12, 2)


def normalize_flight_id(flight_number: str) -> str:
    return re.sub(r"\s+", "", str(flight_number or "")).upper()


def load_config() -> Dict[str, Any]:
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if CONFIG_EXAMPLE_PATH.exists():
        try:
            cfg.update(json.loads(CONFIG_EXAMPLE_PATH.read_text(encoding="utf-8")))
        except Exception:
            pass
    if CONFIG_LOCAL_PATH.exists():
        try:
            cfg.update(json.loads(CONFIG_LOCAL_PATH.read_text(encoding="utf-8")))
        except Exception:
            pass
    env_pat = os.environ.get("GITHUB_PAT", "").strip()
    if env_pat:
        cfg["github_pat"] = env_pat
    return cfg


def save_local_config(cfg: Dict[str, Any]) -> None:
    CONFIG_LOCAL_PATH.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def interactive_setup_token(cfg: Dict[str, Any], force: bool = False) -> Dict[str, Any]:
    existing = str(cfg.get("github_pat") or "").strip()
    if existing and not force:
        return cfg

    print("\n--- One-Time GitHub Auto-Upload Setup ---")
    print("To push flight_windows_2027.json directly to your live dashboard in 1 click,")
    print(f"paste a GitHub Fine-Grained PAT with 'Contents: Read and write' on {cfg['github_repo']}.")
    print("(Leave blank and press Enter to save flight_windows_2027.json locally only.)")
    try:
        token = getpass.getpass("GitHub Fine-Grained PAT (input hidden): ").strip()
    except Exception:
        token = input("GitHub Fine-Grained PAT: ").strip()

    if token:
        cfg["github_pat"] = token
        save_local_config(cfg)
        print(f"[OK] Saved token locally to {CONFIG_LOCAL_PATH.name} (stays on your PC only).")
    elif not CONFIG_LOCAL_PATH.exists():
        save_local_config(cfg)
        print("[INFO] Running in local-only mode. Run SETUP_GITHUB_TOKEN.bat anytime to enable auto-upload.")
    return cfg


RE_DATE_SHORT = re.compile(
    r"\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*\([A-Za-z]{3}\))?)\b",
    re.IGNORECASE,
)
RE_COL_CELL = re.compile(
    r"(?P<na>\b(?:not\s+applicable|not\s+available|sold\s*out|unavailable)\b)|"
    r"(?:(?P<sign1>[+\-\u2212])?\s*(?:SGD|S\$)\s*(?P<sign2>[+\-\u2212])?\s*(?P<num>[0-9][0-9,]*(?:\.[0-9]{1,2})?))",
    re.IGNORECASE,
)


def parse_economy_value_amount(text: str, allow_single_fare: bool = True) -> Tuple[Optional[float], bool]:
    """
    Extract the SGD price or +/- delta strictly associated with 'Economy Value'
    from a flight card / fare drawer text block.

    Supports BOTH:
      1. SIA's live tabular/columnar drawer where all fare headers appear first
         (ECONOMY LITE / ECONOMY VALUE / ECONOMY STANDARD / ECONOMY FLEXI)
         followed by column-aligned SGD amounts or 'Not applicable' cells.
      2. Inline fare text (e.g. 'Economy Value SGD 6,997.50' or '+SGD 75.00').
      3. Single-fare-family unlocked Multi-city Legs 2-4 (after Leg 1 locks Economy Value,
         including collapsed 'Economy From SGD + 0.10 Per adult' cards).

    Returns (amount_sgd, is_relative_delta).
    Strictly ignores Economy Lite, Economy Standard, and Economy Flexi.
    """
    if not text:
        return None, False

    cleaned = re.sub(r"\s+", " ", text).strip()

    # Reject locked legs that explicitly say to select the first/next flight first
    if re.search(r"select\s+(?:first|previous|next)\s+flight\s+to\s+view\s+fares", cleaned, re.IGNORECASE):
        return None, False

    # Strip fare-rules footer (cancellation/change fees like "SGD 200.00" / "SGD 70.00")
    # Note: ANA partner notice says "Fare conditions for baggage allowance..." BEFORE the fare table,
    # so only match standalone "Baggage" (not "baggage allowance") and anchor Strategy 0 on ECONOMY <FAMILY>.
    RE_RULES_FOOTER = re.compile(
        r"\b(?:Baggage(?!\s+allowance)|Booking\s+cancellation\s+fee|Booking\s+change\s+fee)\b",
        re.IGNORECASE,
    )

    # Strategy 0: SIA live columnar fare table
    # e.g. Leg 1: "ECONOMY LITE ECONOMY VALUE ECONOMY STANDARD ECONOMY FLEXI ... SGD 1,147.90 SELECT SGD 1,399.20 SELECT ..."
    # e.g. Leg 2+: "ECONOMY LITE ECONOMY VALUE ECONOMY STANDARD ECONOMY FLEXI ... Not applicable + SGD 0.00 SELECT Not applicable Not applicable"
    m_fc = re.search(r"\bECONOMY\s+(?:LITE|VALUE|STANDARD|FLEXI)\b", cleaned, re.IGNORECASE)
    if m_fc:
        drawer = RE_RULES_FOOTER.split(cleaned[m_fc.start():], maxsplit=1)[0]
        first_cell = RE_COL_CELL.search(drawer)
        header_zone = drawer[:first_cell.start()] if first_cell else drawer
        col_headers = [h.upper() for h in re.findall(r"\bECONOMY\s+(LITE|VALUE|STANDARD|FLEXI)\b", header_zone, re.IGNORECASE)]
        if len(col_headers) >= 2:
            if "VALUE" not in col_headers:
                # Economy Value is NOT offered on this flight (e.g. only Standard & Flexi available)
                return None, False
            val_idx = col_headers.index("VALUE")
            price_zone = drawer[first_cell.start():] if first_cell else ""
            cells = list(RE_COL_CELL.finditer(price_zone))
            if val_idx < len(cells):
                m_cell = cells[val_idx]
                if m_cell.group("na"):
                    return None, False
                sign_raw = m_cell.group("sign1") or m_cell.group("sign2")
                val = float(m_cell.group("num").replace(",", ""))
                is_rel = bool(sign_raw) or val < 400.0
                if sign_raw in ("-", "\u2212"):
                    val = -abs(val)
                return round2(val), is_rel
            return None, False

    fare_body = RE_RULES_FOOTER.split(cleaned, maxsplit=1)[0]

    # Strategy 1: Explicit inline "Economy Value" section slice up to next fare family header
    m_val = re.search(
        r"(?:Economy\s+)?Value\b(.*?)(?=\b(?:Economy\s+)?(?:Lite|Standard|Flexi|Premium\s+Economy|Business|First|Select\s+another)\b|$)",
        fare_body,
        re.IGNORECASE,
    )
    if m_val:
        seg = m_val.group(1)
        if re.search(r"\b(sold\s*out|not\s*available|unavailable)\b", seg, re.IGNORECASE):
            return None, False
        if re.search(r"\b(included|no\s+additional\s+cost|\+\s*(?:SGD|S\$)\s*0(?:\.00)?|(?:SGD|S\$)\s*\+\s*0(?:\.00)?)\b", seg, re.IGNORECASE):
            return 0.0, True
        m_amt = RE_SIGNED_SGD.search(seg)
        if m_amt:
            sign_raw = m_amt.group("sign1") or m_amt.group("sign2")
            num_raw = m_amt.group("num")
            val = float(num_raw.replace(",", ""))
            is_rel = bool(sign_raw) or val < 400.0
            if sign_raw in ("-", "\u2212"):
                val = -abs(val)
            return round2(val), is_rel

    # Strategy 2: Single-fare card (unlocked Multi-city Legs 2-4 once Leg 1 locked Economy Value,
    # e.g. collapsed 'Economy From SGD + 0.10 Per adult' or 'Economy From SGD + 101.30 Per adult')
    if allow_single_fare and not re.search(r"\b(?:Lite|Standard|Flexi)\b", fare_body, re.IGNORECASE):
        if re.search(r"\b(included|lowest\s+fare|no\s+extra\s+cost|no\s+additional\s+cost)\b", fare_body, re.IGNORECASE):
            return 0.0, True
        m_amt = RE_SIGNED_SGD.search(fare_body)
        if m_amt:
            sign_raw = m_amt.group("sign1") or m_amt.group("sign2")
            num_raw = m_amt.group("num")
            val = float(num_raw.replace(",", ""))
            is_rel = bool(sign_raw) or val < 400.0
            if sign_raw in ("-", "\u2212"):
                val = -abs(val)
            return round2(val), is_rel

    return None, False


def extract_terminal_from_card(txt: str, airport: str) -> str:
    """Extract live terminal text from SIA's expanded flight details if present."""
    ap = airport.upper()
    patterns = {
        "SIN": r"Changi\s+(Terminal\s+[A-Z0-9]+)",
        "HND": r"Haneda(?:\s+Intl)?\s+(Terminal\s+[A-Z0-9]+)",
        "NRT": r"Narita\s+(Terminal\s+[A-Z0-9]+)",
        "CTS": r"Chitose\s+(Terminal\s+[A-Z0-9]+)",
    }
    pat = patterns.get(ap)
    if not pat:
        return ""
    m = re.search(pat, re.sub(r"\s+", " ", txt), re.IGNORECASE)
    if not m:
        return ""
    prefix = {"SIN": "Changi", "HND": "Haneda", "NRT": "Narita", "CTS": "New Chitose"}.get(ap, ap)
    return f"{prefix} {m.group(1).strip()}"


def default_terminal_for(airport: str, direction: str, is_domestic: bool) -> str:
    ap = str(airport or "").upper()
    if ap == "SIN":
        return TERMINAL_DEFAULTS.get(("SIN", direction), "")
    kind = "dom" if is_domestic else "intl"
    return TERMINAL_DEFAULTS.get((ap, f"{direction}_{kind}"), "")


def parse_flight_cards_from_blocks(
    blocks: List[Dict[str, Any]],
    leg_cfg: Dict[str, Any],
    adults: int = 5,
    base_total_hint: Optional[float] = None,
    debug_notes: Optional[List[str]] = None,
) -> Tuple[List[Dict[str, Any]], Optional[float]]:
    """
    Parse structured flight card text blocks extracted from SIA's results page
    into normalized Economy Value non-stop options with exact +/- SGD deltas.
    """
    origin = str(leg_cfg["origin"]).upper()
    dest = str(leg_cfg["destination"]).upper()
    leg_index = int(str(leg_cfg["leg_id"]).replace("FLT_", "") or 1)
    is_domestic = origin in ("TYO", "HND", "NRT", "CTS") and dest in ("TYO", "HND", "NRT", "CTS")

    raw_items: List[Dict[str, Any]] = []
    seen_ids = set()

    for blk in blocks:
        txt = str(blk.get("text") or "").strip()
        val_txt = str(blk.get("value_text") or "").strip()
        if not txt:
            continue

        # 1. Strictly enforce Non-Stop only
        if RE_STOPS_BAD.search(txt):
            if debug_notes is not None:
                m_f = RE_FLIGHT_NO.search(txt)
                debug_notes.append(f"skip({m_f.group(0) if m_f else '?'}): connecting/stops")
            continue
        flights_found = RE_FLIGHT_NO.findall(txt)
        # Deduplicate repeated flight number mentions inside the same card
        unique_flts = []
        for al, num in flights_found:
            norm = f"{al.upper()} {int(num)}"
            if norm not in unique_flts:
                unique_flts.append(norm)
        if not unique_flts:
            continue
        # Reject multi-segment connecting itineraries (e.g. SQ 634 + NH 53 inside one leg card)
        if len(unique_flts) > 1 and not RE_NONSTOP_GOOD.search(txt):
            if debug_notes is not None:
                debug_notes.append(f"skip({'+'.join(unique_flts)}): multi-segment")
            continue
        flight_number = unique_flts[0]
        opt_id = normalize_flight_id(flight_number)
        if opt_id in seen_ids:
            continue

        # 2. Extract departure & arrival times
        times = RE_TIME.findall(txt)
        if len(times) < 2:
            if debug_notes is not None:
                debug_notes.append(f"skip({flight_number}): <2 times")
            continue
        dep_time = f"{int(times[0][0]):02d}:{times[0][1]}"
        arr_time = f"{int(times[1][0]):02d}:{times[1][1]}"
        next_day = bool(re.search(r"\+\s*1\s*(?:d|day)?\b", txt, re.IGNORECASE))
        if not next_day:
            dates_found = RE_DATE_SHORT.findall(txt)
            if len(dates_found) >= 2 and dates_found[0].lower() != dates_found[1].lower():
                next_day = True

        # 3. Airports (resolve TYO -> HND / NRT when shown in card)
        airports = [a.upper() for a in RE_AIRPORT.findall(txt)]
        dep_ap = airports[0] if len(airports) >= 1 else ("HND" if origin == "TYO" else origin)
        arr_ap = airports[1] if len(airports) >= 2 else ("HND" if dest == "TYO" else dest)
        if dep_ap == "TYO":
            dep_ap = "HND"
        if arr_ap == "TYO":
            arr_ap = "HND"

        # 4. Duration & aircraft
        m_dur = RE_DURATION.search(txt)
        duration = ""
        if m_dur:
            hrs = int(m_dur.group(1))
            mins = int(m_dur.group(2) or 0)
            duration = f"{hrs}h {mins:02d}m"
        m_ac = RE_AIRCRAFT.search(txt)
        aircraft = m_ac.group(1) if m_ac else ""
        if aircraft and re.match(r"^7[378]\d", aircraft):
            aircraft = f"Boeing {aircraft}"

        # 5. Extract Economy Value price or delta
        # On Leg 1, require explicit Economy Value column/label (never read collapsed Economy Lite 'From' price).
        # On Legs 2-4, Leg 1 already locked Economy Value so single-fare collapsed 'Economy From SGD + ...' is valid.
        amt, is_rel = parse_economy_value_amount(val_txt or txt, allow_single_fare=(leg_index > 1))
        if amt is None:
            if debug_notes is not None:
                snippet = re.sub(r"\s+", " ", txt)[-120:]
                debug_notes.append(f"skip({flight_number} {dep_time}): no Economy Value fare [...{snippet}]")
            continue
        is_per_adult = bool(re.search(r"\bper\s+adult\b", val_txt or txt, re.IGNORECASE))

        carrier = "Singapore Airlines" if flight_number.startswith("SQ ") else "ANA"
        if leg_index > 1:
            carrier_display = f"{carrier} (Multi-city leg {leg_index})"
        else:
            carrier_display = carrier

        dep_term = str(blk.get("dep_terminal") or "") or extract_terminal_from_card(txt, dep_ap) or default_terminal_for(dep_ap, "dep", is_domestic)
        arr_term = str(blk.get("arr_terminal") or "") or extract_terminal_from_card(txt, arr_ap) or default_terminal_for(arr_ap, "arr", is_domestic)

        seen_ids.add(opt_id)
        raw_items.append(
            {
                "option_id": opt_id,
                "flight_number": flight_number,
                "carrier": carrier_display,
                "operated_by": carrier,
                "aircraft": aircraft,
                "dep_airport": dep_ap,
                "arr_airport": arr_ap,
                "dep_terminal": dep_term,
                "arr_terminal": arr_term,
                "dep_time": dep_time,
                "arr_time": arr_time,
                "dep_tz": leg_cfg.get("dep_tz", "JST"),
                "arr_tz": leg_cfg.get("arr_tz", "JST"),
                "next_day": next_day,
                "duration": duration,
                "non_stop": True,
                "fare_family": "Economy Value",
                "raw_amount_sgd": amt,
                "is_relative": is_rel,
                "is_per_adult": is_per_adult,
                "available": True,
            }
        )

    if not raw_items:
        return [], base_total_hint

    # Sort chronologically by departure time
    raw_items.sort(key=lambda x: x["dep_time"])

    # Determine base option (preferred flight if available, else cheapest option)
    pref_id = normalize_flight_id(leg_cfg.get("preferred_flight", ""))
    has_abs = any(not it["is_relative"] for it in raw_items)
    base_opt = next((it for it in raw_items if it["option_id"] == pref_id), None)
    if base_opt is None:
        base_opt = min(raw_items, key=lambda x: x["raw_amount_sgd"])

    resolved_base_total = base_total_hint
    if has_abs and not base_opt["is_relative"]:
        # SIA often quotes per-adult ("PER ADULT") or 5-adult total; normalize to 5-adult total
        raw_base = float(base_opt["raw_amount_sgd"])
        if adults > 1 and (base_opt.get("is_per_adult") or raw_base < 3200.0):
            scale = float(adults)
        else:
            scale = 1.0
        resolved_base_total = round2(raw_base * scale)
        for it in raw_items:
            abs_tot = round2(float(it["raw_amount_sgd"]) * scale)
            delta_tot = round2(abs_tot - resolved_base_total)
            it["delta_total_sgd"] = delta_tot
            it["delta_per_adult_sgd"] = round2(delta_tot / max(1, adults))
            it["quoted_total_sgd"] = abs_tot
            it["is_base"] = it["option_id"] == base_opt["option_id"]
    else:
        # Relative delta display (typical on Legs 2, 3, 4 on SIA Multi-City!)
        base_delta = float(base_opt["raw_amount_sgd"])
        delta_scale = float(adults) if (adults > 1 and any(it.get("is_per_adult") for it in raw_items)) else 1.0
        if resolved_base_total is not None and abs(base_delta) >= 1e-9:
            resolved_base_total = round2(resolved_base_total + base_delta * delta_scale)
        for it in raw_items:
            delta_tot = round2((float(it["raw_amount_sgd"]) - base_delta) * delta_scale)
            it["delta_total_sgd"] = delta_tot
            it["delta_per_adult_sgd"] = round2(delta_tot / max(1, adults))
            if resolved_base_total is not None:
                it["quoted_total_sgd"] = round2(resolved_base_total + delta_tot)
            it["is_base"] = it["option_id"] == base_opt["option_id"]

    # Remove internal scratch keys
    for it in raw_items:
        it.pop("raw_amount_sgd", None)
        it.pop("is_relative", None)
        it.pop("is_per_adult", None)

    return raw_items, resolved_base_total


def build_flight_windows_payload(
    cfg: Dict[str, Any],
    legs_results: List[Tuple[Dict[str, Any], List[Dict[str, Any]]]],
    base_total_sgd: float,
    source_mode: str = "live_probe",
) -> Dict[str, Any]:
    sgt_stamp, jst_stamp, sgt_date = now_sgt_jst()
    adults = max(1, int(cfg.get("adults", 5)))
    base_tot = round2(base_total_sgd)
    base_per_adult = round2(base_tot / adults)

    legs_out = []
    for idx, (leg_cfg, opts) in enumerate(legs_results, start=1):
        base_opt = next((o for o in opts if o.get("is_base")), opts[0] if opts else None)
        legs_out.append(
            {
                "leg_id": leg_cfg["leg_id"],
                "leg_index": idx,
                "date": leg_cfg["date"],
                "origin": leg_cfg["origin"],
                "destination": leg_cfg["destination"],
                "label": f"{leg_cfg['origin']} → {leg_cfg['destination']}",
                "default_option_id": base_opt["option_id"] if base_opt else "",
                "options": opts,
            }
        )

    return {
        "schema_version": 1,
        "generated_at_jst": jst_stamp,
        "generated_at_sgt": sgt_stamp,
        "probe_date_sgt": sgt_date,
        "source_mode": source_mode,
        "source_label": f"SIA Official Multi-City Economy Value ({sgt_stamp})",
        "airline": "Singapore Airlines (Multi-City · Non-Stop)",
        "fare_family": "Economy Value",
        "currency": "SGD",
        "adults": adults,
        "base_total_sgd": base_tot,
        "base_per_adult_sgd": base_per_adult,
        "baggage_note": "25 kg checked / adult (Economy Value)",
        "fare_rules": "Change S$70 + fare diff · Cancel S$200 · Free standard seat selection on SQ legs",
        "booking_url": SIA_BOOKING_URL,
        "legs": legs_out,
    }


def validate_flight_windows_payload(payload: Dict[str, Any]) -> None:
    if not isinstance(payload, dict):
        raise ValueError("Payload must be a JSON object.")
    legs = payload.get("legs")
    if not isinstance(legs, list) or len(legs) != 4:
        raise ValueError(f"Expected 4 flight legs, got {len(legs) if isinstance(legs, list) else type(legs)}.")
    adults = int(payload.get("adults") or 0)
    if adults < 1:
        raise ValueError("adults must be >= 1.")
    base_tot = float(payload.get("base_total_sgd") or 0)
    if not (1500.0 <= base_tot <= 30000.0):
        raise ValueError(f"Suspicious base_total_sgd={base_tot} for {adults} adults; aborting upload.")
    for leg in legs:
        opts = leg.get("options") or []
        if not opts:
            raise ValueError(f"Leg {leg.get('leg_id')} has 0 Economy Value non-stop options.")
        for o in opts:
            if o.get("non_stop") is False:
                raise ValueError(f"Non-direct flight found in {leg.get('leg_id')}: {o.get('flight_number')}")
            if "value" not in str(o.get("fare_family") or "").lower():
                raise ValueError(f"Non-Value fare found in {leg.get('leg_id')}: {o.get('fare_family')}")


def upload_to_github(payload: Dict[str, Any], cfg: Dict[str, Any]) -> bool:
    import requests

    pat = str(cfg.get("github_pat") or "").strip()
    if not pat:
        print("\n[INFO] No GitHub PAT configured — saved locally only to:", OUTPUT_JSON_PATH)
        print("       Run SETUP_GITHUB_TOKEN.bat to enable 1-click dashboard auto-upload.")
        return False

    repo = cfg.get("github_repo", "surfs1973/download_center")
    branch = cfg.get("github_branch", "main")
    target_path = cfg.get("github_target_path", "flight_windows_2027.json")
    api_url = f"https://api.github.com/repos/{repo}/contents/{target_path}"
    headers = {
        "Authorization": f"Bearer {pat}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    # 1. Fetch existing SHA if file already exists on branch
    sha = None
    r_get = requests.get(api_url, headers=headers, params={"ref": branch}, timeout=20)
    if r_get.status_code == 200:
        sha = r_get.json().get("sha")
    elif r_get.status_code not in (404,):
        raise RuntimeError(f"GitHub GET failed ({r_get.status_code}): {r_get.text[:300]}")

    # 2. Commit updated flight_windows_2027.json directly to main ([skip ci])
    raw_bytes = (json.dumps(payload, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    body: Dict[str, Any] = {
        "message": f"chore(hokkaido-2027): update SIA multi-city Economy Value flights ({payload['generated_at_sgt']}) [skip ci]",
        "content": base64.b64encode(raw_bytes).decode("ascii"),
        "branch": branch,
    }
    if sha:
        body["sha"] = sha

    r_put = requests.put(api_url, headers=headers, json=body, timeout=30)
    if r_put.status_code not in (200, 201):
        raise RuntimeError(f"GitHub PUT failed ({r_put.status_code}): {r_put.text[:300]}")

    commit_sha = (r_put.json().get("commit") or {}).get("sha", "")[:7]
    print(f"\n[OK] Published {target_path} to {repo}@{branch} (commit {commit_sha})!")
    print("     Open your dashboard and click '↻ Refresh Flights' (or reload) — updates appear immediately.")
    return True


# =========================================================================
# CHROME DEVTOOLS PROTOCOL (sb_cdp.Chrome) LIVE SCRAPER
# =========================================================================
def run_js(sb: Any, script: str, *args: Any) -> Any:
    """
    Execute a JavaScript function body over Chrome DevTools Protocol (`sb_cdp`),
    supporting top-level `return` statements and positional `arguments[i]` via
    JSON-serialized parameters.
    """
    serialized = ", ".join(json.dumps(a) for a in args)
    return sb.evaluate(f"(function() {{\n{script}\n}})({serialized})")


def _find_installed_executable(candidates: List[str]) -> Optional[str]:
    for cand in candidates:
        if not cand:
            continue
        p = Path(cand)
        if p.is_file():
            return str(p)
        resolved = shutil.which(cand)
        if resolved:
            return resolved
    return None


def resolve_cdp_browser_executable(browser: str, configured_path: str = "") -> Tuple[Optional[str], str]:
    """
    Resolve a Chromium-based browser executable for `sb_cdp.Chrome(...)`.
    Supports Google Chrome and Chromium-based Microsoft Edge, falling back
    cleanly if the requested browser is not installed locally.
    """
    resolved_configured = str(configured_path or os.environ.get("CHROME_PATH") or "").strip()
    if resolved_configured:
        p = Path(resolved_configured)
        if p.is_file():
            return str(p), p.stem
        which_path = shutil.which(resolved_configured)
        if which_path:
            return which_path, Path(which_path).stem
        if configured_path:
            raise FileNotFoundError(f"Configured browser_executable_path not found: {configured_path}")

    local_app = os.environ.get("LOCALAPPDATA", "")
    chrome_candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        str(Path(local_app) / "Google" / "Chrome" / "Application" / "chrome.exe") if local_app else "",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/google-chrome",
        "google-chrome-stable",
        "google-chrome",
        "chromium",
        "chromium-browser",
    ]
    edge_candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        str(Path(local_app) / "Microsoft" / "Edge" / "Application" / "msedge.exe") if local_app else "",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "msedge",
        "microsoft-edge",
    ]

    pref = str(browser or default_browser_name()).strip().lower()
    if pref not in ("chrome", "edge"):
        print(f"[WARN] CDP mode requires a Chromium browser (Chrome or Edge); ignoring browser='{pref}'.")
        pref = default_browser_name()

    chrome_path = _find_installed_executable(chrome_candidates)
    edge_path = _find_installed_executable(edge_candidates)

    if pref == "chrome":
        if chrome_path:
            return chrome_path, "Google Chrome"
        if edge_path:
            print("[INFO] Google Chrome not found locally — using Chromium-based Microsoft Edge via CDP.")
            return edge_path, "Microsoft Edge (Chromium)"
    else:
        if edge_path:
            return edge_path, "Microsoft Edge (Chromium)"
        if chrome_path:
            print("[INFO] Microsoft Edge not found locally — using Google Chrome via CDP.")
            return chrome_path, "Google Chrome"

    raise FileNotFoundError(
        "No Chromium browser (Google Chrome or Microsoft Edge) found for CDP mode. "
        "Install Chrome/Edge or set 'browser_executable_path' in config.local.json."
    )
JS_EXTRACT_FLIGHT_BLOCKS = r"""
return (() => {
  const results = [];
  // Candidate flight row/card selectors across SIA Angular booking flow versions
  const selectors = [
    '[data-testid*="flight"]',
    '.flight-card',
    '.flight-row',
    '.bound-flight-item',
    '.recommendation-card',
    'app-flight-card',
    'app-flight-row',
    'section[class*="flight"]',
    'li[class*="flight"]',
    'div[class*="flight-item"]',
    'div[class*="flight-card"]',
    'div[class*="flightCard"]'
  ];
  let nodes = [];
  for (const sel of selectors) {
    const found = Array.from(document.querySelectorAll(sel)).filter((el) => {
      const t = (el.innerText || '').trim();
      return t.length >= 20 && /\b(SQ|NH)\s*\d{2,4}\b/i.test(t) && /\b\d{1,2}:\d{2}\b/.test(t);
    });
    if (found.length >= 1) {
      nodes = found;
      break;
    }
  }
  // Structural DOM fallback if SIA uses hashed/renamed CSS classes:
  // find the tightest visible containers holding a flight number, 2 times, and a fare/price token.
  if (nodes.length === 0) {
    const all = Array.from(document.querySelectorAll('div, li, section, article, tr'));
    const cands = all.filter((el) => {
      if (el.offsetParent === null) return false;
      const t = (el.innerText || '').trim();
      if (t.length < 25 || t.length > 1800) return false;
      if (!/\b(SQ|NH)\s*\d{2,4}\b/i.test(t)) return false;
      const times = t.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/g) || [];
      if (times.length < 2) return false;
      return /(SGD|S\$|Included|Economy|Value)/i.test(t);
    });
    // Keep innermost matching containers (exclude parents that wrap another candidate)
    nodes = cands.filter((el) => !cands.some((other) => other !== el && el.contains(other)));
  }
  const seen = new Set();
  for (const el of nodes) {
    const txt = (el.innerText || '').trim();
    if (!txt || txt.length < 20) continue;
    if (!/\b(SQ|NH)\s*\d{2,4}\b/i.test(txt)) continue;
    if (!/\b\d{1,2}:\d{2}\b/.test(txt)) continue;
    const key = txt.slice(0, 140);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ text: txt, value_text: '' });
  }
  return {
    blocks: results,
    page_text: (document.body ? document.body.innerText : '').slice(0, 200000),
    url: window.location.href
  };
})();
"""


RE_SIA_SECTION_HEADER = re.compile(r"(?m)^\s*([1-6])\.\s+[^\n]+\bto\b[^\n]+$", re.IGNORECASE)
RE_SIA_CARD_SPLIT = re.compile(
    r"(?m)(?=^\s*(?:Non[\s\-]?stop|Direct|\d+\s*stops?)\s*[•·\-]\s*\d+\s*hr)",
    re.IGNORECASE,
)


def extract_section_blocks_from_page_text(
    page_text: str,
    leg_index: int,
) -> Tuple[List[Dict[str, Any]], bool, bool]:
    """
    SIA's live Multi-city page (`searchFlight.form#/booking`) renders all 4 legs
    on a single page under numbered headings:
      `1. Singapore to Tokyo`, `2. Tokyo to Sapporo`, `3. Sapporo to Tokyo`, `4. Tokyo to Singapore`.

    Returns `(blocks, found_section, section_is_locked)`:
      - `found_section`: True if the numbered section for `leg_index` was found.
      - `section_is_locked`: True if that section still says 'Select first flight to view fares'.
    """
    if not page_text:
        return [], False, False

    matches = list(RE_SIA_SECTION_HEADER.finditer(page_text))
    if not matches:
        return [], False, False

    target_idx = None
    for i, m in enumerate(matches):
        if int(m.group(1)) == leg_index:
            target_idx = i
            break
    if target_idx is None:
        return [], False, False

    start = matches[target_idx].start()
    end = matches[target_idx + 1].start() if (target_idx + 1) < len(matches) else len(page_text)
    sec_text = page_text[start:end]

    is_locked = bool(re.search(r"select\s+(?:first|previous|next)\s+flight\s+to\s+view\s+fares", sec_text, re.IGNORECASE))
    chunks = RE_SIA_CARD_SPLIT.split(sec_text)
    blocks: List[Dict[str, Any]] = []
    for ch in chunks:
        c = ch.strip()
        if not c or len(c) < 20:
            continue
        if RE_FLIGHT_NO.search(c) and len(RE_TIME.findall(c)) >= 2:
            blocks.append({"text": c, "value_text": ""})
    return blocks, True, is_locked


def fallback_split_page_text_into_blocks(page_text: str) -> List[Dict[str, Any]]:
    """
    Resilient plain-text fallback if SIA renames flight-card CSS classes:
    splits the visible page text around each SQ/NH flight number anchor.
    """
    if not page_text:
        return []
    lines = [ln.strip() for ln in page_text.splitlines() if ln.strip()]
    blocks: List[Dict[str, Any]] = []
    cur: List[str] = []
    for ln in lines:
        if RE_TIME.search(ln) and len(cur) >= 4 and any(RE_FLIGHT_NO.search(x) for x in cur):
            blocks.append({"text": " | ".join(cur), "value_text": ""})
            cur = [ln]
        else:
            cur.append(ln)
    if cur and any(RE_FLIGHT_NO.search(x) for x in cur):
        blocks.append({"text": " | ".join(cur), "value_text": ""})
    return blocks


def is_access_gate_visible(sb: Any) -> bool:
    """
    Returns True if SIA/Akamai is currently displaying an access/verification
    screen (including iframe-wrapped reCAPTCHA / Access Blocked pages).
    """
    js_gate_probe = r"""
    return (() => {
      const bodyText = (document.body ? document.body.innerText : '').slice(0, 4000);
      const iframes = Array.from(document.querySelectorAll('iframe'));
      const iframeSignals = [];
      for (const fr of iframes) {
        const src = fr.getAttribute('src') || '';
        const title = fr.getAttribute('title') || '';
        const name = fr.getAttribute('name') || '';
        if (/captcha|recaptcha|challenge|access|block/i.test(src + ' ' + title + ' ' + name)) {
          iframeSignals.push(title || src || name);
        }
        try {
          const ft = (fr.contentDocument && fr.contentDocument.body) ? fr.contentDocument.body.innerText.slice(0, 2000) : '';
          if (ft) iframeSignals.push(ft);
        } catch (e) {}
      }
      return { bodyText, iframeText: iframeSignals.join(' | ') };
    })();
    """
    try:
        probe = run_js(sb, js_gate_probe) or {}
    except Exception:
        probe = {}
    combined = f"{probe.get('bodyText', '')} {probe.get('iframeText', '')}"
    return bool(RE_ACCESS_GATE.search(combined))


def _slugify_label(label: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(label or "unknown").lower()).strip("_") or "unknown"


def detect_gate_or_pause(
    sb: Any,
    context_label: str,
    ci_mode: bool = False,
    debug_dir: Optional[Path] = None,
) -> None:
    """
    Checks if SIA/Akamai displays an access/verification screen.
    NEVER attempts to solve or bypass it — pauses cleanly for the user
    to interact directly in the visible isolated browser window (or fails
    fast in CI/non-interactive mode with a diagnostic snapshot).
    """
    if is_access_gate_visible(sb):
        if ci_mode or not sys.stdin.isatty():
            try:
                snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
                _save_debug_snapshot(sb, f"gate_{_slugify_label(context_label)}", snap, debug_dir=debug_dir)
            except Exception:
                pass
            raise RuntimeError(
                f"SIA/Akamai displayed an access/verification gate on {context_label} in non-interactive/CI mode. "
                "No automated bypass is attempted; existing flight_windows_2027.json was left untouched."
            )
        print(f"\n[ACTION REQUIRED - {context_label}]")
        print("Singapore Airlines / Akamai displayed a verification or access message in the browser window.")
        print("This script does NOT bypass security gates.")
        print("Please complete any prompt or reload directly in the visible browser window,")
        input("then press ENTER here to continue... ")


def wait_if_gate_visible(
    sb: Any,
    context_label: str,
    timeout_sec: int = 300,
    ci_mode: bool = False,
    debug_dir: Optional[Path] = None,
) -> bool:
    """
    Hands-free gate watcher:
      - Interactive local mode: if SIA/Akamai displays a verification/CAPTCHA
        screen, informs the user ONCE and automatically resumes as soon as the
        user completes it in the browser (no need to press ENTER in CMD).
      - CI / non-interactive mode: never attempts to solve or bypass a gate;
        saves a diagnostic snapshot + screenshot and fails fast cleanly.
    Returns True if a gate was seen and cleared, False if no gate was present.
    """
    if not is_access_gate_visible(sb):
        return False

    if ci_mode or not sys.stdin.isatty():
        # Brief re-check in case an initial page transition was still settling
        time.sleep(2.5)
        if not is_access_gate_visible(sb):
            return True
        dbg_note = ""
        try:
            snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
            dbg_path = _save_debug_snapshot(sb, f"gate_{_slugify_label(context_label)}", snap, debug_dir=debug_dir)
            dbg_note = f" Diagnostic snapshot saved to: {dbg_path}"
        except Exception:
            pass
        print(f"\n[BLOCKED - CI · {context_label}]")
        print("Singapore Airlines / Akamai displayed an access or CAPTCHA verification screen on the CI runner.")
        print("This probe does NOT bypass security gates. Existing flight_windows_2027.json was NOT modified.")
        if dbg_note:
            print(dbg_note.strip())
        raise RuntimeError(
            f"SIA/Akamai displayed an access/verification gate on {context_label} in CI/non-interactive mode.{dbg_note}"
        )

    print(f"\n[ACTION REQUIRED - {context_label}]")
    print("Singapore Airlines / Akamai displayed a verification or CAPTCHA screen in the browser window.")
    print("This script does NOT bypass security gates.")
    print("Please complete the verification directly in the browser — the probe will continue AUTOMATICALLY once the page loads.")
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        time.sleep(1.5)
        if not is_access_gate_visible(sb):
            print(f"[OK] Verification cleared for {context_label} — resuming automatically...")
            time.sleep(2.0)
            return True
    raise RuntimeError(f"Timed out waiting ({timeout_sec}s) for verification to clear on {context_label}.")


def _fill_multicity_airport(sb: Any, selector: str, code: str) -> bool:
    run_js(
        sb,
        """
        const inp = document.querySelector(arguments[0]);
        if (inp) {
          inp.scrollIntoView({block: 'center'});
          inp.focus();
          inp.click();
          inp.value = '';
          inp.dispatchEvent(new Event('input', {bubbles: true}));
        }
        """,
        selector,
    )
    time.sleep(0.2)
    sb.type(selector, code)
    # Wait up to 4s for autocomplete suggestions
    for _ in range(16):
        picked = run_js(
            sb,
            """
            const code = arguments[0].toUpperCase();
            const items = Array.from(document.querySelectorAll('.suggest-item')).filter(el => el.offsetParent !== null);
            if (!items.length) return null;
            let pick = items.find(el => {
              const t = (el.innerText || '').toUpperCase();
              return t.includes(' ' + code) || t.endsWith(code) || t.includes('(' + code + ')');
            });
            if (!pick) pick = items[0];
            pick.click();
            return (pick.innerText || '').trim().replace(/\\s+/g, ' ');
            """,
            code,
        )
        if picked:
            print(f"       {selector} ({code}) -> {picked}")
            time.sleep(0.35)
            return True
        time.sleep(0.25)
    return False


def _fill_multicity_date(sb: Any, leg_idx: int, iso_date: str) -> bool:
    target_sel = run_js(
        sb,
        """
        document.querySelectorAll('[data-sia-date-target="1"]').forEach(e => e.removeAttribute('data-sia-date-target'));
        const dateInputs = Array.from(document.querySelectorAll('input[id^="depart-"]'))
          .filter(el => el.offsetParent !== null);
        if (arguments[0] >= dateInputs.length) return null;
        const el = dateInputs[arguments[0]];
        el.scrollIntoView({block: 'center'});
        el.setAttribute('data-sia-date-target', '1');
        return '[data-sia-date-target="1"]';
        """,
        leg_idx,
    )
    if not target_sel:
        return False
    time.sleep(0.25)
    try:
        sb.click(target_sel)
    except Exception:
        run_js(
            sb,
            "const el = document.querySelector(arguments[0]); if (el) { el.focus(); el.click(); }",
            target_sel,
        )
    run_js(sb, "document.querySelectorAll('[data-sia-date-target=\"1\"]').forEach(e => e.removeAttribute('data-sia-date-target'));")
    time.sleep(0.6)

    for step in range(20):
        found = run_js(
            sb,
            """
            const cells = Array.from(document.querySelectorAll('li[date-data="' + arguments[0] + '"]'));
            const cell = cells.find(c => c.offsetParent !== null && !(c.className || '').includes('disabled'));
            if (cell) { cell.click(); return true; }
            return false;
            """,
            iso_date,
        )
        if found:
            print(f"       depart[{leg_idx}] -> {iso_date} ({step} month step(s))")
            time.sleep(0.25)
            # Dismiss calendar overlay if still open
            run_js(
                sb,
                """
                const done = Array.from(document.querySelectorAll('.calendar-root button, .calendar-root a'))
                  .find(b => b.offsetParent !== null && /^(done|apply|ok|confirm)$/i.test((b.innerText || '').trim()));
                if (done) { done.click(); }
                else { const h = document.querySelector('h1, h2'); if (h) h.click(); }
                """,
            )
            time.sleep(0.35)
            return True
        nxt = run_js(
            sb,
            """
            const btns = Array.from(document.querySelectorAll('a.right[aria-label="Next month"], .calendar-root a.right'));
            const btn = btns.find(b => b.offsetParent !== null);
            if (btn) { btn.click(); return true; }
            return false;
            """,
        )
        if not nxt:
            break
        time.sleep(0.2)
    return False


def auto_fill_multicity_search(
    sb: Any,
    cfg: Dict[str, Any],
    ci_mode: bool = False,
    debug_dir: Optional[Path] = None,
) -> bool:
    """
    Automatically navigates from SIA booking page to Multi-city, fills all
    4 legs (origins, destinations, dates), sets passenger count (e.g. 5 Adults),
    and clicks SEARCH.
    """
    legs_cfg = cfg["legs"]
    adults = max(1, int(cfg.get("adults", 5)))

    # 1. Accept cookies if banner is visible
    run_js(
        sb,
        """
        const acc = Array.from(document.querySelectorAll('button, a'))
          .find(b => b.offsetParent !== null && /^accept$/i.test((b.innerText || '').trim()));
        if (acc) acc.click();
        """,
    )
    time.sleep(0.5)

    # 2. Navigate to Multi-city form
    print("[STEP 2] Opening SIA Multi-city booking form...")
    clicked_mc = run_js(
        sb,
        """
        const mc = Array.from(document.querySelectorAll('a, button, span'))
          .find(e => e.offsetParent !== null && /^multi-city/i.test((e.innerText || '').trim()));
        if (mc) { mc.click(); return true; }
        return false;
        """,
    )
    if not clicked_mc:
        sb.goto("https://www.singaporeair.com/flightsearch/multiCityHome.form")

    # Wait up to 15s for #from-0 to appear
    for _ in range(30):
        wait_if_gate_visible(sb, "Multi-city Form", ci_mode=ci_mode, debug_dir=debug_dir)
        ready = run_js(sb, "return Boolean(document.querySelector('#from-0'));")
        if ready:
            break
        time.sleep(0.5)
    else:
        print("[WARN] Multi-city form (#from-0) did not load automatically.")
        return False

    time.sleep(0.8)

    # 3. Click ADD FLIGHT until all legs exist
    needed_adds = max(0, len(legs_cfg) - 2)
    for _ in range(needed_adds):
        run_js(
            sb,
            """
            const btn = Array.from(document.querySelectorAll('button'))
              .find(b => b.offsetParent !== null && /add flight/i.test(b.innerText || ''));
            if (btn) { btn.scrollIntoView({block: 'center'}); btn.click(); }
            """,
        )
        time.sleep(0.45)

    # 4. Fill each leg's origin, destination, and date
    print(f"[STEP 3] Auto-filling {len(legs_cfg)} Multi-city legs ({adults} Adults · Economy)...")
    for idx, lg in enumerate(legs_cfg):
        print(f"  -> Flight {idx + 1}: {lg['origin']} -> {lg['destination']} on {lg['date']}")
        from_val = run_js(
            sb,
            "const el = document.querySelector(arguments[0]); return el ? (el.value || '') : '';",
            f"#from-{idx}",
        ) or ""
        if idx > 0 or lg["origin"].upper() not in from_val.upper():
            if not _fill_multicity_airport(sb, f"#from-{idx}", lg["origin"]):
                print(f"  [WARN] Could not auto-fill #from-{idx} ({lg['origin']}).")
                return False
        if not _fill_multicity_airport(sb, f"#to-{idx}", lg["destination"]):
            print(f"  [WARN] Could not auto-fill #to-{idx} ({lg['destination']}).")
            return False
        if not _fill_multicity_date(sb, idx, lg["date"]):
            print(f"  [WARN] Could not auto-fill depart[{idx}] ({lg['date']}).")
            return False

    # 5. Set passengers to configured Adults count
    pax_info = run_js(
        sb,
        """
        document.querySelectorAll('[data-sia-pax-input="1"]').forEach(e => e.removeAttribute('data-sia-pax-input'));
        const el = Array.from(document.querySelectorAll('input'))
          .find(e => e.offsetParent !== null && (e.value || '').toLowerCase().includes('adult'));
        if (!el) return null;
        el.scrollIntoView({block: 'center'});
        el.setAttribute('data-sia-pax-input', '1');
        return { value: el.value || '1 Adult' };
        """,
    )
    if pax_info:
        cur_txt = str(pax_info.get("value") or "1 Adult")
        m_cur = re.search(r"(\d+)\s*Adult", cur_txt, re.IGNORECASE)
        cur_adults = int(m_cur.group(1)) if m_cur else 1
        if cur_adults != adults:
            time.sleep(0.25)
            try:
                sb.click('[data-sia-pax-input="1"]')
            except Exception:
                run_js(sb, "const el = document.querySelector('[data-sia-pax-input=\"1\"]'); if (el) el.click();")
            time.sleep(0.6)
            delta = adults - cur_adults
            for _ in range(abs(delta)):
                aria_pat = "Add Adult Count" if delta > 0 else "Reduce Adult Count"
                run_js(
                    sb,
                    """
                    const targetAria = arguments[0].toLowerCase();
                    const btns = Array.from(document.querySelectorAll('button')).filter(b => b.offsetParent !== null);
                    const btn = btns.find(b => (b.getAttribute('aria-label') || '').toLowerCase() === targetAria)
                      || btns.find(b => (b.getAttribute('aria-label') || '').toLowerCase().includes('adult') && /add|plus|increase/i.test(b.getAttribute('aria-label') || ''));
                    if (btn) btn.click();
                    """,
                    aria_pat,
                )
                time.sleep(0.2)
            # Close passenger dropdown
            run_js(sb, "const h = document.querySelector('h1, h2'); if (h) h.click();")
            time.sleep(0.3)
        final_pax = run_js(
            sb,
            """
            const el = document.querySelector('[data-sia-pax-input="1"]');
            const v = el ? (el.value || '') : '';
            if (el) el.removeAttribute('data-sia-pax-input');
            return v;
            """,
        )
        print(f"  -> Passengers set to: {final_pax or cur_txt}")

    # 6. Click SEARCH
    print("[STEP 4] Clicking SEARCH...")
    has_search = run_js(
        sb,
        """
        document.querySelectorAll('[data-sia-search-btn="1"]').forEach(e => e.removeAttribute('data-sia-search-btn'));
        const btn = Array.from(document.querySelectorAll('button'))
          .find(b => b.offsetParent !== null && (b.innerText || '').trim().toUpperCase() === 'SEARCH');
        if (!btn) return false;
        btn.scrollIntoView({block: 'center'});
        btn.setAttribute('data-sia-search-btn', '1');
        return true;
        """,
    )
    if not has_search:
        print("[WARN] SEARCH button not found.")
        return False
    time.sleep(0.25)
    try:
        sb.click('[data-sia-search-btn="1"]')
    except Exception:
        run_js(sb, "const btn = document.querySelector('[data-sia-search-btn=\"1\"]'); if (btn) btn.click();")
    run_js(sb, "document.querySelectorAll('[data-sia-search-btn=\"1\"]').forEach(e => e.removeAttribute('data-sia-search-btn'));")
    return True


def try_click_nonstop_filter(sb: Any) -> bool:
    """Best-effort click on SIA's Non-stop filter checkbox/chip if visible."""
    js = r"""
    return (() => {
      const candidates = Array.from(document.querySelectorAll('button, label, input[type="checkbox"], span'));
      for (const el of candidates) {
        if (el.offsetParent === null) continue;
        const t = (el.innerText || el.getAttribute('aria-label') || '').trim();
        if (/^non[\s\-]?stop(\s+only)?$/i.test(t)) {
          if (el.tagName === 'INPUT' && el.checked) return false;
          if (el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true') return false;
          el.click();
          return true;
        }
      }
      return false;
    })();
    """
    try:
        clicked = bool(run_js(sb, js))
        if clicked:
            time.sleep(1.2)
        return clicked
    except Exception:
        return False


def try_auto_select_economy_value(sb: Any, preferred_flight: str, leg_index: int = 1) -> bool:
    """
    Best-effort click on the preferred (or cheapest) flight's Economy Value
    SELECT button inside Section `leg_index` to unlock/advance SIA's Multi-City flow.

    Handles BOTH:
      1. SIA's live single-page multi-city layout (`searchFlight.form#/booking`),
         where each flight card has an `ECONOMY FROM SGD ...` toggle button that
         expands a columnar `ECONOMY LITE | ECONOMY VALUE | ECONOMY STANDARD | ECONOMY FLEXI`
         drawer with column-aligned `SELECT` buttons.
      2. Standard single-leg flight card drawers (e.g. fixture / alternate SIA views).
    """
    pref_norm = normalize_flight_id(preferred_flight)

    # Step 1: Locate the exact single-flight card inside Section `leg_index` and open its Economy drawer if needed
    js_open_card = r"""
    return ((prefNorm, legIdx) => {
      const headingRe = new RegExp('(?:^|\\n)\\s*' + legIdx + '\\.\\s+[^\\n]+\\bto\\b[^\\n]+', 'i');
      const nextHeadingRe = new RegExp('(?:^|\\n)\\s*' + (legIdx + 1) + '\\.\\s+[^\\n]+\\bto\\b[^\\n]+', 'i');

      let scope = document;
      const secCands = Array.from(document.querySelectorAll('div, section, article')).filter((el) => {
        if (el.offsetParent === null) return false;
        const t = el.innerText || '';
        return headingRe.test(t) && !nextHeadingRe.test(t) && /\b(SQ|NH)\s*\d{2,4}\b/i.test(t);
      });
      if (secCands.length) {
        secCands.sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
        scope = secCands[0];
      }

      const uniqueFlts = (txt) => {
        const m = (txt || '').match(/\b(SQ|NH)\s*0*\d{2,4}\b/gi) || [];
        return new Set(m.map(x => x.replace(/\s+/g, '').toUpperCase().replace(/^(SQ|NH)0+/, '$1')));
      };

      // Find containers in `scope` that hold ONLY ONE unique flight number and have a button
      const singleFlightEls = Array.from(scope.querySelectorAll('div, li, section, article')).filter((el) => {
        if (el.offsetParent === null) return false;
        const t = el.innerText || '';
        if (t.length < 30 || t.length > 4500) return false;
        const set = uniqueFlts(t);
        if (set.size !== 1) return false;
        if (!el.querySelector('button, a, [role="button"]')) return false;
        return true;
      });

      // Pick the LARGEST single-flight container matching prefNorm so it includes both the flight row AND fare drawer
      let matched = singleFlightEls.filter(el => uniqueFlts(el.innerText || '').has(prefNorm));
      if (!matched.length) matched = singleFlightEls;
      if (!matched.length) return { opened: false, alreadyOpen: false };
      matched.sort((a, b) => (b.innerText || '').length - (a.innerText || '').length);
      const card = matched[0];
      card.setAttribute('data-sia-probe-target', '1');
      card.scrollIntoView({block: 'center'});

      // Check if SELECT button(s) are already visible inside this card
      const visSelects = Array.from(card.querySelectorAll('button, a, [role="button"]'))
        .filter(b => b.offsetParent !== null && /^select$/i.test((b.innerText || '').trim()));
      if (visSelects.length > 0) {
        return { opened: true, alreadyOpen: true };
      }

      const btns = Array.from(card.querySelectorAll('button, a, [role="button"]')).filter(b => b.offsetParent !== null);
      const econBtn = btns.find(b => /economy\s+value/i.test(b.innerText || b.getAttribute('aria-label') || ''))
        || btns.find(b => /^economy\b|from\s+sgd|sgd|s\$/i.test((b.innerText || '').trim()))
        || btns.find(b => /select|choose/i.test(b.innerText || ''));
      if (econBtn) {
        econBtn.scrollIntoView({block: 'center'});
        econBtn.click();
        return { opened: true, alreadyOpen: false, btnText: (econBtn.innerText || '').trim().slice(0, 80) };
      }
      return { opened: false, alreadyOpen: false };
    })(arguments[0], arguments[1]);
    """

    # Step 2: Inside the marked flight card (or newly expanded drawer), click the exact ECONOMY VALUE SELECT button
    js_click_value_select = r"""
    return (() => {
      const card = document.querySelector('[data-sia-probe-target="1"]') || document;
      const cleanup = () => {
        document.querySelectorAll('[data-sia-probe-target="1"]').forEach(el => el.removeAttribute('data-sia-probe-target'));
      };

      // Approach A: Columnar SIA drawer — match `ECONOMY VALUE` header index to visible `SELECT` button index
      const visSelects = Array.from(card.querySelectorAll('button, a, [role="button"]'))
        .filter(b => b.offsetParent !== null && /^(select|choose)$/i.test((b.innerText || '').trim()));

      if (visSelects.length === 1) {
        visSelects[0].scrollIntoView({block: 'center'});
        visSelects[0].click();
        cleanup();
        return { clicked: true, mode: 'single_select' };
      }

      if (visSelects.length > 1) {
        const txt = card.innerText || '';
        const firstPriceIdx = txt.search(/\b(?:SGD|S\$)\s*[0-9]/i);
        const fcIdx = txt.search(/FARE\s+CONDITIONS|\bECONOMY\s+(?:LITE|VALUE|STANDARD|FLEXI)\b/i);
        const hdrZone = (fcIdx >= 0 ? txt.slice(fcIdx, firstPriceIdx > fcIdx ? firstPriceIdx : undefined) : txt);
        const hdrs = Array.from(hdrZone.matchAll(/\bECONOMY\s+(LITE|VALUE|STANDARD|FLEXI)\b/gi)).map(m => m[1].toUpperCase());
        const valIdx = hdrs.indexOf('VALUE');
        if (valIdx >= 0 && valIdx < visSelects.length) {
          visSelects[valIdx].scrollIntoView({block: 'center'});
          visSelects[valIdx].click();
          cleanup();
          return { clicked: true, mode: 'column_index', valIdx, hdrs };
        }
      }

      // Approach B: Panel-scoped "Economy Value" section containing its own Select button
      const sections = Array.from(document.querySelectorAll('div, section, article, li')).filter(s => s.offsetParent !== null);
      for (const s of sections) {
        const t = (s.innerText || '').trim();
        if ((/^Economy\s+Value\b/i.test(t) || /\bEconomy\s+Value\b/i.test(t)) && t.length < 500) {
          const btn = Array.from(s.querySelectorAll('button, [role="button"]'))
            .find(b => b.offsetParent !== null && /select|choose|continue/i.test(b.innerText || ''));
          if (btn) {
            btn.scrollIntoView({block: 'center'});
            btn.click();
            cleanup();
            return { clicked: true, mode: 'panel_select' };
          }
        }
      }

      cleanup();
      return { clicked: false, visSelectCount: visSelects.length };
    })();
    """

    try:
        res1 = run_js(sb, js_open_card, pref_norm, int(leg_index)) or {}
        if not res1.get("opened"):
            return False
        time.sleep(1.3)
        res2 = run_js(sb, js_click_value_select) or {}
        if res2.get("clicked"):
            print(f"       [AUTO-CLICK] Selected Economy Value ({res2.get('mode')})")
            time.sleep(1.8)
            # Click optional page-level Continue / Next flight CTA if present
            run_js(
                sb,
                r"""
                return (() => {
                  const btns = Array.from(document.querySelectorAll('button, a[role="button"]')).filter(b => b.offsetParent !== null);
                  const cont = btns.find(b => /^(continue|next\s+flight|confirm\s+selection)$/i.test((b.innerText || '').trim()));
                  if (cont && !cont.disabled) {
                    cont.scrollIntoView({block: 'center'});
                    cont.click();
                    return true;
                  }
                  return false;
                })();
                """,
            )
            time.sleep(1.0)
            return True
        return bool(res1.get("opened"))
    except Exception:
        return False


def try_click_show_more_in_section(sb: Any, leg_index: int) -> Tuple[bool, str]:
    """Click 'Show more flights' / 'View more flights' inside Section `leg_index` if present."""
    js = r"""
    return ((legIdx) => {
      const headingRe = new RegExp('(?:^|\\n)\\s*' + legIdx + '\\.\\s+[^\\n]+\\bto\\b[^\\n]+', 'i');
      const nextHeadingRe = new RegExp('(?:^|\\n)\\s*' + (legIdx + 1) + '\\.\\s+[^\\n]+\\bto\\b[^\\n]+', 'i');
      let scope = document;
      // Require flight numbers inside the candidate container so we pick the full leg section,
      // NOT the small header div that only wraps the section title.
      const secCands = Array.from(document.querySelectorAll('div, section, article')).filter((el) => {
        if (el.offsetParent === null) return false;
        const t = el.innerText || '';
        return headingRe.test(t) && !nextHeadingRe.test(t) && /\b(SQ|NH)\s*\d{2,4}\b/i.test(t);
      });
      if (secCands.length) {
        secCands.sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
        scope = secCands[0];
      }
      const isMoreBtn = (txt) => {
        const s = (txt || '').trim().replace(/\s+/g, ' ');
        if (!s || s.length > 60) return false;
        if (/more\s+details|less\s+details|fare\s+details|flight\s+details|baggage/i.test(s)) return false;
        return (
          /^(show|view|load|see)\s+(\d+\s+)?(more|all)(\s+flights?)?(\s*\(\d+\))?$/i.test(s)
          || /^more\s+flights?(\s*\(\d+\))?$/i.test(s)
          || /\b(show|view|load|see)\s+(\d+\s+)?(more|all)\s+flights?\b/i.test(s)
        );
      };
      const btn = Array.from(scope.querySelectorAll('button, a, [role="button"]')).find((b) => {
        if (b.offsetParent === null || b.disabled) return false;
        return isMoreBtn(b.innerText || b.getAttribute('aria-label') || '');
      });
      if (btn) {
        const label = (btn.innerText || btn.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
        btn.scrollIntoView({block: 'center'});
        btn.click();
        return { clicked: true, label };
      }
      return { clicked: false, label: '' };
    })(arguments[0]);
    """
    try:
        res = run_js(sb, js, int(leg_index)) or {}
        if res.get("clicked"):
            time.sleep(1.1)
            return True, str(res.get("label") or "Show more")
        return False, ""
    except Exception:
        return False, ""


def expand_all_flights_in_section(sb: Any, leg_index: int, max_clicks: int = 15) -> int:
    """Repeatedly click 'Show more flights' inside Section `leg_index` until all flights are loaded."""
    clicks = 0
    for _ in range(max_clicks):
        clicked, label = try_click_show_more_in_section(sb, leg_index)
        if not clicked:
            break
        clicks += 1
        print(f"  [EXPAND] Leg {leg_index}: clicked '{label}' ({clicks})")
    return clicks


def _save_debug_snapshot(
    sb: Any,
    leg_id: str,
    snap: Dict[str, Any],
    debug_dir: Optional[Path] = None,
) -> Path:
    """Save a diagnostic DOM snapshot (+ best-effort PNG screenshot) for debugging."""
    target_dir = Path(debug_dir) if debug_dir else (SCRIPT_DIR / "runtime")
    target_dir.mkdir(parents=True, exist_ok=True)
    slug = _slugify_label(leg_id)
    dbg_path = target_dir / f"debug_{slug}.txt"
    png_path = target_dir / f"debug_{slug}.png"
    try:
        dom_meta = run_js(
            sb,
            r"""
            return (() => {
              const title = document.title || '';
              const btns = Array.from(document.querySelectorAll('button, a, [role="button"]'))
                .filter(b => b.offsetParent !== null)
                .map(b => `${b.tagName}:${(b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 70)}`)
                .filter(x => x.length > 2)
                .slice(0, 180);
              const iframes = Array.from(document.querySelectorAll('iframe')).map(f => ({
                src: (f.getAttribute('src') || '').slice(0, 140),
                title: f.getAttribute('title') || ''
              }));
              const classes = Array.from(document.querySelectorAll('[class*="flight"], [class*="fare"], [class*="cabin"], [class*="bound"], [class*="upsell"], [class*="more"], [class*="pag"]'))
                .slice(0, 60)
                .map(el => `${el.tagName}.${(el.className || '').toString().slice(0, 80)}`);
              return { title, btns, iframes, classes };
            })();
            """,
        ) or {}
    except Exception:
        dom_meta = {}

    blocks = snap.get("blocks") or []
    lines = [
        f"URL: {snap.get('url', '')}",
        f"TITLE: {dom_meta.get('title', '')}",
        f"BLOCKS_COUNT: {len(blocks)}",
        f"IFRAMES: {json.dumps(dom_meta.get('iframes') or [], ensure_ascii=False)}",
        f"VISIBLE_BUTTONS: {json.dumps(dom_meta.get('btns') or [], ensure_ascii=False)}",
        f"FLIGHT_FARE_CLASSES: {json.dumps(dom_meta.get('classes') or [], ensure_ascii=False)}",
        "",
        "=== EXTRACTED BLOCKS (FIRST 20) ===",
    ]
    for i, b in enumerate(blocks[:20]):
        lines.append(f"[{i}] {(b.get('text') or '').replace(chr(10), ' | ')[:400]}")
    lines.append("")
    lines.append("=== PAGE TEXT (FIRST 60000 CHARS) ===")
    lines.append((snap.get("page_text") or "")[:60000])
    dbg_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    try:
        if hasattr(sb, "save_screenshot"):
            sb.save_screenshot(str(png_path))
    except Exception:
        pass
    return dbg_path


def wait_for_leg_options(
    sb: Any,
    leg_cfg: Dict[str, Any],
    adults: int,
    base_total_hint: Optional[float],
    prev_flight_sig: str = "",
    timeout_sec: int = 45,
    cfg: Optional[Dict[str, Any]] = None,
    ci_mode: bool = False,
    debug_dir: Optional[Path] = None,
) -> Tuple[List[Dict[str, Any]], Optional[float], str, Dict[str, Any]]:
    """
    Hands-free poller that waits for SIA's results page for the current leg:
      - Auto-detects verification/CAPTCHA screens (pauses locally or fails fast in CI).
      - Auto-recovers if SIA redirects back to multiCityHome.form after verification.
      - Prints live progress every ~5s and writes a diagnostic debug_*.txt snapshot
        after 12s if flights still aren't parsed.
      - Applies Non-stop filter automatically once flights appear.
      - Expands all paginated 'Show more flights' pages in the section.
      - Ensures the visible flight list has actually transitioned away from
        `prev_flight_sig` (for Legs 2-4).
    """
    leg_id = leg_cfg["leg_id"]
    leg_index = int(str(leg_id).replace("FLT_", "") or 1)
    start_ts = time.time()
    deadline = start_ts + timeout_sec
    clicked_nonstop = False
    expanded_show_more = False
    saved_early_dbg = False
    retried_search = False
    last_log_ts = 0.0
    last_snap: Dict[str, Any] = {}

    while time.time() < deadline:
        # Pause hands-free locally (or fail fast in CI) if SIA shows a CAPTCHA/access gate
        if is_access_gate_visible(sb):
            wait_if_gate_visible(
                sb,
                f"{leg_id} ({leg_cfg['origin']} -> {leg_cfg['destination']})",
                timeout_sec=300,
                ci_mode=ci_mode,
                debug_dir=debug_dir,
            )
            start_ts = time.time()
            deadline = start_ts + max(45, timeout_sec)
            saved_early_dbg = False
            continue

        snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
        last_snap = snap
        cur_url = str(snap.get("url") or "")
        page_text = snap.get("page_text") or ""

        # If SIA bounced back to multiCityHome after CAPTCHA, automatically re-submit SEARCH once
        if "multiCityHome" in cur_url:
            if not retried_search and (time.time() - start_ts) >= 4.0:
                retried_search = True
                print("  [INFO] SIA returned to Multi-city form after verification — re-submitting SEARCH automatically...")
                reclicked = run_js(
                    sb,
                    """
                    const btn = Array.from(document.querySelectorAll('button'))
                      .find(b => b.offsetParent !== null && /^search$/i.test((b.innerText || '').trim()));
                    if (btn) { btn.scrollIntoView({block:'center'}); btn.click(); return true; }
                    return false;
                    """,
                )
                if not reclicked and cfg is not None:
                    auto_fill_multicity_search(sb, cfg, ci_mode=ci_mode, debug_dir=debug_dir)
                time.sleep(2.0)
            else:
                time.sleep(1.0)
            continue

        # 1. Prefer SIA's live single-page numbered section parser (`1. Singapore to Tokyo`, `2. Tokyo to Sapporo`, ...)
        sec_blocks, found_sec, sec_locked = extract_section_blocks_from_page_text(page_text, leg_index)
        used_mode = "sia-section" if found_sec else "dom-cards"
        if found_sec:
            if sec_locked:
                now = time.time()
                if now - last_log_ts >= 5.0:
                    last_log_ts = now
                    print(f"  [WAIT {int(now - start_ts)}s] Section {leg_index} still locked ('Select first flight to view fares')...")
                time.sleep(1.0)
                continue
            if not expanded_show_more:
                expanded_show_more = True
                if expand_all_flights_in_section(sb, leg_index) > 0:
                    continue
            blocks = sec_blocks
        else:
            blocks = snap.get("blocks") or []
            if not blocks and page_text:
                blocks = fallback_split_page_text_into_blocks(page_text)
                used_mode = "fallback-text"

        opts: List[Dict[str, Any]] = []
        if blocks:
            if not clicked_nonstop:
                clicked_nonstop = True
                if try_click_nonstop_filter(sb):
                    expanded_show_more = False
                    continue

            opts, resolved_base = parse_flight_cards_from_blocks(
                blocks,
                leg_cfg,
                adults=adults,
                base_total_hint=base_total_hint,
            )
            if opts:
                sig = ",".join(f"{o['option_id']}:{o['dep_time']}" for o in opts)
                if prev_flight_sig and sig == prev_flight_sig:
                    if time.time() - last_log_ts >= 5.0:
                        last_log_ts = time.time()
                        print(f"  [WAIT] Still seeing previous leg flights ({sig}); waiting for {leg_id} to load...")
                    time.sleep(1.0)
                    continue
                # Ensure any late-rendered 'Show more flights' buttons are also expanded before final capture
                if found_sec:
                    expand_all_flights_in_section(sb, leg_index)
                # Let Angular finish any trailing card animations/prices, then do one final stable capture
                time.sleep(1.2)
                snap2 = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or snap
                pt2 = snap2.get("page_text") or ""
                sec_blocks2, found_sec2, _ = extract_section_blocks_from_page_text(pt2, leg_index)
                blocks2 = sec_blocks2 if found_sec2 else (snap2.get("blocks") or fallback_split_page_text_into_blocks(pt2))
                diag_notes: List[str] = []
                opts2, resolved_base2 = parse_flight_cards_from_blocks(
                    blocks2,
                    leg_cfg,
                    adults=adults,
                    base_total_hint=base_total_hint,
                    debug_notes=diag_notes,
                )
                print(f"  [DIAG] {leg_id}: raw_blocks={len(blocks2)} ({'sia-section' if found_sec2 else used_mode}) | parsed={len(opts2)} | skipped={len(diag_notes)}")
                for note in diag_notes[:12]:
                    print(f"         · {note}")
                if opts2:
                    sig2 = ",".join(f"{o['option_id']}:{o['dep_time']}" for o in opts2)
                    return opts2, resolved_base2, sig2, snap2
                return opts, resolved_base, sig, snap

        now = time.time()
        elapsed = int(now - start_ts)
        if now - last_log_ts >= 5.0:
            last_log_ts = now
            print(
                f"  [WAIT {elapsed}s] url={cur_url[:80]} | text={len(page_text)}c | "
                f"blocks={len(blocks)} ({used_mode}) | parsed_value_opts=0"
            )
        if not saved_early_dbg and elapsed >= 12:
            saved_early_dbg = True
            dbg = _save_debug_snapshot(sb, leg_id, snap, debug_dir=debug_dir)
            print(f"  [DEBUG] Saved live DOM snapshot to {dbg} (inspecting why fares didn't parse yet)")

        time.sleep(1.2)

    return [], base_total_hint, "", last_snap


def print_summary_table(payload: Dict[str, Any]) -> None:
    print("\n" + "=" * 78)
    print(f"  SIA MULTI-CITY ECONOMY VALUE SUMMARY ({payload['adults']} Adults · {payload['generated_at_sgt']})")
    print(f"  Base Total: S${payload['base_total_sgd']:,.2f} (S${payload['base_per_adult_sgd']:,.2f}/adult)")
    print("=" * 78)
    for leg in payload["legs"]:
        print(f"\n  [{leg['leg_id']}] {leg['date']}  {leg['origin']} -> {leg['destination']}  ({len(leg['options'])} non-stop Value options)")
        for o in leg["options"]:
            mark = "*" if o.get("is_base") else " "
            d_tot = o.get("delta_total_sgd", 0.0)
            d_pax = o.get("delta_per_adult_sgd", 0.0)
            d_str = "Base (±S$0)" if abs(d_tot) < 0.005 else f"{'+' if d_tot > 0 else '-'}S${abs(d_tot):,.2f} ({'+' if d_pax > 0 else '-'}S${abs(d_pax):,.2f}/pax)"
            nxt = "+1d" if o.get("next_day") else "   "
            print(
                f"   {mark} {o['flight_number']:<7} {o['dep_time']} {o['dep_airport']} -> "
                f"{o['arr_time']}{nxt} {o['arr_airport']} ({o.get('duration') or 'n/a':<7}) | {d_str}"
            )
    print("\n" + "=" * 78)


def _ensure_desktop_viewport(sb: Any) -> None:
    """Ensure a desktop viewport width so SIA renders columnar fare drawers (important under Xvfb)."""
    for fn_name, args in (
        ("set_window_size", (1440, 1024)),
        ("set_window_rect", (0, 0, 1440, 1024)),
        ("maximize", ()),
    ):
        fn = getattr(sb, fn_name, None)
        if callable(fn):
            try:
                fn(*args)
                return
            except Exception:
                continue


def build_cdp_kwargs(
    tmp_profile: str,
    browser_exe: Optional[str],
    headless: bool,
    ci_mode: bool,
) -> Dict[str, Any]:
    """Build sb_cdp.Chrome keyword arguments with Linux CI / Ubuntu 24.04 AppArmor compatibility."""
    cdp_kwargs: Dict[str, Any] = {
        "user_data_dir": tmp_profile,
        "headless": headless,
    }
    if browser_exe:
        cdp_kwargs["browser_executable_path"] = browser_exe
    if ci_mode and sys.platform.startswith("linux"):
        # Ubuntu 24.04 AppArmor blocks unprivileged user namespaces for non-system Chrome
        # binaries (e.g. hostedtoolcache setup-chrome) unless sandbox=False (--no-sandbox).
        cdp_kwargs["sandbox"] = False
        cdp_kwargs["browser_args"] = [
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--window-size=1440,1024",
        ]
        cdp_kwargs["tzone"] = "Asia/Singapore"
        if not headless:
            if os.environ.get("DISPLAY"):
                # Reuse outer xvfb-run DISPLAY instead of spawning a nested sbvirtualdisplay
                cdp_kwargs["headed"] = True
            else:
                cdp_kwargs["xvfb"] = True
                cdp_kwargs["xvfb_metrics"] = "1440,1024"
    return cdp_kwargs


def run_live_probe(
    cfg: Dict[str, Any],
    dry_run: bool = False,
    output_path: Optional[Path] = None,
    ci_mode: bool = False,
    no_upload: bool = False,
    debug_dir: Optional[Path] = None,
    leg_timeout_sec: Optional[int] = None,
    dump_legs: bool = False,
) -> Dict[str, Any]:
    from seleniumbase import sb_cdp

    non_interactive = bool(ci_mode or not sys.stdin.isatty())
    out_path = Path(output_path) if output_path else OUTPUT_JSON_PATH
    resolved_debug_dir = (
        Path(debug_dir)
        if debug_dir
        else (Path(tempfile.gettempdir()) / "sia_flight_probe_debug" if ci_mode else (SCRIPT_DIR / "runtime"))
    )
    timeout_sec = int(leg_timeout_sec if leg_timeout_sec is not None else (60 if ci_mode else 45))

    browser = str(cfg.get("browser") or default_browser_name()).lower()
    configured_path = str(cfg.get("browser_executable_path") or "").strip()
    headless = bool(cfg.get("headless", False))
    adults = int(cfg.get("adults", 5))
    legs_cfg = cfg["legs"]

    browser_exe, browser_label = resolve_cdp_browser_executable(browser, configured_path)

    # In CI use system temp dir so the repo working tree stays clean; locally keep everything inside .\runtime\tmp\
    if ci_mode:
        tmp_profile = tempfile.mkdtemp(prefix="sia_flight_probe_profile_")
    else:
        runtime_tmp = SCRIPT_DIR / "runtime" / "tmp"
        runtime_tmp.mkdir(parents=True, exist_ok=True)
        tmp_profile = tempfile.mkdtemp(prefix="sia_flight_probe_profile_", dir=str(runtime_tmp))

    print(f"[INFO] Launching isolated {browser_label} session via Chrome DevTools Protocol (sb_cdp)...")
    print(f"[INFO] Mode: {'GitHub Actions / CI (non-interactive)' if ci_mode else 'Interactive local'} | Headless: {headless}")
    print(f"[INFO] Browser binary: {browser_exe}")
    print(f"[INFO] Isolated temp profile: {tmp_profile}")

    legs_results: List[Tuple[Dict[str, Any], List[Dict[str, Any]]]] = []
    base_total_sgd: Optional[float] = None
    sb: Any = None

    try:
        cdp_kwargs = build_cdp_kwargs(
            tmp_profile=tmp_profile,
            browser_exe=browser_exe,
            headless=headless,
            ci_mode=ci_mode,
        )
        if ci_mode:
            print(f"[INFO] CDP options: sandbox={cdp_kwargs.get('sandbox', True)} | headed={cdp_kwargs.get('headed')} | xvfb={cdp_kwargs.get('xvfb')} | DISPLAY={os.environ.get('DISPLAY', '')}")

        sb = sb_cdp.Chrome("about:blank", **cdp_kwargs)
        _ensure_desktop_viewport(sb)

        print(f"[STEP 1] Opening Singapore Airlines booking page: {SIA_BOOKING_URL}")
        sb.goto(SIA_BOOKING_URL)
        time.sleep(3.5)
        wait_if_gate_visible(sb, "Landing Page", ci_mode=ci_mode, debug_dir=resolved_debug_dir)

        auto_ok = auto_fill_multicity_search(sb, cfg, ci_mode=ci_mode, debug_dir=resolved_debug_dir)
        if not auto_ok:
            if non_interactive:
                snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
                dbg_path = _save_debug_snapshot(sb, "multicity_form", snap, debug_dir=resolved_debug_dir)
                raise RuntimeError(
                    f"Could not auto-fill SIA Multi-City search form in CI/non-interactive mode. "
                    f"Diagnostic snapshot saved to: {dbg_path}"
                )
            print("\n" + "-" * 78)
            print("AUTO-FILL FALLBACK — Enter these Multi-City parameters in the browser and click SEARCH:")
            for i, lg in enumerate(legs_cfg, start=1):
                print(f"  Flight {i}: {lg['origin']} -> {lg['destination']}  on  {lg['date']}  (Preferred base: {lg['preferred_flight']})")
            print(f"  Passengers: {adults} Adults   |   Cabin: Economy (Economy Value only)")
            print("-" * 78)
            print("Waiting automatically for Leg 1 results to appear (no need to press ENTER)...")

        prev_sig = ""
        for idx, leg_cfg in enumerate(legs_cfg, start=1):
            leg_id = leg_cfg["leg_id"]
            print(f"\n[LEG {idx}/4 · {leg_id}] Waiting for non-stop Economy Value flights ({leg_cfg['origin']} -> {leg_cfg['destination']} on {leg_cfg['date']})...")

            opts, base_total_sgd, cur_sig, last_snap = wait_for_leg_options(
                sb,
                leg_cfg,
                adults=adults,
                base_total_hint=base_total_sgd,
                prev_flight_sig=prev_sig,
                timeout_sec=timeout_sec,
                cfg=cfg,
                ci_mode=ci_mode,
                debug_dir=resolved_debug_dir,
            )

            if dump_legs:
                try:
                    dbg_path = _save_debug_snapshot(sb, leg_id, last_snap, debug_dir=resolved_debug_dir)
                    print(f"  [DUMP] Saved {leg_id} snapshot to: {dbg_path}")
                except Exception:
                    pass

            # Graceful fallback only if auto-detection timed out (e.g. SIA changed results DOM)
            if not opts:
                try:
                    dbg_path = _save_debug_snapshot(sb, leg_id, last_snap, debug_dir=resolved_debug_dir)
                    print(f"  [DEBUG] Saved page snapshot to: {dbg_path}")
                except Exception:
                    pass
                if not non_interactive:
                    for attempt in range(1, 3):
                        print(f"  [Fallback {attempt}/2] Economy Value fares were not detected automatically yet.")
                        print("  If Economy Value fares are inside a collapsed drawer in the browser, click a flight to expand them,")
                        ans = input("  then press ENTER to re-scan (or type 'skip' to stop): ").strip().lower()
                        if ans == "skip":
                            break
                        snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
                        pt = snap.get("page_text") or ""
                        sec_b, found_s, _ = extract_section_blocks_from_page_text(pt, idx)
                        blocks = sec_b if found_s else (snap.get("blocks") or fallback_split_page_text_into_blocks(pt))
                        opts, base_total_sgd = parse_flight_cards_from_blocks(
                            blocks,
                            leg_cfg,
                            adults=adults,
                            base_total_hint=base_total_sgd,
                        )
                        if opts:
                            cur_sig = ",".join(f"{o['option_id']}:{o['dep_time']}" for o in opts)
                            break

            if not opts:
                raise RuntimeError(f"No non-stop Economy Value options captured for {leg_id}.")

            prev_sig = cur_sig
            print(f"  [OK] Captured {len(opts)} non-stop Economy Value option(s) for {leg_id}:")
            for o in opts:
                d_tot = o.get("delta_total_sgd", 0.0)
                tag = "BASE" if o.get("is_base") else f"{'+' if d_tot >= 0 else '-'}S${abs(d_tot):,.2f}"
                print(f"       - {o['flight_number']} ({o['dep_time']} {o['dep_airport']} -> {o['arr_time']} {o['arr_airport']}) [{tag}]")

            legs_results.append((leg_cfg, opts))

            if idx < len(legs_cfg):
                pref_flt = leg_cfg.get("preferred_flight") or opts[0]["flight_number"]
                print(f"  Advancing automatically to Leg {idx + 1}: selecting Economy Value on {pref_flt}...")
                advanced = try_auto_select_economy_value(sb, pref_flt, leg_index=idx)
                if not advanced:
                    if non_interactive:
                        snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
                        dbg_path = _save_debug_snapshot(sb, f"advance_{leg_id}", snap, debug_dir=resolved_debug_dir)
                        raise RuntimeError(
                            f"Could not auto-click Economy Value SELECT for {pref_flt} on {leg_id} in CI mode. "
                            f"Diagnostic snapshot saved to: {dbg_path}"
                        )
                    print(f"  [ACTION NEEDED] Could not auto-click {pref_flt} Economy Value.")
                    print(f"  Please click Economy Value on {pref_flt} in the browser — Leg {idx + 1} will be detected automatically.")

        # Confirm final 5-adult Economy Value base total (only if SIA hid the total fare)
        if base_total_sgd is None or base_total_sgd < 1500.0:
            if non_interactive:
                snap = run_js(sb, JS_EXTRACT_FLIGHT_BLOCKS) or {}
                dbg_path = _save_debug_snapshot(sb, "base_total_missing", snap, debug_dir=resolved_debug_dir)
                raise RuntimeError(
                    f"Could not parse valid {adults}-adult Economy Value base total in SGD (got {base_total_sgd}). "
                    f"Diagnostic snapshot saved to: {dbg_path}"
                )
            raw_in = input(f"\nEnter the displayed {adults}-adult Economy Value base total in SGD (e.g. 6997.50): ").strip()
            base_total_sgd = round2(float(raw_in.replace(",", "").replace("S$", "").replace("SGD", "")))

    finally:
        if sb is not None:
            try:
                sb.quit()
            except Exception:
                pass
        shutil.rmtree(tmp_profile, ignore_errors=True)

    payload = build_flight_windows_payload(cfg, legs_results, base_total_sgd=base_total_sgd, source_mode="live_probe")
    validate_flight_windows_payload(payload)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print_summary_table(payload)
    print(f"[OK] Saved flight snapshot: {out_path}")

    if dry_run or ci_mode or no_upload:
        reason = "CI mode (workflow commits & pushes directly)" if ci_mode else ("--no-upload" if no_upload else "DRY-RUN")
        print(f"[INFO] Skipped GitHub REST API upload ({reason}).")
    else:
        upload_to_github(payload, cfg)
    return payload


def run_self_test() -> None:
    """Offline self-test verifying Economy Value filtering, non-stop filtering, delta math, and schema validation."""
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    mock_leg_blocks = [
        # Leg 1: SIN -> TYO (3 non-stop + 1 connecting to reject; includes Lite/Value/Standard/Flexi to filter strictly to Value)
        [
            {
                "text": "SQ 632 08:05 SIN -> 15:55 HND 6h 50m Non-stop A350-900 Economy Lite SGD 6,500.00 Economy Value SGD 7,122.50 Economy Standard SGD 7,800.00 Economy Flexi SGD 9,100.00"
            },
            {
                "text": "SQ 634 13:55 SIN -> 21:55 HND 7h 00m Non-stop A350-900 Economy Lite SGD 6,400.00 Economy Value SGD 6,997.50 Economy Standard SGD 7,600.00"
            },
            {
                "text": "SQ 638 23:55 SIN -> 08:00 +1 NRT 7h 05m Non-stop Boeing 787-10 Economy Value SGD 6,847.50 Economy Flexi SGD 8,900.00"
            },
            {
                "text": "SQ 618 09:00 SIN -> 19:30 HND 1 stop via KIX Economy Value SGD 6,100.00"
            },
        ],
        # Leg 2: TYO -> CTS (relative deltas!)
        [
            {"text": "NH 51 07:00 HND -> 08:35 CTS 1h 35m Non-stop Boeing 787-9 Economy Value +SGD 75.00"},
            {"text": "NH 53 08:00 HND -> 09:30 CTS 1h 30m Non-stop Boeing 777-200 Economy Value Included"},
            {"text": "NH 55 09:00 HND -> 10:35 CTS 1h 35m Non-stop Boeing 777-200 Economy Value +SGD 125.00"},
        ],
        # Leg 3: CTS -> TYO
        [
            {"text": "NH 54 09:30 CTS -> 11:10 HND 1h 40m Non-stop Boeing 787-9 Economy Value Included"},
            {"text": "NH 58 11:30 CTS -> 13:10 HND 1h 40m Non-stop Boeing 777-200 Economy Value -SGD 50.00"},
        ],
        # Leg 4: TYO -> SIN
        [
            {"text": "SQ 631 08:50 HND -> 15:25 SIN 7h 35m Non-stop A350-900 Economy Value -SGD 100.00"},
            {"text": "SQ 633 16:40 HND -> 23:20 SIN 7h 40m Non-stop A350-900 Economy Value Included"},
            {"text": "SQ 635 22:55 HND -> 05:15 +1 SIN 7h 20m Non-stop A350-900 Economy Value +SGD 200.00"},
        ],
    ]

    legs_results = []
    base_tot = None
    for leg_cfg, blocks in zip(cfg["legs"], mock_leg_blocks):
        opts, base_tot = parse_flight_cards_from_blocks(blocks, leg_cfg, adults=5, base_total_hint=base_tot)
        legs_results.append((leg_cfg, opts))

    payload = build_flight_windows_payload(cfg, legs_results, base_total_sgd=base_tot or 0.0, source_mode="live_probe")
    validate_flight_windows_payload(payload)

    # Verify exact assertions
    assert payload["base_total_sgd"] == 6997.50, payload["base_total_sgd"]
    assert payload["base_per_adult_sgd"] == 1399.50, payload["base_per_adult_sgd"]
    l1_ids = [o["option_id"] for o in payload["legs"][0]["options"]]
    assert l1_ids == ["SQ632", "SQ634", "SQ638"], f"Expected 3 non-stop Leg 1 flights (1-stop rejected), got {l1_ids}"
    sq632 = next(o for o in payload["legs"][0]["options"] if o["option_id"] == "SQ632")
    sq638 = next(o for o in payload["legs"][0]["options"] if o["option_id"] == "SQ638")
    assert sq632["delta_total_sgd"] == 125.00 and sq632["delta_per_adult_sgd"] == 25.00, sq632
    assert sq638["delta_total_sgd"] == -150.00 and sq638["arr_airport"] == "NRT" and sq638["next_day"] is True, sq638

    print_summary_table(payload)
    print("ALL probe_sia_flights.py SELF-TESTS PASSED!")


def main() -> int:
    parser = argparse.ArgumentParser(description="SIA Multi-City Economy Value Flight Probe (Chrome DevTools Protocol via sb_cdp)")
    parser.add_argument("--out", help="Output JSON path (default: flight_windows_2027.json beside script)")
    parser.add_argument("--ci", action="store_true", help="Non-interactive GitHub Actions/CI mode (no prompts, fail-fast on gates, skip REST upload)")
    parser.add_argument("--no-upload", action="store_true", help="Write output JSON locally without uploading via GitHub REST API")
    parser.add_argument("--debug-dir", help="Directory for diagnostic DOM snapshots and screenshots")
    parser.add_argument("--dump-legs", action="store_true", help="Save DOM debug snapshots & screenshots for all 4 legs")
    parser.add_argument("--timeout", type=int, help="Per-leg wait timeout in seconds (default: 60 in CI, 45 locally)")
    parser.add_argument("--browser", choices=["edge", "chrome"], help="Chromium browser engine for CDP (default: chrome on Linux/macOS, edge on Windows)")
    parser.add_argument("--browser-path", help="Optional explicit path to a Chromium browser executable (chrome / msedge)")
    parser.add_argument("--headless", action="store_true", help="Run headless (on Linux CI prefer xvfb-run with headed Chrome instead)")
    parser.add_argument("--dry-run", action="store_true", help="Save flight_windows_2027.json locally without uploading to GitHub")
    parser.add_argument("--setup-token", action="store_true", help="Configure/update your local GitHub Fine-Grained PAT")
    parser.add_argument("--self-test", action="store_true", help="Run offline parser & schema self-test")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return 0

    ci_mode = bool(args.ci or is_ci_environment())
    cfg = load_config()
    if args.browser:
        cfg["browser"] = args.browser
    if args.browser_path:
        cfg["browser_executable_path"] = args.browser_path
    if args.headless:
        cfg["headless"] = True

    if args.setup_token:
        interactive_setup_token(cfg, force=True)
        return 0

    if not args.dry_run and not ci_mode and not args.no_upload:
        cfg = interactive_setup_token(cfg, force=False)

    run_live_probe(
        cfg,
        dry_run=args.dry_run,
        output_path=Path(args.out) if args.out else OUTPUT_JSON_PATH,
        ci_mode=ci_mode,
        no_upload=args.no_upload,
        debug_dir=Path(args.debug_dir) if args.debug_dir else None,
        leg_timeout_sec=args.timeout,
        dump_legs=args.dump_legs,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
