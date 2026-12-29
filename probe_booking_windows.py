#!/usr/bin/env python3
"""
Hokkaido + Tokyo 2027 - Nightly Official & OTA Rolling Booking-Window & Room-Rate Scraper
Designed to run both locally and nightly via GitHub Actions (.github/workflows/weekly_trip_sync.yml).

Probes ONLY our 7 locked-in hotels (+ La Vista RO plan on the same Stop 2 hotel):
  - Stop 1 (1A): Haneda Excel Hotel Tokyu (1N, Official Tokyu Hotels Tripla)
  - Stop 2 (2A_BF / 2A_RO): La Vista Furano Hills (2N, Official Dormy Hotels)
  - Stop 3 (3B_STD): Takinoya Bekkan Tamanoyu (2N, Official 489pro JSON API)
  - Stop 4 (4A): The Lake View Toya Nonokaze Resort (2N, Official Noguchi Kanko Tripla)
  - Stop 5 (5A): TOKYU STAY Hakodate-Asaichi Akari no Yu (3N, Official Tokyu Stay)
  - Stop 6 (6A): THE GATE HOTEL Sapporo by HULIC (3N, Official DirectIn S4)
  - Stop 7 (7A): Hotel Gracery Ginza (3N, Official Fujita Kanko DirectIn S4)

For each locked hotel:
  - Finds max bookable window date (`last_bookable_date`).
  - If Oct 2027 target dates are OPEN: scrapes live Oct 2027 rates & ALL vacant room types (`status: "live"`).
  - If Oct 2027 target dates are CLOSED: scrapes the CLOSEST live bookable window for that exact number
    of nights & ALL vacant room types (`status: "estimate"`, tagged with exact proxy stay dates).
  - Writes the Single Source of Truth `rates` registry into `booking_windows_2027.json` consumed by
    both Trip Master Dashboard and Hotel Picker.
"""

import argparse
import ast
import calendar
import datetime as dt
import json
import os
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT_PATH = os.path.join(SCRIPT_DIR, "booking_windows_2027.json")

JST = dt.timezone(dt.timedelta(hours=9))
SGT = dt.timezone(dt.timedelta(hours=8))
TODAY_JST = dt.datetime.now(JST).date()


def make_driver(lang="en-US"):
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--disable-software-rasterizer")
    opts.add_argument("--disable-extensions")
    opts.add_argument("--disable-background-networking")
    opts.add_argument("--window-size=1440,2000")
    opts.add_argument(f"--lang={lang}")
    opts.add_argument("--blink-settings=imagesEnabled=false")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
    d = webdriver.Chrome(options=opts)
    d.set_page_load_timeout(35)
    return d


def fetch_text(driver, url, wait_sec=5.5, click_search_tokyustay=False, expand_d_reserve=False, scroll_tripla=False):
    try:
        is_tripla_url = "/booking/result" in url
        if is_tripla_url:
            driver.get("about:blank")
            time.sleep(0.4)
        driver.get(url)
        time.sleep(wait_sec)
        if is_tripla_url:
            # Give Tripla SPA one extra gentle settle wait if XHR hasn't painted yet (never spam refresh)
            body_low = (driver.execute_script("return document.body ? document.body.innerText : '';") or "").lower()
            if (
                "room information:" not in body_low
                and "sorry your search returned no available rooms" not in body_low
                and "other available rooms near this hotel" not in body_low
            ):
                time.sleep(3.0)
        if click_search_tokyustay:
            btns = driver.find_elements(By.XPATH, "//button[contains(translate(., 'search', 'SEARCH'), 'SEARCH')]")
            if btns:
                driver.execute_script("arguments[0].click();", btns[0])
                time.sleep(6.0)
            # Expand collapsed room lists ("Display all rooms") so Standard Twin / Corner Twin are visible
            exp_btns = driver.find_elements(By.XPATH, "//*[contains(text(), 'Display all rooms') or contains(text(), 'すべての部屋を表示')]")
            if exp_btns:
                for eb in exp_btns[:10]:
                    try:
                        driver.execute_script("arguments[0].click();", eb)
                        time.sleep(0.35)
                    except Exception:
                        pass
                time.sleep(1.2)
        if expand_d_reserve:
            # Expand collapsed plan lists on d-reserve.jp ("See more (+4)" / "もっと見る") so RO & BF plans render below Half Board
            for _ in range(2):
                more_btns = driver.find_elements(
                    By.XPATH,
                    "//*[(self::button or self::a or self::span or self::div) and (contains(., 'See more (+') or contains(., 'もっと見る'))]"
                )
                clicked = 0
                for mb in more_btns[:12]:
                    try:
                        if mb.is_displayed():
                            driver.execute_script("arguments[0].click();", mb)
                            clicked += 1
                            time.sleep(0.25)
                    except Exception:
                        pass
                if clicked:
                    time.sleep(0.8)
                else:
                    break
        if scroll_tripla:
            # Tripla lazy-loads only the top 2 rooms until scrolled; scroll until page height stabilizes
            prev_h = 0
            for _ in range(6):
                cur_h = driver.execute_script("return document.body ? document.body.scrollHeight : 0;") or 0
                if cur_h <= prev_h and prev_h > 0:
                    break
                prev_h = cur_h
                driver.execute_script("window.scrollTo(0, document.body.scrollHeight);")
                time.sleep(0.9)
        cu = driver.current_url or url
        ti = driver.title or ""
        res = driver.execute_script(
            """
            const txt = document.body ? document.body.innerText : '';
            const inputs = Array.from(document.querySelectorAll('input, select'))
              .map(el => String(el.value || '').trim())
              .filter(v => v && /202\\d|oct|nov|dec|jan|feb|mar|apr|may|jun|jul|aug|sep/i.test(v));
            return { txt, inputs: Array.from(new Set(inputs)).slice(0, 20) };
            """
        ) or {}
        txt = res.get("txt") or ""
        input_vals = res.get("inputs") or []
        return cu, ti, txt, input_vals
    except Exception as e:
        return url, "", f"__ERR__: {e}", []


def verify_target_date_rendered(target_ci, txt, input_vals=None):
    """
    Confirms the rendered DOM (visible text or form input values) actually echoes the
    requested check-in date rather than silently resetting to an earlier fallback date.
    """
    if not target_ci:
        return True
    haystack = (txt or "") + "\n" + " ".join(input_vals or [])
    mon_short = target_ci.strftime("%b")
    mon_full = target_ci.strftime("%B")
    d_pad = target_ci.strftime("%d")
    d_raw = str(target_ci.day)
    m_pad = target_ci.strftime("%m")
    m_raw = str(target_ci.month)
    y = str(target_ci.year)
    candidates = [
        f"{y}-{m_pad}-{d_pad}",
        f"{y}/{m_pad}/{d_pad}",
        f"{y}/{m_raw}/{d_raw}",
        f"{y}{m_pad}{d_pad}",
        f"{y}年{m_raw}月{d_raw}日",
        f"{y}年{m_pad}月{d_pad}日",
        f"{mon_short} {d_pad}, {y}",
        f"{mon_short} {d_raw}, {y}",
        f"{d_pad} {mon_short} {y}",
        f"{d_raw} {mon_short} {y}",
        f"{mon_full} {d_pad}, {y}",
        f"{mon_full} {d_raw}, {y}",
    ]
    low = haystack.lower()
    return any(c.lower() in low for c in candidates)


def extract_jpy_prices(txt):
    prices = []
    pat = r"(?:¥|￥|JPY)\s*([0-9]{1,3}(?:,[0-9]{3})+)|([0-9]{1,3}(?:,[0-9]{3})+)\s*(?:円|JPY|yen)"
    for m in re.finditer(pat, txt, re.I):
        raw = m.group(1) or m.group(2)
        try:
            v = int(raw.replace(",", ""))
            if 6000 <= v <= 700000:
                prices.append(v)
        except Exception:
            pass
    return sorted(set(prices))


def _parse_int_yen(s):
    m = re.search(r"([0-9]{1,3}(?:,[0-9]{3})+)", str(s or ""))
    if not m:
        return None
    try:
        return int(m.group(1).replace(",", ""))
    except Exception:
        return None


def _is_excluded_trap_plan(text):
    """Returns True for short-stay, day-use, or non-refundable trap plans."""
    low = str(text or "").lower()
    trap_markers = (
        "short-stay",
        "short stay",
        "day use",
        "day-use",
        "7:00 pm to 9:00 am",
        "non-refundable",
        "non refundable",
        "no refund",
        "no cancellation",
    )
    return any(m in low for m in trap_markers)


def _short_plan_tag(raw_title, is_member, fallback_tag=""):
    """Produces a compact plan tag (<= 26 chars) for dashboard display."""
    low = str(raw_title or "").lower()
    tier = "Member" if is_member else "Regular"
    if "member -10%" in str(fallback_tag).lower() and is_member:
        tier = "Member -10%"

    plan_part = ""
    if "early bird 90" in low or "90-day early" in low or "90d eb" in low:
        plan_part = "90d EB"
    elif "early bird 60" in low or "60-day early" in low or "60d eb" in low:
        plan_part = "EB60"
    elif "early bird 30" in low or "30-day early" in low or "30d eb" in low:
        plan_part = "EB30"
    elif "early bird 28" in low or "28 days in advance" in low:
        plan_part = "EB28"
    elif "early bird 14" in low or "14 days in advance" in low:
        plan_part = "EB14"
    elif "great deal" in low or "2 nights or more" in low or "2 or more nights" in low:
        plan_part = "2+ Nights"
    elif "simple stay" in low:
        plan_part = "Simple"
    elif "dormy inn standard" in low or "dormy std" in low:
        plan_part = "Dormy Std"
    elif "regular rate" in low:
        plan_part = "Regular Rate"

    if plan_part:
        if plan_part == "Dormy Std":
            return f"Dormy Std · {fallback_tag}".strip(" ·")[:26] if fallback_tag else "Dormy Std"
        if fallback_tag and fallback_tag.upper() in ("RO", "BF", "HB"):
            return f"{tier} · {plan_part}"[:26]
        return f"{tier} · {plan_part}"[:26]
    if fallback_tag:
        return str(fallback_tag)[:26]
    return tier[:26]


def _directin_s4_room_blocks(hotel_code, lines):
    """Splits a DirectIn S4 page into [(clean_room_name, raw_heading, block_lines), ...]."""
    heading_idxs = []
    for i, ln in enumerate(lines):
        low = ln.lower()
        if hotel_code in ("7A", "7D", "7E"):
            is_h = low.startswith("[non-smoking]") and len(ln) < 115
        elif hotel_code == "6A":
            is_h = (
                ("non-smoking" in low)
                and any(w in low for w in ["double", "twin", "triple", "force", "suite"])
                and len(ln) < 95
                and not low.startswith("type:")
            )
        else:
            is_h = ("non-smoking" in low and any(w in low for w in ["double", "twin", "triple"]) and len(ln) < 100)
        if is_h:
            heading_idxs.append(i)

    blocks = []
    for pos, start_i in enumerate(heading_idxs):
        end_i = heading_idxs[pos + 1] if pos + 1 < len(heading_idxs) else min(len(lines), start_i + 220)
        raw_h = lines[start_i]
        clean_h = re.sub(r"^\[non-smoking\]\s*", "", raw_h, flags=re.I)
        clean_h = clean_h.replace(", Non-Smoking", "").replace(", Non-smoking", "").replace(" Non-Smoking", "").replace(" Non-smoking", "").strip()
        blocks.append((clean_h, raw_h, lines[start_i:end_i]))
    return blocks


def _extract_directin_ro_price(block_lines):
    if any("no vacancies" in bl.lower() for bl in block_lines[:25]):
        return None
    # On DirectIn S4, every vacant room card header shows "Total" + lowest full-stay rate
    # (always the lowest Room-Only Member rate for that exact room).
    for bi in range(min(30, len(block_lines) - 1)):
        if block_lines[bi].lower() == "total":
            v = _parse_int_yen(block_lines[bi + 1])
            if v and 20000 <= v <= 450000:
                return v
    # Fallback: scan individual Room-Only plans if header Total was not present
    ro_prices = []
    for bi, bl in enumerate(block_lines):
        low = bl.lower()
        if "meals excluded" in low or ("room only" in low and "breakfast" not in low) or "plan(room only)" in low:
            ctx = " ".join(block_lines[max(0, bi - 5):min(len(block_lines), bi + 5)])
            if _is_excluded_trap_plan(ctx):
                continue
            for off in range(1, 14):
                idx = bi - off
                if idx < 0:
                    break
                if block_lines[idx].lower() in ("membership price", "total") and idx + 1 < len(block_lines):
                    v = _parse_int_yen(block_lines[idx + 1])
                    if v and 20000 <= v <= 450000:
                        ro_prices.append(v)
                        break
    return min(ro_prices) if ro_prices else None


def _extract_directin_bf_price(block_lines):
    if any("no vacancies" in bl.lower() for bl in block_lines[:25]):
        return None
    bf_prices = []
    for bi, bl in enumerate(block_lines):
        low = bl.lower()
        # Match Breakfast meal indicator or breakfast plan title, excluding dinner/voucher bundles
        is_bf_line = (
            low == "breakfast"
            or "breakfast included" in low
            or "breakfast buffet included" in low
            or "with breakfast" in low
        )
        if not is_bf_line:
            continue
        ctx = " ".join(block_lines[max(0, bi - 4):min(len(block_lines), bi + 4)]).lower()
        if any(bad in ctx for bad in ["gourmet", "drink", "voucher", "with dinner", "half board", "beer"]):
            continue
        if _is_excluded_trap_plan(ctx):
            continue
        # Look backward for Membership price first, then Total
        mem_v = None
        tot_v = None
        for off in range(1, 18):
            idx = bi - off
            if idx < 0:
                break
            cur_l = block_lines[idx].lower()
            if cur_l in ("book now", "details", "available plans："):
                break
            if cur_l == "membership price" and idx + 1 < len(block_lines) and mem_v is None:
                v = _parse_int_yen(block_lines[idx + 1])
                if v and 20000 <= v <= 450000:
                    mem_v = v
            elif cur_l == "total" and idx + 1 < len(block_lines) and tot_v is None:
                v = _parse_int_yen(block_lines[idx + 1])
                if v and 20000 <= v <= 450000:
                    tot_v = v
        chosen = mem_v or tot_v
        if chosen:
            bf_prices.append(chosen)
    return min(bf_prices) if bf_prices else None


def _d_reserve_room_blocks(lines):
    """Splits a d-reserve.jp (DirectIn classic, e.g. Furano Natulux) page into room blocks."""
    heading_idxs = []
    for i, ln in enumerate(lines):
        if ("◆" in ln and ("non-smoking" in ln.lower() or "㎡" in ln)) or (
            re.search(r"\d+\s*㎡", ln) and any(w in ln.lower() for w in ["double", "twin", "triple", "suite"]) and len(ln) < 95
        ):
            if "room capacity" not in ln.lower() and "example" not in ln.lower():
                heading_idxs.append(i)
    blocks = []
    for pos, start_i in enumerate(heading_idxs):
        end_i = heading_idxs[pos + 1] if pos + 1 < len(heading_idxs) else min(len(lines), start_i + 80)
        raw_h = lines[start_i]
        clean_h = re.sub(r"◆\s*Non-smoking\s*Room\s*◆", " ", raw_h, flags=re.I)
        clean_h = re.sub(r"[◆◇]+", " ", clean_h)
        clean_h = re.sub(r"\s+", " ", clean_h).strip()
        blocks.append((clean_h, lines[start_i:end_i]))
    return blocks


def _extract_d_reserve_meal_price(block_lines, meal="RO"):
    prices = []
    want_bf = str(meal).upper() == "BF"
    for bi, bl in enumerate(block_lines):
        low = bl.lower()
        if "2 meals" in low or "half board" in low or "steak" in low or "fondue" in low or "dinner" in low:
            continue
        is_match = (
            ("breakfast" in low) if want_bf else ("no meal" in low or "no meals" in low or "room only" in low or "without meals" in low)
        )
        if not is_match:
            continue
        for off in range(1, 5):
            if bi + off < len(block_lines):
                cand = block_lines[bi + off]
                if "total" in cand.lower() or "yen" in cand.lower() or "¥" in cand:
                    v = _parse_int_yen(cand)
                    if v and 8000 <= v <= 300000:
                        prices.append(v)
                        break
    return min(prices) if prices else None


def _format_proxy_range(ci_date, nights):
    """Formats a stay range like 'Aug 31–Sep 1, 2027' or 'Aug 25–27, 2027'."""
    if not ci_date:
        return ""
    if isinstance(ci_date, str):
        ci_date = dt.date.fromisoformat(ci_date)
    co_date = ci_date + dt.timedelta(days=int(nights))
    m1 = ci_date.strftime("%b")
    m2 = co_date.strftime("%b")
    if ci_date.year != co_date.year:
        return f"{m1} {ci_date.day}, {ci_date.year}–{m2} {co_date.day}, {co_date.year}"
    if ci_date.month == co_date.month:
        return f"{m1} {ci_date.day}–{co_date.day}, {ci_date.year}"
    return f"{m1} {ci_date.day}–{m2} {co_date.day}, {co_date.year}"


