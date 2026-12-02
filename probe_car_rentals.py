#!/usr/bin/env python3
"""
Hokkaido 2027 Dedicated Rental Car Booking-Window & EN-vs-JP Price Probe
======================================================================
Probes the 5 official rental-car providers with drop-off branches right beside
JR Hakodate Station (1–3 min walk to TOKYU STAY Hakodate-Asaichi):
  1. Toyota Rent a Car  (EN + JP) — New Chitose Airport Poplar (61201/002) → Hakodate Station (61301/003)
  2. ORIX Rent-A-Car    (EN + JP) — New Chitose Airport (shops_pk=1)       → Hakodate Ekimae (shops_pk=11)
  3. JR Hokkaido Ekiren (EN + JP) — New Chitose Airport (122000)           → Hakodate Office (141000)
  4. Nissan Rent a Car  (EN + JP) — New Chitose Airport                    → Hakodate Station (3B4C1)
  5. Nippon Rent-A-Car  (EN + JP) — New Chitose Airport (810034)           → Hakodate Station (810551)

Target Stay:
  Pickup: 2027-10-16 10:30 JST (after ANA NH 53 lands 09:30 at CTS)
  Return: 2027-10-22 15:00 JST (6 days + 4.5 hours = 7 billing days / 148.5h)

Requirements:
  - Clocks each portal's max bookable return date relative to the exact 6d 4.5h duration.
    If Oct 16–22, 2027 is open -> scrapes LIVE Oct 2027 rates (`status: "live"`).
    If closed -> scrapes the closest bookable 6d 4.5h stay ending on/before maxReturnDate (`status: "estimate"`).
  - Probes BOTH EN (foreigner) and JP (domestic) portals to surface EN vs. JP markup ("EN tax").
  - Vehicle filter: 7–10 seater MPVs / Wagons fitting 5 adults + 6 suitcases
    (e.g., Noah / Voxy / Serena / Stepwgn / Alphard / Vellfire / Elgrand / HiAce Grand Cabin).
    Fetches all available model/year variants (e.g., Toyota W2/W3 specific models).
  - All-in quoted total = Base + Model Fee (if specific) + One-Way Fee (CTS→Hakodate)
    + Full Coverage (CDW + NOC / Double Protection / RAP / NAS / Anshin) + ETC Card (2WD fine; no 4WD).
  - 7-Day Hokkaido Expressway Pass (HEP) & Mid-Oct Studless Winter Tires are excluded from
    the quoted total and surfaced separately as notes.

Outputs:
  car_rental_windows_2027.json (Single Source of Truth for Trip Master Dashboard Transport & Budget tabs).
"""

import argparse
import calendar
import datetime as dt
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select

JST = dt.timezone(dt.timedelta(hours=9))
SGT = dt.timezone(dt.timedelta(hours=8))
NOW_JST = dt.datetime.now(JST)
TODAY_JST = NOW_JST.date()

TARGET_PICKUP = dt.date(2027, 10, 16)
TARGET_RETURN = dt.date(2027, 10, 22)
DURATION_DAYS = (TARGET_RETURN - TARGET_PICKUP).days  # 6 calendar days + 4.5h = 7 billing days (148.5h)
BILLING_DAYS = 7
PICKUP_TIME = "10:30"
RETURN_TIME = "15:00"

HEP_AND_TIRE_NOTES = [
    "7-Day Hokkaido Expressway Pass (HEP): ~¥9,700–¥10,000 paid at counter (foreigner-eligible with ETC card; identical across providers).",
    "Mid-Oct Studless Winter Tires: confirm at CTS pickup for Furano / Orofure Pass frost (often ¥0–¥2,200/day before Nov 1 standard snow-tire period).",
    "2WD selected (no 4WD add-on). All quoted totals include Base + CTS→Hakodate One-Way Fee + Full Coverage (CDW + NOC) + ETC Card.",
]


def make_driver(lang="en-US"):
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--disable-extensions")
    opts.add_argument("--disable-background-networking")
    opts.add_argument("--window-size=1440,2200")
    opts.add_argument(f"--lang={lang}")
    opts.add_argument("--blink-settings=imagesEnabled=false")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
    d = webdriver.Chrome(options=opts)
    d.set_page_load_timeout(35)
    return d


def fmt_date_range(d1: dt.date, d2: dt.date) -> str:
    if d1.year == d2.year and d1.month == d2.month:
        return f"{d1.strftime('%b')} {d1.day}–{d2.day}, {d1.year}"
    if d1.year == d2.year:
        return f"{d1.strftime('%b')} {d1.day}–{d2.strftime('%b')} {d2.day}, {d1.year}"
    return f"{d1.strftime('%b')} {d1.day}, {d1.year}–{d2.strftime('%b')} {d2.day}, {d2.year}"


def fmt_short_date(d: dt.date) -> str:
    return f"{d.strftime('%b')} {d.day}, {d.year}"


def parse_yen(s: str):
    if not s:
        return None
    m = re.search(r"([1-9]\d{0,2}(?:,\d{3})+|\d{4,6})", str(s))
    if not m:
        return None
    return int(m.group(1).replace(",", ""))


def infer_open_sgt(max_return_date: dt.date, release_hour_jst: int = 0) -> str:
    if not max_return_date:
        return "Check official site"
    if max_return_date >= TARGET_RETURN:
        return "OPEN NOW"
    lead_days = (max_return_date - TODAY_JST).days
    if lead_days < 30:
        return "Check official site (seasonal tariff pending)"
    # Check if monthly-batch (within 2 days of month end) or rolling
    last_dom = calendar.monthrange(max_return_date.year, max_return_date.month)[1]
    if last_dom - max_return_date.day <= 2 and max_return_date.month in (3, 9):
        return f"Tariff cutoff {max_return_date.isoformat()} (next FY release TBD)"
    open_jst_date = TARGET_RETURN - dt.timedelta(days=lead_days)
    open_dt_jst = dt.datetime(open_jst_date.year, open_jst_date.month, open_jst_date.day, release_hour_jst, 0, tzinfo=JST)
    open_dt_sgt = open_dt_jst.astimezone(SGT)
    return open_dt_sgt.strftime("%Y-%m-%d %H:%M SGT")


def jst_midnight_ts(d: dt.date) -> int:
    return int(dt.datetime(d.year, d.month, d.day, 0, 0, tzinfo=JST).timestamp())


def build_variant(
    key,
    name,
    car_class,
    seats,
    base_jpy,
    one_way_jpy,
    coverage_jpy,
    etc_jpy,
    model_fee_jpy=0,
    available=True,
    portal="en",
    note="",
    extra=None,
):
    total_jpy = int(base_jpy) + int(model_fee_jpy) + int(one_way_jpy) + int(coverage_jpy) + int(etc_jpy)
    v = {
        "key": key,
        "name": name,
        "carClass": car_class,
        "seats": seats,
        "portal": portal,
        "available": bool(available),
        "baseJpy": int(base_jpy),
        "modelFeeJpy": int(model_fee_jpy),
        "oneWayFeeJpy": int(one_way_jpy),
        "coverageJpy": int(coverage_jpy),
        "etcCardJpy": int(etc_jpy),
        "totalJpy": total_jpy,
        "note": note,
    }
    if extra:
        v.update(extra)
    return v


# ==============================================================================
# 1. TOYOTA RENT A CAR (EN + JP)
#    CTS Poplar (61201 / 002) -> Hakodate Station (61301 / 003)
# ==============================================================================
def probe_toyota_en():
    print("  [toyota/en] Starting probe...", flush=True)
    d = make_driver("en-US")
    portal_url = "https://rent.toyota.co.jp/eng/"
    one_way_jpy = 22000
    coverage_jpy = 1650 * BILLING_DAYS  # Double Protection: CDW ¥1,100 + NOC ¥550 = ¥1,650/24h × 7
    etc_jpy = 550  # Verified on Toyota EN customer_info.aspx (¥550 EN vs ¥330 JP)
    try:
        d.get("https://rent.toyota.co.jp/eng/reservation/index01.aspx?shopMode=0&rShop=61201&eShop=002")
        time.sleep(2.5)
        max_ret_str = d.execute_script(
            """
            const s = document.querySelector('script.open-json');
            if (!s) return '';
            const ks = Object.keys(JSON.parse(s.textContent).open || {}).sort();
            return ks.length ? ks[ks.length - 1] : '';
            """
        )
        max_ret = (
            dt.date(int(max_ret_str[:4]), int(max_ret_str[4:6]), int(max_ret_str[6:8]))
            if len(max_ret_str) == 8
            else (TODAY_JST + dt.timedelta(days=182))
        )
        is_live = max_ret >= TARGET_RETURN
        use_ret = TARGET_RETURN if is_live else max_ret
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))

        d.get("https://rent.toyota.co.jp/eng/reservation/index01.aspx?shopMode=1&rShop=61301&eShop=003")
        time.sleep(2.5)
        d.execute_script(
            """
            const cur = document.querySelector('#ui_currency');
            if (cur) { cur.value = 'JPY'; cur.dispatchEvent(new Event('change', {bubbles:true})); }
            document.querySelector('#hdDepDate').value = arguments[0];
            document.querySelector('#hdRetDate').value = arguments[1];
            const cb = document.querySelector('#cbRetShop');
            if (cb && cb.checked) cb.checked = false;
            document.querySelector('#lnkBtnSearch').click();
            """,
            f"{use_pick.strftime('%Y_%m_%d')}_1030",
            f"{use_ret.strftime('%Y_%m_%d')}_1500",
        )
        time.sleep(4.5)
        # Skip Recommended Car Package -> Other car models -> Minivan/Wagon (#liType4)
        d.execute_script("const b=document.querySelector('#lnkChangeCarPc'); if(b) b.click();")
        time.sleep(3.5)
        d.execute_script("const a=document.querySelector('#liType4 a'); if(a) a.click();")
        time.sleep(3.5)

        txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]

        # Parse W2, W3, W4 class-level cards (exclude W1 6-seat Sienta — too small for 5 adults + 6 suitcases)
        class_prices = {}
        for cls_code in ("W2", "W3", "W4"):
            idx = next((i for i, ln in enumerate(lines) if ln.startswith(f"{cls_code} Class")), None)
            if idx is None:
                continue
            next_cls_idx = next(
                (i for i in range(idx + 1, len(lines)) if re.match(r"^W[1-4]\s+Class\b", lines[i])),
                min(len(lines), idx + 22),
            )
            block = lines[idx:next_cls_idx]
            rp = None
            opt_fee = 2200 if cls_code == "W2" else (6600 if cls_code == "W3" else 0)
            for bl in block:
                if "Rental Price" in bl and rp is None:
                    rp = parse_yen(bl)
                if "Option Fee" in bl and ("JPY" in bl or "yen" in bl.lower()):
                    of = parse_yen(bl)
                    if of:
                        opt_fee = of
            if rp:
                class_prices[cls_code] = (rp, opt_fee)

        variants = []
        class_labels = {
            "W2": ("W2 Class · Noah / Voxy (Class Assigned)", "7–8 seats"),
            "W3": ("W3 Class · Alphard / Vellfire (Class Assigned)", "7–8 seats"),
            "W4": ("W4 Class · HiAce Grand Cabin", "10 seats"),
        }
        for cls_code, (rp, opt_fee) in class_prices.items():
            lbl, seats = class_labels[cls_code]
            variants.append(
                build_variant(
                    key=f"toyota_en_{cls_code.lower()}_class",
                    name=lbl,
                    car_class=cls_code,
                    seats=seats,
                    base_jpy=rp,
                    one_way_jpy=one_way_jpy,
                    coverage_jpy=coverage_jpy,
                    etc_jpy=etc_jpy,
                    portal="en",
                    note="EN Official · Double Protection (CDW+NOC) + ETC + One-Way",
                )
            )

        # Probe specific models via Select a specific model buttons (W2 & W3)
        # Re-open Minivan/Wagon tab (#liType4) before each click because d.back() resets to Compact tab!
        for cls_code in ("W2", "W3"):
            if cls_code not in class_prices:
                continue
            rp, opt_fee = class_prices[cls_code]
            clicked_spec = d.execute_script(
                """
                const cls = arguments[0];
                // Find the card/section containing "<cls> Class" and click its "Select a specific model" link
                const links = Array.from(document.querySelectorAll('a[id*="lnkSelectCarMode"], a[id*="SelectCarModel"], a'))
                    .filter(a => a.id.includes('SelectCarMode') || /select a specific model|specify.*model/i.test(a.innerText || ''));
                // Map by closest heading containing W1/W2/W3 Class
                for (const a of links) {
                    let p = a.parentElement;
                    for (let k = 0; k < 6 && p; k++) {
                        if ((p.innerText || '').includes(cls + ' Class')) {
                            a.click();
                            return true;
                        }
                        p = p.parentElement;
                    }
                }
                const idxMap = {W2: 1, W3: 2};
                const fb = links[idxMap[cls]];
                if (fb) { fb.click(); return true; }
                return false;
                """,
                cls_code,
            )
            if not clicked_spec:
                continue
            time.sleep(3.5)
            cur_u = d.current_url or ""
            txt_m = d.execute_script("return document.body ? document.body.innerText : '';") or ""
            m_lines = [ln.strip() for ln in txt_m.splitlines() if ln.strip()]
            found_spec = []
            for ln in m_lines:
                m_mod = re.match(rf"^{cls_code}\s+Class\s*[,/・\-]\s*(.+)$", ln, re.I)
                if m_mod:
                    found_spec.append(m_mod.group(1).strip())
            # Also match model cards if Toyota EN shows a multi-model picker page
            if not found_spec:
                for ln in m_lines:
                    if any(k in ln.upper() for k in ["NOAH", "VOXY", "ALPHARD", "VELLFIRE", "ESQUIRE"]) and len(ln) <= 64:
                        if not ln.startswith(f"{cls_code} Class") and "Example" not in ln and "example" not in ln:
                            found_spec.append(ln)
            # Verify live one-way fee from customer_info if Total Amount is shown
            if "customer_info" in cur_u:
                for ln in m_lines:
                    if "consumption tax included" in ln.lower():
                        tot_pre = parse_yen(ln)
                        if tot_pre and tot_pre > rp:
                            inferred_ow = tot_pre - (rp + opt_fee)
                            if 10000 <= inferred_ow <= 40000:
                                one_way_jpy = inferred_ow
                        break
            for mod_name in list(dict.fromkeys(found_spec)):
                slug = re.sub(r"[^a-z0-9]+", "_", mod_name.lower()).strip("_")[:32]
                variants.append(
                    build_variant(
                        key=f"toyota_en_{cls_code.lower()}_{slug}",
                        name=f"{cls_code} · {mod_name} (Model Guaranteed)",
                        car_class=cls_code,
                        seats="7–8 seats",
                        base_jpy=rp,
                        model_fee_jpy=opt_fee,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="en",
                        note=f"EN Official · Specific model (+¥{opt_fee:,}) · Double Protection + ETC + One-Way",
                    )
                )
            d.back()
            time.sleep(2.5)
            d.execute_script("const a=document.querySelector('#liType4 a'); if(a) a.click();")
            time.sleep(2.5)

        # Re-sync one_way_jpy across all variants if updated from live checkout
        for v in variants:
            v["oneWayFeeJpy"] = one_way_jpy
            v["totalJpy"] = v["baseJpy"] + v["modelFeeJpy"] + v["oneWayFeeJpy"] + v["coverageJpy"] + v["etcCardJpy"]
        variants.sort(key=lambda x: x["totalJpy"])

        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if is_live else "estimate"
        src = (
            f"Toyota EN Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if is_live
            else f"Estimate based on {dates_lbl} Toyota EN Official · window max {fmt_short_date(max_ret)}"
        )
        print(f"  [toyota/en] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cheapest=¥{variants[0]['totalJpy'] if variants else 0:,}", flush=True)
        return {
            "portal": "en",
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if is_live else dates_lbl,
            "source": src,
            "url": portal_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": variants[0]["totalJpy"] if variants else None,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [toyota/en] ERR: {e}", flush=True)
        return {"portal": "en", "status": "error", "error": str(e), "url": portal_url, "variants": []}
    finally:
        d.quit()


