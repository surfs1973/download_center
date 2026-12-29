#!/usr/bin/env python3
"""
Reusable Hotel Booking Confirmation PDF Parser & Google Sheet Sync Tool.

Parses hotel confirmation PDFs (Gmail print-to-PDF or direct booking receipts) across:
  - Tripla (EN/JP): Haneda Excel Hotel Tokyu (S1), Tokyu Stay Hakodate (S5), Nonokaze Resort (S4)
  - Dormy Hotels (JP/EN): La Vista Furano Hills (S2)
  - Optima / reservation.jp (single-room & combined multi-room): THE GATE HOTEL Sapporo (S6), Hotel Gracery Ginza (S7)
  - 489pro / JAPANiCAN / Ikyu / Generic fallback: Takinoya Bekkan Tamanoyu (S3) & others

Supports:
  1. Local folder / single PDF parsing (offline JSON or summary table):
       python3 parse_booking_pdfs.py --dir /path/to/pdfs
       python3 parse_booking_pdfs.py --pdf /path/to/file.pdf --key S7_BROTHERS
  2. Google Drive Confirmations folder -> Google Sheet HotelBookings sync:
       python3 parse_booking_pdfs.py --drive-folder "$CONFIRMATIONS_FOLDER_ID" --sheet-id "$TRIP_SHEET_ID"
       python3 parse_booking_pdfs.py --drive-folder "$CONFIRMATIONS_FOLDER_ID" --sheet-id "$TRIP_SHEET_ID" --apply

When multiple PDFs exist for the same BookingKey (for example, after rebooking a
Pay-at-Hotel room to Prepay), the newest PDF by Drive modifiedTime / filename stamp wins.
Zero secrets or private IDs are stored in this file.
"""

import argparse
import datetime as dt
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata

try:
    import pdfplumber
except ImportError:
    pdfplumber = None

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None


BOOKING_KEY_RE = re.compile(r"(?<![A-Z0-9])(S[1-7]_(?:PARENTS|BROTHERS))(?![A-Z0-9])", re.IGNORECASE)

# Map normalized hotel keywords to canonical StopID + default Channel label
HOTEL_RULES = [
    ("haneda excel", 1, "Official (Tokyu Hotels)"),
    ("tokyu hotels", 1, "Official (Tokyu Hotels)"),
    ("la vista furano", 2, "Official (Dormy Hotels)"),
    ("ラビスタ富良野", 2, "Official (Dormy Hotels)"),
    ("dormy-hotels", 2, "Official (Dormy Hotels)"),
    ("tamanoyu", 3, "Official (Tamanoyu 489pro)"),
    ("玉乃湯", 3, "Official (Tamanoyu 489pro)"),
    ("nonokaze", 4, "Official (Noguchi Kanko)"),
    ("乃の風", 4, "Official (Noguchi Kanko)"),
    ("noguchi-g.com", 4, "Official (Noguchi Kanko)"),
    ("tokyu stay hakodate", 5, "Official (Tokyu Stay Member -10%)"),
    ("東急ステイ函館", 5, "Official (Tokyu Stay Member -10%)"),
    ("gate hotel sapporo", 6, "Official (THE GATE HOTEL -3% 90d EB)"),
    ("ゲートホテル札幌", 6, "Official (THE GATE HOTEL -3% 90d EB)"),
    ("gracery ginza", 7, "Official (THE FUJITA MEMBERS)"),
    ("グレイスリー銀座", 7, "Official (THE FUJITA MEMBERS)"),
    ("sotetsu fresa", 7, "Official (Sotetsu Hotels Club)"),
]

PREPAY_PATTERNS = [
    r"prepay",
    r"pre-?paid",
    r"advance\s+payment",
    r"online\s+credit\s+card",
    r"credit\s+card\s*\(\s*pre",
    r"payment\s+method\s*[:\]]?\s*(?:credit\s*card|online\s*card|prepay|prepaid|card\s+payment)",
    r"事前(?:カード)?決済",
    r"オンライン(?:クレジット)?カード決済",
    r"クレジット(?:カード)?事前決済",
    r"支払方法[：:]\s*(?:オンライン|事前|クレジット)",
]

PAY_AT_HOTEL_PATTERNS = [
    r"payment\s+method\s*[:\]]?\s*(?:on\s*site|pay\s+at\s+(?:hotel|property)|local\s+payment|at\s+hotel)",
    r"\[payment\s+method\]\s*(?:pay\s+at\s+hotel|on\s*site)",
    r"on\s+site\s*$",
    r"現地決済",
    r"現地払い",
    r"ホテル現地",
]


