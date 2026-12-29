/**
 * Browser-side Hotel Booking Confirmation PDF Parser (UMD / CommonJS).
 *
 * Parity port of parse_booking_pdfs.py so uploading a PDF directly inside the
 * Trip Master Dashboard auto-extracts BookingRef, ActualJPY, Status
 * (BookedFreeCancel vs PaidLocked), PaymentTiming, Channel, FreeCancelCutoff,
 * and clean PII-free Notes in real time.
 *
 * Lazy-loads PDF.js 3.11.174 on demand for .pdf files (with cMaps for Japanese
 * Dormy / La Vista confirmations and disableWorker: true to avoid cross-origin
 * worker errors). Plain text / .eml files are read directly without PDF.js.
 *
 * Zero secrets, zero private IDs, and zero em dashes (U+2014).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BookingPdfParser = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PDFJS_VERSION = '3.11.174';
  const PDFJS_CDNS = [
    `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/`,
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/`,
  ];

  const BOOKING_KEY_RE = /(?<![A-Z0-9])(S[1-7]_(?:PARENTS|BROTHERS))(?![A-Z0-9])/i;

  // Map normalized hotel keywords to canonical StopID + default Channel label
  const HOTEL_RULES = [
    ['haneda excel', 1, 'Official (Tokyu Hotels)'],
    ['tokyu hotels', 1, 'Official (Tokyu Hotels)'],
    ['la vista furano', 2, 'Official (Dormy Hotels)'],
    ['ラビスタ富良野', 2, 'Official (Dormy Hotels)'],
    ['dormy-hotels', 2, 'Official (Dormy Hotels)'],
    ['tamanoyu', 3, 'Official (Tamanoyu 489pro)'],
    ['玉乃湯', 3, 'Official (Tamanoyu 489pro)'],
    ['nonokaze', 4, 'Official (Noguchi Kanko)'],
    ['乃の風', 4, 'Official (Noguchi Kanko)'],
    ['noguchi-g.com', 4, 'Official (Noguchi Kanko)'],
    ['tokyu stay hakodate', 5, 'Official (Tokyu Stay Member -10%)'],
    ['東急ステイ函館', 5, 'Official (Tokyu Stay Member -10%)'],
    ['gate hotel sapporo', 6, 'Official (THE GATE HOTEL -3% 90d EB)'],
    ['ゲートホテル札幌', 6, 'Official (THE GATE HOTEL -3% 90d EB)'],
    ['gracery ginza', 7, 'Official (THE FUJITA MEMBERS)'],
    ['グレイスリー銀座', 7, 'Official (THE FUJITA MEMBERS)'],
    ['sotetsu fresa', 7, 'Official (Sotetsu Hotels Club)'],
  ];

  const PREPAY_PATTERNS = [
    /prepay/i,
    /pre-?paid/i,
    /advance\s+payment/i,
    /online\s+credit\s+card/i,
    /credit\s+card\s*\(\s*pre/i,
    /payment\s+method\s*[:\]]?\s*(?:credit\s*card|online\s*card|prepay|prepaid|card\s+payment)/i,
    /事前(?:カード)?決済/,
    /オンライン(?:クレジット)?カード決済/,
    /クレジット(?:カード)?事前決済/,
    /支払方法[：:]\s*(?:オンライン|事前|クレジット)/,
  ];

  const PAY_AT_HOTEL_PATTERNS = [
    /payment\s+method\s*[:\]]?\s*(?:on\s+site|pay\s+at\s+(?:hotel|property)|local\s+payment|at\s+hotel)/i,
    /\[payment\s+method\]\s*(?:pay\s+at\s+hotel|on\s+site)/i,
    /on\s+site\s*$/im,
    /現地決済/,
    /現地払い/,
    /ホテル現地/,
  ];

  let _pdfjsPromise = null;
  let _activeCdnBase = PDFJS_CDNS[0];

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)));
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.addEventListener('load', () => {
        s.dataset.loaded = '1';
        resolve();
      });
      s.addEventListener('error', () => reject(new Error('Failed to load ' + src)));
      document.head.appendChild(s);
    });
  }

  function ensurePdfJs() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return Promise.reject(new Error('PDF.js loader requires a browser environment'));
    }
    if (window.pdfjsLib && window.pdfjsLib.getDocument) {
      if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = _activeCdnBase + 'build/pdf.worker.min.js';
      }
      return Promise.resolve({ lib: window.pdfjsLib, cdnBase: _activeCdnBase });
    }
    if (_pdfjsPromise) return _pdfjsPromise;

    _pdfjsPromise = (async () => {
      let lastErr = null;
      for (let i = 0; i < PDFJS_CDNS.length; i += 1) {
        const base = PDFJS_CDNS[i];
        const isJsDelivr = base.indexOf('jsdelivr') >= 0;
        const scriptUrl = isJsDelivr ? base + 'build/pdf.min.js' : base + 'pdf.min.js';
        const workerUrl = isJsDelivr ? base + 'build/pdf.worker.min.js' : base + 'pdf.worker.min.js';
        try {
          await loadScriptOnce(scriptUrl);
          if (window.pdfjsLib && window.pdfjsLib.getDocument) {
            _activeCdnBase = base;
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
            return { lib: window.pdfjsLib, cdnBase: base };
          }
        } catch (err) {
          lastErr = err;
        }
      }
      _pdfjsPromise = null;
      throw lastErr || new Error('Unable to load PDF.js from CDN');
    })();

    return _pdfjsPromise;
  }

  function reconstructPageLines(items) {
    if (!Array.isArray(items) || !items.length) return '';
    const out = [];
    let prevY = null;
    let prevEndX = null;
    let prevHasEOL = false;

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!it || typeof it.str !== 'string') continue;
      const str = it.str;
      const tr = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      const x = Number(tr[4] || 0);
      const y = Number(tr[5] || 0);
      const width = Number(it.width || 0);

      if (str === '' && it.hasEOL) {
        out.push('\n');
        prevHasEOL = true;
        prevY = y;
        prevEndX = null;
        continue;
      }

      if (prevY !== null && (prevHasEOL || Math.abs(y - prevY) > 3)) {
        out.push('\n');
      } else if (prevEndX !== null && str.length > 0) {
        const gap = x - prevEndX;
        const lastChunk = out.length ? out[out.length - 1] : '';
        const prevEndsSpace = /\s$/.test(lastChunk);
        const curStartsSpace = /^\s/.test(str);
        if (gap > 1.5 && !prevEndsSpace && !curStartsSpace) {
          out.push(' ');
        }
      }

      out.push(str);
      prevY = y;
      prevEndX = x + width;
      prevHasEOL = Boolean(it.hasEOL);
    }

    return out.join('');
  }

  async function extractTextFromFile(file) {
    if (!file) return '';
    const name = String(file.name || '').toLowerCase();
    const type = String(file.type || '').toLowerCase();

    if (name.endsWith('.txt') || name.endsWith('.eml') || type.startsWith('text/') || type === 'message/rfc822') {
      return await file.text();
    }

    if (!name.endsWith('.pdf') && type !== 'application/pdf') {
      return '';
    }

    const { lib, cdnBase } = await ensurePdfJs();
    const isJsDelivr = cdnBase.indexOf('jsdelivr') >= 0;
    const arrayBuffer = await file.arrayBuffer();
    const docOpts = {
      data: new Uint8Array(arrayBuffer),
      disableWorker: true,
    };
    if (isJsDelivr) {
      docOpts.cMapUrl = cdnBase + 'cmaps/';
      docOpts.cMapPacked = true;
      docOpts.standardFontDataUrl = cdnBase + 'standard_fonts/';
    }

    const loadingTask = lib.getDocument(docOpts);
    const pdf = await loadingTask.promise;
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p += 1) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
      pages.push(reconstructPageLines(content.items));
    }
    return pages.join('\n');
  }

  function normalizeText(raw) {
    if (!raw) return '';
    const lines = [];
    const parts = String(raw).split(/\r?\n/);
    for (let i = 0; i < parts.length; i += 1) {
      let line = parts[i];
      if (typeof line.normalize === 'function') {
        line = line.normalize('NFKC');
      }
      line = line.replace(/\u00a0/g, ' ').trim();
      if (line) lines.push(line);
    }
    return lines.join('\n');
  }

  function parseJpyInt(valStr) {
    if (valStr === null || valStr === undefined) return null;
    const m = String(valStr).match(/([0-9][0-9,]{2,})/);
    if (!m) return null;
    const n = parseInt(m[1].replace(/,/g, ''), 10);
    return Number.isFinite(n) ? n : null;
  }

  function parseDateYmdUtc(valStr) {
    if (!valStr) return null;
    const m = String(valStr).match(/(20\d{2})[/\-年](\d{1,2})[/\-月](\d{1,2})/);
    if (!m) return null;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    const ms = Date.UTC(y, mo - 1, d);
    const dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return dt;
  }

  function formatUtcDateIso(dt) {
    if (!dt) return '';
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addUtcDays(dt, days) {
    return new Date(dt.getTime() + days * 86400000);
  }

  function detectBookingKeyFromName(filename) {
    const base = String(filename || '').split(/[\\/]/).pop() || '';
    const m = base.match(BOOKING_KEY_RE);
    return m ? m[1].toUpperCase() : null;
  }

  function detectStopAndChannel(text) {
    const lower = text.toLowerCase();
    let stopId = null;
    let channel = '';
    for (let i = 0; i < HOTEL_RULES.length; i += 1) {
      const [kw, sid, ch] = HOTEL_RULES[i];
      if (lower.indexOf(kw) >= 0) {
        stopId = sid;
        channel = ch;
        break;
      }
    }
    if (lower.indexOf('japanican') >= 0 || (lower.indexOf('jtb') >= 0 && lower.indexOf('japanican.com') >= 0)) {
      channel = 'JAPANiCAN';
    } else if (lower.indexOf('ikyu.com') >= 0 || text.indexOf('一休.com') >= 0) {
      channel = 'Ikyu';
    } else if (lower.indexOf('travel.rakuten.co.jp') >= 0 || text.indexOf('楽天トラベル') >= 0) {
      channel = 'Rakuten Travel';
    } else if (lower.indexOf('booking.com') >= 0) {
      channel = 'Booking.com';
    } else if (lower.indexOf('agoda') >= 0) {
      channel = 'Agoda';
    } else if (lower.indexOf('trip.com') >= 0) {
      channel = 'Trip.com';
    }
    return { stopId, channel };
  }

  function detectPaymentStatus(text) {
    const lower = text.toLowerCase();
    // Remove Tokyu Stay boilerplate footer ("download receipt (credit card payment only)")
    // so it never triggers a false-positive PaidLocked match.
    const sanitized = text.replace(/download\s+receipt\s*\(\s*credit\s+card\s+payment\s+only\s*\)/gi, '');

    const mPm = sanitized.match(/(?:\[Payment\s+method\]|Payment\s+Method\s*[:：]?\s*\n|Payment\s+Method\s*[:：])\s*([^\n]+)/i);
    if (mPm) {
      const pmVal = mPm[1].trim();
      const pmLow = pmVal.toLowerCase();
      if (['on site', 'pay at hotel', 'pay at property', 'local', '現地'].some((k) => pmLow.indexOf(k) >= 0)) {
        return { status: 'BookedFreeCancel', paymentTiming: 'PayAtProperty', paymentMethod: pmVal };
      }
      if (['card', 'credit', 'prepay', 'prepaid', 'online', '事前', 'クレジット'].some((k) => pmLow.indexOf(k) >= 0)) {
        return { status: 'PaidLocked', paymentTiming: 'PayNow', paymentMethod: pmVal };
      }
    }

    for (let i = 0; i < PREPAY_PATTERNS.length; i += 1) {
      if (PREPAY_PATTERNS[i].test(sanitized)) {
        return { status: 'PaidLocked', paymentTiming: 'PayNow', paymentMethod: 'Prepaid (Card)' };
      }
    }
    for (let i = 0; i < PAY_AT_HOTEL_PATTERNS.length; i += 1) {
      if (PAY_AT_HOTEL_PATTERNS[i].test(sanitized)) {
        return { status: 'BookedFreeCancel', paymentTiming: 'PayAtProperty', paymentMethod: 'Pay at hotel' };
      }
    }

    if (lower.indexOf('dormy-hotels.com') >= 0) {
      return { status: 'BookedFreeCancel', paymentTiming: 'PayAtProperty', paymentMethod: 'Pay at hotel (Dormy)' };
    }
    return { status: 'BookedFreeCancel', paymentTiming: 'PayAtProperty', paymentMethod: 'Unknown (default Pay at hotel)' };
  }

  function computeFreeCancelCutoff(checkinDt, text) {
    if (!checkinDt) return '';

    // 1. Explicit "X day(s) before check-in, before HH:MM: free of charge" (Haneda Excel Tripla)
    const mTriplaTime = text.match(/(\d+)\s*day(?:\(s\)|s)?\s+before\s+(?:check-?in|arrival)[^.\n]*?before\s+(\d{1,2}):(\d{2})[^.\n]*?free/i);
    if (mTriplaTime) {
      const daysBefore = parseInt(mTriplaTime[1], 10);
      const hh = parseInt(mTriplaTime[2], 10);
      const mm = parseInt(mTriplaTime[3], 10);
      const cutoffDay = addUtcDays(checkinDt, -daysBefore);
      const cutoffMs = cutoffDay.getTime() + (hh * 60 + mm - 1) * 60000;
      const cDt = new Date(cutoffMs);
      const hhStr = String(cDt.getUTCHours()).padStart(2, '0');
      const mmStr = String(cDt.getUTCMinutes()).padStart(2, '0');
      return `${formatUtcDateIso(cDt)} ${hhStr}:${mmStr} JST`;
    }

    // 2. Explicit "X days before check-in: free of charge" (Tokyu Stay Tripla)
    const mTriplaFree = text.match(/(\d+)\s*day(?:\(s\)|s)?\s+before\s+(?:check-?in|arrival)\s*[:：]\s*(?:free|0%)/i);
    if (mTriplaFree) {
      const daysBefore = parseInt(mTriplaFree[1], 10);
      return `${formatUtcDateIso(addUtcDays(checkinDt, -daysBefore))} 23:59 JST`;
    }

    // 3. Japanese "X日前のキャンセル 0%" (Dormy Hotels; tolerate space inserted by PDF.js)
    const mJpFree = text.match(/(\d+)\s*日前\s*のキャンセル\s*0\s*%/);
    if (mJpFree) {
      const daysBefore = parseInt(mJpFree[1], 10);
      return `${formatUtcDateIso(addUtcDays(checkinDt, -daysBefore))} 23:59 JST`;
    }

    // 4. Penalty-only tables (Optima / Gate Hotel / Gracery / Nonokaze)
    const penaltyDays = [];
    const enPenRe = /(\d+)\s*(?:-\s*(\d+)\s*)?day(?:\(s\)|s)?\s+(?:before|prior\s+to)\s+(?:arrival|check-?in|accommodation)[^:\n]*:\s*(\d+)\s*%/gi;
    let m;
    while ((m = enPenRe.exec(text)) !== null) {
      const d1 = parseInt(m[1], 10);
      const d2 = m[2] ? parseInt(m[2], 10) : d1;
      const pct = parseInt(m[3], 10);
      if (pct > 0) penaltyDays.push(Math.max(d1, d2));
    }

    const jpPenRe = /(\d+)\s*日前\s*(?:のキャンセル)?\s*[:：]?\s*(\d+)\s*%/g;
    while ((m = jpPenRe.exec(text)) !== null) {
      const d1 = parseInt(m[1], 10);
      const pct = parseInt(m[2], 10);
      if (pct > 0) penaltyDays.push(d1);
    }

    if (penaltyDays.length > 0) {
      const maxPenDay = Math.max.apply(null, penaltyDays);
      return `${formatUtcDateIso(addUtcDays(checkinDt, -(maxPenDay + 1)))} 23:59 JST`;
    }

    return '';
  }

  function detectEngine(text) {
    const lower = text.toLowerCase();
    if (lower.indexOf('optima@reservation.jp') >= 0 || lower.indexOf('[reservation number]') >= 0 || lower.indexOf('[total staying fee]') >= 0) {
      return 'optima';
    }
    if (lower.indexOf('dormy-hotels.com') >= 0 || (text.indexOf('予約番') >= 0 && text.indexOf('ラビスタ') >= 0)) {
      return 'dormy';
    }
    if (lower.indexOf('tripla') >= 0 || lower.indexOf('reservation number:') >= 0 || /Reservation\s+Number\s*\n\s*[A-Z0-9]{8,}/.test(text)) {
      return 'tripla';
    }
    if (lower.indexOf('489pro') >= 0 || text.indexOf('玉乃湯') >= 0) {
      return '489pro';
    }
    return 'generic';
  }

  function parseOptimaSection(secText) {
    const out = {};
    const mRef = secText.match(/\[Reservation\s+number\]\s*([A-Z0-9\-]+)/i);
    out.bookingRef = mRef ? mRef[1].trim() : '';

    const mCi = secText.match(/\[Check\s+In\s+Date\]\s*([0-9\-/]+)/i);
    const mCo = secText.match(/\[Check\s+Out\s+Date\]\s*([0-9\-/]+)/i);
    const ciDt = mCi ? parseDateYmdUtc(mCi[1]) : null;
    const coDt = mCo ? parseDateYmdUtc(mCo[1]) : null;
    out.checkinDt = ciDt;
    out.checkoutDt = coDt;

    let mPax = secText.match(/\[Number\s+of\s+people\(Total\)\]\s*(\d+)/i);
    if (!mPax) mPax = secText.match(/Adult\s*:\s*(\d+)/i);
    out.guests = mPax ? parseInt(mPax[1], 10) : null;

    const mRoom = secText.match(/\[Room\s+type\]\s*([^\n]+)/i);
    out.roomType = mRoom ? mRoom[1].trim() : '';

    const mPlan = secText.match(/\[Plan\]\s*([^\n]+)/i);
    out.plan = mPlan ? mPlan[1].trim() : '';

    let mTot = secText.match(/\[Total\s+Staying\s+Fee\]\s*([0-9,]+)\s*JPY/i);
    if (!mTot) mTot = secText.match(/\[Price\s+Total\]\s*([0-9,]+)\s*JPY/i);
    out.actualJpy = mTot ? parseJpyInt(mTot[1]) : null;

    const nightly = [];
    const nRe = /(20\d{2}-\d{2}-\d{2})\s*:\s*([0-9,]+)\s*JPY/g;
    let mn;
    while ((mn = nRe.exec(secText)) !== null) {
      nightly.push([mn[1], parseInt(mn[2].replace(/,/g, ''), 10)]);
    }
    out.nightly = nightly;

    const mReq = secText.match(/\[Inquiries\s*\/\s*Special\s+requests\]\s*\n([\s\S]*?)(?:\n-{5,}|\nConfirm\s+reservation|$)/i);
    const reqLines = [];
    if (mReq) {
      mReq[1].split(/\r?\n/).forEach((rawLn) => {
        const ln = rawLn.trim();
        if (ln && !/^\d+\s+of\s+\d+/.test(ln) && !ln.startsWith('Gmail -')) {
          reqLines.push(ln);
        }
      });
    }
    out.specialRequests = reqLines.join(' ').trim();

    const pay = detectPaymentStatus(secText);
    out.status = pay.status;
    out.paymentTiming = pay.paymentTiming;
    out.paymentMethod = pay.paymentMethod;
    out.freeCancelCutoff = computeFreeCancelCutoff(ciDt, secText);
    return out;
  }

  function parseOptima(text, bookingKey) {
    const parts = text.split(/\[Reservation\s+\d+\s+room\s+number\]/i);
    let sections = [];
    for (let i = 1; i < parts.length; i += 1) {
      if (parts[i].trim()) sections.push(parseOptimaSection(parts[i]));
    }
    if (!sections.length) {
      sections = [parseOptimaSection(text)];
    }

    let chosen = sections[0];
    if (sections.length > 1 && bookingKey) {
      const wantGuests = /_PARENTS$/i.test(bookingKey) ? 3 : 2;
      const matched = sections.filter((s) => s.guests === wantGuests);
      if (matched.length > 0) {
        chosen = matched[0];
      } else if (/_BROTHERS$/i.test(bookingKey)) {
        chosen = sections[sections.length - 1];
      }
    }

    const mComb = text.match(/\[Price\s+Total\]\s*\n?\s*([0-9,]+)\s*JPY/i);
    if (sections.length > 1 && mComb) {
      chosen.combinedTotalJpy = parseJpyInt(mComb[1]);
    }
    return chosen;
  }

  function parseTripla(text) {
    const out = {};
    const mRef = text.match(/Reservation\s+[Nn]umber\s*[:：]?\s*\n?\s*([A-Z0-9\-]{6,})/);
    out.bookingRef = mRef ? mRef[1].trim() : '';

    const mCi = text.match(/Check-?in\s+date\s*[:：]\s*([0-9\-/]+)/i);
    const mCo = text.match(/Check-?out\s+date\s*[:：]\s*([0-9\-/]+)/i);
    out.checkinDt = mCi ? parseDateYmdUtc(mCi[1]) : null;
    out.checkoutDt = mCo ? parseDateYmdUtc(mCo[1]) : null;

    const mPax = text.match(/Number\s+of\s+Guests\s*[:：]\s*(\d+)/i);
    out.guests = mPax ? parseInt(mPax[1], 10) : null;

    const mRoom = text.match(/Room\s+type\s*[:：]\s*([^\n]+)/i);
    out.roomType = mRoom ? mRoom[1].trim() : '';

    const mPlan = text.match(/Plan\s*[:：]\s*([^\n]+)/i);
    out.plan = mPlan ? mPlan[1].trim() : '';

    const totPatterns = [
      /Payment\s+amount[^\n]*?[:：]\s*[¥￥]?\s*([0-9,]+)/i,
      /Total\s+Amount\s*\n?\s*[¥￥]?\s*([0-9,]+)/i,
      /Total\s+price[^\n]*?[:：]\s*[¥￥]?\s*([0-9,]+)/i,
      /Price\s*\(Tax\s+included\)\s*[:：]\s*[¥￥]?\s*([0-9,]+)/i,
    ];
    let jpy = null;
    for (let i = 0; i < totPatterns.length; i += 1) {
      const m = text.match(totPatterns[i]);
      if (m) {
        const parsed = parseJpyInt(m[1]);
        if (parsed) {
          jpy = parsed;
          break;
        }
      }
    }
    out.actualJpy = jpy;

    const nightly = [];
    const nRe = /(20\d{2}[/-]\d{2}[/-]\d{2})\s*:\s*[¥￥]?\s*([0-9,]+)/g;
    let mn;
    while ((mn = nRe.exec(text)) !== null) {
      nightly.push([mn[1].replace(/\//g, '-'), parseInt(mn[2].replace(/,/g, ''), 10)]);
    }
    out.nightly = nightly;

    const mRem = text.match(/1\.\s*Remark\s*\n([\s\S]*?)(?:={5,}|\nReservation\s+Name|$)/i);
    let remClean = '';
    if (mRem) {
      const cleanLines = mRem[1]
        .split(/\r?\n/)
        .map((ln) => ln.trim())
        .filter((ln) => ln && !/^[=\-*+_~]+$/.test(ln));
      remClean = cleanLines.join(' ').trim();
    }
    out.specialRequests = remClean;

    const pay = detectPaymentStatus(text);
    out.status = pay.status;
    out.paymentTiming = pay.paymentTiming;
    out.paymentMethod = pay.paymentMethod;
    out.freeCancelCutoff = computeFreeCancelCutoff(out.checkinDt, text);
    return out;
  }

  function parseDormy(text) {
    const out = {};
    // Tolerate dropped kanji '号' ('予約番 :') or spacing variations from PDF extractors
    let mRef = text.match(/予約番[号]?\s*[:：]\s*([A-Z0-9\-]+)/);
    if (!mRef) mRef = text.match(/Reservation\s+(?:No|Number)\s*[:：]\s*([A-Z0-9\-]+)/i);
    out.bookingRef = mRef ? mRef[1].trim() : '';

    const mCi = text.match(/(?:到着日|チェックイン日|Check-?in)\s*[:：]\s*([0-9\-/]+)/i);
    const mCo = text.match(/(?:出.?日|チェックアウト日|Check-?out)\s*[:：]\s*([0-9\-/]+)/i);
    out.checkinDt = mCi ? parseDateYmdUtc(mCi[1]) : null;
    out.checkoutDt = mCo ? parseDateYmdUtc(mCo[1]) : null;

    let mPax = text.match(/合計人数\s*[:：]\s*(?:大人\s*)?(\d+)\s*名/);
    if (!mPax) mPax = text.match(/人数\s*[:：]\s*(\d+)\s*人/);
    out.guests = mPax ? parseInt(mPax[1], 10) : null;

    const mRoom = text.match(/客室\s*[:：]\s*([^\n]+)/);
    out.roomType = mRoom ? mRoom[1].trim() : '';

    const mPlan = text.match(/プラン\s*[:：]\s*([^\n]+)/);
    out.plan = mPlan ? mPlan[1].trim() : '';

    const totPatterns = [
      /お支払い額\s*[:：]\s*([0-9,]+)\s*円/,
      /合計\s*[:：]\s*([0-9,]+)\s*円/,
    ];
    let jpy = null;
    for (let i = 0; i < totPatterns.length; i += 1) {
      const m = text.match(totPatterns[i]);
      if (m) {
        const parsed = parseJpyInt(m[1]);
        if (parsed) {
          jpy = parsed;
          break;
        }
      }
    }
    out.actualJpy = jpy;

    const nightly = [];
    const nRe = /(\d+)泊目\s+(20\d{2}-\d{2}-\d{2})[\s\S]*?部屋\d+\s*[:：]\s*([0-9,]+)\s*円\s*[x×]\s*(\d+)\s*名/g;
    let mn;
    while ((mn = nRe.exec(text)) !== null) {
      nightly.push([mn[2], parseInt(mn[3].replace(/,/g, ''), 10) * parseInt(mn[4], 10)]);
    }
    out.nightly = nightly;

    const mPts = text.match(/進呈予定Dormy'sポイント[^\n]*?([0-9,]+)\s*ポイント/);
    out.pointsNote = mPts ? `Est. Dormy's points: ${mPts[1]} pts` : '';
    out.specialRequests = '';

    const pay = detectPaymentStatus(text);
    out.status = pay.status;
    out.paymentTiming = pay.paymentTiming;
    out.paymentMethod = pay.paymentMethod;
    out.freeCancelCutoff = computeFreeCancelCutoff(out.checkinDt, text);
    return out;
  }

  function parseGeneric(text) {
    const out = { bookingRef: '', guests: null, roomType: '', plan: '', nightly: [], specialRequests: '' };
    const refPatterns = [
      /(?:Reservation|Confirmation|Booking)\s*(?:Number|No\.?|ID|#)\s*[:：]?\s*([A-Z0-9\-]{5,})/i,
      /予約番号\s*[:：]\s*([A-Z0-9\-]{5,})/,
    ];
    for (let i = 0; i < refPatterns.length; i += 1) {
      const m = text.match(refPatterns[i]);
      if (m) {
        out.bookingRef = m[1].trim();
        break;
      }
    }

    const mCi = text.match(/(?:Check-?in|チェックイン|ご宿泊日)\s*(?:date)?\s*[:：]?\s*(20\d{2}[/-]\d{1,2}[/-]\d{1,2})/i);
    const mCo = text.match(/(?:Check-?out|チェックアウト)\s*(?:date)?\s*[:：]?\s*(20\d{2}[/-]\d{1,2}[/-]\d{1,2})/i);
    out.checkinDt = mCi ? parseDateYmdUtc(mCi[1]) : null;
    out.checkoutDt = mCo ? parseDateYmdUtc(mCo[1]) : null;

    const mTot = text.match(/(?:Total|合計|お支払い金額)[^\n]{0,30}?[¥￥]?\s*([0-9,]{4,})\s*(?:JPY|円)?/i);
    out.actualJpy = mTot ? parseJpyInt(mTot[1]) : null;

    const pay = detectPaymentStatus(text);
    out.status = pay.status;
    out.paymentTiming = pay.paymentTiming;
    out.paymentMethod = pay.paymentMethod;
    out.freeCancelCutoff = computeFreeCancelCutoff(out.checkinDt, text);
    return out;
  }

  function buildCleanNotes(parsed, stopId, existingNotes) {
    const parts = [];
    if (parsed.paymentTiming === 'PayNow') {
      parts.push('Prepaid via credit card.');
    } else {
      parts.push('Pay at hotel.');
    }

    if (Array.isArray(parsed.nightly) && parsed.nightly.length > 1) {
      const br = parsed.nightly.map((pair) => '¥' + Number(pair[1]).toLocaleString('en-US')).join(' + ');
      parts.push(`Nightly: ${br}.`);
    }
    if (parsed.combinedTotalJpy) {
      parts.push(`Combined 2-room total ¥${Number(parsed.combinedTotalJpy).toLocaleString('en-US')}.`);
    }
    if (parsed.pointsNote) {
      parts.push(parsed.pointsNote + '.');
    }
    if (parsed.specialRequests) {
      parts.push(`Request: ${parsed.specialRequests}`);
    }

    const lowEx = String(existingNotes || '').toLowerCase();
    const sid = Number(stopId || 0);
    if (sid === 1) {
      parts.push('Tokyo 3% accommodation tax (effective Apr 2027) applies onsite. Transfer Comfort Members to TOKYU HOTELS DISCOVERY after Aug 31, 2027.');
    } else if (sid === 5 && lowEx.indexOf('rental car') >= 0) {
      parts.push('Rental car returned on Oct 22 upon arrival in Hakodate.');
    } else if (sid === 6) {
      parts.push('Excludes onsite Hokkaido + Sapporo accommodation tax.');
    } else if (sid === 7) {
      parts.push('Excludes onsite Tokyo 3% accommodation tax.');
    } else if (sid === 4) {
      parts.push('Excludes onsite Toyako/Hokkaido tax + ¥100/pax/nt bathing tax.');
    } else if (sid === 3) {
      parts.push('Excludes onsite ¥300/pax/nt Noboribetsu bathing tax + Hokkaido accommodation tax.');
    }

    return parts.join(' ').replace(/\u2014/g, '-').trim();
  }

  function parseBookingText(rawText, opts) {
    const o = opts || {};
    const text = normalizeText(rawText);
    const detected = detectStopAndChannel(text);
    const engine = detectEngine(text);
    let bookingKey = o.bookingKey ? String(o.bookingKey).toUpperCase() : detectBookingKeyFromName(o.filename);

    let parsed;
    if (engine === 'optima') parsed = parseOptima(text, bookingKey);
    else if (engine === 'dormy') parsed = parseDormy(text);
    else if (engine === 'tripla') parsed = parseTripla(text);
    else parsed = parseGeneric(text);

    const stopId = detected.stopId || (o.stopId ? Number(o.stopId) : null);
    if (!bookingKey && stopId && parsed.guests) {
      bookingKey = `S${stopId}_${parsed.guests >= 3 ? 'PARENTS' : 'BROTHERS'}`;
    }

    const cleanNotes = buildCleanNotes(parsed, stopId, o.existingNotes || '');
    const parsedOk = Boolean(parsed.bookingRef || parsed.actualJpy || parsed.freeCancelCutoff);

    const summaryParts = [];
    if (parsed.bookingRef) summaryParts.push(`Ref ${parsed.bookingRef}`);
    if (parsed.actualJpy) summaryParts.push(`¥${Number(parsed.actualJpy).toLocaleString('en-US')}`);
    summaryParts.push(parsed.paymentTiming === 'PayNow' ? 'Prepaid' : 'Pay at hotel');
    if (parsed.freeCancelCutoff) summaryParts.push(`Cutoff ${parsed.freeCancelCutoff}`);

    return {
      parsedOk,
      engine,
      bookingKey,
      stopId,
      channel: detected.channel || '',
      bookingRef: parsed.bookingRef || '',
      actualJpy: parsed.actualJpy || null,
      status: parsed.status || 'BookedFreeCancel',
      paymentTiming: parsed.paymentTiming || 'PayAtProperty',
      paymentMethod: parsed.paymentMethod || '',
      checkin: formatUtcDateIso(parsed.checkinDt),
      checkout: formatUtcDateIso(parsed.checkoutDt),
      guests: parsed.guests || null,
      roomType: parsed.roomType || '',
      plan: parsed.plan || '',
      freeCancelCutoff: parsed.freeCancelCutoff || '',
      nightly: parsed.nightly || [],
      combinedTotalJpy: parsed.combinedTotalJpy || null,
      pointsNote: parsed.pointsNote || '',
      specialRequests: parsed.specialRequests || '',
      cleanNotes,
      summary: summaryParts.join(' · '),
    };
  }

  async function parsePdfFile(file, opts) {
    if (!file) return { parsedOk: false, skippedReason: 'no_file' };
    const name = String(file.name || '').toLowerCase();
    const type = String(file.type || '').toLowerCase();
    const isText = name.endsWith('.txt') || name.endsWith('.eml') || type.startsWith('text/') || type === 'message/rfc822';
    const isPdf = name.endsWith('.pdf') || type === 'application/pdf';
    if (!isPdf && !isText) {
      return { parsedOk: false, skippedReason: 'image' };
    }
    const rawText = await extractTextFromFile(file);
    if (!rawText || !rawText.trim()) {
      return { parsedOk: false, skippedReason: 'empty_text' };
    }
    return parseBookingText(rawText, Object.assign({ filename: file.name || '' }, opts || {}));
  }

  return {
    PDFJS_VERSION,
    ensurePdfJs,
    extractTextFromFile,
    reconstructPageLines,
    normalizeText,
    detectBookingKeyFromName,
    detectStopAndChannel,
    detectEngine,
    detectPaymentStatus,
    computeFreeCancelCutoff,
    buildCleanNotes,
    parseBookingText,
    parsePdfFile,
  };
}));
