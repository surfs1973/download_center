#!/usr/bin/env python3
"""
Hokkaido + Tokyo 2027 - CDP Hotel Lead-Time & Prepayment Cost Analysis Scraper
==============================================================================
Probes the 5 currently LIVE Oct 2027 hotels across their entire open booking
horizon (Dec 2026 -> Oct 2027) on exact matching check-in day-of-week and
length-of-stay using Chrome DevTools Protocol (`seleniumbase.sb_cdp.Chrome`),
mirroring the isolated CDP architecture of `probe_sia_flights.py`.

Hotels covered (all 5 currently live Oct 2027 stops):
  - Stop 1 (1A): Haneda Excel Hotel Tokyu (1N, Fri->Sat, Official Tokyu Tripla)
  - Stop 2 (2A_BF): La Vista Furano Hills (2N BF, Sat->Mon, Official Dormy)
  - Stop 5 (5A): TOKYU STAY Hakodate-Asaichi (3N, Fri->Mon, Official Tokyu Stay)
  - Stop 6 (6A): THE GATE HOTEL Sapporo (3N, Mon->Thu, Official DirectIn S4)
  - Stop 7 (7A): Hotel Gracery Ginza (3N, Thu->Sun, Official DirectIn S4)

Outputs:
  - `hotel_leadtime_study_2027.json` (checkpointed per hotel, resumable)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
import random
import re
import shutil
import statistics
import sys
import tempfile
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

import probe_booking_windows as pbw

JST = dt.timezone(dt.timedelta(hours=9))
SGT = dt.timezone(dt.timedelta(hours=8))
TODAY_JST = dt.datetime.now(JST).date()

DEFAULT_OUT_PATH = SCRIPT_DIR / "hotel_leadtime_study_2027.json"
DEFAULT_FX_JPY_PER_SGD = 124.25

# Japan 2026-2027 peak/event bands for seasonality control
SEASON_BANDS: List[Dict[str, Any]] = [
    {
        "id": "new_year",
        "label": "New Year Peak",
        "start": "2026-12-26",
        "end": "2027-01-04",
        "stops": [1, 2, 5, 6, 7],
        "severity": "peak",
    },
    {
        "id": "sapporo_snow_lny",
        "label": "Sapporo Snow Festival & LNY",
        "start": "2027-02-01",
        "end": "2027-02-14",
        "stops": [1, 2, 5, 6, 7],
        "severity": "peak",
    },
    {
        "id": "sakura_tokyo",
        "label": "Tokyo Cherry Blossom",
        "start": "2027-03-22",
        "end": "2027-04-12",
        "stops": [1, 7],
        "severity": "high",
    },
    {
        "id": "golden_week",
        "label": "Golden Week",
        "start": "2027-04-28",
        "end": "2027-05-06",
        "stops": [1, 2, 5, 6, 7],
        "severity": "peak",
    },
    {
        "id": "furano_lavender",
        "label": "Furano Lavender & Summer Peak",
        "start": "2027-07-01",
        "end": "2027-08-15",
        "stops": [2, 5, 6],
        "severity": "peak",
    },
    {
        "id": "obon",
        "label": "Obon Holiday",
        "start": "2027-08-11",
        "end": "2027-08-18",
        "stops": [1, 2, 5, 6, 7],
        "severity": "peak",
    },
    {
        "id": "silver_week",
        "label": "Silver Week",
        "start": "2027-09-17",
        "end": "2027-09-24",
        "stops": [1, 2, 5, 6, 7],
        "severity": "peak",
    },
    {
        "id": "sports_day",
        "label": "Sports Day 3-Day Weekend",
        "start": "2027-10-08",
        "end": "2027-10-12",
        "stops": [1, 2, 5, 6, 7],
        "severity": "high",
    },
]

LEAD_BUCKETS: List[Tuple[str, int, int]] = [
    ("0-14d", 0, 14),
    ("15-30d", 15, 30),
    ("31-60d", 31, 60),
    ("61-90d", 61, 90),
    ("91-180d", 91, 180),
    ("181-270d", 181, 270),
    ("271-330d", 271, 330),
    ("331-365d", 331, 365),
]

LIVE_STUDY_HOTELS: List[Dict[str, Any]] = [
    {
        "code": "1A",
        "stop_id": 1,
        "hotel": "Haneda Excel Hotel Tokyu",
        "city": "Tokyo (Haneda T2)",
        "live_checkin": "2027-10-15",
        "live_checkout": "2027-10-16",
        "nights": 1,
        "dow_label": "Fri -> Sat",
        "meal": "RO",
        "engine": "tripla",
        "wait_sec": 4.2,
        "tokyo_tax_pct": 0.03,
        "onsite_tax_jpy": {"2p": 766, "3p": 816},
        "target_rooms": {
            "2p": "Standard Twin Room (23 m2)",
            "3p": "Triple Room (29 m2)",
        },
        "price_history_key": "1A",
        "url_template": (
            "https://book.tokyuhotels.co.jp/booking/result"
            "?code=0b6a556ae1463cddac3da4f466983148"
            "&checkin={ci_slash_enc}&checkout={co_slash_enc}"
            "&adults={pax}&room_count=1&locale=en&currency=JPY"
        ),
    },
    {
        "code": "2A_BF",
        "stop_id": 2,
        "hotel": "La Vista Furano Hills (Breakfast)",
        "city": "Furano / Biei",
        "live_checkin": "2027-10-16",
        "live_checkout": "2027-10-18",
        "nights": 2,
        "dow_label": "Sat -> Mon",
        "meal": "BF",
        "engine": "dormy",
        "wait_sec": 4.8,
        "tokyo_tax_pct": 0.0,
        "onsite_tax_jpy": {"2p": 1200, "3p": 1800},
        "target_rooms": {
            "2p": "Hollywood Twin (18 m2, BF)",
            "3p": "Deluxe Twin (36 m2, BF)",
        },
        "price_history_key": "2A_BF",
        "url_template": (
            "https://dormy-hotels.com/reserve/search-plan-room"
            "?checkin={ci_slash_enc}&number_of_nights={nights}&search_by_tag=plan"
            "&keyword=%E5%A4%A9%E7%84%B6%E6%B8%A9%E6%B3%89%20%E7%B4%AB%E9%9B%B2%E3%81%AE%E6%B9%AF%20%E3%83%A9%E3%83%93%E3%82%B9%E3%82%BF%E5%AF%8C%E8%89%AF%E9%87%8E%E3%83%92%E3%83%AB%E3%82%BA"
            "&number_of_rooms=1&tags=&brands=&order_by=&stock_check=false"
            "&hotelId=246&planId=1195&number_of_adults[]={pax}"
            "&number_of_children_need_futons[]=0&number_of_children_no_need_futons[]=0"
        ),
    },
    {
        "code": "5A",
        "stop_id": 5,
        "hotel": "TOKYU STAY Hakodate-Asaichi Akari no Yu",
        "city": "Hakodate",
        "live_checkin": "2027-10-22",
        "live_checkout": "2027-10-25",
        "nights": 3,
        "dow_label": "Fri -> Mon",
        "meal": "RO",
        "engine": "tokyustay",
        "wait_sec": 4.0,
        "tokyo_tax_pct": 0.0,
        "onsite_tax_jpy": {"2p": 1800, "3p": 2700},
        "target_rooms": {
            "2p": "Standard Twin (19 m2, RO)",
            "3p": "Corner Twin (33 m2, RO)",
        },
        "price_history_key": "5A",
        "url_template": (
            "https://reservation.tokyustay.co.jp/en"
            "?areaId=241&hotelCode=96eddbf21f9513b9cd91ca04a60da74e"
            "&numberRoomGuest=0%255Bindex%255D%3D1%260%255BnumberOfAdult%255D%3D{pax}%260%255BnumberOfChildren%255D%3D0"
            "&checkIn={ci_dash}&checkOut={co_dash}"
        ),
    },
    {
        "code": "6A",
        "stop_id": 6,
        "hotel": "THE GATE HOTEL Sapporo by HULIC",
        "city": "Sapporo",
        "live_checkin": "2027-10-25",
        "live_checkout": "2027-10-28",
        "nights": 3,
        "dow_label": "Mon -> Thu",
        "meal": "RO",
        "engine": "directin_s4",
        "wait_sec": 4.2,
        "tokyo_tax_pct": 0.0,
        "onsite_tax_jpy": {"2p": 1800, "3p": 2700},
        "target_rooms": {
            "2p": "Essential Double / Classy Twin (RO)",
            "3p": "Scenic Hollywood Triple (31 m2, RO)",
        },
        "price_history_key": "6A",
        "url_template": (
            "https://go-gate-hotel.reservation.jp/en/hotels/gate-sapporo/rooms"
            "?checkin_date={ci_ymd}&checkout_date={co_ymd}&adults={pax}&children=0&rooms=1&currency=JPY"
        ),
    },
    {
        "code": "7A",
        "stop_id": 7,
        "hotel": "Hotel Gracery Ginza",
        "city": "Tokyo (Ginza)",
        "live_checkin": "2027-10-28",
        "live_checkout": "2027-10-31",
        "nights": 3,
        "dow_label": "Thu -> Sun",
        "meal": "RO",
        "engine": "directin_s4",
        "wait_sec": 4.2,
        "tokyo_tax_pct": 0.03,
        "onsite_tax_jpy": {"2p": 3526, "3p": 4156},
        "target_rooms": {
            "2p": "Standard Twin (23 m2, RO)",
            "3p": "Standard Triple (23 m2, RO)",
        },
        "price_history_key": "7A_twin_ro",
        "url_template": (
            "https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms"
            "?checkin_date={ci_ymd}&checkout_date={co_ymd}&adults={pax}&rooms=1"
        ),
    },
    {
        "code": "7C",
        "stop_id": 7,
        "hotel": "Sotetsu Fresa Inn Ginza-Sanchome",
        "city": "Tokyo (Ginza)",
        "live_checkin": "2027-10-28",
        "live_checkout": "2027-10-31",
        "nights": 3,
        "dow_label": "Thu -> Sun",
        "meal": "RO",
        "engine": "tripla",
        "wait_sec": 4.5,
        "tokyo_tax_pct": 0.03,
        "onsite_tax_jpy": {"2p": 3255, "3p": 6013},
        "target_rooms": {
            "2p": "Superior Twin (18.6 m2, RO)",
            "3p": "Connecting Room (RO)",
        },
        "price_history_key": "7C_twin_ro",
        "url_template": (
            "https://booking.sotetsu-hotels.com/booking/result"
            "?code=aee7177899af9f6a74435a25e749215a"
            "&checkin={ci_slash_enc}&checkout={co_slash_enc}"
            "&type=rooms&is_day_use=false&order=price_low_to_high"
            "&is_including_occupied=false"
            "&rooms=%5B%7B%22adults%22%3A{pax}%7D%5D"
            "&locale=en&currency=JPY&mcp_currency=JPY"
        ),
    },
]


def classify_season(stop_id: int, ci_date: dt.date, nights: int, live_ci: dt.date) -> Tuple[str, bool, str]:
    """Returns (season_regime, is_peak_or_high, holiday_label)."""
    if ci_date == live_ci:
        return "live_target", False, "Live Oct 2027 Trip Date"
    stay_days = [ci_date + dt.timedelta(days=k) for k in range(nights)]
    matched_labels: List[str] = []
    worst_sev = ""
    for band in SEASON_BANDS:
        if stop_id not in band["stops"]:
            continue
        b_start = dt.date.fromisoformat(band["start"])
        b_end = dt.date.fromisoformat(band["end"])
        if any(b_start <= d <= b_end for d in stay_days):
            matched_labels.append(band["label"])
            if band["severity"] == "peak":
                worst_sev = "peak"
            elif worst_sev != "peak":
                worst_sev = "high"
    if worst_sev == "peak":
        return "peak_event", True, " + ".join(matched_labels)
    if worst_sev == "high":
        return "high_season", True, " + ".join(matched_labels)
    return "shoulder", False, "Regular / Shoulder"


def generate_weekly_dates(live_ci: dt.date, today_jst: dt.date, smoke: bool = False) -> List[dt.date]:
    """
    Generate exact DOW-matched check-in dates across the full open horizon:
      - Weekly for the critical 0-95d near-term window (where yield pricing moves fastest)
      - Bi-weekly across 96-250d (plus any peak holiday weeks)
      - Weekly across Sep, Oct, and Nov 2027 around and beyond the live trip date
    Yields ~36-40 high-signal dates per hotel spanning 3d to ~340d lead time.
    """
    target_dow = live_ci.weekday()
    start = today_jst + dt.timedelta(days=3)
    while start.weekday() != target_dow:
        start += dt.timedelta(days=1)

    all_weeks: List[dt.date] = []
    cur = start
    end_limit = max(live_ci, dt.date(2027, 11, 28))
    while cur <= end_limit:
        all_weeks.append(cur)
        cur += dt.timedelta(days=7)

    if live_ci not in all_weeks:
        all_weeks.append(live_ci)
        all_weeks.sort()

    if smoke:
        picks = [all_weeks[min(2, len(all_weeks) - 1)], all_weeks[len(all_weeks) // 2], live_ci]
        return sorted(set(picks))

    dates: List[dt.date] = []
    for idx, d in enumerate(all_weeks):
        ld = (d - today_jst).days
        if ld <= 95 or d >= dt.date(2027, 9, 2) or d == live_ci:
            dates.append(d)
        elif idx % 2 == 0:
            dates.append(d)
        else:
            # Always keep Golden Week / Obon / Silver Week anchors even on odd weeks
            if dt.date(2027, 4, 28) <= d <= dt.date(2027, 5, 6) or dt.date(2027, 8, 11) <= d <= dt.date(2027, 8, 17):
                dates.append(d)
    return sorted(set(dates))


def detect_plan_and_policy_signals(engine: str, txt: str) -> Dict[str, Any]:
    """Extracts Early-Bird, payment method, and cancellation signals from rendered page text."""
    low = (txt or "").lower()
    eb_matches = sorted(
        set(
            re.findall(
                r"(?:early\s*bird\s*\d+|advance\s*\d+|\b(?:14|21|28|30|45|60|90|120)\s*(?:days?|d)\s*(?:early|advance|prior|eb)|早割\s*\d+)",
                low,
            )
        )
    )
    has_prepay = bool(
        re.search(
            r"(online\s+credit\s+card|credit\s+card\s+only|advance\s+credit|prepay|prepaid|事前(?:カード)?決済|オンライン決済)",
            low,
        )
    )
    has_pay_at_hotel = bool(
        re.search(
            r"(pay\s+at\s+(?:the\s+)?hotel|on-?site\s+payment|local\s+payment|現地決済|pay\s+at\s+property|cash\s+or\s+credit\s+card\s+at)",
            low,
        )
    )
    has_non_refundable = bool(
        re.search(r"(non-?refundable|no\s+refund|返金不可|100%\s+cancellation\s+fee\s+from\s+booking)", low)
    )
    has_free_cancel = bool(
        re.search(r"(free\s+cancellation|no\s+cancellation\s+fee|キャンセル無料|free\s+until)", low)
    )
    has_member_rate = bool(
        re.search(r"(membership\s+(?:rate|price)|member\s+(?:rate|price|only)|会員料金|会員限定)", low)
    )

    tags: List[str] = []
    if eb_matches:
        tags.append("EB: " + ", ".join(eb_matches[:3]))
    if has_member_rate:
        tags.append("Member Rate")
    if has_prepay and has_pay_at_hotel:
        tags.append("Prepay & Pay-at-Hotel")
    elif has_prepay:
        tags.append("Online Prepay")
    elif has_pay_at_hotel:
        tags.append("Pay at Hotel")
    if has_non_refundable:
        tags.append("Non-Refundable Plan Seen")
    elif has_free_cancel:
        tags.append("Free Cancel Seen")

    return {
        "early_bird_tags": eb_matches[:5],
        "has_prepay": has_prepay,
        "has_pay_at_hotel": has_pay_at_hotel,
        "has_non_refundable": has_non_refundable,
        "has_free_cancel": has_free_cancel,
        "has_member_rate": has_member_rate,
        "summary": " · ".join(tags) if tags else "Standard Official Plan",
    }


def extract_extra_rooms(hotel_code: str, engine: str, txt: str, ci_date: dt.date, nights: int, pax: int) -> Dict[str, Optional[int]]:
    """Extracts secondary rooms of high analytical interest (especially 6A and 7A)."""
    extra: Dict[str, Optional[int]] = {}
    if not txt:
        return extra
    opts = pbw.extract_all_room_options(engine, hotel_code, txt, ci_date, nights, pax, meal="RO")

    if hotel_code == "6A" and pax == 2:
        want = {
            "essential_twin": ["essential hollywood twin", "essential twin"],
            "essential_double": ["essential double"],
            "scenic_double": ["scenic double"],
            "classy_twin": ["classy twin"],
            "luxe_twin": ["luxe twin"],
        }
        for key, kws in want.items():
            found = None
            for o in opts:
                nl = o["name"].lower()
                if "universal" in nl:
                    continue
                if any(k in nl for k in kws):
                    found = o["total_jpy"]
                    break
            extra[key] = found
    elif hotel_code == "7A":
        opts_bf = pbw.extract_all_room_options(engine, hotel_code, txt, ci_date, nights, pax, meal="BF")
        if pax == 2:
            for o in opts:
                if "concept flooring double" in o["name"].lower() or ("double" in o["name"].lower() and "comfort" not in o["name"].lower() and "executive" not in o["name"].lower()):
                    extra["double_ro"] = o["total_jpy"]
                    break
            bf_p, _ = pbw.extract_matched_room_total(engine, hotel_code, txt, ci_date, nights, pax, meal="BF")
            extra["standard_twin_bf"] = bf_p
        else:
            bf_p, _ = pbw.extract_matched_room_total(engine, hotel_code, txt, ci_date, nights, pax, meal="BF")
            extra["standard_triple_bf"] = bf_p
            if opts_bf and "standard_triple_bf" not in extra:
                extra["standard_triple_bf"] = opts_bf[0]["total_jpy"]
    elif hotel_code == "1A" and pax == 2:
        for o in opts:
            nl = o["name"].lower()
            if "standard double (23" in nl:
                extra["standard_double_23"] = o["total_jpy"]
            elif "excel twin" in nl:
                extra["excel_twin_28"] = o["total_jpy"]
    elif hotel_code == "7C":
        low_txt = (txt or "").lower()
        extra["has_member_20pct_off"] = 1 if ("20% off" in low_txt or "members-only 20%" in low_txt) else 0
        if pax == 2:
            for o in opts:
                nl = o["name"].lower()
                if "comfort double" in nl and "comfort_double" not in extra:
                    extra["comfort_double"] = o["total_jpy"]
                elif "double room" in nl and "comfort" not in nl and "corner" not in nl and "standard_double" not in extra:
                    extra["standard_double"] = o["total_jpy"]
    return extra


def parse_dormy_calendar_all_dates(txt: str, ref_ci: dt.date, nights: int, pax: int, meal: str) -> Dict[str, Dict[str, Any]]:
    """
    Dormy Hotels renders a multi-day rate grid per room card on one page.
    Extracts every visible date cell for Hollywood Twin (2p) / Deluxe Twin (3p)
    so we can compute exact stay totals for all matching dates visible on the page.
    """
    if not txt:
        return {}
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    target_kw = "deluxe twin" if pax >= 3 else "hollywood twin"
    alt_kw = "デラックスツイン" if pax >= 3 else "ハリウッドツイン"
    start_idx = None
    for i, ln in enumerate(lines):
        low = ln.lower()
        if target_kw in low or alt_kw in ln:
            start_idx = i
            break
    if start_idx is None:
        return {}
    block = lines[start_idx:min(len(lines), start_idx + 95)]

    # Scan for date tokens like "12/19", "1/2", "10/16", "December 19", "10月16日"
    per_day_price: Dict[dt.date, int] = {}
    months_en = {
        "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
        "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
        "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    }
    for bi, bl in enumerate(block):
        m_num = re.search(r"(?<!\d)(\d{1,2})\s*[/月]\s*(\d{1,2})(?:日)?(?!\d)", bl)
        m_en = re.search(r"\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})\b", bl, re.I)
        month_i, day_i = None, None
        if m_num:
            month_i, day_i = int(m_num.group(1)), int(m_num.group(2))
        elif m_en:
            month_i, day_i = months_en[m_en.group(1).lower()], int(m_en.group(2))
        if not month_i or not day_i or not (1 <= month_i <= 12 and 1 <= day_i <= 31):
            continue
        # Resolve year closest to ref_ci
        best_d = None
        for y in (ref_ci.year - 1, ref_ci.year, ref_ci.year + 1):
            try:
                cand = dt.date(y, month_i, day_i)
                if abs((cand - ref_ci).days) <= 45:
                    best_d = cand
                    break
            except ValueError:
                pass
        if not best_d:
            continue
        # Look for price in same or next 2 lines
        for off in range(0, 3):
            if bi + off < len(block):
                v = pbw._parse_int_yen(block[bi + off])
                if v and 7000 <= v <= 150000:
                    per_day_price[best_d] = v
                    break

    results: Dict[str, Dict[str, Any]] = {}
    room_lbl = f"Deluxe Twin 36 m2 ({meal})" if pax >= 3 else f"Hollywood Twin 18 m2 ({meal})"
    for d in sorted(per_day_price.keys()):
        if all((d + dt.timedelta(days=k)) in per_day_price for k in range(nights)):
            tot = sum(per_day_price[d + dt.timedelta(days=k)] for k in range(nights)) * pax
            results[d.isoformat()] = {
                "total_jpy": tot,
                "room_label": f"{room_lbl} · {nights}N Official total",
            }
    return results


# =========================================================================
# CHROME DEVTOOLS PROTOCOL SESSION WRAPPER (sb_cdp.Chrome + Selenium Fallback)
# =========================================================================

def resolve_chrome_binary() -> str:
    for p in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return shutil.which("google-chrome") or shutil.which("chromium") or ""


class BrowserSession:
    """Unified CDP (`sb_cdp.Chrome`) or Selenium session for one hotel domain worker."""

    def __init__(self, driver_mode: str = "cdp", headless: bool = True, worker_tag: str = "worker"):
        self.driver_mode = driver_mode
        self.headless = headless
        self.worker_tag = worker_tag
        self.tmp_profile = tempfile.mkdtemp(prefix=f"hotel_cdp_{worker_tag}_")
        self.sb: Any = None
        self.selenium_driver: Any = None

    def start(self) -> None:
        if self.driver_mode == "cdp":
            from seleniumbase import sb_cdp

            chrome_bin = resolve_chrome_binary()
            desktop_ua = (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            )
            cdp_kwargs: Dict[str, Any] = {
                "user_data_dir": self.tmp_profile,
                "headless": self.headless,
                "sandbox": False,
                "agent": desktop_ua,
                "tzone": "Asia/Tokyo",
                "browser_args": [
                    "--disable-gpu",
                    "--disable-dev-shm-usage",
                    "--window-size=1440,2000",
                    "--blink-settings=imagesEnabled=false",
                ],
            }
            if chrome_bin:
                cdp_kwargs["browser_executable_path"] = chrome_bin
            self.sb = sb_cdp.Chrome("about:blank", **cdp_kwargs)
        else:
            self.selenium_driver = pbw.make_driver(lang="en-US")

    def close(self) -> None:
        try:
            if self.sb is not None:
                self.sb.driver.stop()
        except Exception:
            pass
        try:
            if self.selenium_driver is not None:
                self.selenium_driver.quit()
        except Exception:
            pass
        shutil.rmtree(self.tmp_profile, ignore_errors=True)

    def _cdp_eval(self, js_expr: str) -> Any:
        return self.sb.evaluate(js_expr)

    def fetch(self, url: str, engine: str, wait_sec: float = 4.2) -> Tuple[str, str, str, List[str]]:
        """Navigates via CDP (or Selenium fallback) and returns (current_url, title, body_text, input_vals)."""
        if self.driver_mode == "selenium":
            return pbw.fetch_text(
                self.selenium_driver,
                url,
                wait_sec=wait_sec,
                click_search_tokyustay=(engine == "tokyustay"),
                scroll_tripla=(engine == "tripla"),
            )

        try:
            is_tripla = engine == "tripla"
            if is_tripla:
                self.sb.open("about:blank")
                time.sleep(0.2)

            self.sb.open(url)

            if is_tripla:
                # Poll until Tripla SPA finishes rendering room cards or no-rooms notice
                deadline = time.time() + max(8.5, wait_sec + 4.5)
                time.sleep(1.8)
                while time.time() < deadline:
                    low = str(self._cdp_eval("document.body ? document.body.innerText.toLowerCase() : ''") or "")
                    if (
                        "room information:" in low
                        or "sorry your search returned no available rooms" in low
                        or "other available rooms near this hotel" in low
                    ):
                        break
                    time.sleep(0.6)
                # Scroll down to load Tripla lazy-loaded room cards
                prev_h = 0
                for _ in range(4):
                    cur_h = int(self._cdp_eval("document.body ? document.body.scrollHeight : 0") or 0)
                    if cur_h <= prev_h and prev_h > 0:
                        break
                    prev_h = cur_h
                    self._cdp_eval("window.scrollTo(0, document.body.scrollHeight)")
                    time.sleep(0.5)

            elif engine == "tokyustay":
                # Wait briefly for SEARCH button, click it, then poll for rooms/prices
                deadline = time.time() + 6.0
                clicked_search = False
                time.sleep(1.2)
                while time.time() < deadline:
                    clicked_search = bool(
                        self._cdp_eval(
                            """(() => {
                                const btns = Array.from(document.querySelectorAll('button'));
                                const b = btns.find(el => (el.innerText || '').toUpperCase().includes('SEARCH'));
                                if (b) { b.click(); return true; }
                                return false;
                            })()"""
                        )
                    )
                    if clicked_search:
                        break
                    time.sleep(0.5)
                if clicked_search:
                    res_deadline = time.time() + 8.0
                    time.sleep(2.2)
                    while time.time() < res_deadline:
                        ready = bool(
                            self._cdp_eval(
                                """(() => {
                                    const t = (document.body ? document.body.innerText : '').toLowerCase();
                                    return t.includes('membership price') || t.includes('regular price')
                                      || t.includes('no available') || t.includes('no rooms') || t.includes('display all rooms');
                                })()"""
                            )
                        )
                        if ready:
                            break
                        time.sleep(0.6)
                exp_count = int(
                    self._cdp_eval(
                        """(() => {
                            const els = Array.from(document.querySelectorAll('button, a, span, div'))
                              .filter(el => {
                                const t = (el.innerText || '').trim();
                                return t === 'Display all rooms' || t === 'すべての部屋を表示' || t.startsWith('Display all rooms');
                              });
                            let n = 0;
                            els.slice(0, 10).forEach(el => { try { el.click(); n++; } catch(e) {} });
                            return n;
                        })()"""
                    )
                    or 0
                )
                if exp_count > 0:
                    time.sleep(0.9)

            elif engine == "directin_s4":
                deadline = time.time() + max(7.5, wait_sec + 3.0)
                time.sleep(1.8)
                while time.time() < deadline:
                    ready = bool(
                        self._cdp_eval(
                            """(() => {
                                const t = (document.body ? document.body.innerText : '');
                                const low = t.toLowerCase();
                                return t.includes('403 ERROR')
                                  || low.includes('non-smoking')
                                  || low.includes('no rooms available')
                                  || low.includes('no available plans')
                                  || low.includes('no vacancies');
                            })()"""
                        )
                    )
                    if ready:
                        time.sleep(0.5)
                        break
                    time.sleep(0.6)

            elif engine == "dormy":
                deadline = time.time() + max(8.0, wait_sec + 3.5)
                time.sleep(2.0)
                while time.time() < deadline:
                    ready = bool(
                        self._cdp_eval(
                            """(() => {
                                const t = (document.body ? document.body.innerText : '');
                                const low = t.toLowerCase();
                                return low.includes('hollywood twin') || low.includes('deluxe twin')
                                  || t.includes('ハリウッドツイン') || t.includes('デラックスツイン')
                                  || low.includes('no available') || t.includes('該当するプランがありません');
                            })()"""
                        )
                    )
                    if ready:
                        time.sleep(0.4)
                        break
                    time.sleep(0.6)
            else:
                time.sleep(wait_sec)

            payload = self._cdp_eval(
                """(() => {
                    const txt = document.body ? document.body.innerText : '';
                    const inputs = Array.from(document.querySelectorAll('input, select'))
                      .map(el => String(el.value || '').trim())
                      .filter(v => v && /202\\d|oct|nov|dec|jan|feb|mar|apr|may|jun|jul|aug|sep/i.test(v));
                    return {
                      url: window.location.href || '',
                      title: document.title || '',
                      txt: txt,
                      inputs: Array.from(new Set(inputs)).slice(0, 20)
                    };
                })()"""
            ) or {}
            return (
                str(payload.get("url") or url),
                str(payload.get("title") or ""),
                str(payload.get("txt") or ""),
                list(payload.get("inputs") or []),
            )
        except Exception as exc:
            return url, "", f"__ERR__: {exc}", []


def probe_single_stay(
    session: BrowserSession,
    hcfg: Dict[str, Any],
    ci_date: dt.date,
    pax: int,
    dormy_cache: Optional[Dict[Tuple[str, int, str], Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Probes one (hotel, ci_date, pax) and returns a structured room sample."""
    code = hcfg["code"]
    engine = hcfg["engine"]
    nights = int(hcfg["nights"])
    meal = hcfg["meal"]
    url = pbw.build_url({"url_template": hcfg["url_template"]}, ci_date, nights, pax)

    # Check Dormy multi-day calendar cache first
    if engine == "dormy" and dormy_cache is not None:
        ckey = (code, pax, ci_date.isoformat())
        if ckey in dormy_cache:
            cached = dict(dormy_cache[ckey])
            cached["url"] = url
            cached["from_calendar_cache"] = True
            return cached

    cu, _ti, txt, input_vals = session.fetch(url, engine=engine, wait_sec=hcfg["wait_sec"])

    if txt.startswith("__ERR__"):
        return {
            "status": "ERROR",
            "total_jpy": None,
            "per_night_jpy": None,
            "room_label": "",
            "options_count": 0,
            "date_echo": False,
            "note": txt[:140],
            "plan_signals": {},
            "extra_rooms": {},
            "url": url,
        }

    if "403 ERROR" in txt or "Generated by cloudfront" in txt or "Request blocked." in txt:
        return {
            "status": "WAF_BLOCKED",
            "total_jpy": None,
            "per_night_jpy": None,
            "room_label": "",
            "options_count": 0,
            "date_echo": False,
            "note": "cloudfront_403",
            "plan_signals": {},
            "extra_rooms": {},
            "url": url,
        }

    is_open, prices, note, date_echo = pbw.detect_availability(
        engine, cu, txt, target_ci=ci_date, input_vals=input_vals
    )
    plan_signals = detect_plan_and_policy_signals(engine, txt)

    # Populate Dormy calendar cache for sibling dates visible on this same page
    if engine == "dormy" and dormy_cache is not None and is_open:
        cal_hits = parse_dormy_calendar_all_dates(txt, ci_date, nights, pax, meal)
        for iso_d, hit in cal_hits.items():
            ck = (code, pax, iso_d)
            if ck not in dormy_cache:
                dormy_cache[ck] = {
                    "status": "AVAILABLE",
                    "total_jpy": hit["total_jpy"],
                    "per_night_jpy": round(hit["total_jpy"] / nights),
                    "room_label": hit["room_label"],
                    "options_count": None,
                    "date_echo": True,
                    "note": "dormy_calendar_grid",
                    "plan_signals": plan_signals,
                    "extra_rooms": {},
                }

    if not is_open:
        status = "HOTEL_SOLD_OUT"
        if note == "waf_blocked_cloud_ip":
            status = "WAF_BLOCKED"
        elif "date_echo_missing" in note or "redirected_away" in note:
            status = "CLOSED_OR_ECHO_FAIL"
        return {
            "status": status,
            "total_jpy": None,
            "per_night_jpy": None,
            "room_label": "",
            "options_count": 0,
            "date_echo": bool(date_echo),
            "note": note,
            "plan_signals": plan_signals,
            "extra_rooms": {},
            "url": url,
        }

    matched_p, matched_lbl = pbw.extract_matched_room_total(
        engine, code, txt, ci_date, nights, pax, meal=meal
    )
    all_opts = pbw.extract_all_room_options(
        engine, code, txt, ci_date, nights, pax, meal=meal
    )
    extra_rooms = extract_extra_rooms(code, engine, txt, ci_date, nights, pax)

    # For Stop 6 (6A) 2p: also record whether Essential Twin specifically is available or sold out,
    # and match ZY's active override room (Essential Double) alongside default Twin fallback.
    status = "AVAILABLE" if matched_p else "TARGET_SOLD_OUT"
    if not matched_p and all_opts:
        # Target room sold out, record lowest vacant substitute for transparency
        note = f"target_sold_out (lowest_vacant={all_opts[0]['name']} ¥{all_opts[0]['total_jpy']:,})"

    return {
        "status": status,
        "total_jpy": int(matched_p) if matched_p else None,
        "per_night_jpy": round(matched_p / nights) if matched_p else None,
        "room_label": matched_lbl or "",
        "options_count": len(all_opts),
        "lowest_any_jpy": all_opts[0]["total_jpy"] if all_opts else (prices[0] if prices else None),
        "date_echo": bool(date_echo),
        "note": note,
        "plan_signals": plan_signals,
        "extra_rooms": extra_rooms,
        "url": url,
    }