def extract_pdf_text(pdf_path):
    """Extract full text across all pages of a PDF using pdfplumber (preferred) or pypdf."""
    if pdfplumber is not None:
        pages = []
        with pdfplumber.open(pdf_path) as pdf:
            for p in pdf.pages:
                pages.append(p.extract_text() or "")
        text = "\n".join(pages)
        if text.strip():
            return text
    if PdfReader is not None:
        reader = PdfReader(pdf_path)
        return "\n".join((p.extract_text() or "") for p in reader.pages)
    raise RuntimeError("Neither pdfplumber nor pypdf is installed. Run: pip install pdfplumber pypdf")


def normalize_text(raw):
    """Normalize full-width digits/punctuation while preserving line structure."""
    if not raw:
        return ""
    lines = []
    for line in raw.splitlines():
        norm = unicodedata.normalize("NFKC", line).strip()
        if norm:
            lines.append(norm)
    return "\n".join(lines)


def parse_jpy_int(val_str):
    if val_str is None:
        return None
    m = re.search(r"([0-9][0-9,]{2,})", str(val_str))
    if not m:
        return None
    try:
        return int(m.group(1).replace(",", ""))
    except ValueError:
        return None


def parse_date_ymd(val_str):
    if not val_str:
        return None
    m = re.search(r"(20\d{2})[/\-年](\d{1,2})[/\-月](\d{1,2})", str(val_str))
    if not m:
        return None
    try:
        return dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def detect_booking_key_from_name(filename):
    m = BOOKING_KEY_RE.search(os.path.basename(filename or ""))
    return m.group(1).upper() if m else None


def detect_stop_and_channel(text):
    lower = text.lower()
    channel = ""
    stop_id = None
    for kw, sid, ch in HOTEL_RULES:
        if kw in lower:
            stop_id = sid
            channel = ch
            break
    # Override channel if booked via an OTA
    if "japanican" in lower or "jtb" in lower and "japanican.com" in lower:
        channel = "JAPANiCAN"
    elif "ikyu.com" in lower or "一休.com" in lower:
        channel = "Ikyu"
    elif "travel.rakuten.co.jp" in lower or "楽天トラベル" in lower:
        channel = "Rakuten Travel"
    elif "booking.com" in lower:
        channel = "Booking.com"
    elif "agoda" in lower:
        channel = "Agoda"
    elif "trip.com" in lower:
        channel = "Trip.com"
    return stop_id, channel


def detect_payment_status(text):
    """Return (status, payment_timing, payment_method_label)."""
    lower = text.lower()
    # Explicit Pay at Hotel check first when printed as a structured field
    m_pm = re.search(r"(?:\[Payment method\]|Payment Method\s*[:\n])\s*([^\n]+)", text, re.IGNORECASE)
    if m_pm:
        pm_val = m_pm.group(1).strip()
        pm_low = pm_val.lower()
        if any(k in pm_low for k in ("on site", "pay at hotel", "pay at property", "local", "現地")):
            return "BookedFreeCancel", "PayAtProperty", pm_val
        if any(k in pm_low for k in ("card", "credit", "prepay", "prepaid", "online", "事前", "クレジット")):
            return "PaidLocked", "PayNow", pm_val

    for pat in PREPAY_PATTERNS:
        if re.search(pat, text, re.IGNORECASE | re.MULTILINE):
            return "PaidLocked", "PayNow", "Prepaid (Card)"
    for pat in PAY_AT_HOTEL_PATTERNS:
        if re.search(pat, text, re.IGNORECASE | re.MULTILINE):
            return "BookedFreeCancel", "PayAtProperty", "Pay at hotel"

    # Dormy JP confirmations omit payment line when pay-at-hotel unless card prepay is stated
    if "dormy-hotels.com" in lower:
        return "BookedFreeCancel", "PayAtProperty", "Pay at hotel (Dormy)"
    return "BookedFreeCancel", "PayAtProperty", "Unknown (default Pay at hotel)"