def _tripla_room_blocks(lines):
    """Splits a Tripla hotel results page (1A Tokyu Hotels, 4A Noguchi Kanko) into
    [(clean_room_name, is_smoking, plan_lines), ...].
    Strictly ignores nearby-hotel recommendations below 'Other available rooms near this hotel'.
    """
    end_limit = len(lines)
    start_limit = 0
    for i, ln in enumerate(lines):
        low = ln.lower()
        if "search results:" in low and start_limit == 0:
            start_limit = i + 1
        if "other available rooms near this hotel" in low:
            end_limit = i
            break
    scoped = lines[start_limit:end_limit]
    if not scoped:
        return []

    info_idxs = [i for i, ln in enumerate(scoped) if ln.lower() == "room information:"]
    if not info_idxs:
        return []

    boundaries = []
    for ri in info_idxs:
        b = 0
        for j in range(ri - 1, -1, -1):
            lj = scoped[j].lower()
            if lj in ("flight + room", "book", "filter", "sort", "show only available", "plans", "rooms") or lj.startswith("view all ") or lj.startswith("search results:"):
                b = j + 1
                break
        boundaries.append(b)

    blocks = []
    for idx_pos, ri in enumerate(info_idxs):
        seg_start = boundaries[idx_pos]
        seg_end = boundaries[idx_pos + 1] if idx_pos + 1 < len(boundaries) else len(scoped)
        title = ""
        for j in range(seg_start, ri):
            cand = scoped[j].strip()
            clow = cand.lower()
            if not cand or len(cand) < 4:
                continue
            if clow.startswith("■") or clow.startswith("only ") or clow in ("previous slide", "next slide", "recommended") or re.match(r"^\d+\s*/\s*\d+$", cand):
                continue
            title = cand
            break
        if not title:
            continue

        is_smoking = ("[smoking]" in title.lower()) or ("smoking" in title.lower() and "non-smoking" not in title.lower() and "no smoking" not in title.lower())
        clean_title = re.sub(r"^\[(?:non-smoking|smoking)\]\s*", "", title, flags=re.I)
        clean_title = re.sub(r"\s*\([^)]*(?:non-smoking|smoking|people)[^)]*\)", lambda m: re.sub(r"/\s*non-smoking|non-smoking\s*/?", "", m.group(0), flags=re.I), clean_title, flags=re.I)
        clean_title = re.sub(r"\(\s*\)", "", clean_title)
        clean_title = re.sub(r"\s+", " ", clean_title).strip(" -/·")

        # Append room size from `Room size: XX m2` if not already in title
        size_ln = scoped[ri + 1] if ri + 1 < len(scoped) else ""
        sz_m = re.search(r"room size:\s*(\d+(?:\.\d+)?)\s*m2", size_ln, re.I)
        if sz_m and not re.search(r"\d+\s*(?:m²|㎡|m2)", clean_title, re.I):
            clean_title = f"{clean_title} ({sz_m.group(1)} m²)"

        plan_lines = scoped[ri:seg_end]
        blocks.append((clean_title, is_smoking, plan_lines))

    non_smoking = [b for b in blocks if not b[1]]
    return non_smoking if non_smoking else blocks


def _extract_tripla_room_price(plan_lines, hotel_code, meal="RO"):
    """Extracts the lowest matching Membership (fallback Regular) full-stay JPY total from a Tripla room card."""
    want_bf = str(meal).upper() == "BF"
    want_hb = str(meal).upper() == "HB" or hotel_code == "4A"

    detail_idxs = [i for i, ln in enumerate(plan_lines) if ln.lower() == "show plan details"]
    plan_info_idxs = [i for i, ln in enumerate(plan_lines) if ln.lower() == "plan information"]
    use_plan_info = (hotel_code == "7C" and bool(plan_info_idxs)) or (len(plan_info_idxs) > len(detail_idxs))

    if not detail_idxs and not use_plan_info:
        # Fallback: scan directly for Membership Rate / Regular Rate
        mem_p, reg_p = None, None
        for i, ln in enumerate(plan_lines):
            low = ln.lower()
            if low == "membership rate" and i + 1 < len(plan_lines):
                v = _parse_int_yen(plan_lines[i + 1])
                if v and 8000 <= v <= 700000 and (mem_p is None or v < mem_p):
                    mem_p = v
            elif low == "regular rate" and i + 1 < len(plan_lines):
                v = _parse_int_yen(plan_lines[i + 1])
                if v and 8000 <= v <= 700000 and (reg_p is None or v < reg_p):
                    reg_p = v
        if mem_p:
            return mem_p, "Member rate"
        if reg_p:
            return reg_p, "Regular rate"
        return None, ""

    preferred = []
    secondary = []
    skip_title_exact = {"show plan details", "recommended", "notification from the facility", "book", "room information:"}

    if use_plan_info:
        anchors = []
        for pi in plan_info_idxs:
            t_idx = pi
            title = ""
            for j in range(pi - 1, max(-1, pi - 5), -1):
                cand = plan_lines[j].strip()
                clow = cand.lower()
                if not cand or clow in skip_title_exact or clow.startswith("save ¥") or clow.startswith("save ￥"):
                    continue
                if re.match(r"^(?:view all \d+ plans|price for |\(|¥|￥|regular rate|membership rate|free cancellation|online pre-payment|wifi:)", clow):
                    break
                title = cand
                t_idx = j
                break
            anchors.append((pi, t_idx, title))

        plan_slices = []
        for pos, (pi, _t_idx, title) in enumerate(anchors):
            next_start = anchors[pos + 1][1] if pos + 1 < len(anchors) else len(plan_lines)
            if next_start <= pi:
                next_start = anchors[pos + 1][0] if pos + 1 < len(anchors) else len(plan_lines)
            plan_slices.append((title, plan_lines[pi:next_start]))
    else:
        plan_slices = []
        for pos, di in enumerate(detail_idxs):
            title = plan_lines[di - 1] if di > 0 else ""
            next_di = detail_idxs[pos + 1] - 1 if pos + 1 < len(detail_idxs) else len(plan_lines)
            plan_slices.append((title, plan_lines[di:next_di]))

    for title, chunk in plan_slices:
        chunk_low = (title + "\n" + "\n".join(chunk)).lower()

        mem_p, reg_p = None, None
        for ci, cln in enumerate(chunk):
            cl = cln.lower()
            if cl == "membership rate" and ci + 1 < len(chunk):
                v = _parse_int_yen(chunk[ci + 1])
                if v and 8000 <= v <= 700000:
                    mem_p = v
            elif cl == "regular rate" and ci + 1 < len(chunk):
                v = _parse_int_yen(chunk[ci + 1])
                if v and 8000 <= v <= 700000:
                    reg_p = v
        chosen = mem_p or reg_p
        if not chosen:
            continue
        if _is_excluded_trap_plan(title + "\n" + "\n".join(chunk)):
            continue
        is_mem = mem_p is not None
        tier = "Member" if is_mem else "Regular"
        ptag = _short_plan_tag(title, is_mem, tier)

        if want_hb:
            is_buffet = ("buffet" in chunk_low or "le vent" in chunk_low) and ("breakfast" in chunk_low and "dinner" in chunk_low)
            is_any_hb = ("meals: breakfast, dinner" in chunk_low) or ("breakfast" in chunk_low and "dinner" in chunk_low)
            if is_buffet:
                preferred.append((chosen, f"HB Buffet · {ptag}"))
            elif is_any_hb:
                secondary.append((chosen, f"HB · {ptag}"))
            else:
                secondary.append((chosen, ptag))
        elif want_bf:
            no_meal = ("without meals" in chunk_low) or ("meals not included" in chunk_low) or ("room only" in chunk_low)
            is_bf = ("breakfast" in chunk_low) and not no_meal and ("dinner" not in chunk_low)
            if is_bf:
                preferred.append((chosen, f"BF · {ptag}"))
        else:
            # Room Only (e.g. 1A Haneda Excel, 7C Sotetsu Sanchome)
            is_ro = (
                "meals not included" in chunk_low
                or "stay without meals" in chunk_low
                or "without meals" in chunk_low
                or "room only" in chunk_low
            ) or (
                "meals: breakfast" not in chunk_low
                and "breakfast included" not in chunk_low
                and "breakfast" not in chunk_low
                and "dinner" not in chunk_low
            )
            if is_ro:
                preferred.append((chosen, f"RO · {ptag}"))
            else:
                secondary.append((chosen, ptag))

    pool = preferred if preferred else secondary
    if not pool:
        return None, ""
    pool.sort(key=lambda x: x[0])
    return pool[0]


def extract_matched_room_total(engine, hotel_code, txt, target_ci, nights, pax, meal="RO"):
    """
    Extracts the true full-stay room-total JPY (for all `nights` and all `pax` in 1 room)
    for our exact target room type and meal plan on Official hotel booking engines.
    Returns (total_jpy_or_None, matched_label_str).
    """
    if not txt:
        return None, ""
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    want_bf = str(meal).upper() == "BF"

    # 1. Dormy Hotels (Stop 2 La Vista Furano - 2A_BF & 2A_RO): calendar displays per-person per-night rates
    if engine == "dormy":
        is_ro = (hotel_code == "2A_RO") or (not want_bf and hotel_code != "2A_BF")
        meal_tag = "RO" if is_ro else "BF"
        target_kw = "deluxe twin" if pax >= 3 else "hollywood twin"
        alt_kw = "デラックスツイン" if pax >= 3 else "ハリウッドツイン"
        start_idx = None
        for i, ln in enumerate(lines):
            low = ln.lower()
            if target_kw in low or alt_kw in ln:
                start_idx = i
                break
        if start_idx is None:
            return None, ""
        block = lines[start_idx:min(len(lines), start_idx + 55)]
        per_person_sum = 0
        matched_nights = 0
        for k in range(nights):
            d = target_ci + dt.timedelta(days=k)
            date_pats = [f"{d.month}/{d.day}", f"{d.strftime('%B')} {d.day}", f"{d.month}月{d.day}日"]
            found_p = None
            for bi, bl in enumerate(block):
                if any(dp.lower() in bl.lower() for dp in date_pats):
                    for off in range(0, 3):
                        if bi + off < len(block):
                            v = _parse_int_yen(block[bi + off])
                            if v and 7000 <= v <= 150000:
                                found_p = v
                                break
                    if found_p:
                        break
            if found_p:
                per_person_sum += found_p
                matched_nights += 1
        if matched_nights == nights and per_person_sum > 0:
            total = per_person_sum * pax
            room_lbl = f"Deluxe Twin 36 m² ({meal_tag})" if pax >= 3 else f"Hollywood Twin 18 m² ({meal_tag})"
            return total, f"{room_lbl} · {nights}N Official total"
        return None, ""

    # 2. DirectIn Classic / d-reserve.jp (Stop 2B Furano Natulux - both RO & BF on same page!)
    if engine == "d_reserve":
        blocks = _d_reserve_room_blocks(lines)
        meal_tag = "BF" if want_bf else "RO"
        if pax >= 3:
            prefs = [("supreme twin", "Supreme Twin 39 m²"), ("utility twin", "Utility Twin 36 m²")]
        elif pax == 1:
            prefs = [("economy double", "Economy Double 16 m²"), ("casual double", "Casual Double 16 m²"), ("standard double", "Standard Double 18 m²")]
        else:
            prefs = [("standard twin", "Standard Twin 22 m²"), ("casual twin", "Casual Twin 18 m²")]
        for kw, nice_lbl in prefs:
            for clean_h, blk in blocks:
                if kw in clean_h.lower():
                    p = _extract_d_reserve_meal_price(blk, meal=meal_tag)
                    if p:
                        return p, f"{nice_lbl} ({meal_tag}, Member)"
        # Fallback to lowest vacant room matching requested meal
        best_p, best_lbl = None, ""
        for clean_h, blk in blocks:
            p = _extract_d_reserve_meal_price(blk, meal=meal_tag)
            if p and (best_p is None or p < best_p):
                best_p = p
                best_lbl = f"{clean_h} ({meal_tag}, Member)"
        return best_p, best_lbl

    # 3. Tokyu Stay (Stop 5 Hakodate): displays full stay total incl. tax under each plan + room
    if engine == "tokyustay":
        if pax >= 3:
            room_kws = [("corner twin", "Corner Twin 33 m²")]
        elif pax == 1:
            room_kws = [("comfort double", "Comfort Double 16 m²"), ("standard double", "Standard Double 19 m²")]
        else:
            room_kws = [("standard twin", "Standard Twin 19 m²")]
        for room_kw, rname in room_kws:
            cur_is_bf = False
            cur_plan_title = ""
            best_price = None
            best_label = ""
            for i, ln in enumerate(lines):
                low = ln.lower()
                if ln.startswith("[") and len(ln) > 18 and any(w in low for w in ["plan", "stay", "night", "early", "rate"]):
                    cur_is_bf = ("breakfast" in low or "朝食" in ln)
                    cur_plan_title = ln
                    continue
                if room_kw in low and (cur_is_bf == want_bf):
                    if _is_excluded_trap_plan(cur_plan_title):
                        continue
                    mem_p = None
                    reg_p = None
                    for j in range(i + 1, min(len(lines), i + 18)):
                        lj = lines[j].lower()
                        if j > i + 1 and (
                            ("room【" in lj or "room[" in lj or ("㎡" in lines[j] and "room" in lj))
                            or (lines[j].startswith("[") and len(lines[j]) > 18 and any(w in lj for w in ["plan", "stay", "night", "early", "rate"]))
                        ):
                            break
                        if "membership price" in lj and mem_p is None:
                            for k in range(j, min(len(lines), j + 4)):
                                v = _parse_int_yen(lines[k])
                                if v and 12000 <= v <= 400000:
                                    mem_p = v
                                    break
                        elif "regular price" in lj and reg_p is None:
                            for k in range(j, min(len(lines), j + 4)):
                                v = _parse_int_yen(lines[k])
                                if v and 12000 <= v <= 400000:
                                    reg_p = v
                                    break
                    chosen = mem_p or reg_p
                    if chosen and (best_price is None or chosen < best_price):
                        best_price = chosen
                        tier = "Member -10%" if mem_p else "Regular"
                        mtag = "BF" if want_bf else "RO"
                        ptag = _short_plan_tag(cur_plan_title, bool(mem_p), tier)
                        best_label = f"{rname} ({mtag}, {ptag})"
            if best_price:
                return best_price, best_label
        return None, ""

    # 4. DirectIn S4 (Stop 6 THE GATE Sapporo, Stop 7A Gracery Ginza, Stop 7D remm Kyobashi, Stop 7E remm Hibiya)
    if engine == "directin_s4":
        blocks = _directin_s4_room_blocks(hotel_code, lines)
        price_fn = _extract_directin_bf_price if want_bf else _extract_directin_ro_price
        mtag = "BF" if want_bf else "RO"

        if hotel_code == "6A":
            if pax >= 3:
                for clean_h, _, blk in blocks:
                    if "scenic hollywood triple" in clean_h.lower():
                        p = price_fn(blk)
                        if p:
                            return p, f"Scenic Hollywood Triple 31 m² ({mtag}, Member 90d EB)"
            else:
                for pref_kw, lbl in [
                    ("essential hollywood twin", f"Essential Hollywood Twin 26 m² ({mtag}, Member 90d EB)"),
                    ("essential twin", f"Essential Twin 26 m² ({mtag}, Member 90d EB)"),
                ]:
                    for clean_h, _, blk in blocks:
                        if pref_kw in clean_h.lower() and "universal" not in clean_h.lower():
                            p = price_fn(blk)
                            if p:
                                return p, lbl
                best_p, best_lbl = None, ""
                for clean_h, _, blk in blocks:
                    if "twin" in clean_h.lower() and "universal" not in clean_h.lower():
                        p = price_fn(blk)
                        if p and (best_p is None or p < best_p):
                            best_p = p
                            best_lbl = f"{clean_h} (Essential Twin sold out · {mtag} Member)"
                return best_p, best_lbl

        if hotel_code == "7A":
            if pax >= 3:
                for clean_h, _, blk in blocks:
                    if "standard triple" in clean_h.lower():
                        p = price_fn(blk)
                        if p:
                            return p, f"Standard Triple 23 m² ({mtag}, Member 60d EB)"
            else:
                for clean_h, raw_h, blk in blocks:
                    low = raw_h.lower()
                    if "[non-smoking] twin (23" in low or ("standard twin" in low and "sofa" not in low and "executive" not in low):
                        p = price_fn(blk)
                        if p:
                            return p, f"Standard Twin 23 m² ({mtag}, Member 60d EB)"

        if hotel_code == "7D":
            if pax == 1:
                prefs = [("inside semi-double", f"Inside Semi-Double 15 m² ({mtag}, Member)"), ("economy double", f"Economy Double 15 m² ({mtag}, Member)")]
            else:
                prefs = [("economy twin", f"Economy Twin 18.4 m² ({mtag}, Member)"), ("casual twin", f"Casual Twin 21.8 m² ({mtag}, Member)"), ("twin", f"Twin ({mtag}, Member)")]
            for kw, lbl in prefs:
                for clean_h, _, blk in blocks:
                    if kw in clean_h.lower():
                        p = price_fn(blk)
                        if p:
                            return p, lbl

        if hotel_code == "7E":
            if pax == 1:
                prefs = [("semi-double", f"Semi-Double 15 m² ({mtag}, Member)"), ("economy double", f"Economy Double 15.1 m² ({mtag}, Member)"), ("double", f"Double ({mtag}, Member)")]
            else:
                prefs = [("twin", f"Twin ({mtag}, Member)"), ("economy double", f"Economy Double 15.1 m² ({mtag}, Member)")]
            for kw, lbl in prefs:
                for clean_h, _, blk in blocks:
                    if kw in clean_h.lower():
                        p = price_fn(blk)
                        if p:
                            return p, lbl

    # 5. Tripla (Stop 1 Haneda Excel & Stop 4 Nonokaze Resort): structured room-card matching
    if engine == "tripla":
        blocks = _tripla_room_blocks(lines)
        eff_meal = "HB" if hotel_code == "4A" else meal
        if hotel_code == "1A":
            if pax >= 3:
                prefs = [
                    (["triple", "トリプル"], "29 m² Triple (RO · TCM Member)"),
                    (["superior twin", "excel twin", "twin"], "Twin + Extra Bed (RO · TCM Member)"),
                ]
            elif pax == 1:
                prefs = [
                    (["excel single", "single"], "19 m² Excel Single (RO · TCM Member)"),
                    (["double"], "Double (RO · TCM Member)"),
                ]
            else:
                prefs = [
                    (["standard twin"], "23 m² Standard Twin (RO · TCM Member)"),
                    (["superior twin", "excel twin", "twin"], "Twin (RO · TCM Member)"),
                ]
        elif hotel_code == "4A":
            if pax >= 3:
                prefs = [
                    (["nonokaze club", "japanese-western"], "56 m² Nonokaze Club Jap-West (HB Buffet · N Point -5%)"),
                    (["nonokaze club", "56"], "56 m² Nonokaze Club (HB Buffet · N Point -5%)"),
                    (["nonokaze club"], "Nonokaze Club (HB Buffet · N Point -5%)"),
                ]
            else:
                prefs = [
                    (["nonokaze club", "deluxe twin"], "56 m² Nonokaze Club Deluxe Twin (HB Buffet · N Point -5%)"),
                    (["nonokaze club", "56"], "56 m² Nonokaze Club (HB Buffet · N Point -5%)"),
                    (["nonokaze club"], "Nonokaze Club (HB Buffet · N Point -5%)"),
                ]
        elif hotel_code == "7C":
            if pax >= 3:
                prefs = [
                    (["connecting"], "Connecting Room (RO · Sotetsu Official)"),
                ]
            elif pax == 1:
                prefs = [
                    (["comfort", "double"], "15.3 m² Comfort Double (RO · Sotetsu Official)"),
                    (["double"], "Double Room (RO · Sotetsu Official)"),
                    (["single"], "Single Room (RO · Sotetsu Official)"),
                ]
            else:
                prefs = [
                    (["twin", "superior"], "18.6 m² Superior Twin (RO · Sotetsu Official)"),
                    (["twin"], "Twin Room (RO · Sotetsu Official)"),
                ]
        else:
            prefs = []

        for req_kws, nice_lbl in prefs:
            matched_cands = []
            for r_title, _, pl_lines in blocks:
                rlow = r_title.lower()
                if hotel_code == "4A" and "suite" in rlow and "suite" not in " ".join(req_kws):
                    continue
                if all(k in rlow for k in req_kws) or (len(req_kws) > 1 and hotel_code == "1A" and any(k in rlow for k in req_kws)):
                    p_val, p_note = _extract_tripla_room_price(pl_lines, hotel_code, meal=eff_meal)
                    if p_val:
                        matched_cands.append((p_val, f"{r_title} ({p_note})"))
            if matched_cands:
                matched_cands.sort(key=lambda x: x[0])
                return matched_cands[0]

        # Strict sold-out guard for 7C: never fall back to a non-connecting room (3p) or Double room (2p)
        if hotel_code == "7C" and pax >= 2:
            return None, ""

        # Fallback: lowest available room on Tripla page
        all_cands = []
        for r_title, _, pl_lines in blocks:
            p_val, p_note = _extract_tripla_room_price(pl_lines, hotel_code, meal=eff_meal)
            if p_val:
                all_cands.append((p_val, f"{r_title} ({p_note})"))
        if all_cands:
            all_cands.sort(key=lambda x: x[0])
            return all_cands[0]
        return None, ""

    # 6. Super Hotel ihonex3 (Stop 7B once Oct 2027 opens)
    if engine == "ihonex3":
        kws = ["connecting", "suite"] if pax >= 3 else (["standard double", "double"] if pax == 1 else ["deluxe twin", "hollywood twin", "twin"])
        best_p = None
        for i, ln in enumerate(lines):
            low = ln.lower()
            if any(k in low for k in kws):
                chunk = "\n".join(lines[i:min(len(lines), i + 25)])
                ps = extract_jpy_prices(chunk)
                if ps and (best_p is None or ps[0] < best_p):
                    best_p = ps[0]
        if best_p:
            mtag = "BF" if want_bf else "RO"
            lbl = "Connecting Suite 24 m²" if pax >= 3 else ("Standard Double" if pax == 1 else "Deluxe Twin 17 m²")
            return best_p, f"{lbl} ({mtag}, Super Hotel Official)"

    return None, ""