def compute_bucket_stats(samples: List[Dict[str, Any]], pax_key: str, exclude_peak: bool = False) -> List[Dict[str, Any]]:
    out = []
    for label, lo, hi in LEAD_BUCKETS:
        bucket_rows = []
        for s in samples:
            ld = int(s["lead_days"])
            if not (lo <= ld <= hi):
                continue
            if exclude_peak and s.get("is_peak_or_high"):
                continue
            r = s["rooms"].get(pax_key) or {}
            if r.get("status") in ("ERROR", "WAF_BLOCKED", "CLOSED_OR_ECHO_FAIL"):
                continue
            bucket_rows.append(r)

        avail_vals = [r["total_jpy"] for r in bucket_rows if r.get("status") == "AVAILABLE" and r.get("total_jpy")]
        sold_out_n = sum(1 for r in bucket_rows if r.get("status") in ("HOTEL_SOLD_OUT", "TARGET_SOLD_OUT"))
        total_valid = len(bucket_rows)
        sold_out_pct = round((sold_out_n / total_valid) * 100.0, 1) if total_valid else None

        med = round(statistics.median(avail_vals)) if avail_vals else None
        mn = min(avail_vals) if avail_vals else None
        mx = max(avail_vals) if avail_vals else None
        out.append({
            "bucket": label,
            "min_days": lo,
            "max_days": hi,
            "sample_count": total_valid,
            "available_count": len(avail_vals),
            "sold_out_count": sold_out_n,
            "sold_out_pct": sold_out_pct,
            "median_jpy": med,
            "min_jpy": mn,
            "max_jpy": mx,
        })
    return out