def compute_free_cancel_cutoff(checkin_date, text):
    """
    Derive exact 'YYYY-MM-DD HH:MM JST' free cancellation cutoff from policy text.
    """
    if not checkin_date:
        return ""

    # 1. Explicit "X day(s) before check-in, before HH:MM: free of charge" (Haneda Excel Tripla)
    m_tripla_time = re.search(
        r"(\d+)\s*day(?:\(s\)|s)?\s+before\s+(?:check-?in|arrival)[^.\n]*?before\s+(\d{1,2}):(\d{2})[^.\n]*?free",
        text,
        re.IGNORECASE,
    )
    if m_tripla_time:
        days_before = int(m_tripla_time.group(1))
        hh = int(m_tripla_time.group(2))
        mm = int(m_tripla_time.group(3))
        cutoff_d = checkin_date - dt.timedelta(days=days_before)
        # "before 15:00" -> 14:59 JST
        cutoff_dt = dt.datetime(cutoff_d.year, cutoff_d.month, cutoff_d.day, hh, mm) - dt.timedelta(minutes=1)
        return cutoff_dt.strftime("%Y-%m-%d %H:%M JST")

    # 2. Explicit "X days before check-in: free of charge" (Tokyu Stay Tripla)
    m_tripla_free = re.search(
        r"(\d+)\s*day(?:\(s\)|s)?\s+before\s+(?:check-?in|arrival)\s*:\s*(?:free|0%)",
        text,
        re.IGNORECASE,
    )
    if m_tripla_free:
        days_before = int(m_tripla_free.group(1))
        cutoff_d = checkin_date - dt.timedelta(days=days_before)
        return f"{cutoff_d.isoformat()} 23:59 JST"

    # 3. Japanese "X日前のキャンセル 0%" (Dormy Hotels)
    m_jp_free = re.search(r"(\d+)\s*日前のキャンセル\s*0\s*%", text)
    if m_jp_free:
        days_before = int(m_jp_free.group(1))
        cutoff_d = checkin_date - dt.timedelta(days=days_before)
        return f"{cutoff_d.isoformat()} 23:59 JST"

    # 4. Penalty-only table (Optima / Gate Hotel / Gracery / Nonokaze):
    # Find the earliest (largest N) penalty days-before tier (>0%), then free cutoff = (N + 1) days before 23:59 JST
    penalty_days = []
    for m in re.finditer(
        r"(?:(\d+)\s*(?:-\s*(\d+)\s*)?day(?:\(s\)|s)?\s+(?:before|prior\s+to)\s+(?:arrival|check-?in|accommodation)[^:\n]*:\s*(\d+)\s*%)",
        text,
        re.IGNORECASE,
    ):
        d1 = int(m.group(1))
        d2 = int(m.group(2)) if m.group(2) else d1
        pct = int(m.group(3))
        if pct > 0:
            penalty_days.append(max(d1, d2))

    for m in re.finditer(r"(\d+)\s*日前(?:のキャンセル)?\s*[:：]?\s*(\d+)\s*%", text):
        d1 = int(m.group(1))
        pct = int(m.group(2))
        if pct > 0:
            penalty_days.append(d1)

    if penalty_days:
        max_pen_day = max(penalty_days)
        cutoff_d = checkin_date - dt.timedelta(days=max_pen_day + 1)
        return f"{cutoff_d.isoformat()} 23:59 JST"

    return ""


def detect_engine(text):
    lower = text.lower()
    if "optima@reservation.jp" in lower or "[reservation number]" in lower or "[total staying fee]" in lower:
        return "optima"
    if "dormy-hotels.com" in lower or "予約番" in text and "ラビスタ" in text:
        return "dormy"
    if "tripla" in lower or "reservation number:" in lower or re.search(r"Reservation Number\n[A-Z0-9]{8,}", text):
        return "tripla"
    if "489pro" in lower or "玉乃湯" in text:
        return "489pro"
    return "generic"