def probe_toyota_jp():
    print("  [toyota/jp] Starting probe...", flush=True)
    d = make_driver("ja-JP")
    portal_url = "https://rent.toyota.co.jp/rakuraku/step1.aspx?rCode=61201&eCode=002"
    one_way_jpy = 22000
    coverage_jpy = 1650 * BILLING_DAYS  # ダブル補償 (免責補償 ¥1,100 + 安心Wプラン ¥550) × 7d = ¥11,550
    etc_jpy = 330  # Official Toyota JP ETC card rental fee ¥330
    try:
        # Read exact max date from Toyota EN open-json or JP calendar (both share exact 6-month Toyota backend)
        d.get("https://rent.toyota.co.jp/sp/eng/reservation/shop.aspx")
        time.sleep(2.5)
        max_ret_str = d.execute_script(
            """
            const s = document.querySelector('script.open-json');
            if (!s) return '';
            const ks = Object.keys(JSON.parse(s.textContent).open || {}).sort();
            return ks.length ? ks[ks.length - 1] : '';
            """
        )
        max_ret = (
            dt.date(int(max_ret_str[:4]), int(max_ret_str[4:6]), int(max_ret_str[6:8]))
            if len(max_ret_str) == 8
            else (TODAY_JST + dt.timedelta(days=182))
        )
        is_live = max_ret >= TARGET_RETURN
        use_ret = TARGET_RETURN if is_live else max_ret
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))

        for attempt in range(2):
            d.get(portal_url)
            time.sleep(3.5)
            d.execute_script(
                """
                document.querySelector('#rsv_date_start_hidden').value = arguments[0];
                document.querySelector('#rsv_date_return_hidden').value = arguments[1];
                document.querySelector('#txtHfDepartureRShop').value = '61201';
                document.querySelector('#txtHfDepartureShop').value = '002';
                document.querySelector('#txtHfReturnRShop').value = '61301';
                document.querySelector('#txtHfReturnShop').value = '003';
                document.querySelector('#txtHfDrive').value = 'N';
                document.querySelector('#txtHfStudlessTire').value = '0';
                document.querySelector('#txtHfNonSmoking').value = '1';
                document.querySelector('#lnkCarSelect')?.click();
                """,
                f"{use_pick.strftime('%Y_%m_%d')}_1030",
                f"{use_ret.strftime('%Y_%m_%d')}_1500",
            )
            # Poll up to 12s for #lstCarKbn2 a (Minivan/Wagon tab) to appear
            tab_ready = False
            for _ in range(16):
                time.sleep(0.75)
                if d.execute_script("return Boolean(document.querySelector('#lstCarKbn2 a'));"):
                    tab_ready = True
                    break
            if not tab_ready:
                continue
            d.execute_script("document.querySelector('#lstCarKbn2 a')?.click();")
            # Poll up to 10s for W2クラス to render
            w2_ready = False
            for _ in range(14):
                time.sleep(0.75)
                if d.execute_script("return (document.body?.innerText || '').includes('W2クラス');"):
                    w2_ready = True
                    break
            if w2_ready:
                break

        # Expand W2 & W3 車種を指定する accordions inline so ALL model-year variants render!
        # Click W2 (index 1 after W1), then read; then click W3 (index 2) and read
        def parse_jp_wagons(txt_body):
            ls = [ln.strip() for ln in txt_body.splitlines() if ln.strip()]
            out = {}
            for cls_code in ("W2", "W3", "W4"):
                idx = next((i for i, ln in enumerate(ls) if ln.startswith(f"{cls_code}クラス") and "料金表" in ln), None)
                if idx is None:
                    continue
                next_idx = next(
                    (i for i in range(idx + 1, len(ls)) if re.match(r"^W[1-4]クラス\s*料金表", ls[i])),
                    min(len(ls), idx + 65),
                )
                blk = ls[idx:next_idx]
                reg_p, mem10_p, gold20_p = None, None, None
                spec_fee = 2200 if cls_code == "W2" else (6600 if cls_code == "W3" else 0)
                in_spec_section = False
                for bi, bl in enumerate(blk):
                    if "車種指定料金" in bl:
                        in_spec_section = True
                        m_sf = parse_yen(bl)
                        if m_sf and m_sf < 15000:
                            spec_fee = m_sf
                        continue
                    if not in_spec_section:
                        if bl == "一般料金" and bi + 1 < len(blk):
                            reg_p = parse_yen(blk[bi + 1])
                        elif "10%OFF" in bl and bi + 1 < len(blk) and mem10_p is None:
                            mem10_p = parse_yen(blk[bi + 1])
                        elif "20%OFF" in bl and bi + 1 < len(blk) and gold20_p is None:
                            gold20_p = parse_yen(blk[bi + 1])
                # Parse expanded specific models (model name followed by 在庫あり / 在庫なし)
                spec_models = []
                for bi, bl in enumerate(blk):
                    if bl in ("在庫あり", "在庫なし") and bi > 0:
                        m_name = blk[bi - 1]
                        if any(k in m_name for k in ["ノア", "ヴォクシー", "エスクァイア", "アルファード", "ヴェルファイア", "グランエース", "ハイエース"]):
                            spec_models.append((m_name, bl == "在庫あり"))
                out[cls_code] = {
                    "reg": reg_p,
                    "mem10": mem10_p or reg_p,
                    "gold20": gold20_p,
                    "spec_fee": spec_fee,
                    "models": spec_models,
                }
            return out

        # Click W2 specific models (idx=1)
        d.execute_script(
            """
            const els = Array.from(document.querySelectorAll('a#lnkSpecifiedReserve'));
            if (els[1]) els[1].click();
            """
        )
        time.sleep(3.0)
        parsed_w2 = parse_jp_wagons(d.execute_script("return document.body ? document.body.innerText : '';") or "")

        # Click W3 specific models (idx=2)
        d.execute_script(
            """
            const els = Array.from(document.querySelectorAll('a#lnkSpecifiedReserve'));
            if (els[2]) els[2].click();
            """
        )
        time.sleep(3.0)
        parsed_w3 = parse_jp_wagons(d.execute_script("return document.body ? document.body.innerText : '';") or "")

        # Merge W2 & W3 parsed maps
        merged = {}
        for c in ("W2", "W3", "W4"):
            base_d = parsed_w2.get(c) or parsed_w3.get(c)
            if not base_d:
                continue
            mods = list(base_d.get("models") or [])
            if c in parsed_w3 and parsed_w3[c].get("models"):
                seen = {m[0] for m in mods}
                for m in parsed_w3[c]["models"]:
                    if m[0] not in seen:
                        mods.append(m)
            base_d["models"] = mods
            merged[c] = base_d

        def jp_model_en(jp_name):
            rep = [
                ("ノアHEV", "Noah Hybrid"),
                ("ヴォクシーHEV", "Voxy Hybrid"),
                ("ノア", "Noah"),
                ("ヴォクシー", "Voxy"),
                ("エスクァイア", "Esquire"),
                ("アルファードHEV", "Alphard Hybrid"),
                ("アルファード", "Alphard"),
                ("ヴェルファイアHEV", "Vellfire Hybrid"),
                ("ヴェルファイア", "Vellfire"),
                ("グランエース", "GranAce"),
                ("ハイエースグランドキャビン", "HiAce Grand Cabin"),
                ("’", "'"),
                ("～", "~"),
            ]
            s = jp_name
            for a, b in rep:
                s = s.replace(a, b)
            return s

        variants = []
        cls_names = {
            "W2": ("W2 Class · Noah / Voxy (Class Assigned)", "7–8 seats"),
            "W3": ("W3 Class · Alphard / Vellfire (Class Assigned)", "7–8 seats"),
            "W4": ("W4 Class · HiAce Grand Cabin (Request Basis)", "10 seats"),
        }
        for cls_code, info in merged.items():
            if not info.get("mem10"):
                continue
            lbl, seats = cls_names[cls_code]
            mem10 = info["mem10"]
            reg = info["reg"]
            gold20 = info["gold20"]
            gold_note = f" · Gold -20%: ¥{gold20 + one_way_jpy + coverage_jpy + etc_jpy:,}" if gold20 else ""
            variants.append(
                build_variant(
                    key=f"toyota_jp_{cls_code.lower()}_class",
                    name=f"{lbl} [JP Free Member -10%]",
                    car_class=cls_code,
                    seats=seats,
                    base_jpy=mem10,
                    one_way_jpy=one_way_jpy,
                    coverage_jpy=coverage_jpy,
                    etc_jpy=etc_jpy,
                    portal="jp",
                    note=f"JP Free Member -10% (Reg ¥{reg + one_way_jpy + coverage_jpy + etc_jpy:,}{gold_note}) · Double Protection + ETC ¥330",
                    extra={
                        "regularTotalJpy": (reg + one_way_jpy + coverage_jpy + etc_jpy) if reg else None,
                        "gold20TotalJpy": (gold20 + one_way_jpy + coverage_jpy + etc_jpy) if gold20 else None,
                    },
                )
            )
            # Emit every available (`在庫あり`) specific model-year variant!
            spec_fee = info.get("spec_fee") or 0
            avail_models = [m for m, is_av in info.get("models", []) if is_av]
            sold_models = [jp_model_en(m) for m, is_av in info.get("models", []) if not is_av]
            for jp_m in avail_models:
                en_m = jp_model_en(jp_m)
                slug = re.sub(r"[^a-z0-9]+", "_", en_m.lower()).strip("_")[:32]
                variants.append(
                    build_variant(
                        key=f"toyota_jp_{cls_code.lower()}_{slug}",
                        name=f"{cls_code} · {en_m} (Model Guaranteed) [JP -10%]",
                        car_class=cls_code,
                        seats=seats,
                        base_jpy=mem10,
                        model_fee_jpy=spec_fee,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="jp",
                        note=f"JP Free Member -10% + Model Fee ¥{spec_fee:,}{f' · Gold -20%: ¥{gold20 + spec_fee + one_way_jpy + coverage_jpy + etc_jpy:,}' if gold20 else ''}",
                        extra={
                            "regularTotalJpy": (reg + spec_fee + one_way_jpy + coverage_jpy + etc_jpy) if reg else None,
                            "gold20TotalJpy": (gold20 + spec_fee + one_way_jpy + coverage_jpy + etc_jpy) if gold20 else None,
                            "soldOutPeerModels": sold_models[:6],
                        },
                    )
                )

        variants.sort(key=lambda x: x["totalJpy"])
        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if is_live else "estimate"
        src = (
            f"Toyota JP Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if is_live
            else f"Estimate based on {dates_lbl} Toyota JP Official · window max {fmt_short_date(max_ret)}"
        )
        print(f"  [toyota/jp] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cheapest=¥{variants[0]['totalJpy'] if variants else 0:,}", flush=True)
        return {
            "portal": "jp",
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if is_live else dates_lbl,
            "source": src,
            "url": portal_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": variants[0]["totalJpy"] if variants else None,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [toyota/jp] ERR: {e}", flush=True)
        return {"portal": "jp", "status": "error", "error": str(e), "url": portal_url, "variants": []}
    finally:
        d.quit()