def compute_linear_slope_per_30d(samples: List[Dict[str, Any]], pax_key: str, exclude_peak: bool = True) -> Optional[Dict[str, float]]:
    """
    OLS slope of total_jpy vs lead_days.
    Negative slope means prices are HIGHER closer to check-in (waiting costs MORE).
    Positive slope means prices are LOWER closer to check-in (waiting SAVES money).
    Returns change per 30 days WAITING (i.e. -30 * dPrice/dLeadDays).
    """
    pts: List[Tuple[float, float]] = []
    for s in samples:
        if exclude_peak and s.get("is_peak_or_high"):
            continue
        r = s["rooms"].get(pax_key) or {}
        if r.get("status") == "AVAILABLE" and r.get("total_jpy"):
            pts.append((float(s["lead_days"]), float(r["total_jpy"])))
    if len(pts) < 4:
        return None
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    mx = statistics.mean(xs)
    my = statistics.mean(ys)
    denom = sum((x - mx) ** 2 for x in xs)
    if denom <= 0:
        return None
    slope_per_lead_day = sum((x - mx) * (y - my) for x, y in pts) / denom
    # Waiting 30 days decreases lead_days by 30
    delta_waiting_30d = -30.0 * slope_per_lead_day
    pct_waiting_30d = (delta_waiting_30d / my) * 100.0 if my else 0.0
    return {
        "n_points": len(pts),
        "jpy_change_per_30d_waiting": round(delta_waiting_30d),
        "pct_change_per_30d_waiting": round(pct_waiting_30d, 2),
    }