def parse_optima_section(sec_text):
    """Parse a single [Reservation N room number] section from Optima / reservation.jp."""
    out = {}
    m_ref = re.search(r"\[Reservation number\]\s*([A-Z0-9\-]+)", sec_text, re.IGNORECASE)
    if m_ref:
        out["booking_ref"] = m_ref.group(1).strip()

    m_ci = re.search(r"\[Check In Date\]\s*([0-9\-/]+)", sec_text, re.IGNORECASE)
    m_co = re.search(r"\[Check Out Date\]\s*([0-9\-/]+)", sec_text, re.IGNORECASE)
    out["checkin"] = parse_date_ymd(m_ci.group(1)) if m_ci else None
    out["checkout"] = parse_date_ymd(m_co.group(1)) if m_co else None

    m_pax = re.search(r"\[Number of people\(Total\)\]\s*(\d+)", sec_text, re.IGNORECASE)
    if not m_pax:
        m_pax = re.search(r"Adult\s*:\s*(\d+)", sec_text, re.IGNORECASE)
    out["guests"] = int(m_pax.group(1)) if m_pax else None

    m_room = re.search(r"\[Room type\]\s*([^\n]+)", sec_text, re.IGNORECASE)
    out["room_type"] = m_room.group(1).strip() if m_room else ""

    m_plan = re.search(r"\[Plan\]\s*([^\n]+)", sec_text, re.IGNORECASE)
    out["plan"] = m_plan.group(1).strip() if m_plan else ""

    m_tot = re.search(r"\[Total Staying Fee\]\s*([0-9,]+)\s*JPY", sec_text, re.IGNORECASE)
    if not m_tot:
        m_tot = re.search(r"\[Price Total\]\s*([0-9,]+)\s*JPY", sec_text, re.IGNORECASE)
    out["actual_jpy"] = parse_jpy_int(m_tot.group(1)) if m_tot else None

    # Nightly breakdown
    nightly = re.findall(r"(20\d{2}-\d{2}-\d{2})\s*:\s*([0-9,]+)\s*JPY", sec_text)
    out["nightly"] = [(d, int(p.replace(",", ""))) for d, p in nightly]

    # Special requests
    m_req = re.search(
        r"\[Inquiries\s*/\s*Special requests\]\s*\n(.*?)(?:\n-{5,}|\nConfirm reservation|\Z)",
        sec_text,
        re.IGNORECASE | re.DOTALL,
    )
    req_lines = []
    if m_req:
        for ln in m_req.group(1).splitlines():
            ln = ln.strip()
            if ln and not re.match(r"^\d+\s+of\s+\d+", ln) and not ln.startswith("Gmail -"):
                req_lines.append(ln)
    out["special_requests"] = " ".join(req_lines).strip()

    status, timing, pm_label = detect_payment_status(sec_text)
    out["status"] = status
    out["payment_timing"] = timing
    out["payment_method"] = pm_label
    out["free_cancel_cutoff"] = compute_free_cancel_cutoff(out["checkin"], sec_text)
    return out


def parse_optima(text, booking_key=None):
    """Parse Optima / reservation.jp confirmation (supports combined multi-room emails)."""
    parts = re.split(r"\[Reservation\s+\d+\s+room\s+number\]", text, flags=re.IGNORECASE)
    sections = [parse_optima_section(p) for p in parts[1:] if p.strip()]
    if not sections:
        sections = [parse_optima_section(text)]

    chosen = sections[0]
    if len(sections) > 1 and booking_key:
        want_guests = 3 if booking_key.endswith("_PARENTS") else 2
        matched = [s for s in sections if s.get("guests") == want_guests]
        if matched:
            chosen = matched[0]
        elif booking_key.endswith("_BROTHERS"):
            chosen = sections[-1]

    # Also capture combined total if multi-room
    m_comb = re.search(r"\[Price Total\]\s*\n?\s*([0-9,]+)\s*JPY", text, re.IGNORECASE)
    if len(sections) > 1 and m_comb:
        chosen["combined_total_jpy"] = parse_jpy_int(m_comb.group(1))
    return chosen


def parse_tripla(text, booking_key=None):
    """Parse Tripla confirmation emails (Haneda Excel, Tokyu Stay, Nonokaze)."""
    out = {}
    # Reservation number can be inline ("Reservation number: T68E...") or on next line
    m_ref = re.search(r"Reservation\s+[Nn]umber\s*[:：]?\s*\n?\s*([A-Z0-9\-]{6,})", text)
    if m_ref:
        out["booking_ref"] = m_ref.group(1).strip()

    m_ci = re.search(r"Check-?in\s+date\s*[:：]\s*([0-9\-/]+)", text, re.IGNORECASE)
    m_co = re.search(r"Check-?out\s+date\s*[:：]\s*([0-9\-/]+)", text, re.IGNORECASE)
    out["checkin"] = parse_date_ymd(m_ci.group(1)) if m_ci else None
    out["checkout"] = parse_date_ymd(m_co.group(1)) if m_co else None

    m_pax = re.search(r"Number\s+of\s+Guests\s*[:：]\s*(\d+)", text, re.IGNORECASE)
    out["guests"] = int(m_pax.group(1)) if m_pax else None

    m_room = re.search(r"Room\s+type\s*[:：]\s*([^\n]+)", text, re.IGNORECASE)
    out["room_type"] = m_room.group(1).strip() if m_room else ""

    m_plan = re.search(r"Plan\s*[:：]\s*([^\n]+)", text, re.IGNORECASE)
    out["plan"] = m_plan.group(1).strip() if m_plan else ""

    # Total Amount / Payment amount / Price (Tax included)
    jpy = None
    for pat in [
        r"Payment\s+amount[^\n]*?[:：]\s*[¥￥]?\s*([0-9,]+)",
        r"Total\s+Amount\s*\n?\s*[¥￥]?\s*([0-9,]+)",
        r"Total\s+price[^\n]*?[:：]\s*[¥￥]?\s*([0-9,]+)",
        r"Price\s*\(Tax\s+included\)\s*[:：]\s*[¥￥]?\s*([0-9,]+)",
    ]:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            jpy = parse_jpy_int(m.group(1))
            if jpy:
                break
    out["actual_jpy"] = jpy

    nightly = re.findall(r"(20\d{2}[/-]\d{2}[/-]\d{2})\s*:\s*[¥￥]?\s*([0-9,]+)", text)
    out["nightly"] = [(d.replace("/", "-"), int(p.replace(",", ""))) for d, p in nightly]

    # Remarks / Special requests (Tokyu Stay "1. Remark")
    m_rem = re.search(r"1\.\s*Remark\s*\n(.*?)(?:={5,}|\nReservation Name|\Z)", text, re.IGNORECASE | re.DOTALL)
    rem_clean = ""
    if m_rem:
        lines = [
            ln.strip()
            for ln in m_rem.group(1).splitlines()
            if ln.strip() and not re.match(r"^[=\-*+_~]+$", ln.strip())
        ]
        rem_clean = " ".join(lines).strip()
    out["special_requests"] = rem_clean

    status, timing, pm_label = detect_payment_status(text)
    out["status"] = status
    out["payment_timing"] = timing
    out["payment_method"] = pm_label
    out["free_cancel_cutoff"] = compute_free_cancel_cutoff(out["checkin"], text)
    return out