# ==============================================================================
# 2. ORIX RENT-A-CAR (EN + JP)
#    CTS Airport (shops_pk=1) -> Hakodate Ekimae (shops_pk=11)
# ==============================================================================
def probe_orix_en():
    print("  [orix/en] Starting probe...", flush=True)
    d = make_driver("en-US")
    portal_url = "https://car.orix.co.jp/eng/orderdates/?start_divi=1&start_shops_pk=1&return_divi=1&return_shops_pk=11"
    one_way_jpy = 22000  # Included inside ORIX EN's "Total charges" on ordercars!
    cdw_jpy = 1100 * BILLING_DAYS   # ¥7,700 verified live on md=cartform
    rap_jpy = 1320 * BILLING_DAYS   # ¥9,240 verified live on md=cartform
    etc_jpy = 550                   # ¥550 verified live on md=cartform
    try:
        d.get(portal_url)
        time.sleep(2.5)
        # Clock exact max bookable date from start_ym + start_date dropdowns
        s_yms = d.execute_script("return Array.from(document.querySelector('#start_ym')?.options || []).map(o => o.value).filter(Boolean);") or []
        if s_yms:
            d.execute_script("const s=document.querySelector('#start_ym'); s.value=arguments[0]; s.dispatchEvent(new Event('change',{bubbles:true}));", s_yms[-1])
            time.sleep(0.9)
        last_ts_vals = d.execute_script(
            "return Array.from(document.querySelector('#start_date')?.options || []).map(o => parseInt(o.value, 10)).filter(v => !isNaN(v) && v > 0);"
        ) or []
        max_ret = dt.datetime.fromtimestamp(max(last_ts_vals), tz=JST).date() if last_ts_vals else dt.date(2027, 12, 1)

        is_live = max_ret >= TARGET_RETURN
        use_ret = TARGET_RETURN if is_live else max_ret
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))

        def set_sel_js(sel_id, match_type, target_val):
            ok = d.execute_script(
                """
                const s = document.querySelector('#' + arguments[0]);
                if (!s) return false;
                const mode = arguments[1], want = String(arguments[2]);
                let opt = null;
                for (const o of Array.from(s.options)) {
                    const t = (o.text || '').trim();
                    if (mode === 'val' && o.value === want) { opt = o; break; }
                    if (mode === 'day' && (t === want || t.startsWith(want + '（') || t.startsWith(want + '('))) { opt = o; break; }
                    if (mode === 'time' && t === want) { opt = o; break; }
                }
                if (!opt) return false;
                s.value = opt.value;
                s.dispatchEvent(new Event('change', {bubbles: true}));
                return true;
                """,
                sel_id,
                match_type,
                target_val,
            )
            time.sleep(0.75)
            return ok

        d.get(portal_url)
        time.sleep(2.5)
        set_sel_js("start_ym", "val", use_pick.strftime("%Y%m"))
        set_sel_js("start_date", "day", use_pick.day)
        set_sel_js("start_time", "time", PICKUP_TIME)
        set_sel_js("return_ym", "val", use_ret.strftime("%Y%m"))
        set_sel_js("return_date", "day", use_ret.day)
        set_sel_js("return_time", "time", RETURN_TIME)
        d.execute_script("document.querySelector('input[type=submit], button[type=submit]').click();")
        time.sleep(3.5)

        wagon_href = d.execute_script(
            "return (Array.from(document.querySelectorAll('a')).find(a=>(a.innerText||'').trim().toLowerCase()==='wagon')||{}).href||'';"
        )
        if wagon_href:
            d.get(wagon_href)
            time.sleep(3.0)

        txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]

        # Also click first available Select link to verify live CDW / RAP / ETC values
        first_sel = d.execute_script(
            "return (Array.from(document.querySelectorAll('a')).find(a=>(a.innerText||'').trim()==='Select')||{}).href||'';"
        )
        if first_sel:
            d.get(first_sel)
            time.sleep(3.0)
            opt_txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
            m_etc = re.search(r"ETC Card.*?[¥￥]\s*([\d,]+)", opt_txt, re.S | re.I)
            m_cdw = re.search(r"Collision Damage.*?[¥￥]\s*([\d,]+)", opt_txt, re.S | re.I)
            m_rap = re.search(r"Assistance Pack \(RAP\).*?[¥￥]\s*([\d,]+)", opt_txt, re.S | re.I)
            if m_etc: etc_jpy = int(m_etc.group(1).replace(",", ""))
            if m_cdw: cdw_jpy = int(m_cdw.group(1).replace(",", ""))
            if m_rap: rap_jpy = int(m_rap.group(1).replace(",", ""))

        coverage_jpy = cdw_jpy + rap_jpy
        variants = []
        # Strictly slice each Wagon card between consecutive "Car Type" lines so fields never bleed across cards
        card_starts = [k for k, ln in enumerate(lines) if ln == "Car Type"]
        for p_idx, s_idx in enumerate(card_starts):
            e_idx = card_starts[p_idx + 1] if p_idx + 1 < len(card_starts) else min(len(lines), s_idx + 22)
            blk = lines[s_idx:e_idx]
            if len(blk) < 2 or "wagon" not in blk[1].lower():
                continue
            blk_join = " ".join(blk).lower()
            # Skip 4WD variants (user requested 2WD only)
            if "4wd" in blk_join:
                continue
            unavail_prefix = s_idx > 0 and "not available" in lines[s_idx - 1].lower()
            seats = ""
            model = ""
            subtotal = None
            avail = not unavail_prefix
            for bi, bl in enumerate(blk):
                if bl == "Passengers" and bi + 1 < len(blk) and not seats:
                    seats = blk[bi + 1]
                elif bl == "Model" and bi + 1 < len(blk) and not model:
                    model = blk[bi + 1]
                elif "Total charges" in bl and subtotal is None:
                    subtotal = parse_yen(bl)
                elif bl.lower() == "unavailable":
                    avail = False
            if model and subtotal:
                # Filter out 5-seater or smaller cars just in case
                m_seat = re.search(r"(\d+)", seats)
                if m_seat and int(m_seat.group(1)) < 7:
                    continue
                slug = re.sub(r"[^a-z0-9]+", "_", model.lower()).strip("_")[:34]
                base_only = max(0, subtotal - one_way_jpy)
                variants.append(
                    build_variant(
                        key=f"orix_en_{slug}",
                        name=f"Wagon ({seats}) · {model}",
                        car_class="Wagon",
                        seats=seats or "7–8 seats",
                        base_jpy=base_only,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        available=avail,
                        portal="en",
                        note=f"ORIX EN Official · CDW ¥{cdw_jpy:,} + RAP NOC ¥{rap_jpy:,} + ETC ¥{etc_jpy:,} (One-Way ¥{one_way_jpy:,} incl. in subtotal ¥{subtotal:,})",
                    )
                )

        avail_vars = [v for v in variants if v["available"]]
        variants.sort(key=lambda x: (not x["available"], x["totalJpy"]))
        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if is_live else "estimate"
        src = (
            f"ORIX EN Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if is_live
            else f"Estimate based on {dates_lbl} ORIX EN Official · window max {fmt_short_date(max_ret)}"
        )
        cheapest = avail_vars[0]["totalJpy"] if avail_vars else (variants[0]["totalJpy"] if variants else None)
        print(f"  [orix/en] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cheapest=¥{cheapest or 0:,}", flush=True)
        return {
            "portal": "en",
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if is_live else dates_lbl,
            "source": src,
            "url": portal_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": cheapest,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [orix/en] ERR: {e}", flush=True)
        return {"portal": "en", "status": "error", "error": str(e), "url": portal_url, "variants": []}
    finally:
        d.quit()