def load_live_history_drift(price_history_key: str) -> Dict[str, Any]:
    ph_path = SCRIPT_DIR / "price_history_2027.json"
    if not ph_path.exists():
        return {}
    try:
        ph = json.loads(ph_path.read_text(encoding="utf-8"))
        h = (ph.get("hotels") or {}).get(price_history_key) or {}
        res: Dict[str, Any] = {}
        for pax in ("2p", "3p"):
            pts = ((h.get("rooms") or {}).get(pax) or {}).get("__default__", {}).get("points") or []
            live_pts = [p for p in pts if p.get("s") == "live" and p.get("v")]
            if live_pts:
                first_v = live_pts[0]["v"]
                last_v = live_pts[-1]["v"]
                res[pax] = {
                    "days_tracked": len(live_pts),
                    "first_date": live_pts[0]["d"],
                    "last_date": live_pts[-1]["d"],
                    "first_jpy": first_v,
                    "last_jpy": last_v,
                    "delta_jpy": last_v - first_v,
                    "delta_pct": round(((last_v - first_v) / first_v) * 100.0, 2) if first_v else 0.0,
                    "points": live_pts,
                }
        return res
    except Exception:
        return {}


def compute_hotel_summary(hcfg: Dict[str, Any], samples: List[Dict[str, Any]], fx_rate: float) -> Dict[str, Any]:
    live_ci = hcfg["live_checkin"]
    live_sample = next((s for s in samples if s["checkin"] == live_ci), None)

    # Pull fallback baseline from booking_windows_2027.json if needed
    bw_live_2p, bw_live_3p = None, None
    bw_path = SCRIPT_DIR / "booking_windows_2027.json"
    if bw_path.exists():
        try:
            bw = json.loads(bw_path.read_text(encoding="utf-8"))
            for bh in bw.get("hotels") or []:
                if bh.get("code") == hcfg["code"] and bh.get("channels"):
                    bw_live_2p = bh["channels"][0].get("matched_total_2p_jpy")
                    bw_live_3p = bh["channels"][0].get("matched_total_3p_jpy")
                    break
        except Exception:
            pass

    live_2p = (live_sample["rooms"]["2p"].get("total_jpy") if live_sample else None) or bw_live_2p
    live_3p = (live_sample["rooms"]["3p"].get("total_jpy") if live_sample else None) or bw_live_3p

    # For Stop 6 (6A), also capture ZY's selected Essential Double 2p price if live
    live_6a_ess_dbl = None
    if hcfg["code"] == "6A" and live_sample:
        live_6a_ess_dbl = (live_sample["rooms"]["2p"].get("extra_rooms") or {}).get("essential_double")

    # Shoulder-only distributions (excluding peak holidays/events)
    shoulder_2p = [
        s["rooms"]["2p"]["total_jpy"]
        for s in samples
        if not s["is_peak_or_high"] and s["rooms"]["2p"].get("status") == "AVAILABLE" and s["rooms"]["2p"].get("total_jpy")
    ]
    shoulder_3p = [
        s["rooms"]["3p"]["total_jpy"]
        for s in samples
        if not s["is_peak_or_high"] and s["rooms"]["3p"].get("status") == "AVAILABLE" and s["rooms"]["3p"].get("total_jpy")
    ]
    shoulder_comb = [
        s["rooms"]["2p"]["total_jpy"] + s["rooms"]["3p"]["total_jpy"]
        for s in samples
        if not s["is_peak_or_high"]
        and s["rooms"]["2p"].get("status") == "AVAILABLE"
        and s["rooms"]["3p"].get("status") == "AVAILABLE"
        and s["rooms"]["2p"].get("total_jpy")
        and s["rooms"]["3p"].get("total_jpy")
    ]

    def _pct_rank(vals: List[int], target: Optional[int]) -> Optional[float]:
        if not vals or target is None:
            return None
        below = sum(1 for v in vals if v < target)
        equal = sum(1 for v in vals if v == target)
        return round(((below + 0.5 * equal) / len(vals)) * 100.0, 1)

    live_comb = (live_2p + live_3p) if (live_2p and live_3p) else None
    near_90_3p = [s for s in samples if int(s["lead_days"]) <= 90 and s["rooms"]["3p"].get("status") not in ("ERROR", "WAF_BLOCKED", "CLOSED_OR_ECHO_FAIL")]
    near_90_3p_so = round(
        (sum(1 for s in near_90_3p if s["rooms"]["3p"].get("status") in ("HOTEL_SOLD_OUT", "TARGET_SOLD_OUT")) / len(near_90_3p)) * 100.0,
        1,
    ) if near_90_3p else None

    near_90_2p = [s for s in samples if int(s["lead_days"]) <= 90 and s["rooms"]["2p"].get("status") not in ("ERROR", "WAF_BLOCKED", "CLOSED_OR_ECHO_FAIL")]
    near_90_2p_so = round(
        (sum(1 for s in near_90_2p if s["rooms"]["2p"].get("status") in ("HOTEL_SOLD_OUT", "TARGET_SOLD_OUT")) / len(near_90_2p)) * 100.0,
        1,
    ) if near_90_2p else None

    buckets_all_2p = compute_bucket_stats(samples, "2p", exclude_peak=False)
    buckets_all_3p = compute_bucket_stats(samples, "3p", exclude_peak=False)
    buckets_sh_2p = compute_bucket_stats(samples, "2p", exclude_peak=True)
    buckets_sh_3p = compute_bucket_stats(samples, "3p", exclude_peak=True)

    slope_2p = compute_linear_slope_per_30d(samples, "2p", exclude_peak=True)
    slope_3p = compute_linear_slope_per_30d(samples, "3p", exclude_peak=True)
    drift = load_live_history_drift(hcfg["price_history_key"])

    # Aggregate plan/policy signals observed across all available samples
    eb_all = sorted(
        set(
            tag
            for s in samples
            for pk in ("2p", "3p")
            for tag in ((s["rooms"][pk].get("plan_signals") or {}).get("early_bird_tags") or [])
        )
    )
    any_free_cancel = any(
        (s["rooms"][pk].get("plan_signals") or {}).get("has_free_cancel")
        for s in samples for pk in ("2p", "3p")
    )
    any_pay_at_hotel = any(
        (s["rooms"][pk].get("plan_signals") or {}).get("has_pay_at_hotel")
        for s in samples for pk in ("2p", "3p")
    )
    any_prepay = any(
        (s["rooms"][pk].get("plan_signals") or {}).get("has_prepay")
        for s in samples for pk in ("2p", "3p")
    )

    # Mode 3+2 ZY share: 1/2 of 2p + 2/3 of 3p
    eff_2p_for_zy = live_6a_ess_dbl if (hcfg["code"] == "6A" and live_6a_ess_dbl) else live_2p
    zy_share_jpy = round((eff_2p_for_zy / 2.0) + (2.0 * live_3p / 3.0)) if (eff_2p_for_zy and live_3p) else None

    return {
        "live_2p_jpy": live_2p,
        "live_3p_jpy": live_3p,
        "live_6a_essential_double_jpy": live_6a_ess_dbl,
        "live_combined_jpy": live_comb,
        "live_combined_sgd": round(live_comb / fx_rate, 2) if live_comb else None,
        "live_2p_sgd": round(live_2p / fx_rate, 2) if live_2p else None,
        "live_3p_sgd": round(live_3p / fx_rate, 2) if live_3p else None,
        "zy_mode32_share_jpy": zy_share_jpy,
        "zy_mode32_share_sgd": round(zy_share_jpy / fx_rate, 2) if zy_share_jpy else None,
        "shoulder_median_2p_jpy": round(statistics.median(shoulder_2p)) if shoulder_2p else None,
        "shoulder_median_3p_jpy": round(statistics.median(shoulder_3p)) if shoulder_3p else None,
        "shoulder_median_combined_jpy": round(statistics.median(shoulder_comb)) if shoulder_comb else None,
        "shoulder_min_combined_jpy": min(shoulder_comb) if shoulder_comb else None,
        "shoulder_max_combined_jpy": max(shoulder_comb) if shoulder_comb else None,
        "live_percentile_2p": _pct_rank(shoulder_2p, live_2p),
        "live_percentile_3p": _pct_rank(shoulder_3p, live_3p),
        "live_percentile_combined": _pct_rank(shoulder_comb, live_comb),
        "near_90d_sold_out_pct_2p": near_90_2p_so,
        "near_90d_sold_out_pct_3p": near_90_3p_so,
        "slope_shoulder_2p": slope_2p,
        "slope_shoulder_3p": slope_3p,
        "live_history_14d": drift,
        "policy_observed": {
            "early_bird_tags": eb_all[:8],
            "free_cancel_seen": any_free_cancel,
            "pay_at_hotel_seen": any_pay_at_hotel,
            "online_prepay_seen": any_prepay,
        },
        "buckets_all": {"2p": buckets_all_2p, "3p": buckets_all_3p},
        "buckets_shoulder": {"2p": buckets_sh_2p, "3p": buckets_sh_3p},
    }