def parse_dormy(text, booking_key=None):
    """Parse Dormy Hotels / La Vista confirmation emails (Japanese or English)."""
    out = {}
    # Note: pdfplumber sometimes drops the kanji '号' in '予約番号' -> '予約番 :'
    m_ref = re.search(r"予約番[号]?\s*[:：]\s*([A-Z0-9\-]+)", text)
    if not m_ref:
        m_ref = re.search(r"Reservation\s+(?:No|Number)\s*[:：]\s*([A-Z0-9\-]+)", text, re.IGNORECASE)
    if m_ref:
        out["booking_ref"] = m_ref.group(1).strip()

    m_ci = re.search(r"(?:到着日|チェックイン日|Check-?in)\s*[:：]\s*([0-9\-/]+)", text, re.IGNORECASE)
    m_co = re.search(r"(?:出.?日|チェックアウト日|Check-?out)\s*[:：]\s*([0-9\-/]+)", text, re.IGNORECASE)
    out["checkin"] = parse_date_ymd(m_ci.group(1)) if m_ci else None
    out["checkout"] = parse_date_ymd(m_co.group(1)) if m_co else None

    m_pax = re.search(r"合計人数\s*[:：]\s*(?:大人\s*)?(\d+)\s*名", text)
    if not m_pax:
        m_pax = re.search(r"人数\s*[:：]\s*(\d+)\s*人", text)
    out["guests"] = int(m_pax.group(1)) if m_pax else None

    m_room = re.search(r"客室\s*[:：]\s*([^\n]+)", text)
    out["room_type"] = m_room.group(1).strip() if m_room else ""

    m_plan = re.search(r"プラン\s*[:：]\s*([^\n]+)", text)
    out["plan"] = m_plan.group(1).strip() if m_plan else ""

    jpy = None
    for pat in [
        r"お支払い額\s*[:：]\s*([0-9,]+)\s*円",
        r"合計\s*[:：]\s*([0-9,]+)\s*円",
    ]:
        m = re.search(pat, text)
        if m:
            jpy = parse_jpy_int(m.group(1))
            if jpy:
                break
    out["actual_jpy"] = jpy

    # Extract per-night rates ("1泊目 2027-10-16 ... 部屋1: 24,930 円x3 名")
    nightly = []
    for m in re.finditer(r"(\d+)泊目\s+(20\d{2}-\d{2}-\d{2}).*?部屋\d+\s*[:：]\s*([0-9,]+)\s*円\s*[x×]\s*(\d+)\s*名", text, re.DOTALL):
        nightly.append((m.group(2), int(m.group(3).replace(",", "")) * int(m.group(4))))
    out["nightly"] = nightly

    m_pts = re.search(r"進呈予定Dormy'sポイント[^\n]*?([0-9,]+)\s*ポイント", text)
    out["points_note"] = f"Est. Dormy's points: {m_pts.group(1)} pts" if m_pts else ""
    out["special_requests"] = ""

    status, timing, pm_label = detect_payment_status(text)
    out["status"] = status
    out["payment_timing"] = timing
    out["payment_method"] = pm_label
    out["free_cancel_cutoff"] = compute_free_cancel_cutoff(out["checkin"], text)
    return out