def extract_all_room_options(engine, hotel_code, txt, target_ci, nights, pax, meal="RO"):
    """
    Scrapes ALL vacant room types and their lowest full-stay JPY totals on an open Official page
    so users can freely pick any substitute room (e.g. Double vs Classy Twin) in the dashboard & picker UI.
    Returns list of dicts sorted by total_jpy ascending: [{"name": str, "total_jpy": int, "plan_note": str}]
    """
    if not txt:
        return []
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    best_by_name = {}
    want_bf = str(meal).upper() == "BF"

    def _record(name, total_jpy, plan_note="", regular_jpy=None):
        clean = re.sub(r"\s+", " ", str(name or "")).strip()
        if not clean or not total_jpy or total_jpy < 8000 or total_jpy > 700000:
            return
        if clean not in best_by_name or total_jpy < best_by_name[clean]["total_jpy"]:
            rec = {"name": clean, "total_jpy": int(total_jpy), "plan_note": plan_note}
            if regular_jpy and int(regular_jpy) > int(total_jpy):
                rec["regular_jpy"] = int(regular_jpy)
            best_by_name[clean] = rec

    # 1. Dormy Hotels (Stop 2A_BF & 2A_RO): per-person calendar per room card -> compute full stay total (sum * pax)
    if engine == "dormy":
        is_ro = (hotel_code == "2A_RO") or (not want_bf and hotel_code != "2A_BF")
        mtag = "RO" if is_ro else "BF"
        jp_name_map = [
            ("ハリウッドツイン", "Hollywood Twin Room"),
            ("デラックスツイン", "Deluxe Twin Room"),
            ("スーペリアツイン", "Superior Twin Room"),
            ("ユニバーサル", "Universal Room"),
            ("フォース", "Quadruple Room"),
            ("クイーン", "Queen Room"),
            ("ダブル", "Double Room"),
            ("ツイン", "Twin Room"),
        ]
        for i, ln in enumerate(lines):
            low = ln.lower()
            is_en_hdr = (
                ("non-smoking" in low or "smoking" in low)
                and not low.startswith("type:")
                and len(ln) <= 95
                and (re.search(r"room\b", low) or any(w in low for w in ["twin", "queen", "double", "quad", "universal"]))
            )
            is_jp_hdr = (
                ("禁煙" in ln or "喫煙" in ln)
                and "タイプ" not in ln and "広さ" not in ln
                and len(ln) <= 60
                and any(k in ln for k, _ in jp_name_map)
            )
            if is_en_hdr or is_jp_hdr:
                block = lines[i:min(len(lines), i + 55)]
                per_person_sum = 0
                matched_nights = 0
                for k in range(nights):
                    d = target_ci + dt.timedelta(days=k)
                    date_pats = [f"{d.month}/{d.day}", f"{d.strftime('%B')} {d.day}", f"{d.month}月{d.day}日"]
                    found_p = None
                    for bi, bl in enumerate(block):
                        if any(dp.lower() in bl.lower() for dp in date_pats):
                            for off in range(0, 3):
                                if bi + off < len(block):
                                    v = _parse_int_yen(block[bi + off])
                                    if v and 7000 <= v <= 150000:
                                        found_p = v
                                        break
                            if found_p:
                                break
                    if found_p:
                        per_person_sum += found_p
                        matched_nights += 1
                if matched_nights == nights and per_person_sum > 0:
                    disp = ln
                    if is_jp_hdr and not is_en_hdr:
                        for jkw, en_lbl in jp_name_map:
                            if jkw in ln:
                                disp = f"Non-Smoking {en_lbl}" if "禁煙" in ln else en_lbl
                                break
                    else:
                        disp = re.sub(r"\s*\*.*$", "", disp).strip()
                    next_ln = block[1] if len(block) > 1 else ""
                    sz_m = re.search(r"(?:Size:\s*(\d+)[^\d]*square|(\d+)\s*(?:㎡|m²))", next_ln, re.I)
                    sz_val = (sz_m.group(1) or sz_m.group(2)) if sz_m else None
                    lbl = f"{disp} ({sz_val} m²)" if sz_val and f"{sz_val} m" not in disp else disp
                    _record(lbl, per_person_sum * pax, f"{mtag} · {nights}N Official total")

    # 2. DirectIn Classic / d-reserve.jp (Stop 2B Furano Natulux): RO & BF on same page
    elif engine == "d_reserve":
        mtag = "BF" if want_bf else "RO"
        for clean_h, blk in _d_reserve_room_blocks(lines):
            p = _extract_d_reserve_meal_price(blk, meal=mtag)
            if p:
                _record(clean_h, p, f"{mtag} · Member rate")

    # 3. Tokyu Stay (Stop 5): Room-Only (or BF) plans across all expanded rooms
    elif engine == "tokyustay":
        cur_is_bf = False
        cur_plan_title = ""
        mtag = "BF" if want_bf else "RO"
        for i, ln in enumerate(lines):
            low = ln.lower()
            if ln.startswith("[") and len(ln) > 18 and any(w in low for w in ["plan", "stay", "night", "early", "rate"]):
                cur_is_bf = ("breakfast" in low or "朝食" in ln)
                cur_plan_title = ln
                continue
            if ("room【" in low or "room[" in low or ("㎡" in ln and "room" in low)) and (cur_is_bf == want_bf):
                if _is_excluded_trap_plan(cur_plan_title):
                    continue
                mem_p = None
                reg_p = None
                for j in range(i + 1, min(len(lines), i + 18)):
                    lj = lines[j].lower()
                    if j > i + 1 and (
                        ("room【" in lj or "room[" in lj or ("㎡" in lines[j] and "room" in lj))
                        or (lines[j].startswith("[") and len(lines[j]) > 18 and any(w in lj for w in ["plan", "stay", "night", "early", "rate"]))
                    ):
                        break
                    if "membership price" in lj and mem_p is None:
                        for k in range(j, min(len(lines), j + 4)):
                            v = _parse_int_yen(lines[k])
                            if v and 12000 <= v <= 400000:
                                mem_p = v
                                break
                    elif "regular price" in lj and reg_p is None:
                        for k in range(j, min(len(lines), j + 4)):
                            v = _parse_int_yen(lines[k])
                            if v and 12000 <= v <= 400000:
                                reg_p = v
                                break
                chosen = mem_p or reg_p
                if chosen:
                    short_name = ln.split("／")[0].replace("【Non-smoking】", " ").strip()
                    sz_m = re.search(r"(\d+)\s*㎡", ln)
                    if sz_m and f"{sz_m.group(1)}" not in short_name:
                        short_name = f"{short_name} ({sz_m.group(1)} m²)"
                    tier = "Member -10%" if mem_p else "Regular"
                    ptag = _short_plan_tag(cur_plan_title, bool(mem_p), tier)
                    _record(short_name, chosen, f"{mtag} · {ptag}", regular_jpy=reg_p if (mem_p and reg_p and reg_p > chosen) else None)

    # 4. DirectIn S4 (Stop 6 THE GATE, Stop 7A Gracery, Stop 7D remm Kyobashi, Stop 7E remm Hibiya)
    elif engine == "directin_s4":
        price_fn = _extract_directin_bf_price if want_bf else _extract_directin_ro_price
        note_lbl = "BF · Lowest Member rate" if want_bf else "RO · Lowest Member rate"
        for clean_h, _, blk in _directin_s4_room_blocks(hotel_code, lines):
            v = price_fn(blk)
            if v:
                _record(clean_h, v, note_lbl)

    # 5. Tripla (Stop 1 Haneda Excel & Stop 4 Nonokaze Resort)
    elif engine == "tripla":
        eff_meal = "HB" if hotel_code == "4A" else meal
        for r_title, _, pl_lines in _tripla_room_blocks(lines):
            p_val, p_note = _extract_tripla_room_price(pl_lines, hotel_code, meal=eff_meal)
            if p_val:
                _record(r_title, p_val, p_note or "Official rate")

    # 6. ihonex3 fallback
    elif engine == "ihonex3":
        for i, ln in enumerate(lines):
            low = ln.lower()
            if any(w in low for w in ["twin", "triple", "double", "single", "connecting", "club", "spa", "japanese", "western"]) and 8 <= len(ln) <= 95:
                if any(bad in low for bad in ["search", "select", "filter", "button", "price", "currency"]):
                    continue
                ps = extract_jpy_prices("\n".join(lines[i:min(len(lines), i + 25)]))
                if ps:
                    _record(ln, ps[0], "Official lowest rate")

    opts = sorted(best_by_name.values(), key=lambda x: x["total_jpy"])
    return opts[:12]


def detect_availability(channel_engine, url_cur, txt, target_ci=None, input_vals=None):
    if not txt or txt.startswith("__ERR__"):
        return False, [], txt[:160], False

    if "アクセスが拒否されました" in txt or "forbidden. the page you attempted" in txt.lower():
        return False, [], "waf_blocked_cloud_ip", False

    prices = extract_jpy_prices(txt)
    lower = txt.lower()
    date_echoed = verify_target_date_rendered(target_ci, txt, input_vals)

    neg_phrases = [
        "sorry your search returned no available rooms",
        "no rooms available",
        "there are no available rooms",
        "no available plans",
        "no plans available",
        "we couldn't find any available rooms",
        "couldn't find any rooms",
        "no properties available",
        "条件に一致するプランがありません",
        "該当するプランがありません",
        "空室が見つかりませんでした",
        "現在販売中のプランはありません",
        "予約可能なプランがありません",
        "ご希望の条件に合うプランが見つかりませんでした",
        "お部屋が見つかりませんでした",
        "指定された日付は予約できません",
        "予約受付期間外",
        "対象プランがありません",
        "the page you are looking for could not be found",
    ]

    def finalize(is_open, p_list, note):
        if is_open and target_ci and not date_echoed:
            return False, [], f"date_echo_missing ({note})", False
        return is_open, p_list, note, date_echoed

    if channel_engine == "tripla":
        if "/booking/result" not in url_cur:
            return False, [], "redirected_away", date_echoed
        cut_marker = "other available rooms near this hotel"
        cut_pos = lower.find(cut_marker)
        scoped_txt = txt[:cut_pos] if cut_pos != -1 else txt
        scoped_low = scoped_txt.lower()
        if "sorry your search returned no available rooms" in scoped_low:
            return False, [], "no_rooms_msg", date_echoed
        scoped_prices = extract_jpy_prices(scoped_txt)
        m_res = re.search(r"search results:\s*([1-9]\d*)\s*room", scoped_low)
        has_room_card = "room information:" in scoped_low
        if (m_res or has_room_card) and len(scoped_prices) > 0:
            return finalize(True, scoped_prices, f"rooms={m_res.group(1) if m_res else '?'} prices={scoped_prices[:4]}")
        if any(p in scoped_low for p in neg_phrases):
            return False, [], "no_rooms_msg", date_echoed
        return False, [], "no_rooms_this_hotel", date_echoed

    if channel_engine == "directin_s4":
        if any(p in lower for p in neg_phrases):
            return False, [], "no_rooms_msg", date_echoed
        has_room = len(prices) > 0 and ("jpy" in lower or "¥" in txt or "円" in txt)
        return finalize(has_room, prices, f"prices={prices[:4]}")

    if channel_engine == "d_reserve":
        if any(p in lower for p in neg_phrases) or "no matching" in lower:
            return False, [], "no_rooms_msg", date_echoed
        has_room = len(prices) > 0 and ("add to cart" in lower or "members only" in lower or "twin" in lower or "double" in lower)
        # d-reserve echoes dates in URL param lodgingDateFrom=YYYYMMDD & date inputs
        d_ok = date_echoed or (target_ci and f"lodgingdatefrom={target_ci.strftime('%Y%m%d')}" in url_cur.lower())
        if has_room and target_ci and not d_ok:
            return False, [], "date_echo_missing", False
        return has_room, prices, f"prices={prices[:4]}", bool(d_ok)

    if channel_engine == "ihonex3":
        if any(p in lower for p in neg_phrases) or "cannot be accepted" in lower or "no matching" in lower or "no plan" in lower:
            return False, [], "no_rooms_msg", date_echoed
        has_room = len(prices) > 0 and ("twin" in lower or "double" in lower or "room" in lower)
        return finalize(has_room, prices, f"prices={prices[:4]}")

    if channel_engine == "dormy":
        if "error-404" in url_cur or any(p in lower for p in neg_phrases):
            return False, [], "no_rooms_or_404", date_echoed
        has_room = len(prices) > 0 and ("ツイン" in txt or "twin" in lower or "プラン" in txt or "デラックス" in txt or "room" in lower)
        return finalize(has_room, prices, f"prices={prices[:4]}")

    if channel_engine == "tokyustay":
        if len(prices) > 0 and ("plan" in lower or "twin" in lower or "corner" in lower or "member" in lower):
            return finalize(True, prices, f"prices={prices[:4]}")
        if any(p in lower for p in neg_phrases):
            return False, [], "no_rooms_msg", date_echoed
        return False, [], f"len={len(txt)}", date_echoed

    if channel_engine == "japanican":
        if any(p in lower for p in ["we couldn't find", "no rooms available", "check-in date is too far", "cannot be booked"]):
            return False, [], "no_rooms_msg", date_echoed
        if len(prices) > 0:
            note = f"prices={prices[:4]}"
            if "room types have already sold out" in lower or "we're sold out for your dates" in lower:
                note += " (some room types sold out)"
            return finalize(True, prices, note)
        if "sold out" in lower or "unavailable" in lower:
            return False, [], "sold_out", date_echoed
        return False, [], "no_prices", date_echoed

    if channel_engine == "ikyu":
        return False, [], "waf_blocked_cloud_ip", False

    if channel_engine == "tripcom":
        return False, [], "bot_check_cloud_ip", False

    return finalize(len(prices) > 0, prices, f"prices={prices[:4]}")


def build_url(channel_cfg, ci_date, nights, pax):
    co_date = ci_date + dt.timedelta(days=nights)
    return channel_cfg["url_template"].format(
        ci_dash=ci_date.strftime("%Y-%m-%d"),
        co_dash=co_date.strftime("%Y-%m-%d"),
        ci_slash=ci_date.strftime("%Y/%m/%d"),
        co_slash=co_date.strftime("%Y/%m/%d"),
        ci_slash_enc=urllib.parse.quote(ci_date.strftime("%Y/%m/%d"), safe=""),
        co_slash_enc=urllib.parse.quote(co_date.strftime("%Y/%m/%d"), safe=""),
        ci_ymd=ci_date.strftime("%Y%m%d"),
        co_ymd=co_date.strftime("%Y%m%d"),
        ci_y=ci_date.strftime("%Y"),
        ci_m=ci_date.strftime("%m"),
        ci_d=ci_date.strftime("%d"),
        co_y=co_date.strftime("%Y"),
        co_m=co_date.strftime("%m"),
        co_d=co_date.strftime("%d"),
        nights=nights,
        pax=pax,
    )