def build_hotel_record(hcfg: Dict[str, Any], samples: List[Dict[str, Any]], elapsed: float, fx_rate: float) -> Dict[str, Any]:
    ordered_samples = sorted(samples, key=lambda x: x["checkin"])
    summary = compute_hotel_summary(hcfg, ordered_samples, fx_rate)
    return {
        "code": hcfg["code"],
        "stop_id": hcfg["stop_id"],
        "hotel": hcfg["hotel"],
        "city": hcfg["city"],
        "live_checkin": hcfg["live_checkin"],
        "live_checkout": hcfg["live_checkout"],
        "nights": int(hcfg["nights"]),
        "dow_label": hcfg["dow_label"],
        "meal": hcfg["meal"],
        "engine": hcfg["engine"],
        "tokyo_tax_pct": hcfg["tokyo_tax_pct"],
        "onsite_tax_jpy": hcfg["onsite_tax_jpy"],
        "target_rooms": hcfg["target_rooms"],
        "elapsed_sec": elapsed,
        "summary": summary,
        "samples": ordered_samples,
    }


def probe_hotel_horizon(
    hcfg: Dict[str, Any],
    driver_mode: str = "cdp",
    headless: bool = True,
    smoke: bool = False,
    fx_rate: float = DEFAULT_FX_JPY_PER_SGD,
    prior_samples: Optional[List[Dict[str, Any]]] = None,
    on_checkpoint: Optional[Any] = None,
) -> Dict[str, Any]:
    code = hcfg["code"]
    live_ci = dt.date.fromisoformat(hcfg["live_checkin"])
    nights = int(hcfg["nights"])
    dates = generate_weekly_dates(live_ci, TODAY_JST, smoke=smoke)

    by_ci: Dict[str, Dict[str, Any]] = {}
    for ps in (prior_samples or []):
        r2s = ((ps.get("rooms") or {}).get("2p") or {}).get("status")
        r3s = ((ps.get("rooms") or {}).get("3p") or {}).get("status")
        if r2s not in ("ERROR", "WAF_BLOCKED") and r3s not in ("ERROR", "WAF_BLOCKED"):
            by_ci[ps["checkin"]] = ps

    remaining = [d for d in dates if d.isoformat() not in by_ci]
    print(
        f"[{code}] Starting {driver_mode.upper()} sweep: {hcfg['hotel']} "
        f"({len(remaining)}/{len(dates)} dates remaining, {len(by_ci)} cached)...",
        flush=True,
    )

    t0 = time.time()
    if not remaining:
        return build_hotel_record(hcfg, list(by_ci.values()), 0.0, fx_rate)

    session = BrowserSession(driver_mode=driver_mode, headless=headless, worker_tag=code.lower())
    dormy_cache: Dict[Tuple[str, int, str], Dict[str, Any]] = {}

    try:
        session.start()
        for idx, ci_date in enumerate(remaining, start=1):
            if hcfg["engine"] == "tripla" and idx > 1 and (idx - 1) % 6 == 0:
                session.close()
                time.sleep(3.0)
                session = BrowserSession(driver_mode=driver_mode, headless=headless, worker_tag=f"{code.lower()}_{idx}")
                session.start()

            co_date = ci_date + dt.timedelta(days=nights)
            lead_days = (ci_date - TODAY_JST).days
            regime, is_peak, hol_lbl = classify_season(hcfg["stop_id"], ci_date, nights, live_ci)

            r2 = probe_single_stay(session, hcfg, ci_date, pax=2, dormy_cache=dormy_cache)
            if not r2.get("from_calendar_cache"):
                time.sleep(random.uniform(1.2, 2.0) if hcfg["engine"] == "tripla" else random.uniform(0.5, 1.0))
            r3 = probe_single_stay(session, hcfg, ci_date, pax=3, dormy_cache=dormy_cache)
            if not r3.get("from_calendar_cache"):
                time.sleep(random.uniform(1.4, 2.2) if hcfg["engine"] == "tripla" else random.uniform(0.6, 1.1))

            by_ci[ci_date.isoformat()] = {
                "checkin": ci_date.isoformat(),
                "checkout": co_date.isoformat(),
                "lead_days": lead_days,
                "season_regime": regime,
                "is_peak_or_high": is_peak,
                "holiday_label": hol_lbl,
                "rooms": {"2p": r2, "3p": r3},
            }

            p2_str = f"¥{r2['total_jpy']:,}" if r2.get("total_jpy") else r2.get("status")
            p3_str = f"¥{r3['total_jpy']:,}" if r3.get("total_jpy") else r3.get("status")
            cache_tag = " [cal]" if (r2.get("from_calendar_cache") and r3.get("from_calendar_cache")) else ""
            if smoke or idx == 1 or idx == len(remaining) or idx % 5 == 0 or ci_date == live_ci:
                print(
                    f"  [{code}] {idx:02d}/{len(remaining)} {ci_date.isoformat()} (+{lead_days:3d}d · {regime:<11}) "
                    f"2p={p2_str:<14} 3p={p3_str:<14}{cache_tag}",
                    flush=True,
                )
            if on_checkpoint and (idx % 5 == 0 or idx == len(remaining)):
                on_checkpoint(build_hotel_record(hcfg, list(by_ci.values()), round(time.time() - t0, 1), fx_rate))
    finally:
        session.close()

    elapsed = round(time.time() - t0, 1)
    rec = build_hotel_record(hcfg, list(by_ci.values()), elapsed, fx_rate)
    avail_2p = sum(1 for s in rec["samples"] if s["rooms"]["2p"]["status"] == "AVAILABLE")
    avail_3p = sum(1 for s in rec["samples"] if s["rooms"]["3p"]["status"] == "AVAILABLE")
    print(
        f"[{code}] DONE in {elapsed}s: {len(rec['samples'])} dates (2p avail={avail_2p}, 3p avail={avail_3p}, "
        f"live_pct_comb={rec['summary'].get('live_percentile_combined')})",
        flush=True,
    )
    return rec