def parse_generic(text, booking_key=None):
    """Fallback parser for 489pro, JAPANiCAN, Ikyu, or other confirmation PDFs."""
    out = {}
    for pat in [
        r"(?:Reservation|Confirmation|Booking)\s*(?:Number|No\.?|ID|#)\s*[:：]?\s*([A-Z0-9\-]{5,})",
        r"予約番号\s*[:：]\s*([A-Z0-9\-]{5,})",
    ]:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            out["booking_ref"] = m.group(1).strip()
            break

    m_ci = re.search(r"(?:Check-?in|チェックイン|ご宿泊日)\s*(?:date)?\s*[:：]?\s*(20\d{2}[/-]\d{1,2}[/-]\d{1,2})", text, re.IGNORECASE)
    m_co = re.search(r"(?:Check-?out|チェックアウト)\s*(?:date)?\s*[:：]?\s*(20\d{2}[/-]\d{1,2}[/-]\d{1,2})", text, re.IGNORECASE)
    out["checkin"] = parse_date_ymd(m_ci.group(1)) if m_ci else None
    out["checkout"] = parse_date_ymd(m_co.group(1)) if m_co else None

    m_tot = re.search(r"(?:Total|合計|お支払い金額)[^\n]{0,30}?[¥￥]?\s*([0-9,]{4,})\s*(?:JPY|円)?", text, re.IGNORECASE)
    out["actual_jpy"] = parse_jpy_int(m_tot.group(1)) if m_tot else None
    out["guests"] = None
    out["room_type"] = ""
    out["plan"] = ""
    out["nightly"] = []
    out["special_requests"] = ""

    status, timing, pm_label = detect_payment_status(text)
    out["status"] = status
    out["payment_timing"] = timing
    out["payment_method"] = pm_label
    out["free_cancel_cutoff"] = compute_free_cancel_cutoff(out["checkin"], text)
    return out


def build_clean_notes(parsed, stop_id, existing_notes=""):
    """Build concise, PII-free Notes summarizing room, payment, nightly breakdown & special requests."""
    parts = []
    if parsed.get("payment_timing") == "PayNow":
        parts.append("Prepaid via credit card.")
    else:
        parts.append("Pay at hotel.")

    if parsed.get("nightly") and len(parsed["nightly"]) > 1:
        br = " + ".join(f"¥{p:,}" for _, p in parsed["nightly"])
        parts.append(f"Nightly: {br}.")
    if parsed.get("combined_total_jpy"):
        parts.append(f"Combined 2-room total ¥{parsed['combined_total_jpy']:,}.")
    if parsed.get("points_note"):
        parts.append(parsed["points_note"] + ".")
    if parsed.get("special_requests"):
        parts.append(f"Request: {parsed['special_requests']}")

    # Preserve important trip-specific reminders (taxes, car return, membership migration)
    low_ex = (existing_notes or "").lower()
    if stop_id == 1:
        parts.append("Tokyo 3% accommodation tax (effective Apr 2027) applies onsite. Transfer Comfort Members to TOKYU HOTELS DISCOVERY after Aug 31, 2027.")
    elif stop_id == 5 and "rental car" in low_ex:
        parts.append("Rental car returned on Oct 22 upon arrival in Hakodate.")
    elif stop_id == 6:
        parts.append("Excludes onsite Hokkaido + Sapporo accommodation tax.")
    elif stop_id == 7:
        parts.append("Excludes onsite Tokyo 3% accommodation tax.")
    elif stop_id == 4:
        parts.append("Excludes onsite Toyako/Hokkaido tax + ¥100/pax/nt bathing tax.")
    elif stop_id == 3:
        parts.append("Excludes onsite ¥300/pax/nt Noboribetsu bathing tax + Hokkaido accommodation tax.")

    # Never emit em dashes (U+2014)
    return " ".join(parts).replace("\u2014", "-").strip()