def infer_window(target_ci, last_bookable, today_jst=TODAY_JST, default_release_hour_jst=0):
    if last_bookable is None:
        return {
            "rule_type": "unknown",
            "rule_label": "Check channel link directly",
            "lead_days": None,
            "earliest_open_date_jst": None,
            "earliest_open_jst": None,
            "earliest_open_sgt": None,
        }

    last_dom = calendar.monthrange(last_bookable.year, last_bookable.month)[1]
    days_from_month_end = last_dom - last_bookable.day
    lead_days = (last_bookable - today_jst).days

    if days_from_month_end <= 2:
        months_ahead = (last_bookable.year - today_jst.year) * 12 + (last_bookable.month - today_jst.month)
        open_total_m = (target_ci.year * 12 + (target_ci.month - 1)) - months_ahead
        open_y, open_m0 = divmod(open_total_m, 12)
        open_date = dt.date(open_y, open_m0 + 1, 1)
        rule_label = f"Monthly batch (~{months_ahead} mo ahead, 1st of month)"
        rule_type = "monthly_batch"
    else:
        open_date = target_ci - dt.timedelta(days=lead_days)
        approx_mo = round(lead_days / 30.4, 1)
        rule_label = f"Rolling ~{lead_days} days (~{approx_mo} mo ahead)"
        rule_type = "rolling_days"

    open_dt_jst = dt.datetime(open_date.year, open_date.month, open_date.day, default_release_hour_jst, 0, tzinfo=JST)
    open_dt_sgt = open_dt_jst.astimezone(SGT)

    return {
        "rule_type": rule_type,
        "rule_label": rule_label,
        "lead_days": lead_days,
        "earliest_open_date_jst": open_date.isoformat(),
        "earliest_open_jst": open_dt_jst.strftime("%Y-%m-%d %H:%M JST"),
        "earliest_open_sgt": open_dt_sgt.strftime("%Y-%m-%d %H:%M SGT"),
    }


def match_room_keywords(txt, keywords):
    if not keywords:
        return []
    lower = txt.lower()
    return [kw for kw in keywords if kw.lower() in lower]


def binary_search_max_date(driver, ch_cfg, target_ci, nights, pax, lo_date, hi_date):
    wait_sec = ch_cfg.get("wait_sec", 6.0)
    engine = ch_cfg["engine"]
    is_ts = engine == "tokyustay"
    is_dres = engine == "d_reserve"
    probes = []

    if engine == "ikyu":
        url_t = build_url(ch_cfg, target_ci, nights, pax)
        return {
            "open_now": False,
            "waf_blocked": True,
            "last_bookable_date": None,
            "target_prices_jpy": [],
            "target_url": url_t,
            "target_text_sample": "",
            "probes": [{"date": target_ci.isoformat(), "open": False, "note": "waf_blocked_cloud_ip"}],
        }

    if engine == "tripcom":
        url_t = build_url(ch_cfg, target_ci, nights, pax)
        return {
            "open_now": False,
            "waf_blocked": True,
            "last_bookable_date": None,
            "target_prices_jpy": [],
            "target_url": url_t,
            "target_text_sample": "",
            "probes": [{"date": target_ci.isoformat(), "open": False, "note": "bot_check_cloud_ip"}],
        }

    def check_one(d_ci):
        url = build_url(ch_cfg, d_ci, nights, pax)
        cu, ti, txt, input_vals = fetch_text(
            driver, url, wait_sec=wait_sec, click_search_tokyustay=is_ts, expand_d_reserve=is_dres
        )
        if engine == "japanican":
            ci_str = d_ci.strftime("%Y-%m-%d")
            if "checkIn=" in cu and ci_str not in cu:
                probes.append({"date": ci_str, "open": False, "date_echo": False, "note": "date_reset_redirect"})
                return False, [], "", url, False
        ok, prices, snip, date_echo = detect_availability(engine, cu, txt, target_ci=d_ci, input_vals=input_vals)
        probes.append({"date": d_ci.strftime("%Y-%m-%d"), "open": ok, "date_echo": date_echo, "prices": prices[:3], "note": snip})
        return ok, prices, txt, url, date_echo

    # 1. Direct target Oct 2027 check
    ok_t, prices_t, txt_t, url_t, echo_t = check_one(target_ci)
    if ok_t:
        partial_sold = "room types have already sold out" in (txt_t or "").lower() or "we're sold out for your dates" in (txt_t or "").lower()
        return {
            "open_now": True,
            "verified_date_echo": echo_t,
            "partial_sold_out": partial_sold,
            "last_bookable_date": target_ci.isoformat(),
            "target_prices_jpy": prices_t[:6],
            "target_url": url_t,
            "target_text_sample": txt_t[:1500],
            "target_text_full": txt_t,
            "probes": probes,
        }

    # Fast-path for ihonex3 (Super Hotel): explicit cutoff message "after YYYY/MM cannot be accepted"
    if engine == "ihonex3":
        m_cut = re.search(r"after\s+(20\d{2})[/\-](\d{1,2})\s+cannot\s+be\s+accepted", txt_t or "", re.I)
        if m_cut:
            cy, cm = int(m_cut.group(1)), int(m_cut.group(2))
            last_dom = calendar.monthrange(cy, cm)[1]
            last_d = dt.date(cy, cm, last_dom)
            return {
                "open_now": False,
                "verified_date_echo": echo_t,
                "partial_sold_out": False,
                "last_bookable_date": last_d.isoformat(),
                "target_prices_jpy": [],
                "target_url": url_t,
                "target_text_sample": "",
                "probes": probes,
            }

    # Fast-path for tripla (1A Haneda Excel & 4A Nonokaze Resort):
    # Probe month-end boundaries backward from target month to find exact monthly-batch cutoff
    # in ~3-4 requests (avoiding Tripla's ~15 req/min WAF throttle!).
    if engine == "tripla":
        anchor_found = None
        best_txt_full = ""
        narrow_hi = target_ci
        base_ym = target_ci.year * 12 + (target_ci.month - 1)
        for m_back in range(1, 9):
            cy, cm0 = divmod(base_ym - m_back, 12)
            cm = cm0 + 1
            last_dom = calendar.monthrange(cy, cm)[1]
            cand = dt.date(cy, cm, last_dom) - dt.timedelta(days=max(0, nights - 1))
            if cand <= TODAY_JST + dt.timedelta(days=14):
                break
            ok_c, _, txt_c, _, _ = check_one(cand)
            if ok_c:
                # Check cand + 1 day: if closed, we already hit the exact month-end release cutoff!
                next_d = cand + dt.timedelta(days=1)
                if next_d < target_ci:
                    ok_n, _, txt_n, _, _ = check_one(next_d)
                    if not ok_n:
                        return {
                            "open_now": False,
                            "verified_date_echo": echo_t,
                            "partial_sold_out": False,
                            "last_bookable_date": cand.isoformat(),
                            "target_prices_jpy": [],
                            "target_url": url_t,
                            "target_text_sample": "",
                            "best_text_full": txt_c,
                            "probes": probes,
                        }
                    anchor_found = next_d
                    best_txt_full = txt_n
                else:
                    anchor_found = cand
                    best_txt_full = txt_c
                break
            narrow_hi = cand

        if anchor_found is None:
            return {
                "open_now": False,
                "verified_date_echo": echo_t,
                "partial_sold_out": False,
                "last_bookable_date": None,
                "target_prices_jpy": [],
                "target_url": url_t,
                "target_text_sample": "",
                "best_text_full": "",
                "probes": probes,
            }
        hi_date = min(hi_date, narrow_hi)
    else:
        # 2. Anchor lower bound (try lo_date, then +30d, then -21d to avoid any single closed/soldout week)
        anchor_found = None
        best_txt_full = ""
        for delta in [0, 30, 60, -21]:
            cand = lo_date + dt.timedelta(days=delta)
            if cand >= target_ci or cand <= TODAY_JST + dt.timedelta(days=14):
                continue
            ok_a, _, txt_a, _, _ = check_one(cand)
            if ok_a:
                anchor_found = cand
                best_txt_full = txt_a
                break

        if anchor_found is None:
            return {
                "open_now": False,
                "verified_date_echo": echo_t,
                "partial_sold_out": False,
                "last_bookable_date": None,
                "target_prices_jpy": [],
                "target_url": url_t,
                "target_text_sample": "",
                "best_text_full": "",
                "probes": probes,
            }

    # 3. Binary search on [anchor_found, hi_date - 1]
    lo_ord = anchor_found.toordinal()
    hi_ord = (hi_date - dt.timedelta(days=1)).toordinal()
    best_ord = lo_ord
    steps = 0
    max_steps = 5 if engine == "tripla" else 8
    while lo_ord <= hi_ord and steps < max_steps:
        steps += 1
        mid_ord = (lo_ord + hi_ord) // 2
        mid_d = dt.date.fromordinal(mid_ord)
        ok_m, _, txt_m, _, _ = check_one(mid_d)
        if not ok_m and engine != "tripla" and (hi_ord - lo_ord) > 6:
            mid_d2 = dt.date.fromordinal(min(mid_ord + 1, hi_ord))
            ok_m2, _, txt_m2, _, _ = check_one(mid_d2)
            if ok_m2:
                ok_m = True
                mid_ord = mid_d2.toordinal()
                txt_m = txt_m2
        if ok_m:
            if mid_ord >= best_ord:
                best_ord = mid_ord
                best_txt_full = txt_m
            lo_ord = mid_ord + 1
        else:
            hi_ord = mid_ord - 1

    last_d = dt.date.fromordinal(best_ord)
    return {
        "open_now": False,
        "verified_date_echo": echo_t,
        "partial_sold_out": False,
        "last_bookable_date": last_d.isoformat(),
        "target_prices_jpy": [],
        "target_url": url_t,
        "target_text_sample": "",
        "best_text_full": best_txt_full,
        "probes": probes,
    }


def _fetch_489pro_plan_stock(plan_id, start_d, end_d, nights=2):
    """Calls Tamanoyu's Official 489pro JSONP stock API via HTTP (fast & crash-free)."""
    sd_s = f"{start_d.year}/{start_d.month}/{start_d.day}"
    ed_s = f"{end_d.year}/{end_d.month}/{end_d.day}"
    input_data = (
        f"id=stock_calendar_1,start_date={sd_s},end_date={ed_s},"
        f"select_room=,select_plan={plan_id},user_num=2,init_flag=1,"
        f"disp_cal_room=1,disp_cal_plan=,disp_cal_plan_btn=1,init_plan_num=,"
        f"kid=,lan_no=1,kaiin_f=1,mo=0,uid=,meo=,,prv=,haku_num={nights},heya_num=1,list=1,ty=ser"
    )
    u = "https://www2.489pro.com/www1/api/ypro/v2plus/ypro_stocksearch_api.asp?" + urllib.parse.urlencode({
        "id": "01000034",
        "planId": str(plan_id),
        "startDate": sd_s,
        "endDate": ed_s,
        "input_data": input_data,
        "iflg": "1",
        "ty": "ser",
        "mo": "0",
        "meo": "0",
    })
    req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0", "Referer": "https://www.489pro.com/"})
    raw = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore").strip()
    m = re.search(r"getStockData\((.*)\)\s*;?\s*$", raw, re.S)
    if not m:
        return {}
    return ast.literal_eval(m.group(1))


def _extract_489pro_stay_rates(stock_obj, stay_dates, plan_tag="HB Std Kaiseki"):
    """Computes full-stay room totals (for all stay_dates) across all rooms returned by 489pro."""
    date_strs = [f"{d.year}/{d.month}/{d.day}" for d in stay_dates]
    opts_2p = []
    opts_3p = []
    matched_2p, label_2p = None, ""
    matched_3p, label_3p = None, ""

    def _clean_room_label(rm):
        jp = str(rm.get("room_name") or "").strip()
        if "ユニットバス付" in jp or "二間続き" in jp:
            return "Two-Room Jap-West 10+6 Tatami (En-suite Bath)"
        if "和洋室ツイン" in jp:
            return "Jap-West Twin Room (No Bath · Public Onsen)"
        if "和室10畳" in jp:
            return "Japanese-Style Room 10 Tatami (No Bath · Public Onsen)"
        return str(rm.get("room_name_eng") or jp).strip()

    for rm in stock_obj.get("rooms") or []:
        pl = (rm.get("plans") or [{}])[0]
        by_date = {str(p.get("price_date") or ""): p for p in (pl.get("prices") or [])}
        is_ensuite = ("ユニットバス付" in str(rm.get("room_name") or "")) or ("二間続き" in str(rm.get("room_name") or ""))
        nice_name = _clean_room_label(rm)

        for pax in (2, 3):
            pp_sum = 0
            ok_all = True
            for ds in date_strs:
                row = by_date.get(ds)
                if not row or str(row.get("price_status")) != "1":
                    ok_all = False
                    break
                val = int(row.get(f"price_{pax}") or 0)
                if val <= 0:
                    ok_all = False
                    break
                pp_sum += val
            if ok_all and pp_sum > 0:
                total = pp_sum * pax
                entry = {"name": nice_name, "total_jpy": total, "plan_note": f"{plan_tag} · Official 489pro"}
                if pax == 2:
                    opts_2p.append(entry)
                    if is_ensuite or matched_2p is None:
                        if is_ensuite:
                            matched_2p = total
                            label_2p = f"{nice_name} ({plan_tag})"
                else:
                    opts_3p.append(entry)
                    if is_ensuite or matched_3p is None:
                        if is_ensuite:
                            matched_3p = total
                            label_3p = f"{nice_name} ({plan_tag})"

    opts_2p.sort(key=lambda x: x["total_jpy"])
    opts_3p.sort(key=lambda x: x["total_jpy"])
    if matched_2p is None and opts_2p:
        matched_2p, label_2p = opts_2p[0]["total_jpy"], f"{opts_2p[0]['name']} ({plan_tag})"
    if matched_3p is None and opts_3p:
        matched_3p, label_3p = opts_3p[0]["total_jpy"], f"{opts_3p[0]['name']} ({plan_tag})"

    return {
        "matched_2p": matched_2p, "label_2p": label_2p, "opts_2p": opts_2p,
        "matched_3p": matched_3p, "label_3p": label_3p, "opts_3p": opts_3p,
    }


def probe_tamanoyu_489pro_official(driver, target_ci, nights=2):
    """
    Scrapes Takinoya Bekkan Tamanoyu's Official booking engine (489pro.com id=01000034) via HTTP + JSON API:
      1. Extracts exact max bookable date (`room_end_date` / `プラン期間 ～YYYY年M月D日`).
      2. If target Oct 2027 dates are inside horizon: scrapes LIVE Oct 18–20, 2027 room types & rates.
      3. Otherwise: scrapes the CLOSEST live consecutive `nights`-night stay ending on `max_end`
         (e.g. May 30–Jun 1, 2027) for BOTH Standard Kaiseki (plan=8) and Wagyu Kaiseki (plan=2).
    """
    url = "https://www.489pro.com/asp/489/menu.asp?id=01000034&ty=ser&list=YES&liop=1"
    max_end = None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
        end_dates = []
        for m in re.finditer(r"～\s*(\d{4})年(\d{1,2})月(\d{1,2})日", html):
            try:
                end_dates.append(dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3))))
            except Exception:
                pass
        max_end = max(end_dates) if end_dates else None
    except Exception:
        max_end = None

    # Query 489pro stock API directly for plan=8 (Standard Kaiseki) & plan=2 (Wagyu)
    last_night_target = target_ci + dt.timedelta(days=nights - 1)
    open_now = bool(max_end and max_end >= last_night_target)
    has_ensuite_room = False
    has_regular_fallback = False

    std_res = {"matched_2p": None, "label_2p": "", "opts_2p": [], "matched_3p": None, "label_3p": "", "opts_3p": []}
    wagyu_res = {"matched_2p": None, "label_2p": "", "opts_2p": [], "matched_3p": None, "label_3p": "", "opts_3p": []}
    proxy_ci = None
    proxy_co = None
    price_mode = "none"

    try:
        if open_now:
            q_start = target_ci
            q_end = last_night_target
        elif max_end:
            q_start = max_end - dt.timedelta(days=6)
            q_end = max_end
        else:
            q_start = TODAY_JST + dt.timedelta(days=60)
            q_end = q_start + dt.timedelta(days=6)

        stock_std = _fetch_489pro_plan_stock(8, q_start, q_end, nights=nights)
        rooms_std = stock_std.get("rooms") or []
        for rm in rooms_std:
            rn = str(rm.get("room_name") or "")
            if "ユニットバス付" in rn or "二間続き" in rn:
                has_ensuite_room = True
            if "和洋室ツイン" in rn or "和室10畳" in rn:
                has_regular_fallback = True
            re_str = str(rm.get("room_end_date") or "")
            m_re = re.match(r"(\d{4})/(\d{1,2})/(\d{1,2})", re_str)
            if m_re:
                rd = dt.date(int(m_re.group(1)), int(m_re.group(2)), int(m_re.group(3)))
                if max_end is None or rd > max_end:
                    max_end = rd

        open_now = bool(max_end and max_end >= last_night_target)

        if open_now:
            stay_dates = [target_ci + dt.timedelta(days=k) for k in range(nights)]
            std_res = _extract_489pro_stay_rates(stock_std, stay_dates, "HB Std Kaiseki")
            if std_res["matched_2p"] and std_res["matched_3p"]:
                price_mode = "live"
            try:
                stock_wag = _fetch_489pro_plan_stock(2, q_start, q_end, nights=nights)
                wagyu_res = _extract_489pro_stay_rates(stock_wag, stay_dates, "HB Wagyu Kaiseki")
            except Exception:
                pass
        elif max_end:
            # Find the latest consecutive `nights`-night stay ending <= max_end with valid 2p & 3p rates
            for back in range(0, 6):
                cand_ci = max_end - dt.timedelta(days=(nights - 1) + back)
                stay_dates = [cand_ci + dt.timedelta(days=k) for k in range(nights)]
                cand_res = _extract_489pro_stay_rates(stock_std, stay_dates, "HB Std Kaiseki")
                if cand_res["matched_2p"] and cand_res["matched_3p"]:
                    std_res = cand_res
                    proxy_ci = cand_ci
                    proxy_co = cand_ci + dt.timedelta(days=nights)
                    price_mode = "proxy_live"
                    try:
                        stock_wag = _fetch_489pro_plan_stock(2, q_start, q_end, nights=nights)
                        wagyu_res = _extract_489pro_stay_rates(stock_wag, stay_dates, "HB Wagyu Kaiseki")
                    except Exception:
                        pass
                    break
    except Exception as e:
        print(f"  [3B_STD] WARN 489pro API error: {e}", flush=True)

    if open_now:
        inferred = {
            "rule_type": "open_now",
            "rule_label": f"OPEN NOW on 489pro Official (plan period through {max_end.isoformat()})",
            "lead_days": (target_ci - TODAY_JST).days,
            "earliest_open_date_jst": TODAY_JST.isoformat(),
            "earliest_open_jst": "OPEN NOW",
            "earliest_open_sgt": "OPEN NOW",
        }
    else:
        inferred = infer_window(target_ci, max_end, TODAY_JST, default_release_hour_jst=0)
        if max_end:
            inferred["rule_label"] += f" (Official 489pro プラン期間 ～{max_end.isoformat()})"

    return {
        "channel": "Official (Tamanoyu 489pro)",
        "channel_type": "official",
        "channel_label": "Tamanoyu 489pro Official",
        "engine": "489pro",
        "probe_state": "VERIFIED_OPEN" if open_now else ("CLOSED" if max_end else "CHECK_MANUALLY"),
        "price_mode": price_mode,
        "proxy_checkin": proxy_ci.isoformat() if proxy_ci else "",
        "proxy_checkout": proxy_co.isoformat() if proxy_co else "",
        "verified_date_echo": bool(max_end),
        "partial_sold_out": False,
        "ui_hint": "English 489pro official engine - only 3 en-suite rooms exist (book Parents+Sister 3p first!)",
        "open_now_2p": open_now,
        "open_now_3p": open_now,
        "last_bookable_date": max_end.isoformat() if max_end else None,
        "inferred_window": inferred,
        "target_prices_2p_jpy": [std_res["matched_2p"]] if std_res["matched_2p"] else [],
        "target_prices_3p_jpy": [std_res["matched_3p"]] if std_res["matched_3p"] else [],
        "matched_total_2p_jpy": std_res["matched_2p"],
        "matched_room_label_2p": std_res["label_2p"],
        "matched_total_3p_jpy": std_res["matched_3p"],
        "matched_room_label_3p": std_res["label_3p"],
        "room_options_2p": std_res["opts_2p"],
        "room_options_3p": std_res["opts_3p"],
        "matched_total_2p_wagyu_jpy": wagyu_res["matched_2p"],
        "matched_room_label_2p_wagyu": wagyu_res["label_2p"],
        "matched_total_3p_wagyu_jpy": wagyu_res["matched_3p"],
        "matched_room_label_3p_wagyu": wagyu_res["label_3p"],
        "room_options_2p_wagyu": wagyu_res["opts_2p"],
        "room_options_3p_wagyu": wagyu_res["opts_3p"],
        "matched_room_kw_3p": ["１０畳＋６畳の二間続きの和洋室（ユニットバス付）"] if has_ensuite_room else [],
        "matched_room_kw_2p": ["和洋室ツイン（禁煙）", "和室10畳（禁煙）"] if has_regular_fallback else [],
        "ensuite_room_listed": has_ensuite_room,
        "regular_fallback_listed": has_regular_fallback,
        "live_ensuite_open_3p": open_now and has_ensuite_room and bool(std_res["matched_3p"]),
        "live_ensuite_open_2p": open_now and has_ensuite_room and bool(std_res["matched_2p"]),
        "booking_url_2p": f"{url}&lan=ENG",
        "booking_url_3p": f"{url}&lan=ENG",
        "probe_count": 3,
        "probes": [{
            "date": (proxy_ci.isoformat() if proxy_ci else (max_end.isoformat() if max_end else "unknown")),
            "open": open_now,
            "note": f"489pro max={max_end}, mode={price_mode}, 3p={std_res['matched_3p']}, 2p={std_res['matched_2p']}",
        }],
    }