def save_study(out_path: Path, hotels_map: Dict[str, Any], driver_mode: str, fx_rate: float, started_ts: float) -> None:
    now_jst = dt.datetime.now(JST)
    ordered_codes = [h["code"] for h in LIVE_STUDY_HOTELS]
    ordered_hotels = [hotels_map[c] for c in ordered_codes if c in hotels_map]
    total_probes = sum(len(h["samples"]) * 2 for h in ordered_hotels)
    payload = {
        "schema_version": 1,
        "metadata": {
            "generated_at_jst": now_jst.strftime("%Y-%m-%d %H:%M JST"),
            "probe_date_jst": now_jst.strftime("%Y-%m-%d"),
            "fx_jpy_per_sgd": fx_rate,
            "driver_used": f"sb_cdp ({driver_mode})",
            "total_hotels": len(ordered_hotels),
            "total_room_probes": total_probes,
            "elapsed_sec": round(time.time() - started_ts, 1),
        },
        "season_bands": SEASON_BANDS,
        "uob_card_rules": {
            "uob_ladys": {
                "name": "UOB Lady's Card (Travel)",
                "min_spend_sgd": 0,
                "cap_sgd": 1000,
                "cycle": "Calendar Month",
                "earn_mpd": 4.0,
                "fcy_fee_pct": 3.25,
                "notes": "No minimum spend. S$1,000 cap resets 1st of every calendar month. Select Travel category for the quarter.",
            },
            "uob_visa_signature": {
                "name": "UOB Visa Signature (Cat 1 Overseas FCY)",
                "min_spend_sgd": 1000,
                "cap_sgd": 1200,
                "cycle": "Statement Period",
                "earn_mpd": 4.0,
                "base_if_missed_mpd": 0.4,
                "fcy_fee_pct": 3.25,
                "notes": "Strict S$1,000 min and S$1,200 cap (UNI$2,400) per statement period on overseas FCY spend processed outside Singapore. Below S$1,000 drops entire period to 0.4 mpd.",
            },
        },
        "hotels": ordered_hotels,
    }
    tmp_path = out_path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)