def probe_orix_jp():
    print("  [orix/jp] Starting probe...", flush=True)
    d = make_driver("ja-JP")
    portal_url = "https://car.orix.co.jp/order_fm/"
    one_way_jpy = 22000  # Included inside ORIX JP's displayed price on order_car (matches EN subtotal!)
    cdw_jpy = 1100 * BILLING_DAYS  # 免責補償制度 ¥1,100/day × 7 = ¥7,700
    rap_jpy = 660 * BILLING_DAYS   # レンタカー安心パック(RAP) JP domestic rate ¥660/day × 7 = ¥4,620
    etc_jpy = 330                  # ORIX JP ETCカード ¥330
    try:
        d.get(portal_url)
        time.sleep(2.5)
        Select(d.find_element(By.ID, "start_divi")).select_by_value("1"); time.sleep(0.5)
        Select(d.find_element(By.ID, "start_towns_pk")).select_by_value("1"); time.sleep(0.5)
        Select(d.find_element(By.ID, "start_shops_pk")).select_by_value("1"); time.sleep(0.8)

        # Clock exact max bookable date directly from #start_dates_cal (all months are rendered inside slider!)
        d.execute_script("document.querySelector('#start_date').click();")
        time.sleep(0.6)
        max_info = d.execute_script(
            """
            const cal = document.querySelector('#start_dates_cal');
            if (!cal) return null;
            const groups = Array.from(cal.querySelectorAll('.ui-datepicker-group'));
            for (let i = groups.length - 1; i >= 0; i--) {
                const days = Array.from(groups[i].querySelectorAll('td:not(.ui-datepicker-unselectable) a'));
                if (days.length) {
                    const title = groups[i].querySelector('.ui-datepicker-title')?.innerText || '';
                    const lastDay = parseInt(days[days.length - 1].innerText.trim(), 10);
                    return {title, lastDay};
                }
            }
            return null;
            """
        )
        m_ym = re.search(r"(\d{4})年\s*(\d{1,2})月", (max_info or {}).get("title") or "")
        max_ret = (
            dt.date(int(m_ym.group(1)), int(m_ym.group(2)), int(max_info["lastDay"]))
            if m_ym
            else dt.date(2027, 12, 1)
        )

        is_live = max_ret >= TARGET_RETURN
        use_ret = TARGET_RETURN if is_live else max_ret
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))

        def pick_orix_cal(input_sel, cal_id, target_d: dt.date):
            d.execute_script(f"document.querySelector('{input_sel}').click();")
            time.sleep(0.5)
            ok = d.execute_script(
                """
                const cal = document.querySelector('#' + arguments[0]);
                const wy = arguments[1], wm = arguments[2], wd = String(arguments[3]);
                if (!cal) return false;
                const g = Array.from(cal.querySelectorAll('.ui-datepicker-group')).find(x => {
                    const t = x.querySelector('.ui-datepicker-title')?.innerText || '';
                    return t.includes(wy) && t.includes(wm);
                });
                if (!g) return false;
                const a = Array.from(g.querySelectorAll('td:not(.ui-datepicker-unselectable) a')).find(el => el.innerText.trim() === wd);
                if (!a) return false;
                a.click();
                return true;
                """,
                cal_id,
                f"{target_d.year}年",
                f"{target_d.month}月",
                target_d.day,
            )
            time.sleep(1.0)
            return ok

        pick_orix_cal("#start_date", "start_dates_cal", use_pick)
        st_opts = d.execute_script("return Array.from(document.querySelector('#start_time').options).map(o=>[o.value, o.text.trim()]);")
        o1030 = next((v for v, t in st_opts if PICKUP_TIME in t), None)
        if o1030:
            Select(d.find_element(By.ID, "start_time")).select_by_value(o1030)
            time.sleep(0.6)

        # Click #oneway_select -> submit Hakodate Ekimae (return_shops_pk=11) form!
        d.execute_script("document.querySelector('#oneway_select').click();")
        time.sleep(2.5)
        d.execute_script(
            """
            const frm = document.querySelector('form[action*="return_shops_pk=11"]');
            if (frm) {
                const btn = frm.querySelector('button[type=submit], input[type=submit]');
                if (btn) btn.click(); else frm.submit();
            }
            """
        )
        time.sleep(3.0)

        # Scope strictly to #return_dates_cal so #return_time AJAX populates cleanly!
        pick_orix_cal("#return_date", "return_dates_cal", use_ret)
        rt_opts = d.execute_script("return Array.from(document.querySelector('#return_time').options).map(o=>[o.value, o.text.trim()]);")
        o1500 = next((v for v, t in rt_opts if RETURN_TIME in t), None)
        if o1500:
            Select(d.find_element(By.ID, "return_time")).select_by_value(o1500)
            time.sleep(0.6)

        # Select ワゴン・RV・SUV (sop2=5) & 禁煙 (sop1=1) and click #fm_ordercars!
        d.execute_script("document.querySelector('input[name=sop2][value=\"5\"]')?.click();")
        d.execute_script("document.querySelector('input[name=sop1][value=\"1\"]')?.click();")
        time.sleep(0.5)
        d.execute_script("document.querySelector('#fm_ordercars')?.click();")
        time.sleep(4.5)

        full_txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
        ls = [ln.strip() for ln in full_txt.splitlines() if ln.strip()]
        coverage_jpy = cdw_jpy + rap_jpy
        variants = []
        seen_keys = set()

        def jp_orix_models(raw_t):
            models = []
            for jp, en in [
                ("アルファード 23.6", "Alphard ('23.6~)"),
                ("ヴェルファイア 23.6", "Vellfire ('23.6~)"),
                ("アルファード", "Alphard"),
                ("ヴェルファイア", "Vellfire"),
                ("ノア", "Noah"),
                ("ヴォクシー", "Voxy"),
                ("セレナ", "Serena"),
                ("ステップワゴン", "Stepwgn"),
                ("デリカD:5", "Delica D:5"),
                ("ハイエースグランドキャビン", "HiAce Grand Cabin"),
                ("ハイエース", "HiAce"),
            ]:
                if jp in raw_t and not any(en.split()[0] in m for m in models):
                    models.append(en)
            return " / ".join(models[:4])

        # Slice ORIX JP cards cleanly by each "車種例：" line (looking back 4 lines for class/4WD header & forward 6 lines for prices)
        for idx, ln in enumerate(ls):
            if not ln.startswith("車種例："):
                continue
            pre_blk = ls[max(0, idx - 5) : idx]
            post_blk = ls[idx : min(len(ls), idx + 8)]
            card_txt = "\n".join(pre_blk + post_blk)
            # Skip 4WD cards (user requested 2WD only) and non-MPV/SUV cards
            if "4WD" in "\n".join(pre_blk) or "4WD" in ln:
                continue
            mod_lbl = jp_orix_models(ln)
            if not mod_lbl:
                continue
            # Extract class header (e.g., WA(7)クラス（ワゴン）, WDクラス（ワゴン）, WB/WCクラス)
            cls_tag = "Wagon"
            seats = "10 seats" if "HiAce" in mod_lbl else ("8 seats" if "Alphard" in mod_lbl else "7 seats")
            for pl in reversed(pre_blk):
                m_c = re.search(r"(W[A-E](?:\(\d+\))?)", pl)
                if m_c:
                    cls_tag = m_c.group(1)
                    m_s = re.search(r"\((\d+)\)", cls_tag)
                    if m_s:
                        seats = f"{m_s.group(1)} seats"
                    break
            # Extract regular ("割引前料金： 141,240 円") and campaign ("129,426 円") subtotals (incl. one-way!)
            reg_sub = None
            camp_sub = None
            for pl in post_blk:
                if "割引前料金" in pl:
                    reg_sub = parse_yen(pl)
                elif re.match(r"^[1-9]\d{1,2},\d{3}\s*円$", pl):
                    v = parse_yen(pl)
                    if v and v >= 50000:
                        if camp_sub is None or v < camp_sub:
                            camp_sub = v
            quoted = camp_sub or reg_sub
            if not quoted:
                continue
            is_camp = bool(camp_sub and reg_sub and camp_sub < reg_sub)
            base_jpy = max(0, quoted - one_way_jpy)
            plan_tag = " [JP Campaign]" if is_camp else " [JP Standard]"
            name = f"{cls_tag} ({seats}) · {mod_lbl}{plan_tag}"
            slug = re.sub(r"[^a-z0-9]+", "_", f"{cls_tag}_{mod_lbl}".lower()).strip("_")[:34]
            if slug in seen_keys:
                continue
            seen_keys.add(slug)
            reg_total = (reg_sub + coverage_jpy + etc_jpy) if reg_sub else None
            disc_note = f" (Reg ¥{reg_total:,} → Campaign -¥{reg_sub - camp_sub:,})" if is_camp else ""
            variants.append(
                build_variant(
                    key=f"orix_jp_{slug}",
                    name=name,
                    car_class=cls_tag,
                    seats=seats,
                    base_jpy=base_jpy,
                    one_way_jpy=one_way_jpy,
                    coverage_jpy=coverage_jpy,
                    etc_jpy=etc_jpy,
                    portal="jp",
                    note=f"ORIX JP Official{disc_note} · CDW ¥{cdw_jpy:,} + RAP ¥{rap_jpy:,} + ETC ¥{etc_jpy:,} (One-Way ¥{one_way_jpy:,} incl. in subtotal ¥{quoted:,})",
                    extra={"regularTotalJpy": reg_total} if reg_total else None,
                )
            )

        variants.sort(key=lambda x: x["totalJpy"])
        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if is_live else "estimate"
        src = (
            f"ORIX JP Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if is_live
            else f"Estimate based on {dates_lbl} ORIX JP Official · window max {fmt_short_date(max_ret)}"
        )
        cheapest = variants[0]["totalJpy"] if variants else None
        print(f"  [orix/jp] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cheapest=¥{cheapest or 0:,}", flush=True)
        return {
            "portal": "jp",
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if is_live else dates_lbl,
            "source": src,
            "url": portal_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": cheapest,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [orix/jp] ERR: {e}", flush=True)
        return {"portal": "jp", "status": "error", "error": str(e), "url": portal_url, "variants": []}
    finally:
        d.quit()


# ==============================================================================
# 3. JR HOKKAIDO RENT-A-CAR / EKIREN (EN + JP)
#    CTS Airport (122000) -> Hakodate Office (141000) · WA (401) & WC (403)
# ==============================================================================
def _probe_jr_portal(portal: str):
    is_en = portal == "en"
    base_url = "https://www.jrh-rentacar.jp/en/nitiji_basyo_yoyaku" if is_en else "https://www.jrh-rentacar.jp/nitiji_basyo_yoyaku"
    print(f"  [jr/{portal}] Starting probe...", flush=True)
    d = make_driver("en-US" if is_en else "ja-JP")
    std_cov_jpy = 1650 * BILLING_DAYS  # 免責補償 ¥1,100 + 安心サポート(NOC) ¥550 = ¥1,650/day × 7 = ¥11,550
    etc_jpy = 330
    try:
        def try_query(pick_d: dt.date, ret_d: dt.date, cls_cd: str):
            d.get(base_url)
            time.sleep(1.8)
            d.execute_script(
                """
                $('#start_place').val('122000').trigger('change');
                $('#end_place').val('141000').trigger('change');
                $('#start_date').val(arguments[0]).trigger('change');
                $('#end_date').val(arguments[1]).trigger('change');
                $('#start_time').val(arguments[2]).trigger('change');
                $('#end_time').val(arguments[3]).trigger('change');
                $('#class_cd').val(arguments[4]).trigger('change');
                """,
                pick_d.isoformat(),
                ret_d.isoformat(),
                PICKUP_TIME,
                RETURN_TIME,
                cls_cd,
            )
            time.sleep(0.35)
            d.execute_script("Form1_Validator();")
            time.sleep(3.2)
            try:
                al = d.switch_to.alert
                al_txt = al.text
                al.accept()
                return False, al_txt
            except Exception:
                pass
            cur = d.current_url or ""
            txt = d.execute_script("return document.body ? document.body.innerText : '';") or ""
            if "planYoyaku" in cur and ("円" in txt or "¥" in txt):
                return True, txt
            return False, txt[:200]

        # 1. Check live target Oct 16-22, 2027 first (if within 180d)
        ok_live = False
        live_txt = ""
        if (TARGET_PICKUP - TODAY_JST).days <= 185:
            ok_live, live_txt = try_query(TARGET_PICKUP, TARGET_RETURN, "401")

        if ok_live:
            max_ret = TARGET_RETURN
            use_pick, use_ret = TARGET_PICKUP, TARGET_RETURN
            best_txt_wa = live_txt
        else:
            # Find max bookable return date via month-end probes backward from today+180d, then refine
            hi_ret = min(TARGET_RETURN, TODAY_JST + dt.timedelta(days=180))
            lo_ret = TODAY_JST + dt.timedelta(days=14)
            # Test hi_ret first; if closed, test month-ends backward (e.g. May 31, Apr 30, Mar 31...)
            best_ret = None
            best_txt_wa = ""
            ok_hi, txt_hi = try_query(hi_ret - dt.timedelta(days=DURATION_DAYS), hi_ret, "401")
            if ok_hi:
                best_ret, best_txt_wa = hi_ret, txt_hi
            else:
                # Test month-ends backward from hi_ret's month
                base_ym = hi_ret.year * 12 + (hi_ret.month - 1)
                upper_closed = hi_ret
                for m_back in range(0, 7):
                    cy, cm0 = divmod(base_ym - m_back, 12)
                    cm = cm0 + 1
                    ldom = calendar.monthrange(cy, cm)[1]
                    cand_ret = min(hi_ret, dt.date(cy, cm, ldom))
                    if cand_ret < lo_ret:
                        break
                    ok_c, txt_c = try_query(cand_ret - dt.timedelta(days=DURATION_DAYS), cand_ret, "401")
                    if ok_c:
                        best_ret, best_txt_wa = cand_ret, txt_c
                        # Check cand_ret + 1 day to confirm exact month-end tariff cutoff
                        nxt = cand_ret + dt.timedelta(days=1)
                        if nxt < upper_closed:
                            ok_n, txt_n = try_query(nxt - dt.timedelta(days=DURATION_DAYS), nxt, "401")
                            if ok_n:
                                # Binary search between nxt and upper_closed - 1
                                lo_o = nxt.toordinal()
                                hi_o = (upper_closed - dt.timedelta(days=1)).toordinal()
                                best_ret, best_txt_wa = nxt, txt_n
                                for _ in range(5):
                                    if lo_o > hi_o:
                                        break
                                    mid_o = (lo_o + hi_o) // 2
                                    md = dt.date.fromordinal(mid_o)
                                    ok_m, txt_m = try_query(md - dt.timedelta(days=DURATION_DAYS), md, "401")
                                    if ok_m:
                                        best_ret, best_txt_wa = md, txt_m
                                        lo_o = mid_o + 1
                                    else:
                                        hi_o = mid_o - 1
                        break
                    upper_closed = cand_ret
            max_ret = best_ret or dt.date(2027, 3, 31)
            use_ret = max_ret
            use_pick = use_ret - dt.timedelta(days=DURATION_DAYS)

        def parse_jr_plans(txt_body, cls_label, cls_code):
            ls = [ln.strip() for ln in txt_body.splitlines() if ln.strip()]
            plans = []
            # Locate each plan block ending at "Check plan details" / "プラン詳細を確認"
            anchors = [i for i, ln in enumerate(ls) if ln in ("Check plan details", "プラン詳細を確認")]
            prev_end = next((i + 1 for i, ln in enumerate(ls) if "currently available" in ln.lower() or "ご利用可能" in ln), 0)
            for ai in anchors:
                blk = ls[prev_end:ai]
                prev_end = ai + 2
                if not blk:
                    continue
                title = blk[0]
                blk_str = " ".join(blk)
                # Skip corporate/membership-restricted or JR rail-pass-required plans
                if any(bad in title for bad in ["WELBOX", "ベネフィット", "Area Pass", "フリーパス", "レールパス"]):
                    continue
                # Extract online & onsite prices + drop-off fee
                online_p, onsite_p, drop_p = None, None, 24000
                for bi, bl in enumerate(blk):
                    if bl in ("Online payment", "オンライン決済") and bi + 1 < len(blk):
                        online_p = parse_yen(blk[bi + 1])
                    elif bl in ("Payment at the location", "現地決済") and bi + 1 < len(blk):
                        onsite_p = parse_yen(blk[bi + 1])
                    elif bl in ("Drop-off fee", "乗捨料金") and bi + 1 < len(blk):
                        dp = parse_yen(blk[bi + 1])
                        if dp:
                            drop_p = dp
                base_p = online_p or onsite_p
                if not base_p:
                    continue
                # Detect if CDW & NOC (免責補償料・安心サポート / Insurance / CDW & NOC) are ALREADY included in base_p!
                incl_cdw_noc = (
                    ("免責補償" in blk_str and "安心" in blk_str)
                    or ("cdw" in blk_str.lower() and "noc" in blk_str.lower())
                    or ("includes insurance" in blk_str.lower())
                )
                incl_etc = "etc" in blk_str.lower() and ("includes" in blk_str.lower() or "込み" in blk_str)
                cov_add = 0 if incl_cdw_noc else std_cov_jpy
                etc_add = 0 if incl_etc else etc_jpy
                short_title = title[:55] + ("…" if len(title) > 55 else "")
                if not is_en:
                    if "クイックチェックイン" in title:
                        short_title = "Quick Check-In Prepaid (CDW+NOC Incl.)"
                    elif "WEB10％割引" in title or "10%割引" in title:
                        short_title = "WEB 10% + Prepaid 5% Off"
                    elif "スタンダード" in title:
                        short_title = "Standard Plan (Pay at Counter)"
                slug = re.sub(r"[^a-z0-9]+", "_", f"{cls_code}_{short_title}".lower()).strip("_")[:36]
                note_cov = "CDW+NOC bundled in plan" if incl_cdw_noc else f"+ CDW/NOC ¥{cov_add:,}"
                plans.append(
                    build_variant(
                        key=f"jr_{portal}_{slug}",
                        name=f"{cls_label} · {short_title}",
                        car_class=cls_code,
                        seats="8 seats" if cls_code == "WA" else "8–10 seats",
                        base_jpy=base_p,
                        one_way_jpy=drop_p,
                        coverage_jpy=cov_add,
                        etc_jpy=etc_add,
                        portal=portal,
                        note=f"JR {portal.upper()} Official · One-Way ¥{drop_p:,} · {note_cov} · {'ETC incl.' if incl_etc else f'ETC ¥{etc_add:,}'}",
                    )
                )
            return plans

        variants = []
        if best_txt_wa:
            variants.extend(parse_jr_plans(best_txt_wa, "WA (8p Noah/Voxy/Serena)", "WA"))

        # Also check WC (403, 8-10 seats) on the same live/closest dates
        ok_wc, txt_wc = try_query(use_pick, use_ret, "403")
        if ok_wc and txt_wc:
            variants.extend(parse_jr_plans(txt_wc, "WC (8–10p HiAce/Alphard)", "WC"))

        variants.sort(key=lambda x: x["totalJpy"])
        is_live = ok_live
        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if is_live else "estimate"
        src = (
            f"JR Hokkaido {portal.upper()} Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if is_live
            else f"Estimate based on {dates_lbl} JR Hokkaido {portal.upper()} Official · window max {fmt_short_date(max_ret)}"
        )
        cheapest = variants[0]["totalJpy"] if variants else None
        print(f"  [jr/{portal}] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cheapest=¥{cheapest or 0:,}", flush=True)
        return {
            "portal": portal,
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if is_live else dates_lbl,
            "source": src,
            "url": base_url,
            "oneWayFeeJpy": 24000,
            "coverageJpy": std_cov_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": cheapest,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [jr/{portal}] ERR: {e}", flush=True)
        return {"portal": portal, "status": "error", "error": str(e), "url": base_url, "variants": []}
    finally:
        d.quit()