def parse_booking_pdf(pdf_path, booking_key=None, drive_url="", modified_time=""):
    raw_text = extract_pdf_text(pdf_path)
    text = normalize_text(raw_text)
    inferred_key = booking_key or detect_booking_key_from_name(pdf_path)
    stop_id, channel = detect_stop_and_channel(text)
    engine = detect_engine(text)

    if engine == "optima":
        parsed = parse_optima(text, booking_key=inferred_key)
    elif engine == "dormy":
        parsed = parse_dormy(text, booking_key=inferred_key)
    elif engine == "tripla":
        parsed = parse_tripla(text, booking_key=inferred_key)
    else:
        parsed = parse_generic(text, booking_key=inferred_key)

    # Infer booking_key from stop_id + guest count if filename lacked prefix
    if not inferred_key and stop_id and parsed.get("guests"):
        suffix = "PARENTS" if parsed["guests"] >= 3 else "BROTHERS"
        inferred_key = f"S{stop_id}_{suffix}"

    return {
        "booking_key": inferred_key,
        "stop_id": stop_id,
        "engine": engine,
        "file_name": os.path.basename(pdf_path),
        "drive_url": drive_url,
        "modified_time": modified_time,
        "channel": channel,
        "booking_ref": parsed.get("booking_ref", ""),
        "actual_jpy": parsed.get("actual_jpy"),
        "status": parsed.get("status", "BookedFreeCancel"),
        "payment_timing": parsed.get("payment_timing", "PayAtProperty"),
        "payment_method": parsed.get("payment_method", ""),
        "checkin": parsed["checkin"].isoformat() if parsed.get("checkin") else "",
        "checkout": parsed["checkout"].isoformat() if parsed.get("checkout") else "",
        "guests": parsed.get("guests"),
        "room_type": parsed.get("room_type", ""),
        "plan": parsed.get("plan", ""),
        "free_cancel_cutoff": parsed.get("free_cancel_cutoff", ""),
        "nightly": parsed.get("nightly", []),
        "combined_total_jpy": parsed.get("combined_total_jpy"),
        "points_note": parsed.get("points_note", ""),
        "special_requests": parsed.get("special_requests", ""),
    }


def list_drive_pdfs(folder_id):
    out = subprocess.check_output(["gdrive", "readonly", "ls", folder_id, "--json"], text=True)
    items = json.loads(out)
    pdfs = [f for f in items if f.get("mimeType") == "application/pdf" or str(f.get("name", "")).lower().endswith(".pdf")]
    # Sort newest first so latest rebooked PDF per BookingKey wins
    pdfs.sort(key=lambda x: (x.get("modifiedTime") or "", x.get("name") or ""), reverse=True)
    return pdfs


def sync_to_sheet(parsed_by_key, sheet_id, apply_changes=False):
    raw_rows = json.loads(
        subprocess.check_output(["gsheets", "readonly", "read", sheet_id, "HotelBookings!A1:Z30", "--json"], text=True)
    )
    if not raw_rows:
        raise RuntimeError("HotelBookings sheet is empty")

    headers = [str(h).strip() for h in raw_rows[0]]
    col_idx = {h: i for i, h in enumerate(headers)}
    required = ["BookingKey", "Status", "Channel", "BookingRef", "ActualJPY", "FreeCancelCutoff", "AttachmentURL", "Notes", "UpdatedAt"]
    missing = [c for c in required if c not in col_idx]
    if missing:
        raise RuntimeError(f"Missing expected columns in HotelBookings: {missing}")

    now_sgt = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=8)).strftime("%Y-%m-%d %H:%M")

    def col_letter(idx):
        res = ""
        n = idx + 1
        while n > 0:
            n, rem = divmod(n - 1, 26)
            res = chr(65 + rem) + res
        return res

    batch_ops = []
    diffs = []

    for r_i, row in enumerate(raw_rows[1:], start=2):
        padded = list(row) + [""] * max(0, len(headers) - len(row))
        bk = str(padded[col_idx["BookingKey"]]).strip()
        if bk not in parsed_by_key:
            continue
        p = parsed_by_key[bk]
        existing_notes = padded[col_idx["Notes"]]
        updates = {
            "Status": p["status"],
            "Channel": p["channel"] or padded[col_idx["Channel"]],
            "BookingRef": p["booking_ref"] or padded[col_idx["BookingRef"]],
            "ActualJPY": p["actual_jpy"] if p["actual_jpy"] else padded[col_idx["ActualJPY"]],
            "FreeCancelCutoff": p["free_cancel_cutoff"] or padded[col_idx["FreeCancelCutoff"]],
            "AttachmentURL": p["drive_url"] or padded[col_idx["AttachmentURL"]],
            "Notes": build_clean_notes(p, p["stop_id"], existing_notes),
        }

        row_changes = []
        for field, new_val in updates.items():
            old_val = padded[col_idx[field]]
            # Normalize ActualJPY comparison (e.g. "¥27,216" vs 27216)
            if field == "ActualJPY" and isinstance(new_val, int):
                old_num = parse_jpy_int(old_val)
                if old_num == new_val:
                    continue
                row_changes.append((field, old_val, new_val))
                c_let = col_letter(col_idx[field])
                batch_ops.append({"op": "write", "range": f"HotelBookings!{c_let}{r_i}", "data": [[new_val]]})
            else:
                if str(old_val).strip() == str(new_val).strip():
                    continue
                row_changes.append((field, old_val, new_val))
                c_let = col_letter(col_idx[field])
                batch_ops.append({"op": "write", "range": f"HotelBookings!{c_let}{r_i}", "data": [[str(new_val)]]})

        if row_changes:
            u_let = col_letter(col_idx["UpdatedAt"])
            batch_ops.append({"op": "write", "range": f"HotelBookings!{u_let}{r_i}", "data": [[now_sgt]]})
            diffs.append((bk, r_i, p["file_name"], row_changes))

    if not diffs:
        print("HotelBookings is already 100% up to date with all parsed PDFs.")
        return 0

    print(f"Found {len(diffs)} room(s) to update ({len(batch_ops)} cell writes):")
    for bk, r_i, fname, changes in diffs:
        print(f"  [{bk} · Row {r_i}] <- {fname}")
        for field, old_v, new_v in changes:
            print(f"    - {field}: {old_v!r} -> {new_v!r}")

    if apply_changes:
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
            json.dump(batch_ops, tf, ensure_ascii=False, indent=2)
            batch_path = tf.name
        try:
            subprocess.check_call(["gsheets", "mutate", "batch", sheet_id, "-f", batch_path])
            print(f"Applied {len(batch_ops)} cell updates to HotelBookings successfully.")
        finally:
            os.unlink(batch_path)
    else:
        print("\nDry run only. Re-run with --apply to write these updates to Google Sheets.")
    return len(diffs)