def main() -> int:
    import threading

    parser = argparse.ArgumentParser(
        description="CDP multi-date hotel lead-time pricing study for the 5 currently open Hokkaido + Tokyo 2027 hotels."
    )
    parser.add_argument("--out", default=str(DEFAULT_OUT_PATH), help="Output JSON file path")
    parser.add_argument("--driver", choices=["cdp", "selenium"], default="cdp", help="Browser driver (default: cdp via sb_cdp)")
    parser.add_argument("--headed", action="store_true", help="Run headed Chrome (under xvfb-run)")
    parser.add_argument("--smoke", action="store_true", help="Smoke test 3 dates per hotel")
    parser.add_argument("--hotels", default="", help="Comma-separated hotel codes to run (e.g. 1A,5A,6A,7A)")
    parser.add_argument("--workers", type=int, default=3, help="Max concurrent hotel domain workers (default: 3)")
    parser.add_argument("--resume", action="store_true", help="Resume from existing dates/hotels in --out")
    parser.add_argument("--fx", type=float, default=DEFAULT_FX_JPY_PER_SGD, help="JPY per SGD FX rate")
    args = parser.parse_args()

    out_path = Path(args.out)
    t0 = time.time()
    save_lock = threading.Lock()

    existing_map: Dict[str, Any] = {}
    if args.resume and out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8"))
            for h in prev.get("hotels") or []:
                if h.get("code") and h.get("samples"):
                    existing_map[h["code"]] = h
            print(
                f"[RESUME] Loaded {len(existing_map)} hotels from {out_path.name}: "
                + ", ".join(f"{k}({len(v['samples'])})" for k, v in sorted(existing_map.items())),
                flush=True,
            )
        except Exception as exc:
            print(f"[RESUME] Could not read existing {out_path}: {exc}", flush=True)

    wanted = [c.strip() for c in args.hotels.split(",") if c.strip()] if args.hotels else [h["code"] for h in LIVE_STUDY_HOTELS]
    targets = [h for h in LIVE_STUDY_HOTELS if h["code"] in wanted]

    if not targets:
        print("[INFO] Nothing to probe.", flush=True)
        return 0

    print(
        f"[START] Probing {len(targets)} hotel series ({', '.join(h['code'] for h in targets)}) "
        f"via {args.driver.upper()} (smoke={args.smoke}, workers={args.workers})...",
        flush=True,
    )

    dormy_targets = [h for h in targets if h["engine"] == "dormy"]
    other_targets = [h for h in targets if h["engine"] != "dormy"]
    results_map = dict(existing_map)

    def _checkpoint(rec: Dict[str, Any]) -> None:
        with save_lock:
            results_map[rec["code"]] = rec
            save_study(out_path, results_map, args.driver, args.fx, t0)

    def _run_group(group: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        out_list = []
        for hcfg in group:
            prior = (existing_map.get(hcfg["code"]) or {}).get("samples") if args.resume else None
            res = probe_hotel_horizon(
                hcfg,
                driver_mode=args.driver,
                headless=(not args.headed),
                smoke=args.smoke,
                fx_rate=args.fx,
                prior_samples=prior,
                on_checkpoint=_checkpoint,
            )
            out_list.append(res)
            _checkpoint(res)
        return out_list

    groups: List[List[Dict[str, Any]]] = [[h] for h in other_targets]
    if dormy_targets:
        groups.append(dormy_targets)

    with ThreadPoolExecutor(max_workers=max(1, min(args.workers, len(groups)))) as ex:
        futs = {ex.submit(_run_group, grp): [h["code"] for h in grp] for grp in groups}
        for fut in as_completed(futs):
            grp_codes = futs[fut]
            try:
                fut.result()
                print(f"[CHECKPOINT] Completed group {grp_codes} -> {out_path.name}", flush=True)
            except Exception as exc:
                print(f"[ERROR] Group {grp_codes} failed: {exc}", flush=True)

    with save_lock:
        save_study(out_path, results_map, args.driver, args.fx, t0)
    print(f"[COMPLETE] Wrote {len(results_map)} hotel series to {out_path} in {round(time.time() - t0, 1)}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