# ==============================================================================
# 4. NISSAN RENT A CAR (EN + JP)
#    New Chitose Airport -> Hakodate Station (3B4C1) · W4 Serena / W5 Elgrand
# ==============================================================================
def _probe_nissan_portal(portal: str):
    is_en = portal == "en"
    home_url = "https://nissan-rentacar.com/en" if is_en else "https://nissan-rentacar.com/"
    print(f"  [nissan/{portal}] Starting probe...", flush=True)
    d = make_driver("en-US" if is_en else "ja-JP")
    one_way_jpy = 22000  # Official Nissan Hokkaido CTS -> Hakodate one-way tariff (~250km band = ¥22,000)
    # Nissan Full Support: CDW ¥1,100/24h + NAS (NOC waiver) ¥550/24h = ¥1,650/24h × 7d = ¥11,550 (W4/W5 Full Cover)
    coverage_jpy = 1650 * BILLING_DAYS
    etc_jpy = 330  # Verified on /en/car/option-fee (JP¥ 330 per rental)
    try:
        d.get(home_url)
        time.sleep(3.5)
        air_lbl = "Airport" if is_en else "空港"
        cts_lbl = "New Chitose Airport" if is_en else "新千歳空港"
        hdr_lbl = "Search conditions" if is_en else "検索条件"
        apply_lbl = "Apply" if is_en else "適用する"
        vt_lbl = "Vehicle type" if is_en else "車種"
        mv_lbl = "Minivan/Wagon" if is_en else "ミニバン・ワゴン"
        snow_lbl = "Studless Snow Tires" if is_en else "スタッドレスタイヤ"
        srch_lbl = "Search" if is_en else "検索"

        # 1. Click Airport DIV -> New Chitose Airport (opens Search Conditions modal with Date & Time calendar)
        d.execute_script(
            """
            const t = arguments[0];
            const el = Array.from(document.querySelectorAll('div,button')).find(e => (e.innerText||'').trim() === t && e.offsetParent !== null);
            if (el) el.click();
            """,
            air_lbl,
        )
        time.sleep(1.8)
        d.execute_script(
            """
            const t = arguments[0];
            const el = Array.from(document.querySelectorAll('button,a,div,span,li')).find(e => (e.innerText||'').trim() === t && e.offsetParent !== null);
            if (el) el.click();
            """,
            cts_lbl,
        )
        time.sleep(2.2)

        # 2. Walk calendar next-month arrow inside Search Conditions modal to clock exact max clickable date!
        def visible_months_norm():
            raw_ms = d.execute_script(
                "return Array.from(new Set(((document.body.innerText||'').match(/202[67](?:\\/|年)\\d{2}月?/g) || [])));"
            ) or []
            return sorted(set(re.sub(r"年", "/", m).replace("月", "") for m in raw_ms))

        def step_cal_arrow(direction="next"):
            return d.execute_script(
                """
                const modal = Array.from(document.querySelectorAll('div')).find(e => (e.innerText||'').startsWith(arguments[0]));
                if (!modal) return false;
                const hdrs = Array.from(modal.querySelectorAll('div,p,span')).filter(
                    e => /^(202[67][\\/年]\\d{2}月?)$/.test((e.innerText||'').trim()) && e.offsetParent !== null
                );
                if (!hdrs.length) return false;
                let box = hdrs[0];
                for (let k = 0; k < 5 && box.parentElement; k++) {
                    box = box.parentElement;
                    if (box.querySelectorAll('svg').length >= 2) break;
                }
                const arrows = Array.from(box.querySelectorAll('svg'))
                    .map(s => ({el: s.parentElement, r: s.getBoundingClientRect()}))
                    .filter(a => a.r.width > 5 && a.r.width < 55 && a.r.height > 5 && a.r.height < 55);
                arrows.sort((a, b) => a.r.x - b.r.x);
                if (!arrows.length) return false;
                const pick = arguments[1] === 'prev' ? arrows[0] : arrows[arrows.length - 1];
                pick.el.click();
                return true;
                """,
                hdr_lbl,
                direction,
            )

        def read_max_clickable_in_view():
            return d.execute_script(
                """
                const modal = Array.from(document.querySelectorAll('div')).find(e => (e.innerText||'').startsWith(arguments[0]));
                if (!modal) return null;
                const hdrs = Array.from(modal.querySelectorAll('div,p,span')).filter(
                    e => /^(202[67][\\/年]\\d{2}月?)$/.test((e.innerText||'').trim()) && e.offsetParent !== null
                );
                for (let i = hdrs.length - 1; i >= 0; i--) {
                    const box = hdrs[i].parentElement.parentElement;
                    const okDays = Array.from(box.querySelectorAll('button,div,span')).filter(e => {
                        if (e.children.length !== 0) return false;
                        if (!/^([1-9]|[12][0-9]|3[01])$/.test((e.innerText||'').trim())) return false;
                        const cls = (e.className||'') + ' ' + (e.parentElement?.className||'');
                        if (cls.includes('cursor-not-allowed') || cls.includes('text-tertiary') || e.closest('[class*="cursor-not-allowed"]')) return false;
                        return true;
                    });
                    if (okDays.length) {
                        const nums = okDays.map(e => parseInt(e.innerText.trim(), 10));
                        return {ym: hdrs[i].innerText.trim(), maxDay: Math.max(...nums)};
                    }
                }
                return null;
                """,
                hdr_lbl,
            )

        best_max_d = None
        for step in range(14):
            before = visible_months_norm()
            mc = read_max_clickable_in_view()
            if mc and mc.get("ym"):
                ym_clean = re.sub(r"年", "/", mc["ym"]).replace("月", "")
                m_y, m_mo = int(ym_clean.split("/")[0]), int(ym_clean.split("/")[1])
                last_dom = calendar.monthrange(m_y, m_mo)[1]
                cand = dt.date(m_y, m_mo, min(int(mc["maxDay"]), last_dom))
                if best_max_d is None or cand > best_max_d:
                    best_max_d = cand
            if not step_cal_arrow("next"):
                break
            time.sleep(0.3)
            after = visible_months_norm()
            if after == before and step >= 1:
                break

        cal_max_d = best_max_d or (TODAY_JST + dt.timedelta(days=180))
        is_live = cal_max_d >= TARGET_RETURN
        use_ret = TARGET_RETURN if is_live else cal_max_d
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))
        compact_lbl = "Mini vehicle/Compact" if is_en else "軽・コンパクト"

        def run_nissan_query(q_pick: dt.date, q_ret: dt.date, first_load: bool):
            if not first_load:
                d.get(home_url)
                time.sleep(3.0)
                d.execute_script(
                    "Array.from(document.querySelectorAll('div,button')).find(e => (e.innerText||'').trim() === arguments[0] && e.offsetParent !== null)?.click();",
                    air_lbl,
                )
                time.sleep(1.5)
                d.execute_script(
                    "Array.from(document.querySelectorAll('button,a,div,span,li')).find(e => (e.innerText||'').trim() === arguments[0] && e.offsetParent !== null)?.click();",
                    cts_lbl,
                )
                time.sleep(2.0)

            def ensure_month_visible(target_d: dt.date):
                want_ym = target_d.strftime("%Y/%m")
                for _ in range(14):
                    vis = visible_months_norm()
                    if want_ym in vis:
                        return True
                    if not vis:
                        return False
                    direction = "prev" if want_ym < vis[0] else "next"
                    if not step_cal_arrow(direction):
                        return False
                    time.sleep(0.25)
                return False

            def click_nissan_day(target_d: dt.date):
                ensure_month_visible(target_d)
                want_en = target_d.strftime("%Y/%m")
                want_jp = f"{target_d.year}年{target_d.month:02d}月"
                ok = d.execute_script(
                    """
                    const modal = Array.from(document.querySelectorAll('div')).find(e => (e.innerText||'').startsWith(arguments[0]));
                    if (!modal) return false;
                    const hdrs = Array.from(modal.querySelectorAll('div,p,span')).filter(
                        e => ((e.innerText||'').trim() === arguments[1] || (e.innerText||'').trim() === arguments[2]) && e.offsetParent !== null
                    );
                    if (!hdrs.length) return false;
                    const box = hdrs[0].parentElement.parentElement;
                    const el = Array.from(box.querySelectorAll('button,div,span')).find(e => {
                        if (e.children.length !== 0) return false;
                        if ((e.innerText||'').trim() !== String(arguments[3])) return false;
                        const cls = (e.className||'') + ' ' + (e.parentElement?.className||'');
                        if (cls.includes('cursor-not-allowed') || cls.includes('text-tertiary')) return false;
                        return e.offsetParent !== null;
                    });
                    if (el) { el.click(); return true; }
                    return false;
                    """,
                    hdr_lbl,
                    want_en,
                    want_jp,
                    target_d.day,
                )
                time.sleep(0.55)
                return ok

            click_nissan_day(q_pick)
            click_nissan_day(q_ret)

            def set_nissan_time(picker_idx: int, want_hhmm: str):
                opened = d.execute_script(
                    """
                    const pickers = Array.from(document.querySelectorAll('div.cursor-pointer.relative.w-20')).filter(e => e.offsetParent !== null);
                    const p = pickers[arguments[0]];
                    if (!p) return false;
                    p.click();
                    return true;
                    """,
                    picker_idx,
                )
                if not opened:
                    return False
                time.sleep(0.4)
                d.execute_script(
                    """
                    const pickers = Array.from(document.querySelectorAll('div.cursor-pointer.relative.w-20')).filter(e => e.offsetParent !== null);
                    const p = pickers[arguments[0]];
                    const scope = p || document;
                    const opt = Array.from(scope.querySelectorAll('div,li,button,span')).find(
                        e => e.children.length === 0 && (e.innerText || '').trim() === arguments[1] && e.offsetParent !== null
                    ) || Array.from(document.querySelectorAll('div,li,button,span')).find(
                        e => e.children.length === 0 && (e.innerText || '').trim() === arguments[1] && e.offsetParent !== null
                    );
                    if (opt) opt.click();
                    """,
                    picker_idx,
                    want_hhmm,
                )
                time.sleep(0.35)
                return True

            set_nissan_time(0, PICKUP_TIME)
            set_nissan_time(1, RETURN_TIME)

            # Click Apply on Date & Time
            d.execute_script(
                "const bs=Array.from(document.querySelectorAll('button')).filter(b=>b.offsetParent!==null&&(b.innerText||'').trim()===arguments[0]); if(bs.length)bs[bs.length-1].click();",
                apply_lbl,
            )
            time.sleep(1.0)

            # Open Vehicle Type -> deselect Compact -> select Minivan/Wagon -> click Search/Apply
            d.execute_script(
                "Array.from(document.querySelectorAll('div,button,span')).find(e=>(e.innerText||'').trim()===arguments[0] && e.offsetParent!==null)?.click();",
                vt_lbl,
            )
            time.sleep(1.0)
            d.execute_script(
                "Array.from(document.querySelectorAll('label,div,button,span')).find(e=>(e.innerText||'').trim()===arguments[0] && e.offsetParent!==null)?.click();",
                compact_lbl,
            )
            time.sleep(0.3)
            d.execute_script(
                "Array.from(document.querySelectorAll('label,div,button,span')).find(e=>(e.innerText||'').trim()===arguments[0] && e.offsetParent!==null)?.click();",
                mv_lbl,
            )
            time.sleep(0.5)
            d.execute_script(
                "const bs=Array.from(document.querySelectorAll('button')).filter(b=>b.offsetParent!==null&&((b.innerText||'').trim().includes(arguments[0])||(b.innerText||'').trim()===arguments[1])); if(bs.length)bs[bs.length-1].click();",
                srch_lbl,
                apply_lbl,
            )
            time.sleep(5.5)
            return d.execute_script("return document.body ? document.body.innerText : '';") or ""

        def parse_nissan_results(txt_body, fallback_pick, fallback_ret):
            ls = [ln.strip() for ln in txt_body.splitlines() if ln.strip()]
            m_rng = re.search(r"(202[67]/\d{2}/\d{2})\s*(\d{2}:\d{2})\s*[〜~]\s*(202[67]/\d{2}/\d{2})\s*(\d{2}:\d{2})", txt_body)
            a_days = DURATION_DAYS
            a_pick, a_ret = fallback_pick, fallback_ret
            if m_rng:
                p_dt = dt.datetime.strptime(f"{m_rng.group(1)} {m_rng.group(2)}", "%Y/%m/%d %H:%M")
                r_dt = dt.datetime.strptime(f"{m_rng.group(3)} {m_rng.group(4)}", "%Y/%m/%d %H:%M")
                hrs = max(1.0, (r_dt - p_dt).total_seconds() / 3600.0)
                a_days = max(1, int((hrs + 23.9) // 24))
                a_pick, a_ret = p_dt.date(), r_dt.date()

            out_vars = []
            seen_cls = set()
            cls_starts = [k for k, ln in enumerate(ls) if re.match(r"^W[H]?[2-6]$", ln)]
            for idx_pos, i in enumerate(cls_starts):
                end_i = cls_starts[idx_pos + 1] if idx_pos + 1 < len(cls_starts) else min(len(ls), i + 10)
                blk = ls[i:end_i]
                blk_str = " | ".join(blk)
                cls_code = ls[i]
                mod_name = "Serena" if ("SERENA" in blk_str.upper() or "セレナ" in blk_str) else ("Elgrand e-POWER" if ("ELGRAND" in blk_str.upper() or "エルグランド" in blk_str) else ("Caravan" if ("CARAVAN" in blk_str.upper() or "キャラバン" in blk_str) else ""))
                if not mod_name:
                    continue
                if "e-POWER" in blk_str and "e-POWER" not in mod_name:
                    mod_name += " e-POWER"
                if cls_code + mod_name in seen_cls:
                    continue
                ys = [int(m.replace(",", "")) for pair in re.findall(r"(?:JP¥|¥|￥)\s*([1-9]\d{0,2},\d{3})|([1-9]\d{0,2},\d{3})\s*円", blk_str) for m in pair if m]
                ys = [v for v in ys if 10000 <= v <= 450000]
                if not ys:
                    continue
                raw_price = min(ys)
                scaled_note = ""
                if a_days < BILLING_DAYS:
                    base_jpy = int(round(raw_price * (BILLING_DAYS / float(a_days))))
                    scaled_note = f" (scaled {a_days}d→{BILLING_DAYS}d from live {a_days}d ¥{raw_price:,})"
                else:
                    base_jpy = raw_price
                cap_m = re.search(r"(?:Capacity|定員)\s*[:：]?\s*(\d+)", blk_str, re.I)
                seats = f"{cap_m.group(1)} seats" if cap_m else ("8 seats" if "Serena" in mod_name else "7 seats")
                seen_cls.add(cls_code + mod_name)
                slug = re.sub(r"[^a-z0-9]+", "_", f"{cls_code}_{mod_name}".lower()).strip("_")
                out_vars.append(
                    build_variant(
                        key=f"nissan_{portal}_{slug}",
                        name=f"{cls_code} · {mod_name} ({seats})",
                        car_class=cls_code,
                        seats=seats,
                        base_jpy=base_jpy,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal=portal,
                        note=f"Nissan {portal.upper()} Official{scaled_note} · One-Way ¥{one_way_jpy:,} + Full Cover (CDW+NAS) ¥{coverage_jpy:,} + ETC ¥{etc_jpy:,}",
                    )
                )
            return out_vars, a_pick, a_ret, a_days

        # Try max bookable date (Oct 2027 if live, else 6-mo max); if W4 Serena isn't loaded yet at 6 mo out,
        # automatically probe open windows (45d / 75d / 105d / 30d ahead) where Nissan loads W4 Serena + WH6 Elgrand!
        txt = run_nissan_query(use_pick, use_ret, first_load=True)
        variants, actual_pick, actual_ret, actual_days = parse_nissan_results(txt, use_pick, use_ret)
        has_serena = any("Serena" in v["name"] for v in variants)
        if (not is_live) and (not variants or not has_serena):
            for fb_offset in (45, 75, 105, 30):
                fb_ret = min(cal_max_d, TODAY_JST + dt.timedelta(days=fb_offset))
                fb_pick = fb_ret - dt.timedelta(days=DURATION_DAYS)
                txt_fb = run_nissan_query(fb_pick, fb_ret, first_load=False)
                fb_vars, fb_p, fb_r, fb_d = parse_nissan_results(txt_fb, fb_pick, fb_ret)
                if fb_vars:
                    variants, actual_pick, actual_ret, actual_days = fb_vars, fb_p, fb_r, fb_d
                    if any("Serena" in v["name"] for v in variants):
                        break

        variants.sort(key=lambda x: x["totalJpy"])
        dates_lbl = fmt_date_range(actual_pick, actual_ret)
        status = "live" if (is_live and actual_days >= 6 and variants) else "estimate"
        src = (
            f"Nissan {portal.upper()} Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if status == "live"
            else f"Estimate based on {dates_lbl} Nissan {portal.upper()} Official · calendar max {fmt_short_date(cal_max_d)}"
        )
        cheapest = variants[0]["totalJpy"] if variants else None
        print(f"  [nissan/{portal}] OK | {status} max={cal_max_d.isoformat()} ({dates_lbl}, {actual_days}d) | {len(variants)} variants | cheapest=¥{cheapest or 0:,}", flush=True)
        return {
            "portal": portal,
            "status": status,
            "maxReturnDate": cal_max_d.isoformat(),
            "earliestOpenSgt": infer_open_sgt(cal_max_d, 0),
            "pickupDate": actual_pick.isoformat(),
            "returnDate": actual_ret.isoformat(),
            "proxyDates": "" if status == "live" else dates_lbl,
            "source": src,
            "url": home_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": cheapest,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [nissan/{portal}] ERR: {e}", flush=True)
        return {"portal": portal, "status": "error", "error": str(e), "url": home_url, "variants": []}
    finally:
        d.quit()


# ==============================================================================
# 5. NIPPON RENT-A-CAR (EN + JP)
#    New Chitose Airport (810034) -> Hakodate Station (810551)
#    Full Support = Anshin Course + CDW + ECO (zero deductible, zero NOC,
#    unlimited property damage & roadside assist) + ETC Card (¥330 for <=7d)
# ==============================================================================
def _probe_nippon_portal(portal: str):
    is_en = portal == "en"
    home_url = "https://www.nipponrentacar.co.jp/en/nrglobal/" if is_en else "https://www.nipponrentacar.co.jp/"
    print(f"  [nippon/{portal}] Starting probe...", flush=True)
    d = make_driver("en-US" if is_en else "ja-JP")
    etc_jpy = 330  # Official Nippon Rent-A-Car ETC card fee: ¥330 for 1-7 days (¥1,100 for 8+ days)
    default_one_way_jpy = 22000
    default_coverage_jpy = 20240  # Verified live: Full Support (Anshin Course + CDW + ECO) for 6d 4.5h / 7 billing days

    def read_wizard_text():
        return d.execute_script(
            """
            const w = document.getElementById('wizard');
            if (!w || !w.contentDocument || !w.contentDocument.body) return '';
            return (w.contentDocument.body.innerText || '').trim();
            """
        ) or ""

    def run_nippon_search(pick_d: dt.date, ret_d: dt.date, coupon: str = ""):
        d.get(home_url)
        time.sleep(3.0)
        max_days = 210
        max_opt = d.execute_script(
            "return window.jQuery ? String(jQuery('#datepickerTo').datepicker('option', 'maxDate') || '') : '';"
        ) or ""
        m_md = re.search(r"\+(\d+)d", max_opt)
        if m_md:
            max_days = int(m_md.group(1))

        d.execute_script(
            """
            const [fy, fm, fd, ty, tm, td, isEn, coupon] = arguments;
            if (isEn) {
                const selC = document.getElementById('country-select');
                if (selC) { selC.value = 'Singapore'; selC.dispatchEvent(new Event('change')); }
                const selT = document.getElementById('type-select');
                if (selT) {
                    const g = Array.from(selT.options).find(o => /1949|geneva|international/i.test(o.text + o.value)) || selT.options[1];
                    if (g) { selT.value = g.value; selT.dispatchEvent(new Event('change')); }
                }
                const lc = document.getElementById('locationCheck');
                if (lc && lc.checked) { lc.click(); }
                const shops = document.querySelectorAll('#mainform input.shopCode');
                if (shops[0]) shops[0].value = '810034';
                if (shops[1]) shops[1].value = '810551';
                const names = document.querySelectorAll('#mainform input[name="datepickerStore"]');
                if (names[0]) names[0].value = 'New Chitose Airport';
                if (names[1]) names[1].value = 'Hakodate Station';
                const cc = document.getElementById('coupon-code');
                if (cc) cc.value = coupon || '';
            } else {
                document.querySelectorAll('.fromDiv input.shopCode').forEach(i => i.value = '810034');
                document.querySelectorAll('.toDiv input.shopCode').forEach(i => i.value = '810551');
                document.querySelectorAll('.fromDiv input[type=text]').forEach(i => i.value = '新千歳空港');
                document.querySelectorAll('.toDiv input[type=text]').forEach(i => i.value = '函館駅前');
            }
            const f = document.mainform;
            f.fromYear.value = String(fy);
            f.fromMonth.value = String(fm);
            f.fromDay.value = String(fd);
            f.fromTime.value = '1030';
            f.toYear.value = String(ty);
            f.toMonth.value = String(tm);
            f.toDay.value = String(td);
            f.toTime.value = '1500';
            f.car_type.value = '3';
            get_set_Value_PcFind(0);
            """,
            pick_d.year,
            pick_d.month,
            pick_d.day,
            ret_d.year,
            ret_d.month,
            ret_d.day,
            is_en,
            coupon,
        )

        if is_en and coupon:
            for _ in range(8):
                time.sleep(0.6)
                clicked = d.execute_script(
                    """
                    const ok = document.getElementById('newAlert_okbutton');
                    if (ok && ok.offsetParent !== null) { ok.click(); return true; }
                    return false;
                    """
                )
                if clicked:
                    break

        txt = ""
        for _ in range(18):
            time.sleep(1.0)
            txt = read_wizard_text()
            if "円" in txt or "yen" in txt.lower():
                time.sleep(1.2)
                break

        # Expand sub-type accordion (7-seater / 8-seater / 10-seater types) and wait for AJAX prices
        d.execute_script(
            """
            const w = document.getElementById('wizard');
            const doc = w && w.contentDocument;
            if (!doc) return;
            const a = Array.from(doc.querySelectorAll('a')).find(e => /特徴を指定|specify the vehicle/i.test(e.innerText || ''));
            if (a) a.click();
            """
        )
        sub_marker = "7-seater type" if is_en else "7人乗タイプ"
        for _ in range(7):
            time.sleep(0.9)
            txt = read_wizard_text()
            if sub_marker in txt:
                tail = txt.split(sub_marker, 1)[1]
                if "円" in tail or "yen" in tail.lower():
                    break
        return max_days, txt

    def parse_nippon_class_cards(txt: str):
        """Parse Minivan Class + expanded 7/8/10-seater sub-types (excluding Compact Minivan Sienta)."""
        # Split into logical blocks by known class/type headers
        markers = (
            [
                ("compact", r"Compact Minivan Class"),
                ("minivan", r"(?<!Compact )Minivan Class"),
                ("7seat", r"7-seater type"),
                ("8seat", r"8-seater Type"),
                ("10seat", r"10-seater [Tt]ype"),
            ]
            if is_en
            else [
                ("compact", r"コンパクトミニバンクラス"),
                ("minivan", r"(?<!コンパクト)ミニバンクラス"),
                ("7seat", r"7人乗タイプ"),
                ("8seat", r"8人乗タイプ"),
                ("10seat", r"10人乗タイプ"),
            ]
        )
        found = []
        for code, pat in markers:
            for m in re.finditer(pat, txt):
                # Avoid matching inline description mentions like 「10人乗タイプ」
                before = txt[max(0, m.start() - 3) : m.start()]
                if any(ch in before for ch in ('"', "「", "『")):
                    continue
                found.append((m.start(), code))
        found.sort(key=lambda x: x[0])
        # Keep first occurrence of each code in order
        dedup = []
        seen_c = set()
        for pos, code in found:
            if code not in seen_c:
                seen_c.add(code)
                dedup.append((pos, code))

        blocks = {}
        for idx, (pos, code) in enumerate(dedup):
            end = dedup[idx + 1][0] if idx + 1 < len(dedup) else len(txt)
            seg = txt[pos:end]
            if code == "compact":
                continue  # Exclude Compact Minivan (Sienta 7p) — too small for 5 adults + 6 suitcases

            def extract_pair(chunk):
                nums = [int(x.replace(",", "")) for x in re.findall(r"(\d{2,3},\d{3})\s*(?:yen|円)", chunk, re.I)]
                if len(nums) >= 2 and nums[1] > nums[0]:
                    return nums[0], nums[1] - nums[0]
                if len(nums) == 1:
                    return nums[0], default_one_way_jpy
                return None, default_one_way_jpy

            if is_en:
                base, ow = extract_pair(seg)
                if base:
                    blocks[code] = {"base": base, "one_way": ow}
            else:
                # JP shows both 一般料金 (Guest) and 会員料金 (Member) on each card!
                guest_part = seg
                mem_part = ""
                if "会員料金" in seg:
                    guest_part, mem_part = seg.split("会員料金", 1)
                g_base, g_ow = extract_pair(guest_part)
                m_base, m_ow = extract_pair(mem_part) if mem_part else (None, default_one_way_jpy)
                if g_base or m_base:
                    blocks[code] = {
                        "guest_base": g_base,
                        "member_base": m_base,
                        "one_way": g_ow if g_base else m_ow,
                    }
        return blocks

    def probe_live_full_support_coverage(expected_pre_total: int):
        """Step through Minivan Class -> plan -> skip options -> live-read Full Support (Anshin+CDW+ECO) delta."""
        try:
            # Click 'Select this class' on Minivan Class (2nd main-class card after Compact Minivan, or match by text)
            clicked_cls = d.execute_script(
                """
                const doc = document.getElementById('wizard')?.contentDocument;
                if (!doc) return false;
                const btns = Array.from(doc.querySelectorAll('a.ys0020-show-plan.main-class'));
                if (btns.length >= 2) { btns[1].click(); return true; }
                if (btns.length === 1) { btns[0].click(); return true; }
                return false;
                """
            )
            if not clicked_cls:
                return None, {}
            time.sleep(2.5)
            plan_txt = read_wizard_text()
            # Parse JP plan modal details (Early Bird 45, Standard Member, Guest Regular)
            jp_plans = {}
            if not is_en and "プラン選択" in plan_txt:
                p_seg = plan_txt.split("プラン選択", 1)[1]
                for p_key, p_pat in [
                    ("early45", r"早割45[\s\S]{0,160}?(\d{2,3},\d{3})円[\s\S]{0,40}?(\d{2,3},\d{3})円"),
                    ("member_std", r"会員料金[\s\S]{0,80}?(\d{2,3},\d{3})円[\s\S]{0,40}?(\d{2,3},\d{3})円"),
                    ("guest", r"一般料金\(非会員\)[\s\S]{0,80}?(\d{2,3},\d{3})円[\s\S]{0,40}?(\d{2,3},\d{3})円"),
                ]:
                    mp = re.search(p_pat, p_seg)
                    if mp:
                        b_v = int(mp.group(1).replace(",", ""))
                        t_v = int(mp.group(2).replace(",", ""))
                        jp_plans[p_key] = (b_v, max(0, t_v - b_v))

            # Click the last Select/選択 button (non-member on JP, Long Term Discount on EN)
            d.execute_script(
                """
                const doc = document.getElementById('wizard')?.contentDocument;
                if (!doc) return;
                const ls = Array.from(doc.querySelectorAll('a,button')).filter(
                    e => /^(選択|Select)$/i.test((e.innerText || '').trim()) && e.offsetParent !== null
                );
                if (ls.length) ls[ls.length - 1].click();
                """
            )
            time.sleep(2.5)
            # On EN credit-card-only plans, click OK on "Information on plans" modal if shown
            if is_en:
                d.execute_script(
                    """
                    const doc = document.getElementById('wizard')?.contentDocument;
                    if (!doc) return;
                    const ok = Array.from(doc.querySelectorAll('a,button,input')).find(
                        e => /^OK$/i.test((e.innerText || e.value || '').trim()) && e.offsetParent !== null
                    );
                    if (ok) ok.click();
                    """
                )
                time.sleep(2.5)

            # Skip options -> Coverage selection page (defaults to Full Support: Anshin Course + CDW + ECO!)
            d.execute_script(
                """
                const doc = document.getElementById('wizard')?.contentDocument;
                if (!doc) return;
                const b = Array.from(doc.querySelectorAll('a,button,input')).find(
                    e => /オプション選択をスキップ|Skip option|次へ|Next/i.test((e.innerText || e.value || '').trim()) && e.offsetParent !== null
                );
                if (b) b.click();
                """
            )
            time.sleep(3.5)
            cov_txt = read_wizard_text()
            if re.search(r"フルサポート|Full [Ss]upport|安心コース|Anshin|ECO", cov_txt):
                m_tot = re.search(r"(?:料金（税込）|Total|Fee|Charge)[^\d]{0,30}(\d{2,3},\d{3})\s*(?:円|yen)", cov_txt, re.I)
                if m_tot and expected_pre_total:
                    full_tot = int(m_tot.group(1).replace(",", ""))
                    delta = full_tot - expected_pre_total
                    if 8000 <= delta <= 40000:
                        return delta, jp_plans
            return None, jp_plans
        except Exception:
            return None, {}

    try:
        # 1. Clock max bookable return date (+210d) on homepage first
        d.get(home_url)
        time.sleep(3.0)
        max_days = 210
        max_opt = d.execute_script(
            "return window.jQuery ? String(jQuery('#datepickerTo').datepicker('option', 'maxDate') || '') : '';"
        ) or ""
        m_md = re.search(r"\+(\d+)d", max_opt)
        if m_md:
            max_days = int(m_md.group(1))
        max_ret = TODAY_JST + dt.timedelta(days=max_days)
        is_live = max_ret >= TARGET_RETURN
        # Step 1 day inside max_ret when estimating to avoid midnight servertime boundary rejections
        use_ret = TARGET_RETURN if is_live else (max_ret - dt.timedelta(days=1))
        use_pick = TARGET_PICKUP if is_live else (use_ret - dt.timedelta(days=DURATION_DAYS))

        variants = []
        one_way_jpy = default_one_way_jpy
        coverage_jpy = default_coverage_jpy

        sub_meta = {
            "minivan": ("Minivan Class · Serena / Voxy (Class Assigned)", "7–8 seats", "MW"),
            "7seat": ("Minivan 7-Seater · Voxy / Noah (7-Seat Guaranteed)", "7 seats", "MW7"),
            "8seat": ("Minivan 8-Seater · Serena / Stepwgn (8-Seat Guaranteed)", "8 seats", "MW8"),
            "10seat": ("Wagon 10-Seater · HiAce (10-Seat Guaranteed)", "10 seats", "MW10"),
        }

        if not is_en:
            _, txt_jp = run_nippon_search(use_pick, use_ret, coupon="")
            cards = parse_nippon_class_cards(txt_jp)
            mv = cards.get("minivan") or {}
            one_way_jpy = mv.get("one_way") or default_one_way_jpy
            pre_guest = (mv.get("guest_base") + one_way_jpy) if mv.get("guest_base") else 0
            live_cov, jp_plans = probe_live_full_support_coverage(pre_guest)
            if live_cov:
                coverage_jpy = live_cov

            # Emit Minivan Class plans (Early Bird 45 Member, Standard Member, Guest Regular)
            if "early45" in jp_plans:
                eb_base, eb_ow = jp_plans["early45"]
                one_way_jpy = eb_ow or one_way_jpy
                variants.append(
                    build_variant(
                        key="nippon_jp_minivan_member_early45",
                        name="Minivan Class · Serena / Voxy [JP Member Early Bird 45]",
                        car_class="MW",
                        seats="7–8 seats",
                        base_jpy=eb_base,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="jp",
                        note=f"JP Free Members Club 早割45 (Online Card) · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{one_way_jpy:,} + ETC ¥{etc_jpy}",
                    )
                )
            elif mv.get("member_base"):
                variants.append(
                    build_variant(
                        key="nippon_jp_minivan_member",
                        name="Minivan Class · Serena / Voxy [JP Free Member]",
                        car_class="MW",
                        seats="7–8 seats",
                        base_jpy=mv["member_base"],
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="jp",
                        note=f"JP Free Members Club · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{one_way_jpy:,} + ETC ¥{etc_jpy}",
                    )
                )

            if "member_std" in jp_plans:
                ms_base, ms_ow = jp_plans["member_std"]
                variants.append(
                    build_variant(
                        key="nippon_jp_minivan_member_std",
                        name="Minivan Class · Serena / Voxy [JP Member Standard]",
                        car_class="MW",
                        seats="7–8 seats",
                        base_jpy=ms_base,
                        one_way_jpy=ms_ow or one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="jp",
                        note=f"JP Free Members Club Standard (-10%) · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{ms_ow or one_way_jpy:,} + ETC ¥{etc_jpy}",
                    )
                )

            g_mv_base = jp_plans["guest"][0] if "guest" in jp_plans else mv.get("guest_base")
            if g_mv_base:
                variants.append(
                    build_variant(
                        key="nippon_jp_minivan_guest",
                        name="Minivan Class · Serena / Voxy [JP Guest Regular]",
                        car_class="MW",
                        seats="7–8 seats",
                        base_jpy=g_mv_base,
                        one_way_jpy=one_way_jpy,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="jp",
                        note=f"JP Non-Member Guest Rate · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{one_way_jpy:,} + ETC ¥{etc_jpy}",
                    )
                )

            # Emit expanded 7-seater, 8-seater, 10-seater sub-types (Member + Guest)
            for code in ("7seat", "8seat", "10seat"):
                info = cards.get(code)
                if not info:
                    continue
                lbl, seats, ccls = sub_meta[code]
                ow = info.get("one_way") or one_way_jpy
                if info.get("member_base"):
                    variants.append(
                        build_variant(
                            key=f"nippon_jp_{code}_member",
                            name=f"{lbl} [JP Member Early Bird]",
                            car_class=ccls,
                            seats=seats,
                            base_jpy=info["member_base"],
                            one_way_jpy=ow,
                            coverage_jpy=coverage_jpy,
                            etc_jpy=etc_jpy,
                            portal="jp",
                            note=f"JP Free Members Club (from 早割45) · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{ow:,} + ETC ¥{etc_jpy}",
                        )
                    )
                if info.get("guest_base"):
                    variants.append(
                        build_variant(
                            key=f"nippon_jp_{code}_guest",
                            name=f"{lbl} [JP Guest Regular]",
                            car_class=ccls,
                            seats=seats,
                            base_jpy=info["guest_base"],
                            one_way_jpy=ow,
                            coverage_jpy=coverage_jpy,
                            etc_jpy=etc_jpy,
                            portal="jp",
                            note=f"JP Non-Member Guest Rate · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{ow:,} + ETC ¥{etc_jpy}",
                        )
                    )
        else:
            # EN Pass 1: Official 6+ day coupon `longterm15` (-15% off basic rate)
            _, txt_lt = run_nippon_search(use_pick, use_ret, coupon="longterm15")
            cards_lt = parse_nippon_class_cards(txt_lt)
            mv_lt = cards_lt.get("minivan") or {}
            one_way_jpy = mv_lt.get("one_way") or default_one_way_jpy
            pre_lt = (mv_lt.get("base") + one_way_jpy) if mv_lt.get("base") else 0
            live_cov_en, _ = probe_live_full_support_coverage(pre_lt)
            if live_cov_en:
                coverage_jpy = live_cov_en

            for code in ("minivan", "7seat", "8seat", "10seat"):
                info = cards_lt.get(code)
                if not info or not info.get("base"):
                    continue
                lbl, seats, ccls = sub_meta[code]
                ow = info.get("one_way") or one_way_jpy
                variants.append(
                    build_variant(
                        key=f"nippon_en_{code}_longterm15",
                        name=f"{lbl} [EN longterm15 -15%]",
                        car_class=ccls,
                        seats=seats,
                        base_jpy=info["base"],
                        one_way_jpy=ow,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="en",
                        note=f"EN Official coupon longterm15 (-15% 6+ days · Online Card) · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{ow:,} + ETC ¥{etc_jpy}",
                    )
                )

            # EN Pass 2: Standard EN Official rate (no coupon)
            _, txt_reg = run_nippon_search(use_pick, use_ret, coupon="")
            cards_reg = parse_nippon_class_cards(txt_reg)
            for code in ("minivan", "7seat", "8seat", "10seat"):
                info = cards_reg.get(code)
                if not info or not info.get("base"):
                    continue
                lbl, seats, ccls = sub_meta[code]
                ow = info.get("one_way") or one_way_jpy
                variants.append(
                    build_variant(
                        key=f"nippon_en_{code}_regular",
                        name=f"{lbl} [EN Regular]",
                        car_class=ccls,
                        seats=seats,
                        base_jpy=info["base"],
                        one_way_jpy=ow,
                        coverage_jpy=coverage_jpy,
                        etc_jpy=etc_jpy,
                        portal="en",
                        note=f"EN Official Regular Rate (no coupon) · Full Support (Anshin+CDW+ECO ¥{coverage_jpy:,}) + One-Way ¥{ow:,} + ETC ¥{etc_jpy}",
                    )
                )

        variants.sort(key=lambda x: x["totalJpy"])
        dates_lbl = fmt_date_range(use_pick, use_ret)
        status = "live" if (is_live and variants) else "estimate"
        src = (
            f"Nippon {portal.upper()} Official · Live Oct 2027 ({TODAY_JST.isoformat()})"
            if status == "live"
            else f"Estimate based on {dates_lbl} Nippon {portal.upper()} Official · window max {fmt_short_date(max_ret)} (+{max_days}d)"
        )
        cheapest = variants[0]["totalJpy"] if variants else None
        print(
            f"  [nippon/{portal}] OK | {status} max={max_ret.isoformat()} ({dates_lbl}) | {len(variants)} variants | cov=¥{coverage_jpy:,} | cheapest=¥{cheapest or 0:,}",
            flush=True,
        )
        return {
            "portal": portal,
            "status": status,
            "maxReturnDate": max_ret.isoformat(),
            "earliestOpenSgt": infer_open_sgt(max_ret, 0),
            "pickupDate": use_pick.isoformat(),
            "returnDate": use_ret.isoformat(),
            "proxyDates": "" if status == "live" else dates_lbl,
            "source": src,
            "url": home_url,
            "oneWayFeeJpy": one_way_jpy,
            "coverageJpy": coverage_jpy,
            "etcCardJpy": etc_jpy,
            "cheapestTotalJpy": cheapest,
            "variants": variants,
        }
    except Exception as e:
        print(f"  [nippon/{portal}] ERR: {e}", flush=True)
        return {"portal": portal, "status": "error", "error": str(e), "url": home_url, "variants": []}
    finally:
        d.quit()


def compute_provider_summary(meta, en_res, jp_res):
    en_c = en_res.get("cheapestTotalJpy")
    jp_c = jp_res.get("cheapestTotalJpy")
    gap_jpy = (en_c - jp_c) if (en_c and jp_c) else None
    gap_pct = round(((en_c - jp_c) / jp_c) * 100.0, 1) if (en_c and jp_c and jp_c > 0) else None
    # Best overall cheapest across EN & JP
    candidates = [x for x in (en_c, jp_c) if x]
    best_jpy = min(candidates) if candidates else None
    # Determine provider-level status (live if either portal is live for Oct 2027)
    is_live = en_res.get("status") == "live" or jp_res.get("status") == "live"
    return {
        "id": meta["id"],
        "name": meta["name"],
        "shortName": meta["shortName"],
        "pickupBranch": meta["pickupBranch"],
        "returnBranch": meta["returnBranch"],
        "hakodateWalk": meta["hakodateWalk"],
        "status": "live" if is_live else "estimate",
        "bestTotalJpy": best_jpy,
        "enTaxGapJpy": gap_jpy,
        "enTaxPct": gap_pct,
        "en": en_res,
        "jp": jp_res,
    }


PROVIDER_META = {
    "toyota": {
        "id": "toyota",
        "name": "Toyota Rent a Car",
        "shortName": "Toyota",
        "pickupBranch": "New Chitose Airport Poplar (61201/002)",
        "returnBranch": "Hakodate Station Shop (61301/003)",
        "hakodateWalk": "~3 min walk to Hakodate Sta. & TOKYU STAY",
    },
    "orix": {
        "id": "orix",
        "name": "ORIX Rent-A-Car",
        "shortName": "ORIX",
        "pickupBranch": "New Chitose Airport Rental Site (shops_pk=1)",
        "returnBranch": "Hakodate Ekimae Rental Site (shops_pk=11)",
        "hakodateWalk": "~2 min walk to Hakodate Sta. & TOKYU STAY",
    },
    "jr": {
        "id": "jr",
        "name": "JR Rent-A-Car Hokkaido (Ekiren)",
        "shortName": "JR Ekiren",
        "pickupBranch": "New Chitose Airport Office (122000)",
        "returnBranch": "Hakodate Office (141000)",
        "hakodateWalk": "1 min walk (right beside JR Hakodate Sta.)",
    },
    "nissan": {
        "id": "nissan",
        "name": "Nissan Rent a Car",
        "shortName": "Nissan",
        "pickupBranch": "New Chitose Airport Outlet",
        "returnBranch": "Hakodate Station Outlet (3B4C1)",
        "hakodateWalk": "~2 min walk to Hakodate Sta. & TOKYU STAY",
    },
    "nippon": {
        "id": "nippon",
        "name": "Nippon Rent-A-Car",
        "shortName": "Nippon",
        "pickupBranch": "New Chitose Airport Office (810034)",
        "returnBranch": "Hakodate Station Office (810551)",
        "hakodateWalk": "~3 min walk to Hakodate Sta. & TOKYU STAY",
    },
}


def main():
    ap = argparse.ArgumentParser(description="Probe Hokkaido 2027 rental car windows & EN/JP prices")
    ap.add_argument("--out", default="car_rental_windows_2027.json", help="Output JSON path")
    ap.add_argument("--workers", type=int, default=2, help="Parallel Selenium workers (recommended: 2)")
    args = ap.parse_args()

    t0 = time.time()
    print(f"Starting Dedicated Car Rental Probe (Today JST: {TODAY_JST.isoformat()}, workers={args.workers})...", flush=True)

    tasks = {
        ("toyota", "en"): probe_toyota_en,
        ("toyota", "jp"): probe_toyota_jp,
        ("orix", "en"): probe_orix_en,
        ("orix", "jp"): probe_orix_jp,
        ("jr", "en"): lambda: _probe_jr_portal("en"),
        ("jr", "jp"): lambda: _probe_jr_portal("jp"),
        ("nissan", "en"): lambda: _probe_nissan_portal("en"),
        ("nissan", "jp"): lambda: _probe_nissan_portal("jp"),
        ("nippon", "en"): lambda: _probe_nippon_portal("en"),
        ("nippon", "jp"): lambda: _probe_nippon_portal("jp"),
    }

    raw = {}
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        fut_map = {ex.submit(fn): key for key, fn in tasks.items()}
        for fut in as_completed(fut_map):
            key = fut_map[fut]
            try:
                raw[key] = fut.result()
            except Exception as e:
                print(f"  [{key[0]}/{key[1]}] UNHANDLED ERR: {e}", flush=True)
                raw[key] = {"portal": key[1], "status": "error", "error": str(e), "variants": []}

    providers_out = {}
    for pid in ("toyota", "orix", "jr", "nissan", "nippon"):
        providers_out[pid] = compute_provider_summary(
            PROVIDER_META[pid],
            raw[(pid, "en")],
            raw[(pid, "jp")],
        )

    payload = {
        "schema_version": 1,
        "generated_at_jst": NOW_JST.strftime("%Y-%m-%d %H:%M:%S JST"),
        "probe_date_jst": TODAY_JST.isoformat(),
        "elapsed_sec": round(time.time() - t0, 1),
        "route": {
            "pickupBranch": "New Chitose Airport (CTS)",
            "returnBranch": "Hakodate Station / Ekimae (1–3 min walk to TOKYU STAY)",
            "targetPickup": f"{TARGET_PICKUP.isoformat()} {PICKUP_TIME}",
            "targetReturn": f"{TARGET_RETURN.isoformat()} {RETURN_TIME}",
            "durationDays": DURATION_DAYS,
            "billingDays": BILLING_DAYS,
            "durationLabel": f"{DURATION_DAYS}d 4.5h ({BILLING_DAYS} billing days / 148.5h)",
            "vehicleTarget": "7–10 Seater MPV / Wagon (5 adults + 6 suitcases · 2WD · Noah / Voxy / Serena / Alphard class)",
            "addonsIncluded": "Base + CTS→Hakodate One-Way Fee + Full Coverage (CDW + NOC) + ETC Card (2WD; no 4WD)",
            "addonsExcludedNotes": HEP_AND_TIRE_NOTES,
        },
        "providers": providers_out,
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"\nSaved {args.out} in {payload['elapsed_sec']}s", flush=True)


if __name__ == "__main__":
    main()