def main():
    ap = argparse.ArgumentParser(description="Parse hotel confirmation PDFs and optionally sync to Google Sheets.")
    ap.add_argument("--pdf", help="Parse a single local PDF file")
    ap.add_argument("--key", help="Optional BookingKey override (e.g. S7_BROTHERS) when using --pdf")
    ap.add_argument("--dir", help="Parse all *.pdf files in a local directory")
    ap.add_argument("--drive-folder", default=os.environ.get("CONFIRMATIONS_FOLDER_ID", ""), help="Google Drive Confirmations folder ID")
    ap.add_argument("--sheet-id", default=os.environ.get("TRIP_SHEET_ID", ""), help="Google Sheet ID containing HotelBookings tab")
    ap.add_argument("--apply", action="store_true", help="Apply parsed updates to Google Sheet (default is dry-run)")
    ap.add_argument("--json", action="store_true", help="Output parsed results as JSON")
    args = ap.parse_args()

    parsed_by_key = {}

    if args.pdf:
        p = parse_booking_pdf(args.pdf, booking_key=args.key)
        parsed_by_key[p["booking_key"] or os.path.basename(args.pdf)] = p
    elif args.dir:
        paths = sorted(glob.glob(os.path.join(args.dir, "*.pdf")), reverse=True)
        for path in paths:
            p = parse_booking_pdf(path)
            bk = p["booking_key"] or os.path.basename(path)
            if bk not in parsed_by_key:
                parsed_by_key[bk] = p
    elif args.drive_folder:
        pdfs = list_drive_pdfs(args.drive_folder)
        with tempfile.TemporaryDirectory(prefix="booking_pdfs_") as tmpdir:
            for f in pdfs:
                bk_guess = detect_booking_key_from_name(f["name"])
                if bk_guess and bk_guess in parsed_by_key:
                    # Already parsed a newer PDF for this BookingKey
                    continue
                local_path = os.path.join(tmpdir, f["name"])
                subprocess.check_call(
                    ["gdrive", "readonly", "download", f["id"], "--out", local_path],
                    stdout=subprocess.DEVNULL,
                )
                drive_url = f"https://drive.google.com/file/d/{f['id']}/view?usp=drivesdk"
                p = parse_booking_pdf(local_path, booking_key=bk_guess, drive_url=drive_url, modified_time=f.get("modifiedTime", ""))
                bk = p["booking_key"]
                if bk and bk not in parsed_by_key:
                    parsed_by_key[bk] = p
    else:
        ap.error("Provide --pdf, --dir, or --drive-folder")

    if args.json:
        print(json.dumps(parsed_by_key, indent=2, ensure_ascii=False))
    else:
        for bk in sorted(parsed_by_key.keys()):
            p = parsed_by_key[bk]
            print(
                f"{bk:12s} | {p['engine']:6s} | {p['status']:16s} | Ref={p['booking_ref']:18s} "
                f"| JPY={str(p['actual_jpy']):>7s} | Cutoff={p['free_cancel_cutoff']:21s} | {p['channel']}"
            )

    if args.sheet_id:
        print("")
        sync_to_sheet(parsed_by_key, args.sheet_id, apply_changes=args.apply)


if __name__ == "__main__":
    main()