# Locked-in 7 hotels ONLY (+ La Vista RO plan on the same Stop 2 locked hotel)
HOTEL_TARGETS = [
    {
        "stop_id": 1, "code": "1A", "hotel": "Haneda Excel Hotel Tokyu", "city": "Tokyo (Haneda T2)",
        "checkin": "2027-10-15", "checkout": "2027-10-16", "nights": 1,
        "probe_1p": True,
        "rooms_target": {"parents_sister_3p": "29 m² Triple (2 beds + extra bed)", "brothers_2p": "23 m² Standard Twin", "sister_1p": "19 m² Excel Single"},
        "room_keywords_3p": ["triple", "トリプル"], "room_keywords_2p": ["standard twin", "twin"], "room_keywords_1p": ["single", "double"],
        "member_program": "Tokyu Comfort Members (Free)",
        "channels": [
            {"name": "Official (Tokyu Hotels)", "engine": "tripla", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://book.tokyuhotels.co.jp/booking/result?code=0b6a556ae1463cddac3da4f466983148&checkin={ci_slash_enc}&checkout={co_slash_enc}&adults={pax}&room_count=1&locale=en&currency=JPY"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/tokyo/haneda-excel-hotel-tokyu?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00000894/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 2, "code": "2A_BF", "hotel": "La Vista Furano Hills", "city": "Furano / Biei",
        "checkin": "2027-10-16", "checkout": "2027-10-18", "nights": 2,
        "rooms_target": {"parents_sister_3p": "37 m² Deluxe Twin (+ extra bed) · BF", "brothers_2p": "18 m² Hollywood Twin · BF"},
        "room_keywords_3p": ["デラックスツイン", "deluxe twin"], "room_keywords_2p": ["ハリウッドツイン", "hollywood twin"],
        "member_program": "Dormy's Free Member",
        "channels": [
            {"name": "Official (Dormy Hotels)", "engine": "dormy", "wait_sec": 6.5, "release_hour_jst": 0, "url_template": "https://dormy-hotels.com/reserve/search-plan-room?checkin={ci_slash_enc}&number_of_nights={nights}&search_by_tag=plan&keyword=%E5%A4%A9%E7%84%B6%E6%B8%A9%E6%B3%89%20%E7%B4%AB%E9%9B%B2%E3%81%AE%E6%B9%AF%20%E3%83%A9%E3%83%93%E3%82%B9%E3%82%BF%E5%AF%8C%E8%89%AF%E9%87%8E%E3%83%92%E3%83%AB%E3%82%BA&number_of_rooms=1&tags=&brands=&order_by=&stock_check=false&hotelId=246&planId=1195&number_of_adults[]={pax}&number_of_children_need_futons[]=0&number_of_children_no_need_futons[]=0"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/furano/la-vista-furano-hills?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00081906/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 2, "code": "2A_RO", "is_candidate": True, "picker_alternate": True,
        "hotel": "La Vista Furano Hills (Room Only)", "city": "Furano / Biei",
        "checkin": "2027-10-16", "checkout": "2027-10-18", "nights": 2,
        "rooms_target": {"parents_sister_3p": "37 m² Deluxe Twin (+ extra bed) · RO", "brothers_2p": "18 m² Hollywood Twin · RO"},
        "room_keywords_3p": ["デラックスツイン", "deluxe twin"], "room_keywords_2p": ["ハリウッドツイン", "hollywood twin"],
        "member_program": "Dormy's Free Member (Room Only planId=1197)",
        "channels": [
            {"name": "Official (Dormy Hotels)", "engine": "dormy", "wait_sec": 6.5, "release_hour_jst": 0, "url_template": "https://dormy-hotels.com/reserve/search-plan-room?checkin={ci_slash_enc}&number_of_nights={nights}&search_by_tag=plan&keyword=%E5%A4%A9%E7%84%B6%E6%B8%A9%E6%B3%89%20%E7%B4%AB%E9%9B%B2%E3%81%AE%E6%B9%AF%20%E3%83%A9%E3%83%93%E3%82%B9%E3%82%BF%E5%AF%8C%E8%89%AF%E9%87%8E%E3%83%92%E3%83%AB%E3%82%BA&number_of_rooms=1&tags=&brands=&order_by=&stock_check=false&hotelId=246&planId=1197&number_of_adults[]={pax}&number_of_children_need_futons[]=0&number_of_children_no_need_futons[]=0"},
        ],
    },
    {
        "stop_id": 3, "code": "3B_STD", "hotel": "Takinoya Bekkan Tamanoyu", "city": "Noboribetsu",
        "checkin": "2027-10-18", "checkout": "2027-10-20", "nights": 2,
        "rooms_target": {"parents_sister_3p": "Priority 1: 3p Two-Room Jap-West w/ unit bath (~40 m²) · HB Std", "brothers_2p": "Priority 2: 2p Two-Room Jap-West w/ bath (Fallback: Regular room + public bath)"},
        "room_keywords_3p": ["ユニットバス付", "二間", "bath", "two-room"], "room_keywords_2p": ["和洋室ツイン", "和室10畳", "japanese-style"],
        "member_program": "Official 489pro / JAPANiCAN / Trip.com (Only 3 en-suite rooms!)",
        "has_489pro_official": True,
        "channels": [
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/noboribetsu/takinoya-bekkan-tamanoyu?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Trip.com", "engine": "tripcom", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://sg.trip.com/hotels/detail/?cityEnName=Noboribetsu&cityId=35724&hotelId=1647144&checkIn={ci_dash}&checkOut={co_dash}&adult={pax}&children=0&crn=1&curr=SGD&locale=en-SG"},
        ],
    },
    {
        "stop_id": 4, "code": "4A", "hotel": "The Lake View Toya Nonokaze Resort", "city": "Lake Toya",
        "checkin": "2027-10-20", "checkout": "2027-10-22", "nights": 2,
        "rooms_target": {"parents_sister_3p": "56 m² Nonokaze Club Jap-West · HB Buffet", "brothers_2p": "56 m² Nonokaze Club Deluxe Twin · HB Buffet"},
        "room_keywords_3p": ["club", "56", "乃の風倶楽部"], "room_keywords_2p": ["club", "spa", "56", "乃の風倶楽部"],
        "member_program": "Noguchi Kanko Free N Point (-5%)",
        "channels": [
            {"name": "Official (Noguchi Kanko)", "engine": "tripla", "wait_sec": 6.0, "release_hour_jst": 0, "url_template": "https://book.noguchi-g.com/booking/result?code=2e3b7560ba862e0c2aee8924912b97ae&checkin={ci_slash_enc}&checkout={co_slash_enc}&adults={pax}&room_count=1&locale=en&currency=JPY"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/toyako/the-lake-view-toya-nonokaze-resort?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00001876/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 5, "code": "5A", "hotel": "TOKYU STAY Hakodate-Asaichi Akari no Yu", "city": "Hakodate",
        "checkin": "2027-10-22", "checkout": "2027-10-25", "nights": 3,
        "probe_1p": True,
        "rooms_target": {"parents_sister_3p": "33 m² Corner Twin (3p) · RO", "brothers_2p": "19 m² Standard Twin (washer-dryer & kitchen) · RO", "sister_1p": "16 m² Comfort Double (Solo) · RO"},
        "room_keywords_3p": ["corner", "コーナー", "33"], "room_keywords_2p": ["standard twin", "19"], "room_keywords_1p": ["comfort double", "standard double"],
        "member_program": "Tokyu Stay Free Member (-10%) + JAPANiCAN",
        "channels": [
            {"name": "Official (Tokyu Stay)", "engine": "tokyustay", "wait_sec": 5.0, "release_hour_jst": 0, "url_template": "https://reservation.tokyustay.co.jp/en?areaId=241&hotelCode=96eddbf21f9513b9cd91ca04a60da74e&numberRoomGuest=0%255Bindex%255D%3D1%260%255BnumberOfAdult%255D%3D{pax}%260%255BnumberOfChildren%255D%3D0&checkIn={ci_dash}&checkOut={co_dash}"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/hakodate/tokyu-stay-hakodate-asaichi-akarinoyu?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00082033/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 6, "code": "6A", "hotel": "THE GATE HOTEL Sapporo by HULIC", "city": "Sapporo",
        "checkin": "2027-10-25", "checkout": "2027-10-28", "nights": 3,
        "rooms_target": {"parents_sister_3p": "31 m² Scenic Hollywood Triple · RO", "brothers_2p": "26 m² Essential Twin · RO"},
        "room_keywords_3p": ["scenic", "triple"], "room_keywords_2p": ["essential", "twin"],
        "member_program": "THE GATE HOTEL Free Member (-3% / 90d EB) + JAPANiCAN",
        "channels": [
            {"name": "Official (THE GATE HOTEL)", "engine": "directin_s4", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://go-gate-hotel.reservation.jp/en/hotels/gate-sapporo/rooms?checkin_date={ci_ymd}&checkout_date={co_ymd}&adults={pax}&children=0&rooms=1&currency=JPY"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/sapporo/the-gate-hotel-sapporo-by-hulic?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00003367/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 7, "code": "7A", "hotel": "Hotel Gracery Ginza", "city": "Tokyo (Ginza)",
        "checkin": "2027-10-28", "checkout": "2027-10-31", "nights": 3,
        "extract_bf": True,
        "rooms_target": {"parents_sister_3p": "23 m² Standard Triple (3× 110 cm beds) · RO / BF", "brothers_2p": "23 m² Standard Twin (2× 110 cm beds) · RO / BF"},
        "room_keywords_3p": ["triple", "トリプル"], "room_keywords_2p": ["standard twin", "twin"],
        "member_program": "THE FUJITA MEMBERS (Free, 60d EB)",
        "channels": [
            {"name": "Official (Fujita Kanko)", "engine": "directin_s4", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://go-fujita-kanko.reservation.jp/en/hotels/fkg002/rooms?checkin_date={ci_ymd}&checkout_date={co_ymd}&adults={pax}&rooms=1"},
            {"name": "JAPANiCAN", "engine": "japanican", "wait_sec": 5.5, "release_hour_jst": 0, "url_template": "https://www.japanican.com/hotel/japan/tokyo/hotel-gracery-ginza?checkIn={ci_dash}&los={nights}&adults={pax}&rooms=1&currencyCode=JPY"},
            {"name": "Ikyu (一休.com)", "engine": "ikyu", "wait_sec": 4.0, "release_hour_jst": 0, "url_template": "https://www.ikyu.com/00080283/?adc=1&cid={ci_ymd}&cod={co_ymd}&ppc={pax}&rc=1"},
        ],
    },
    {
        "stop_id": 7, "code": "7C", "is_candidate": True, "picker_alternate": True,
        "hotel": "Sotetsu Fresa Inn Ginza-Sanchome", "city": "Tokyo (Ginza)",
        "checkin": "2027-10-28", "checkout": "2027-10-31", "nights": 3,
        "extract_bf": True,
        "rooms_target": {
            "parents_sister_3p": "Connecting Room (internal door & 2 bathrooms) · RO",
            "brothers_2p": "18.6 m² Superior Twin · RO",
        },
        "room_keywords_3p": ["connecting"], "room_keywords_2p": ["twin"],
        "member_program": "Sotetsu Hotels Club (Free, 20% OFF EB / 30d Advance)",
        "channels": [
            {
                "name": "Official (Sotetsu Hotels)",
                "engine": "tripla",
                "wait_sec": 5.5,
                "release_hour_jst": 0,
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
        ],
    },
]


def probe_toyota_jp(driver):
    _, _, txt, _ = fetch_text(driver, "https://rent.toyota.co.jp/static/inquiry/faq/reserve.html", wait_sec=4.0)
    has_6mo = "6ヶ月前" in txt or "6か月前" in txt
    target_pickup = dt.date(2027, 10, 16)
    open_date = dt.date(2027, 4, 16)
    is_open = TODAY_JST >= open_date
    return {
        "item": "Toyota Rent a Car (JP Website · 20% Off)",
        "route": "CTS Pickup (Oct 16, ~10:30) → Hakodate Drop-off (Oct 22)",
        "faq_verified_6_months_prior": has_6mo,
        "url": "https://rent.toyota.co.jp/",
        "rule_label": "6 months prior to pickup date (Official JP FAQ verified)" if has_6mo else "6 months prior (standard JP rule)",
        "target_pickup": target_pickup.isoformat(),
        "earliest_open_date_jst": open_date.isoformat(),
        "earliest_open_jst": "OPEN NOW" if is_open else "2027-04-16 00:00 JST",
        "earliest_open_sgt": "OPEN NOW" if is_open else "2027-04-15 23:00 SGT",
        "status": "OPEN_NOW" if is_open else "UPCOMING",
    }


def _channel_meta(ch_name, engine, open_now, last_bookable, partial_sold_out):
    is_official = "official" in ch_name.lower()
    ch_type = "official" if is_official else "ota"
    label = re.sub(r"^Official\s*\(([^)]+)\)$", r"\1 Official", ch_name).strip()
    if engine == "ikyu":
        state = "CHECK_MANUALLY"
        hint = "Cloud IP blocked by Ikyu WAF - open directly in your browser"
    elif engine == "tripcom":
        state = "CHECK_MANUALLY"
        hint = "Cloud IP blocked by Trip.com verification - open directly in your browser"
    elif open_now:
        state = "VERIFIED_OPEN"
        if engine == "tokyustay":
            hint = "Dates pre-filled - click the SEARCH button on Tokyu Stay's page to load rooms"
        elif engine == "japanican" and partial_sold_out:
            hint = "Partial availability - some room types show sold out; verify exact room type before booking"
        elif engine == "dormy":
            hint = "Official Dormy Hotels search - verify exact room & meal plan on page"
        else:
            hint = ""
    elif last_bookable:
        state = "CLOSED"
        hint = ""
    else:
        state = "CHECK_MANUALLY"
        hint = "Could not verify horizon automatically - open link directly to check"
    return ch_type, label, state, hint


def probe_hotel(target):
    driver = make_driver(lang="ja-JP" if target.get("has_489pro_official") else "en-US")
    target_ci = dt.date.fromisoformat(target["checkin"])
    nights = target["nights"]
    # Dynamic anchor: 130 days from today (capped safely below target_ci) so every nightly run adapts automatically!
    lo_date = min(TODAY_JST + dt.timedelta(days=130), target_ci - dt.timedelta(days=14))
    results = []
    probe_1p = bool(target.get("probe_1p"))
    skip_3p = bool(target.get("skip_3p"))
    extract_bf = bool(target.get("extract_bf"))

    try:
        print(f"[Stop {target['stop_id']} · {target['code']}] Probing {target['hotel']}...", flush=True)

        # Put Tamanoyu Official 489pro FIRST as primary official channel!
        if target.get("has_489pro_official"):
            tam_off = probe_tamanoyu_489pro_official(driver, target_ci, nights=nights)
            results.append(tam_off)
            st = "OPEN NOW" if tam_off["open_now_2p"] else f"max={tam_off['last_bookable_date']} -> {tam_off['inferred_window'].get('earliest_open_sgt')}"
            px_info = f" | mode={tam_off.get('price_mode')} ({tam_off.get('proxy_checkin') or target['checkin']}) 3p={tam_off.get('matched_total_3p_jpy')} 2p={tam_off.get('matched_total_2p_jpy')}"
            print(f"  [3B_STD] Official (Tamanoyu 489pro) | {st}{px_info}", flush=True)

        for ch in target["channels"]:
            res_2p = binary_search_max_date(driver, ch, target_ci, nights, 2, lo_date, target_ci)
            res_3p_open = False
            res_1p_open = False
            res_3p_prices = []
            res_3p_kw = []
            res_2p_kw = []
            res_3p_echo = False
            res_3p_partial = False
            matched_total_2p = None
            matched_label_2p = ""
            matched_total_3p = None
            matched_label_3p = ""
            matched_total_1p = None
            matched_label_1p = ""
            room_options_2p = []
            room_options_3p = []
            room_options_1p = []
            matched_total_2p_bf = None
            matched_label_2p_bf = ""
            matched_total_3p_bf = None
            matched_label_3p_bf = ""
            matched_total_1p_bf = None
            matched_label_1p_bf = ""
            room_options_2p_bf = []
            room_options_3p_bf = []
            room_options_1p_bf = []
            price_mode = "none"
            proxy_checkin = ""
            proxy_checkout = ""
            is_ts = ch["engine"] == "tokyustay"
            is_dres = ch["engine"] == "d_reserve"
            is_tripla = ch["engine"] == "tripla"
            is_official = "official" in ch["name"].lower()

            if res_2p["open_now"]:
                price_mode = "live"
                if is_official and is_tripla:
                    u2_full = build_url(ch, target_ci, nights, 2)
                    _, _, txt2_full, _ = fetch_text(
                        driver, u2_full, wait_sec=ch.get("wait_sec", 5.5), scroll_tripla=True
                    )
                else:
                    txt2_full = res_2p.get("target_text_full") or res_2p.get("target_text_sample", "")
                res_2p_kw = match_room_keywords(txt2_full, target.get("room_keywords_2p"))
                if is_official:
                    matched_total_2p, matched_label_2p = extract_matched_room_total(
                        ch["engine"], target["code"], txt2_full, target_ci, nights, 2, meal="RO"
                    )
                    room_options_2p = extract_all_room_options(
                        ch["engine"], target["code"], txt2_full, target_ci, nights, 2, meal="RO"
                    )
                    if extract_bf:
                        matched_total_2p_bf, matched_label_2p_bf = extract_matched_room_total(
                            ch["engine"], target["code"], txt2_full, target_ci, nights, 2, meal="BF"
                        )
                        room_options_2p_bf = extract_all_room_options(
                            ch["engine"], target["code"], txt2_full, target_ci, nights, 2, meal="BF"
                        )

                if not skip_3p:
                    u3 = build_url(ch, target_ci, nights, 3)
                    cu3, _, txt3, in3 = fetch_text(
                        driver, u3, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres, scroll_tripla=(is_official and is_tripla)
                    )
                    ok3, p3, _, echo3 = detect_availability(ch["engine"], cu3, txt3, target_ci=target_ci, input_vals=in3)
                    res_3p_open = ok3
                    res_3p_echo = echo3
                    res_3p_prices = p3[:6]
                    res_3p_partial = "room types have already sold out" in (txt3 or "").lower() or "we're sold out for your dates" in (txt3 or "").lower()
                    if ok3:
                        res_3p_kw = match_room_keywords(txt3, target.get("room_keywords_3p"))
                        if is_official:
                            matched_total_3p, matched_label_3p = extract_matched_room_total(
                                ch["engine"], target["code"], txt3, target_ci, nights, 3, meal="RO"
                            )
                            room_options_3p = extract_all_room_options(
                                ch["engine"], target["code"], txt3, target_ci, nights, 3, meal="RO"
                            )
                            if extract_bf:
                                matched_total_3p_bf, matched_label_3p_bf = extract_matched_room_total(
                                    ch["engine"], target["code"], txt3, target_ci, nights, 3, meal="BF"
                                )
                                room_options_3p_bf = extract_all_room_options(
                                    ch["engine"], target["code"], txt3, target_ci, nights, 3, meal="BF"
                                )

                if probe_1p and is_official:
                    u1 = build_url(ch, target_ci, nights, 1)
                    cu1, _, txt1, in1 = fetch_text(
                        driver, u1, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres, scroll_tripla=is_tripla
                    )
                    ok1, _, _, _ = detect_availability(ch["engine"], cu1, txt1, target_ci=target_ci, input_vals=in1)
                    res_1p_open = ok1
                    if ok1:
                        matched_total_1p, matched_label_1p = extract_matched_room_total(
                            ch["engine"], target["code"], txt1, target_ci, nights, 1, meal="RO"
                        )
                        room_options_1p = extract_all_room_options(
                            ch["engine"], target["code"], txt1, target_ci, nights, 1, meal="RO"
                        )
                        if extract_bf:
                            matched_total_1p_bf, matched_label_1p_bf = extract_matched_room_total(
                                ch["engine"], target["code"], txt1, target_ci, nights, 1, meal="BF"
                            )
                            room_options_1p_bf = extract_all_room_options(
                                ch["engine"], target["code"], txt1, target_ci, nights, 1, meal="BF"
                            )
            elif res_2p["last_bookable_date"] and is_official:
                # Target Oct 2027 window is CLOSED on Official: scrape the CLOSEST live bookable
                # `nights`-night stay (stepping backward from max bookable date if a single date is sold out)
                lb = dt.date.fromisoformat(res_2p["last_bookable_date"])
                cached_lb_txt2 = res_2p.get("best_text_full") or ""
                for back_days in [0, 1, 2, 3, 5, 7, 10, 14]:
                    cand_ci = lb - dt.timedelta(days=back_days)
                    if cand_ci <= TODAY_JST + dt.timedelta(days=7):
                        break
                    if back_days == 0 and cached_lb_txt2 and not is_tripla:
                        txt2_c = cached_lb_txt2
                        ok2_c = True
                    else:
                        u2_c = build_url(ch, cand_ci, nights, 2)
                        cu2_c, _, txt2_c, in2_c = fetch_text(
                            driver, u2_c, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres, scroll_tripla=is_tripla
                        )
                        ok2_c, _, _, _ = detect_availability(ch["engine"], cu2_c, txt2_c, target_ci=cand_ci, input_vals=in2_c)
                    if not ok2_c:
                        continue
                    m2_c, lbl2_c = extract_matched_room_total(ch["engine"], target["code"], txt2_c, cand_ci, nights, 2, meal="RO")
                    opts2_c = extract_all_room_options(ch["engine"], target["code"], txt2_c, cand_ci, nights, 2, meal="RO")
                    if not m2_c:
                        continue

                    m3_c, lbl3_c, opts3_c = None, "", []
                    ok3_c = skip_3p
                    if not skip_3p:
                        u3_c = build_url(ch, cand_ci, nights, 3)
                        cu3_c, _, txt3_c, in3_c = fetch_text(
                            driver, u3_c, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres, scroll_tripla=is_tripla
                        )
                        ok3_c, p3_c, _, _ = detect_availability(ch["engine"], cu3_c, txt3_c, target_ci=cand_ci, input_vals=in3_c)
                        if ok3_c:
                            res_3p_prices = p3_c[:4]
                            res_3p_kw = match_room_keywords(txt3_c, target.get("room_keywords_3p"))
                            m3_c, lbl3_c = extract_matched_room_total(ch["engine"], target["code"], txt3_c, cand_ci, nights, 3, meal="RO")
                            opts3_c = extract_all_room_options(ch["engine"], target["code"], txt3_c, cand_ci, nights, 3, meal="RO")

                    if m2_c and (skip_3p or m3_c):
                        res_2p_kw = match_room_keywords(txt2_c, target.get("room_keywords_2p"))
                        matched_total_2p, matched_label_2p, room_options_2p = m2_c, lbl2_c, opts2_c
                        matched_total_3p, matched_label_3p, room_options_3p = m3_c, lbl3_c, opts3_c
                        price_mode = "proxy_live"
                        proxy_checkin = cand_ci.isoformat()
                        proxy_checkout = (cand_ci + dt.timedelta(days=nights)).isoformat()
                        if probe_1p:
                            u1_c = build_url(ch, cand_ci, nights, 1)
                            cu1_c, _, txt1_c, in1_c = fetch_text(
                                driver, u1_c, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres, scroll_tripla=is_tripla
                            )
                            ok1_c, _, _, _ = detect_availability(ch["engine"], cu1_c, txt1_c, target_ci=cand_ci, input_vals=in1_c)
                            if ok1_c:
                                matched_total_1p, matched_label_1p = extract_matched_room_total(
                                    ch["engine"], target["code"], txt1_c, cand_ci, nights, 1, meal="RO"
                                )
                                room_options_1p = extract_all_room_options(
                                    ch["engine"], target["code"], txt1_c, cand_ci, nights, 1, meal="RO"
                                )
                        break
            elif res_2p["last_bookable_date"] and not skip_3p:
                lb = dt.date.fromisoformat(res_2p["last_bookable_date"])
                u3 = build_url(ch, lb, nights, 3)
                cu3, _, txt3, in3 = fetch_text(
                    driver, u3, wait_sec=ch.get("wait_sec", 5.5), click_search_tokyustay=is_ts, expand_d_reserve=is_dres
                )
                ok3, p3, _, _ = detect_availability(ch["engine"], cu3, txt3, target_ci=lb, input_vals=in3)
                res_3p_prices = p3[:4]
                if ok3:
                    res_3p_kw = match_room_keywords(txt3, target.get("room_keywords_3p"))

            lb_date = dt.date.fromisoformat(res_2p["last_bookable_date"]) if res_2p["last_bookable_date"] else None
            if res_2p["open_now"]:
                inferred = {
                    "rule_type": "open_now",
                    "rule_label": "OPEN NOW for Oct 2027",
                    "lead_days": (target_ci - TODAY_JST).days,
                    "earliest_open_date_jst": TODAY_JST.isoformat(),
                    "earliest_open_jst": "OPEN NOW",
                    "earliest_open_sgt": "OPEN NOW",
                }
            else:
                inferred = infer_window(target_ci, lb_date, TODAY_JST, ch.get("release_hour_jst", 0))

            partial_sold = bool(res_2p.get("partial_sold_out") or res_3p_partial)
            ch_type, ch_label, probe_state, ui_hint = _channel_meta(
                ch["name"], ch["engine"], res_2p["open_now"], res_2p["last_bookable_date"], partial_sold
            )

            ch_out = {
                "channel": ch["name"],
                "channel_type": ch_type,
                "channel_label": ch_label,
                "engine": ch["engine"],
                "probe_state": probe_state,
                "price_mode": price_mode,
                "proxy_checkin": proxy_checkin,
                "proxy_checkout": proxy_checkout,
                "verified_date_echo": bool(res_2p.get("verified_date_echo") or res_3p_echo),
                "partial_sold_out": partial_sold,
                "ui_hint": ui_hint,
                "open_now_2p": res_2p["open_now"],
                "open_now_3p": res_3p_open,
                "last_bookable_date": res_2p["last_bookable_date"],
                "inferred_window": inferred,
                "target_prices_2p_jpy": res_2p["target_prices_2p_jpy"] if "target_prices_2p_jpy" in res_2p else res_2p["target_prices_jpy"],
                "target_prices_3p_jpy": res_3p_prices,
                "matched_total_2p_jpy": matched_total_2p,
                "matched_room_label_2p": matched_label_2p,
                "matched_total_3p_jpy": matched_total_3p,
                "matched_room_label_3p": matched_label_3p,
                "room_options_2p": room_options_2p,
                "room_options_3p": room_options_3p,
                "matched_room_kw_2p": res_2p_kw,
                "matched_room_kw_3p": res_3p_kw,
                "booking_url_2p": build_url(ch, target_ci, nights, 2),
                "booking_url_3p": build_url(ch, target_ci, nights, 3) if not skip_3p else "",
                "probe_count": len(res_2p["probes"]),
                "probes": res_2p["probes"],
            }
            if probe_1p:
                ch_out["open_now_1p"] = res_1p_open
                ch_out["matched_total_1p_jpy"] = matched_total_1p
                ch_out["matched_room_label_1p"] = matched_label_1p
                ch_out["room_options_1p"] = room_options_1p
                ch_out["booking_url_1p"] = build_url(ch, target_ci, nights, 1)
            if extract_bf:
                ch_out["matched_total_2p_bf_jpy"] = matched_total_2p_bf
                ch_out["matched_room_label_2p_bf"] = matched_label_2p_bf
                ch_out["matched_total_3p_bf_jpy"] = matched_total_3p_bf
                ch_out["matched_room_label_3p_bf"] = matched_label_3p_bf
                ch_out["room_options_2p_bf"] = room_options_2p_bf
                ch_out["room_options_3p_bf"] = room_options_3p_bf
                if probe_1p:
                    ch_out["matched_total_1p_bf_jpy"] = matched_total_1p_bf
                    ch_out["matched_room_label_1p_bf"] = matched_label_1p_bf
                    ch_out["room_options_1p_bf"] = room_options_1p_bf

            results.append(ch_out)
            status_tag = f"{probe_state} (max={res_2p['last_bookable_date']} -> {inferred['earliest_open_sgt']})"
            mt_bits = []
            if price_mode == "proxy_live":
                mt_bits.append(f"PROXY({proxy_checkin})")
            if matched_total_3p:
                mt_bits.append(f"3p={matched_total_3p}({len(room_options_3p)}rm)")
            if matched_total_2p:
                mt_bits.append(f"2p={matched_total_2p}({len(room_options_2p)}rm)")
            if matched_total_1p:
                mt_bits.append(f"1p={matched_total_1p}({len(room_options_1p)}rm)")
            if matched_total_2p_bf or matched_total_3p_bf:
                mt_bits.append(f"BF(3p={matched_total_3p_bf},2p={matched_total_2p_bf},1p={matched_total_1p_bf})")
            mt_info = f" | {' '.join(mt_bits)}" if mt_bits else ""
            print(f"  [{target['code']}] {ch['name']:26s} | {status_tag}{mt_info}", flush=True)

        return {
            "stop_id": target["stop_id"],
            "code": target["code"],
            "is_candidate": bool(target.get("is_candidate", False)),
            "picker_alternate": bool(target.get("picker_alternate", False)),
            "hotel": target["hotel"],
            "city": target["city"],
            "checkin": target["checkin"],
            "checkout": target["checkout"],
            "nights": nights,
            "rooms_target": target["rooms_target"],
            "member_program": target["member_program"],
            "channels": results,
        }
    finally:
        driver.quit()


def push_radar_to_apps_script(api_url, payload):
    """Optionally syncs freshly probed BookingRadar rows to your private Google Sheet via Apps Script."""
    items = []
    for h in payload.get("hotels", []):
        if h.get("picker_alternate"):
            continue
        chs = h.get("channels", [])
        # Prefer Official channel for window tracking, fall back to any open channel
        off = next((c for c in chs if "Official" in c.get("channel", "")), None) or (chs[0] if chs else {})
        jpc = next((c for c in chs if c.get("channel") == "JAPANiCAN"), None)
        primary = off if (off.get("open_now_2p") or off.get("last_bookable_date")) else (jpc or off)
        inf = primary.get("inferred_window", {})
        is_open = bool(primary.get("open_now_2p"))

        summary = " | ".join(
            f"{c['channel']}: " + (
                "OPEN NOW" if c.get("open_now_2p") else (
                    f"max {c['last_bookable_date']} -> {c.get('inferred_window', {}).get('earliest_open_sgt')}"
                    if c.get("last_bookable_date") else "check direct link"
                )
            )
            for c in chs
        )
        items.append({
            "sheet": "BookingRadar",
            "keyCol": "ItemID",
            "keyVal": f"RAD_H_{h['code']}",
            "row": {
                "ItemID": f"RAD_H_{h['code']}",
                "Category": "Hotel",
                "StopID": str(h["stop_id"]),
                "Title": f"{h['hotel']}{' (Stop 7 Candidate - 2 Baths)' if h.get('is_candidate') else ''}",
                "RoomTarget": f"Parents+Sis: {h['rooms_target']['parents_sister_3p']} · Bros: {h['rooms_target']['brothers_2p']}",
                "Channel": f"{primary.get('channel', 'Official')} ({h.get('member_program', '')})",
                "ChannelURL": primary.get("booking_url_3p") or primary.get("booking_url_2p") or "",
                "TargetCheckIn": h["checkin"],
                "TargetCheckOut": h["checkout"],
                "LastBookableObserved": primary.get("last_bookable_date") or "",
                "WindowRule": inf.get("rule_label") or "",
                "EarliestOpenJST": inf.get("earliest_open_jst") or ("OPEN NOW" if is_open else ""),
                "EarliestOpenSGT": inf.get("earliest_open_sgt") or ("OPEN NOW" if is_open else ""),
                "Status": "OPEN_NOW" if is_open else "UPCOMING",
                "Notes": summary,
                "LastProbedAt": payload.get("generated_at_jst", ""),
            },
        })

    req = urllib.request.Request(
        api_url,
        data=json.dumps({"action": "batchUpsert", "items": items}).encode("utf-8"),
        headers={"Content-Type": "text/plain;charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        print("Apps Script sync response:", resp.read().decode("utf-8")[:200], flush=True)


# =========================================================================
# CANONICAL SINGLE-SOURCE-OF-TRUTH (SSOT) HOTEL RATES REGISTRY
# =========================================================================
# Verified proxy fallback rates (raw D=2p, T=3p, S=1p totals in JPY + onsite taxes).
# Whenever the nightly Selenium probe finds live VERIFIED_OPEN Official rates for
# Oct 15-31, 2027, build_canonical_rates_registry() overlays the live room totals
# and full vacant room option menus automatically on top of these fallbacks.
PROXY_FALLBACK_RATES = {
    "1A": {
        "hotelCode": "1A", "stopId": 1, "nights": 1, "meal": "ro", "tokyoTaxPct": 0.03,
        "source": "Official Tokyu Hotels (Apr 9–10, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 859, "2p": 815},
        "rooms": {
            "3p": {"defaultJpy": 28641, "defaultLabel": "29 m² Triple (2× 110 cm beds + 97 cm extra)"},
            "2p": {"defaultJpy": 27150, "defaultLabel": "23 m² Standard Twin (2× 110 cm beds)"},
        },
    },
    "1B": {
        "hotelCode": "1A", "stopId": 1, "nights": 1, "meal": "ro", "tokyoTaxPct": 0.03,
        "source": "Official Tokyu Hotels (Apr 9–10, 2027 proxy)",
        "onsiteTaxJpy": {"2p": 815, "1p": 803},
        "rooms": {
            "2p": {"defaultJpy": 27150, "defaultLabel": "23 m² Standard Twin (2× 110 cm beds)"},
            "1p": {"defaultJpy": 26753, "defaultLabel": "19 m² Excel Single (140 cm bed)"},
        },
    },
    "2A_BF": {
        "hotelCode": "2A_BF", "stopId": 2, "nights": 2, "meal": "bf", "tokyoTaxPct": 0.0,
        "source": "Official Dormy Hotels (Apr 10–12, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 1800, "2p": 1200},
        "rooms": {
            "3p": {"defaultJpy": 122850, "defaultLabel": "37 m² Deluxe Twin (2× 120 cm + 100 cm extra · BF)"},
            "2p": {"defaultJpy": 68400, "defaultLabel": "18 m² Hollywood Twin (2× 110 cm beds · BF)"},
        },
    },
    "2A_RO": {
        "hotelCode": "2A_RO", "stopId": 2, "nights": 2, "meal": "ro", "tokyoTaxPct": 0.0,
        "source": "Official Dormy Hotels (Apr 10–12, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 1800, "2p": 1200},
        "rooms": {
            "3p": {"defaultJpy": 106650, "defaultLabel": "37 m² Deluxe Twin (2× 120 cm + 100 cm extra · RO)"},
            "2p": {"defaultJpy": 57600, "defaultLabel": "18 m² Hollywood Twin (2× 110 cm beds · RO)"},
        },
    },
    "2B_BF": {
        "hotelCode": "2B", "stopId": 2, "nights": 2, "meal": "bf", "tokyoTaxPct": 0.0,
        "source": "Official DirectIn (Apr 10–12, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 600, "2p": 400, "1p": 200},
        "rooms": {
            "3p": {"defaultJpy": 69201, "defaultLabel": "39 m² 7F Supreme Twin (1-of-1 · BF)"},
            "2p": {"defaultJpy": 38286, "defaultLabel": "22 m² Standard Twin (2× 120 cm · BF)"},
            "1p": {"defaultJpy": 20853, "defaultLabel": "16 m² Casual Double (BF)"},
        },
    },
    "2B_RO": {
        "hotelCode": "2B", "stopId": 2, "nights": 2, "meal": "ro", "tokyoTaxPct": 0.0,
        "source": "Official DirectIn (Apr 10–12, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 600, "2p": 400, "1p": 200},
        "rooms": {
            "3p": {"defaultJpy": 57321, "defaultLabel": "39 m² 7F Supreme Twin (1-of-1 · RO)"},
            "2p": {"defaultJpy": 30366, "defaultLabel": "22 m² Standard Twin (2× 120 cm · RO)"},
            "1p": {"defaultJpy": 16893, "defaultLabel": "16 m² Casual Double (RO)"},
        },
    },
    "3A": {
        "hotelCode": "3A", "stopId": 3, "nights": 2, "meal": "hb", "tokyoTaxPct": 0.0,
        "source": "JAPANiCAN (Apr 12–14, 2027 proxy · Type AW)",
        "onsiteTaxJpy": {"3p": 4800, "2p": 3200},
        "rooms": {
            "3p": {"defaultJpy": 232848, "defaultLabel": "Type AW Japanese-Style Room (65 m² · HB Kaiseki)"},
            "2p": {"defaultJpy": 159544, "defaultLabel": "Type AW Japanese-Style Room (65 m² · HB Kaiseki)"},
        },
    },
    "3B_STD": {
        "hotelCode": "3B_STD", "stopId": 3, "nights": 2, "meal": "hb", "tokyoTaxPct": 0.0,
        "source": "JAPANiCAN (Apr 12–14, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 3000, "2p": 2000},
        "rooms": {
            "3p": {"defaultJpy": 129360, "defaultLabel": "Priority 1: 3p Two-Room Jap-West (~40 m² w/ unit bath · Std Kaiseki)"},
            "2p": {"defaultJpy": 90552, "defaultLabel": "Priority 2: 2p Two-Room Jap-West (~40 m² w/ bath · Std Kaiseki)"},
        },
    },
    "3B_WAGYU": {
        "hotelCode": "3B_STD", "stopId": 3, "nights": 2, "meal": "hb", "tokyoTaxPct": 0.0,
        "source": "JAPANiCAN (Apr 12–14, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 3000, "2p": 2000},
        "rooms": {
            "3p": {"defaultJpy": 145530, "defaultLabel": "3p Two-Room Jap-West (~40 m² w/ unit bath · Wagyu Kaiseki)"},
            "2p": {"defaultJpy": 101332, "defaultLabel": "2p Two-Room Jap-West (~40 m² w/ bath · Wagyu Kaiseki)"},
        },
    },
    "4A": {
        "hotelCode": "4A", "stopId": 4, "nights": 2, "meal": "hb", "tokyoTaxPct": 0.0,
        "source": "Official Noguchi Kanko (May 12–14, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 4800, "2p": 3200},
        "rooms": {
            "3p": {"defaultJpy": 169290, "defaultLabel": "56 m² Nonokaze Club Jap-West (Lake View · HB Buffet)"},
            "2p": {"defaultJpy": 112860, "defaultLabel": "56 m² Nonokaze Club Deluxe Twin (Lake View · HB Buffet)"},
        },
    },
    "4B": {
        "hotelCode": "4A", "stopId": 4, "nights": 2, "meal": "hb", "tokyoTaxPct": 0.0,
        "source": "Official Noguchi Kanko (May 12–14, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 4800, "2p": 3200},
        "rooms": {
            "3p": {"defaultJpy": 169290, "defaultLabel": "56 m² Nonokaze Club Jap-West (Lake View · HB Buffet)"},
            "2p": {"defaultJpy": 96140, "defaultLabel": "36.8 m² Spa Resort 7F Standard Twin (Lake View · HB Buffet)"},
        },
    },
    "5A": {
        "hotelCode": "5A", "stopId": 5, "nights": 3, "meal": "ro", "tokyoTaxPct": 0.0,
        "source": "Official Tokyu Stay + JAPANiCAN (May 14–17, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 2700, "2p": 1800, "1p": 900},
        "rooms": {
            "3p": {"defaultJpy": 140238, "defaultLabel": "33 m² Corner Twin (3p, washer-dryer & kitchenette)"},
            "2p": {"defaultJpy": 56538, "defaultLabel": "19 m² Standard Twin (washer-dryer & mini kitchen)"},
            "1p": {"defaultJpy": 49896, "defaultLabel": "16 m² Comfort Double (washer-dryer)"},
        },
    },
    "6A": {
        "hotelCode": "6A", "stopId": 6, "nights": 3, "meal": "ro", "tokyoTaxPct": 0.0,
        "source": "Official Gate Hotel + JAPANiCAN (Apr 19–22, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 2700, "2p": 1800},
        "rooms": {
            "3p": {"defaultJpy": 81645, "defaultLabel": "31 m² Scenic Hollywood Triple"},
            "2p": {"defaultJpy": 67350, "defaultLabel": "26 m² Essential Twin (2 separate beds)"},
        },
    },
    # ---- STOP 7: TOKYO (GINZA / HIBIYA / KYOBASHI) ----
    "7A_twin_ro": {
        "hotelCode": "7A", "stopId": 7, "nights": 3, "meal": "ro", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official THE FUJITA MEMBERS (Oct 28–31, 2027 RO snapshot)",
        "onsiteTaxJpy": {"3p": 4156, "2p": 3526},
        "rooms": {
            "3p": {"defaultJpy": 138540, "defaultLabel": "23 m² Standard Triple (3× 110 cm beds · RO)"},
            "2p": {"defaultJpy": 117540, "defaultLabel": "23 m² Standard Twin (2× 110 cm beds · RO)"},
        },
    },
    "7A_twin_bf": {
        "hotelCode": "7A", "stopId": 7, "nights": 3, "meal": "bf", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official THE FUJITA MEMBERS (Oct 28–31, 2027 BF snapshot)",
        "onsiteTaxJpy": {"3p": 4776, "2p": 3940},
        "rooms": {
            "3p": {"defaultJpy": 159210, "defaultLabel": "23 m² Standard Triple (3× 110 cm beds · BF)"},
            "2p": {"defaultJpy": 131340, "defaultLabel": "23 m² Standard Twin (2× 110 cm beds · BF)"},
        },
    },
    "7A_double_ro": {
        "hotelCode": "7A", "stopId": 7, "nights": 3, "meal": "ro", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official THE FUJITA MEMBERS (Oct 28–31, 2027 RO snapshot)",
        "onsiteTaxJpy": {"3p": 4156, "2p": 2783},
        "rooms": {
            "3p": {"defaultJpy": 138540, "defaultLabel": "23 m² Standard Triple (3× 110 cm beds · RO)"},
            "2p": {"defaultJpy": 92760, "defaultLabel": "15 m² Concept Flooring Double (140 cm · RO)"},
        },
    },
    "7A_double_bf": {
        "hotelCode": "7A", "stopId": 7, "nights": 3, "meal": "bf", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official THE FUJITA MEMBERS (Oct 28–31, 2027 BF snapshot)",
        "onsiteTaxJpy": {"3p": 4776, "2p": 3195},
        "rooms": {
            "3p": {"defaultJpy": 159210, "defaultLabel": "23 m² Standard Triple (3× 110 cm beds · BF)"},
            "2p": {"defaultJpy": 106500, "defaultLabel": "15 m² Concept Flooring Double (140 cm · BF)"},
        },
    },
    "7B_twin_ro": {
        "hotelCode": "7B", "stopId": 7, "nights": 3, "meal": "ro", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Super Hotel (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 5346, "2p": 3136},
        "rooms": {
            "3p": {"defaultJpy": 178200, "defaultLabel": "24 m² Connecting Standard Double (2× 12 m² w/ internal door · RO)"},
            "2p": {"defaultJpy": 104520, "defaultLabel": "17 m² Deluxe Twin (2 separate beds · RO)"},
        },
    },
    "7B_twin_bf": {
        "hotelCode": "7B", "stopId": 7, "nights": 3, "meal": "bf", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Super Hotel (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 5751, "2p": 3406},
        "rooms": {
            "3p": {"defaultJpy": 191700, "defaultLabel": "24 m² Connecting Standard Double (2× 12 m² w/ internal door · BF)"},
            "2p": {"defaultJpy": 113520, "defaultLabel": "17 m² Deluxe Twin (2 separate beds · BF)"},
        },
    },
    "7B_double_ro": {
        "hotelCode": "7B", "stopId": 7, "nights": 3, "meal": "ro", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Super Hotel (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 5346, "2p": 2731},
        "rooms": {
            "3p": {"defaultJpy": 178200, "defaultLabel": "24 m² Connecting Standard Double (2× 12 m² w/ internal door · RO)"},
            "2p": {"defaultJpy": 91020, "defaultLabel": "12 m² Standard Double (150 cm bed · RO)"},
        },
    },
    "7B_double_bf": {
        "hotelCode": "7B", "stopId": 7, "nights": 3, "meal": "bf", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Super Hotel (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 5751, "2p": 3001},
        "rooms": {
            "3p": {"defaultJpy": 191700, "defaultLabel": "24 m² Connecting Standard Double (2× 12 m² w/ internal door · BF)"},
            "2p": {"defaultJpy": 100020, "defaultLabel": "12 m² Standard Double (150 cm bed · BF)"},
        },
    },
    "7C_twin_ro": {
        "hotelCode": "7C", "stopId": 7, "nights": 3, "meal": "ro", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Sotetsu Hotels (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 6013, "2p": 3255, "1p": 2004},
        "rooms": {
            "3p": {"defaultJpy": 200448, "defaultLabel": "Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms · RO)"},
            "2p": {"defaultJpy": 108496, "defaultLabel": "18.6 m² Superior Twin (2× 120 cm Serta beds · RO)"},
            "1p": {"defaultJpy": 66816, "defaultLabel": "12 m² Standard Single (140 cm Serta bed · RO)"},
        },
    },
    "7C_twin_bf": {
        "hotelCode": "7C", "stopId": 7, "nights": 3, "meal": "bf", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Sotetsu Hotels (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 6607, "2p": 3651, "1p": 2202},
        "rooms": {
            "3p": {"defaultJpy": 220248, "defaultLabel": "Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms · BF)"},
            "2p": {"defaultJpy": 121696, "defaultLabel": "18.6 m² Superior Twin (2× 120 cm Serta beds · BF)"},
            "1p": {"defaultJpy": 73416, "defaultLabel": "12 m² Standard Single (140 cm Serta bed · BF)"},
        },
    },
    "7C_double_ro": {
        "hotelCode": "7C", "stopId": 7, "nights": 3, "meal": "ro", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Sotetsu Hotels (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 6013, "2p": 2888, "1p": 2004},
        "rooms": {
            "3p": {"defaultJpy": 200448, "defaultLabel": "Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms · RO)"},
            "2p": {"defaultJpy": 96256, "defaultLabel": "15.3 m² Comfort Double (140 cm Serta bed · RO)"},
            "1p": {"defaultJpy": 66816, "defaultLabel": "12 m² Standard Single (140 cm Serta bed · RO)"},
        },
    },
    "7C_double_bf": {
        "hotelCode": "7C", "stopId": 7, "nights": 3, "meal": "bf", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Sotetsu Hotels (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"3p": 6607, "2p": 3284, "1p": 2202},
        "rooms": {
            "3p": {"defaultJpy": 220248, "defaultLabel": "Connecting Rooms (18.6 m² + 15.3 m², internal door & 2 bathrooms · BF)"},
            "2p": {"defaultJpy": 109456, "defaultLabel": "15.3 m² Comfort Double (140 cm Serta bed · BF)"},
            "1p": {"defaultJpy": 73416, "defaultLabel": "12 m² Standard Single (140 cm Serta bed · BF)"},
        },
    },
    "7D_twin_ro": {
        "hotelCode": "7D", "stopId": 7, "nights": 3, "meal": "ro", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 3004, "1p": 2802},
        "rooms": {
            "2p": {"defaultJpy": 100118, "defaultLabel": "18.4 m² Economy Twin (RO · Member)"},
            "1p": {"defaultJpy": 93415, "defaultLabel": "15 m² Inside Semi-Double (RO · Member)"},
        },
    },
    "7D_twin_bf": {
        "hotelCode": "7D", "stopId": 7, "nights": 3, "meal": "bf", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 3367, "1p": 2985},
        "rooms": {
            "2p": {"defaultJpy": 112232, "defaultLabel": "18.4 m² Economy Twin (BF · Member)"},
            "1p": {"defaultJpy": 99484, "defaultLabel": "15 m² Inside Semi-Double (BF · Member)"},
        },
    },
    "7D_double_ro": {
        "hotelCode": "7D", "stopId": 7, "nights": 3, "meal": "ro", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 2802, "1p": 2802},
        "rooms": {
            "2p": {"defaultJpy": 93414, "defaultLabel": "15 m² Inside Semi-Double (RO · Member)"},
            "1p": {"defaultJpy": 93415, "defaultLabel": "15 m² Inside Semi-Double (RO · Member)"},
        },
    },
    "7D_double_bf": {
        "hotelCode": "7D", "stopId": 7, "nights": 3, "meal": "bf", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 3166, "1p": 2985},
        "rooms": {
            "2p": {"defaultJpy": 105524, "defaultLabel": "15 m² Inside Semi-Double (BF · Member)"},
            "1p": {"defaultJpy": 99484, "defaultLabel": "15 m² Inside Semi-Double (BF · Member)"},
        },
    },
    "7E_twin_ro": {
        "hotelCode": "7E", "stopId": 7, "nights": 3, "meal": "ro", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "JAPANiCAN OTA (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 6015, "1p": 3590},
        "rooms": {
            "2p": {"defaultJpy": 200508, "defaultLabel": "23 m² Twin (JAPANiCAN Live Oct 2027 · RO)"},
            "1p": {"defaultJpy": 119658, "defaultLabel": "15 m² Semi-Double (JAPANiCAN Live Oct 2027 · RO)"},
        },
    },
    "7E_twin_bf": {
        "hotelCode": "7E", "stopId": 7, "nights": 3, "meal": "bf", "beds": "twin", "tokyoTaxPct": 0.03,
        "source": "JAPANiCAN OTA (Oct 28–31, 2027 snapshot)",
        "onsiteTaxJpy": {"2p": 6456, "1p": 3810},
        "rooms": {
            "2p": {"defaultJpy": 215190, "defaultLabel": "23 m² Twin (JAPANiCAN Live Oct 2027 · BF)"},
            "1p": {"defaultJpy": 126999, "defaultLabel": "15 m² Semi-Double (JAPANiCAN Live Oct 2027 · BF)"},
        },
    },
    "7E_double_ro": {
        "hotelCode": "7E", "stopId": 7, "nights": 3, "meal": "ro", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"2p": 1901, "1p": 1901},
        "rooms": {
            "2p": {"defaultJpy": 63374, "defaultLabel": "15.1 m² Economy Double (RO · Official proxy)"},
            "1p": {"defaultJpy": 63376, "defaultLabel": "15.1 m² Economy Double (RO · Official proxy)"},
        },
    },
    "7E_double_bf": {
        "hotelCode": "7E", "stopId": 7, "nights": 3, "meal": "bf", "beds": "double", "tokyoTaxPct": 0.03,
        "source": "Official Hankyu-Hanshin (Apr 22–25, 2027 proxy)",
        "onsiteTaxJpy": {"2p": 2265, "1p": 2083},
        "rooms": {
            "2p": {"defaultJpy": 75486, "defaultLabel": "15.1 m² Economy Double (BF · Official proxy)"},
            "1p": {"defaultJpy": 69445, "defaultLabel": "15.1 m² Economy Double (BF · Official proxy)"},
        },
    },
}


def _pick_double_option(options):
    """Selects the cheapest genuine Double / Semi-Double room from live room_options_2p."""
    doubles = [
        o for o in (options or [])
        if o.get("total_jpy") and "double" in (o.get("name") or "").lower()
        and "twin" not in (o.get("name") or "").lower()
    ]
    if not doubles:
        return None
    doubles.sort(key=lambda o: o["total_jpy"])
    return doubles[0]


def _pick_spa_resort_option(options):
    """Selects the cheapest Spa Resort (36.8 m²) 2p room on Nonokaze Resort (4A) for Picker 4B."""
    cands = [
        o for o in (options or [])
        if o.get("total_jpy") and "spa resort" in (o.get("name") or "").lower()
        and "nonokaze club" not in (o.get("name") or "").lower()
    ]
    if not cands:
        return None
    cands.sort(key=lambda o: o["total_jpy"])
    return cands[0]


def build_canonical_rates_registry(hotel_results, generated_at_jst, probe_date_jst):
    """Builds the top-level SSOT `rates` map in booking_windows_2027.json.

    Merges:
      1. LIVE VERIFIED_OPEN Official rates & vacant room options for Oct 15–31, 2027 (`status: "live"`).
      2. CLOSEST-DATE live Official proxy rates & vacant room options for locked hotels whose Oct 2027
         window is still closed (`status: "estimate"`, tagged with exact `proxyDates` & source).
      3. Static `PROXY_FALLBACK_RATES` for unlocked Picker alternate hotels (or any unavailable room).
    """
    by_code = {h.get("code"): h for h in (hotel_results or []) if h.get("code")}
    rates = {}

    for rate_key, fb in PROXY_FALLBACK_RATES.items():
        h_code = fb["hotelCode"]
        h_obj = by_code.get(h_code) or {}
        chs = h_obj.get("channels") or []

        primary_ch = next((c for c in chs if "Official" in (c.get("channel") or "")), None) or (chs[0] if chs else None)

        ch_name = (primary_ch or {}).get("channel") or ""
        probe_state = (primary_ch or {}).get("probe_state") or ""
        price_mode = (primary_ch or {}).get("price_mode") or ("live" if probe_state == "VERIFIED_OPEN" else "none")
        is_verified_open = probe_state == "VERIFIED_OPEN"
        is_proxy_live = (not is_verified_open) and (price_mode == "proxy_live")

        proxy_ci = (primary_ch or {}).get("proxy_checkin") or ""
        proxy_co = (primary_ch or {}).get("proxy_checkout") or ""
        proxy_dates_str = _format_proxy_range(proxy_ci, fb["nights"]) if (is_proxy_live and proxy_ci) else ""
        last_bookable = (primary_ch or {}).get("last_bookable_date") or ""
        max_short = ""
        if last_bookable:
            try:
                lb_dt = dt.date.fromisoformat(last_bookable)
                max_short = f"{lb_dt.strftime('%b')} {lb_dt.day}, {lb_dt.year}"
            except Exception:
                max_short = last_bookable

        earliest_open = ((primary_ch or {}).get("inferred_window") or {}).get("earliest_open_sgt")
        if is_verified_open:
            earliest_open = "OPEN NOW"

        use_bf_fields = (fb.get("meal") == "bf" and h_code in ("2B", "7A", "7B", "7C", "7D", "7E"))
        use_wagyu_fields = (rate_key == "3B_WAGYU" and h_code == "3B_STD")
        beds_mode = fb.get("beds")  # 'twin' | 'double' | None
        allow_overlay = bool(primary_ch) and (is_verified_open or is_proxy_live)

        rooms_out = {}
        live_pax_count = 0
        sold_out_pax_count = 0
        proxy_live_pax_count = 0
        total_pax_count = len(fb["rooms"])

        for pax_key, fb_room in fb["rooms"].items():
            if use_wagyu_fields:
                suffix = f"{pax_key}_wagyu"
            elif use_bf_fields:
                suffix = f"{pax_key}_bf"
            else:
                suffix = pax_key

            scraped_total = None
            scraped_label = ""
            scraped_options = []

            if allow_overlay:
                raw_opts = primary_ch.get(f"room_options_{suffix}") or []
                for o in raw_opts:
                    if o.get("total_jpy") and int(o["total_jpy"]) > 0:
                        opt_rec = {
                            "name": str(o.get("name") or "").strip(),
                            "total_jpy": int(o["total_jpy"]),
                            "plan_note": str(o.get("plan_note") or "").strip(),
                        }
                        if o.get("regular_jpy") and int(o["regular_jpy"]) > int(o["total_jpy"]):
                            opt_rec["regular_jpy"] = int(o["regular_jpy"])
                        scraped_options.append(opt_rec)
                if rate_key == "4B" and pax_key == "2p":
                    spa = _pick_spa_resort_option(scraped_options)
                    if spa:
                        scraped_total = spa["total_jpy"]
                        scraped_label = f"{spa['name']} ({spa['plan_note']})" if spa.get("plan_note") else spa["name"]
                elif beds_mode == "double" and pax_key == "2p":
                    dbl = _pick_double_option(scraped_options)
                    if dbl:
                        scraped_total = dbl["total_jpy"]
                        scraped_label = f"{dbl['name']} ({'BF' if use_bf_fields else 'RO'}, Official)"
                else:
                    matched_val = primary_ch.get(f"matched_total_{suffix}_jpy")
                    if matched_val and int(matched_val) > 0:
                        scraped_total = int(matched_val)
                        scraped_label = str(primary_ch.get(f"matched_room_label_{suffix}") or "").strip() or fb_room["defaultLabel"]

            matched_opt = None
            if scraped_total and scraped_options:
                matched_opt = next((o for o in scraped_options if o["total_jpy"] == scraped_total), None)
            plan_note_raw = (matched_opt or {}).get("plan_note", "")
            regular_jpy = int((matched_opt or {}).get("regular_jpy") or 0)
            if scraped_total and is_verified_open:
                if plan_note_raw:
                    # Prefer explicit concise plan tag; strip leading RO/BF meal token for compact display
                    cleaned_note = re.sub(r"^(?:RO|BF|HB(?:\s+Buffet)?)\s*·\s*", "", plan_note_raw, flags=re.I).strip()
                    plan_tag = cleaned_note[:26]
                elif h_code == "2A_BF":
                    plan_tag = "Dormy Std · BF"
                elif h_code == "6A":
                    plan_tag = "Member · 90d EB"
                elif h_code == "7A":
                    plan_tag = "Member · 60d EB"
                else:
                    plan_tag = _short_plan_tag(scraped_label, "member" in scraped_label.lower(), "")
            else:
                plan_tag = ""

            if scraped_total and scraped_total > 0 and is_verified_open:
                live_pax_count += 1
                room_source = f"{ch_name} · Live Oct 2027 ({probe_date_jst})"
                rooms_out[pax_key] = {
                    "defaultJpy": scraped_total,
                    "benchmarkJpy": int(fb_room["defaultJpy"]),
                    "defaultLabel": scraped_label or fb_room["defaultLabel"],
                    "status": "live",
                    "source": room_source,
                    "proxyDates": "",
                    "planTag": plan_tag,
                    "regularJpy": regular_jpy,
                    "options": scraped_options,
                }
            elif is_verified_open and bool(primary_ch.get(f"open_now_{pax_key}")) and not scraped_total:
                sold_out_pax_count += 1
                rooms_out[pax_key] = {
                    "defaultJpy": 0,
                    "benchmarkJpy": int(fb_room["defaultJpy"]),
                    "defaultLabel": fb_room["defaultLabel"],
                    "status": "sold_out",
                    "source": f"{ch_name} · Target room sold out ({probe_date_jst})",
                    "proxyDates": "",
                    "planTag": "",
                    "regularJpy": 0,
                    "options": scraped_options,
                }
            elif scraped_total and scraped_total > 0 and is_proxy_live:
                proxy_live_pax_count += 1
                max_bit = f" · window max {max_short}" if max_short else ""
                room_source = f"Estimate based on {proxy_dates_str} {ch_name}{max_bit}"
                rooms_out[pax_key] = {
                    "defaultJpy": scraped_total,
                    "benchmarkJpy": int(fb_room["defaultJpy"]),
                    "defaultLabel": scraped_label or fb_room["defaultLabel"],
                    "status": "estimate",
                    "source": room_source,
                    "proxyDates": proxy_dates_str,
                    "planTag": "",
                    "regularJpy": 0,
                    "options": scraped_options,
                }
            else:
                rooms_out[pax_key] = {
                    "defaultJpy": int(fb_room["defaultJpy"]),
                    "benchmarkJpy": int(fb_room["defaultJpy"]),
                    "defaultLabel": fb_room["defaultLabel"],
                    "status": "estimate",
                    "source": fb["source"],
                    "proxyDates": "",
                    "planTag": "",
                    "regularJpy": 0,
                    "options": [],
                }

        # Onsite taxes: recalculate Tokyo 3% from active room totals; keep Hokkaido fixed/tiered amounts
        tokyo_pct = float(fb.get("tokyoTaxPct") or 0.0)
        onsite_tax = {}
        for pax_key, r_data in rooms_out.items():
            if tokyo_pct > 0:
                base_tax_jpy = r_data["defaultJpy"] or r_data.get("benchmarkJpy", 0)
                onsite_tax[pax_key] = int(base_tax_jpy * tokyo_pct + 0.5)
            else:
                onsite_tax[pax_key] = int(fb.get("onsiteTaxJpy", {}).get(pax_key, 0))

        if live_pax_count == total_pax_count and total_pax_count > 0:
            overall_status = "live"
            overall_source = f"{ch_name} · Live Oct 2027 ({probe_date_jst})"
        elif live_pax_count > 0:
            overall_status = "partial"
            if sold_out_pax_count > 0:
                overall_source = f"{ch_name} · Live Oct 2027 ({probe_date_jst}, target room sold out)"
            else:
                overall_source = f"{ch_name} Live ({probe_date_jst}) + proxy fallback for closed/unlisted room"
        elif sold_out_pax_count > 0:
            overall_status = "sold_out"
            overall_source = f"{ch_name} · Target room sold out ({probe_date_jst})"
        elif proxy_live_pax_count > 0:
            overall_status = "estimate"
            max_bit = f" · window max {max_short}" if max_short else ""
            overall_source = f"Estimate based on {proxy_dates_str} {ch_name}{max_bit}"
        else:
            overall_status = "estimate"
            overall_source = fb["source"]

        rates[rate_key] = {
            "rateKey": rate_key,
            "hotelCode": h_code,
            "stopId": fb["stopId"],
            "nights": fb["nights"],
            "meal": fb["meal"],
            "status": overall_status,
            "source": overall_source,
            "proxyDates": proxy_dates_str if proxy_live_pax_count > 0 else "",
            "proxyCheckIn": proxy_ci if proxy_live_pax_count > 0 else "",
            "proxyCheckOut": proxy_co if proxy_live_pax_count > 0 else "",
            "lastBookableDate": last_bookable,
            "probedAt": generated_at_jst if (live_pax_count > 0 or proxy_live_pax_count > 0 or sold_out_pax_count > 0) else "",
            "windowClosed": not is_verified_open,
            "earliestOpenSgt": earliest_open or "",
            "tokyoTaxPct": tokyo_pct,
            "onsiteTaxJpy": onsite_tax,
            "rooms": rooms_out,
        }

    return rates


def main():
    ap = argparse.ArgumentParser(description="Probe Official & OTA booking windows for Hokkaido + Tokyo 2027")
    ap.add_argument("--out", default=DEFAULT_OUT_PATH, help="Output path for booking_windows_2027.json")
    ap.add_argument("--workers", type=int, default=3, help="Parallel Chrome workers (use 2 on GitHub Actions)")
    ap.add_argument("--apps-script-url", default=os.environ.get("DASHBOARD_APPS_SCRIPT_URL", ""), help="Optional Apps Script /exec URL to push refreshed radar rows")
    ap.add_argument("--rebuild-rates-only", action="store_true", help="Rebuild the canonical SSOT `rates` registry inside --out without running Selenium")
    ap.add_argument("--merge-codes", default="", help="Comma-separated hotel codes to probe and merge into existing --out (e.g. 7C)")
    args = ap.parse_args()

    if args.rebuild_rates_only:
        with open(args.out, "r", encoding="utf-8") as f:
            payload = json.load(f)
        gen_at = payload.get("generated_at_jst") or dt.datetime.now(JST).strftime("%Y-%m-%d %H:%M JST")
        probe_date = payload.get("probe_date_jst") or TODAY_JST.isoformat()
        payload["rates"] = build_canonical_rates_registry(payload.get("hotels", []), gen_at, probe_date)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        live_cnt = sum(1 for r in payload["rates"].values() if r["status"] == "live")
        partial_cnt = sum(1 for r in payload["rates"].values() if r["status"] == "partial")
        est_cnt = sum(1 for r in payload["rates"].values() if r["status"] == "estimate")
        print(f"Rebuilt SSOT rates in {args.out}: {len(payload['rates'])} keys ({live_cnt} live, {partial_cnt} partial, {est_cnt} estimate)", flush=True)
        return

    merge_codes = {c.strip().upper() for c in str(args.merge_codes or "").split(",") if c.strip()}
    if merge_codes:
        targets_to_run = [t for t in HOTEL_TARGETS if str(t.get("code") or "").upper() in merge_codes]
        if not targets_to_run:
            print(f"ERROR: No HOTEL_TARGETS matched --merge-codes {args.merge_codes}", flush=True)
            sys.exit(1)
        t0 = time.time()
        print(f"Starting targeted Selenium merge probe for {sorted(merge_codes)} (Today JST: {TODAY_JST}, workers={args.workers})...", flush=True)
        fresh_results = []
        with ThreadPoolExecutor(max_workers=max(1, min(args.workers, len(targets_to_run)))) as ex:
            futs = {ex.submit(probe_hotel, t): t for t in targets_to_run}
            for fut in as_completed(futs):
                t = futs[fut]
                try:
                    fresh_results.append(fut.result())
                except Exception as e:
                    print(f"ERROR probing {t['hotel']}: {e}", flush=True)
                    fresh_results.append({"stop_id": t["stop_id"], "code": t["code"], "hotel": t["hotel"], "error": str(e), "channels": []})

        if os.path.exists(args.out):
            with open(args.out, "r", encoding="utf-8") as f:
                payload = json.load(f)
        else:
            payload = {"hotels": []}

        existing_hotels = [h for h in (payload.get("hotels") or []) if str(h.get("code") or "").upper() not in merge_codes]
        merged_hotels = existing_hotels + fresh_results
        merged_hotels.sort(key=lambda x: (x["stop_id"], x["code"]))

        gen_at = dt.datetime.now(JST).strftime("%Y-%m-%d %H:%M JST")
        probe_date = TODAY_JST.isoformat()
        payload["generated_at_jst"] = gen_at
        payload["probe_date_jst"] = probe_date
        payload["hotels"] = merged_hotels
        payload["rates"] = build_canonical_rates_registry(merged_hotels, gen_at, probe_date)
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(f"\nMerged {sorted(merge_codes)} into {args.out} ({len(merged_hotels)} hotels) in {round(time.time() - t0, 1)}s", flush=True)
        return

    t0 = time.time()
    print(f"Starting Official + OTA Selenium probe (Today JST: {TODAY_JST}, workers={args.workers})...", flush=True)

    hotel_results = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(probe_hotel, t): t for t in HOTEL_TARGETS}
        for fut in as_completed(futs):
            t = futs[fut]
            try:
                hotel_results.append(fut.result())
            except Exception as e:
                print(f"ERROR probing {t['hotel']}: {e}", flush=True)
                hotel_results.append({"stop_id": t["stop_id"], "code": t["code"], "hotel": t["hotel"], "error": str(e), "channels": []})

    hotel_results.sort(key=lambda x: (x["stop_id"], x["code"]))

    d_car = make_driver(lang="ja-JP")
    try:
        toyota_res = probe_toyota_jp(d_car)
        print(f"[Car] Toyota Rent a Car JP: {toyota_res['rule_label']} -> {toyota_res['earliest_open_sgt']}", flush=True)
    finally:
        d_car.quit()

    gen_at = dt.datetime.now(JST).strftime("%Y-%m-%d %H:%M JST")
    probe_date = TODAY_JST.isoformat()
    payload = {
        "generated_at_jst": gen_at,
        "probe_date_jst": probe_date,
        "elapsed_sec": round(time.time() - t0, 1),
        "hotels": hotel_results,
        "rates": build_canonical_rates_registry(hotel_results, gen_at, probe_date),
        "rental_car": toyota_res,
        "flights": {
            "status": "OPEN_NOW",
            "summary": "Multi-city Economy Value (SQ 634 / NH 55 / NH 54 / SQ 633) - S$1,399.50/adult quoted 10 Nov 2026",
            "earliest_open_sgt": "OPEN NOW",
        },
        "rail": {
            "item": "JR Hokkaido Limited Express Hokuto (Hakodate → Sapporo, Oct 25)",
            "rule_label": "1 month prior at 10:00 JST (JR-EAST Train Reservation / Eki-net)",
            "earliest_open_date_jst": "2027-09-25",
            "earliest_open_jst": "2027-09-25 10:00 JST",
            "earliest_open_sgt": "2027-09-25 09:00 SGT",
            "status": "OPEN_NOW" if TODAY_JST >= dt.date(2027, 9, 25) else "UPCOMING",
        },
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"\nSaved {args.out} in {payload['elapsed_sec']}s", flush=True)

    if args.apps_script_url:
        try:
            push_radar_to_apps_script(args.apps_script_url, payload)
        except Exception as e:
            print(f"WARN: Apps Script push failed: {e}", flush=True)


if __name__ == "__main__":
    main()
