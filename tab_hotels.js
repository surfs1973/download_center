/**
 * Hokkaido + Tokyo 2027 - Hotels Tab (Rebook Safety, Price Drop Watch, 4-Card Tracker)
 * Exposes window.TabHotels. Zero pills, 14px minimum text, zero em dashes.
 */
(function (root) {
  'use strict';

  function shortOtaLabel(label) {
    const s = String(label || '');
    if (/japanican/i.test(s)) return 'JAPANiCAN';
    if (/ikyu/i.test(s)) return 'Ikyu';
    if (/trip\.?com/i.test(s)) return 'Trip.com';
    return s.split('(')[0].trim().slice(0, 14) || 'OTA';
  }

  function isSafeUrl(url) {
    const C = root.TripDashboardCore;
    if (C && typeof C.isSafeHttpUrl === 'function') return C.isSafeHttpUrl(url);
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function getRoomBookingLinks(probe, is3p, fallbackOfficialUrl, sid) {
    const off = probe && probe.official;
    const officialUrl = (off ? (is3p ? (off.url3p || off.url2p) : (off.url2p || off.url3p)) : '') || fallbackOfficialUrl || '';
    const otas = (Number(sid) === 3 && probe && Array.isArray(probe.otas))
      ? probe.otas
          .map((o) => ({
            label: shortOtaLabel(o.channelLabel),
            url: (is3p ? (o.url3p || o.url2p) : (o.url2p || o.url3p)) || '',
          }))
          .filter((o) => isSafeUrl(o.url))
      : [];
    return { officialUrl: isSafeUrl(officialUrl) ? officialUrl : '', otas };
  }

  function shortRoomName(label) {
    let s = String(label || '').trim();
    if (!s) return 'Standard Room';
    s = s.replace(/^\[(?:non-smoking|smoking)\]\s*/i, '');
    s = s.replace(/\s*\([^)]*(?:washer|dryer|kitchen|bed|cm|extra|fallback|non-smoking|smoking|sq\s*m|people|person)[^)]*\)/gi, '');
    s = s.replace(/\s*\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
    return s || String(label || '').trim();
  }

  function formatProbedSgt(jstStr) {
    const raw = String(jstStr || '').trim();
    const m = raw.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
    if (!m) return raw ? raw : 'Not checked yet';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) - 3600000;
    const d = new Date(utcMs);
    const mon = months[d.getUTCMonth()];
    const day = d.getUTCDate();
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${mon} ${day}, ${hh}:${mm} SGT`;
  }

  function safetyBadgeCls(tone) {
    if (tone === 'pine-solid') return 'bg-pine text-white hover:bg-pine-dark';
    if (tone === 'pine') return 'bg-pine-light text-pine border border-pine-border';
    if (tone === 'maple') return 'bg-[#FAF0ED] text-maple border border-[#E8C7BF]';
    if (tone === 'amber') return 'bg-amberWarm-light text-amberWarm border border-amberWarm-border';
    return 'bg-sand text-inkSoft border border-stoneLine';
  }

  function computeStop7AltWatch(stopRooms, bwJson, probe, fx) {
    const rate7c = bwJson && bwJson.rates && bwJson.rates['7C_twin_ro'];
    if (!rate7c || !rate7c.rooms || !Array.isArray(stopRooms)) return null;
    const pRoom = stopRooms.find((r) => r.is3p);
    const bRoom = stopRooms.find((r) => !r.is3p);
    if (!pRoom || !bRoom) return null;

    const g3 = Math.round(Number(pRoom.effectiveJpy) || 0);
    const g2 = Math.round(Number(bRoom.effectiveJpy) || 0);
    if (g3 <= 0 || g2 <= 0) return null;
    const gTot = g3 + g2;

    const r3 = rate7c.rooms['3p'];
    const r2 = rate7c.rooms['2p'];
    const s3 = (r3 && String(r3.status || '').toLowerCase() === 'live' && Number(r3.defaultJpy) > 0) ? Math.round(Number(r3.defaultJpy)) : 0;
    const s2 = (r2 && String(r2.status || '').toLowerCase() === 'live' && Number(r2.defaultJpy) > 0) ? Math.round(Number(r2.defaultJpy)) : 0;
    if (s3 === 0 && s2 === 0) return null;
    const sTot = (s3 > 0 && s2 > 0) ? (s3 + s2) : 0;

    // Dynamic thresholds anchored to current locked Gracery baseline (auto-rebalances on rebook)
    const qySafe3pMax = Math.round(g3 * 1.015);
    const hybridWatch2pMax = Math.round(g2 * 0.72);

    const diff3pJpy = s3 > 0 ? (s3 - g3) : null;
    const diff2pJpy = s2 > 0 ? (s2 - g2) : null;
    const diffTotJpy = sTot > 0 ? (sTot - gTot) : null;
    const qyDeltaJpy = s3 > 0 ? Math.round((s3 - g3) / 3) : null;
    const qyDeltaSgd = qyDeltaJpy !== null ? Math.round((qyDeltaJpy / (fx || 124.25)) * 100) / 100 : null;

    let tier = 'hold';
    let badgeTone = 'sand';
    let badgeLabel = 'Tracking Live';
    if (sTot > 0 && sTot < gTot && s3 <= qySafe3pMax) {
      tier = 'qy_safe';
      badgeTone = 'pine-solid';
      badgeLabel = 'QY-Safe Switch (-¥' + Math.round(gTot - sTot).toLocaleString('en-US') + ')';
    } else if (sTot > 0 && sTot < gTot && s3 > qySafe3pMax) {
      tier = 'qy_trap';
      badgeTone = 'amber';
      badgeLabel = 'QY Trap (+¥' + Math.round(s3 - g3).toLocaleString('en-US') + ' on 3p)';
    } else if (s2 > 0 && s2 <= hybridWatch2pMax) {
      tier = 'hybrid_watch';
      badgeTone = 'amber';
      badgeLabel = '2p Reset · Check Hybrid';
    } else if (sTot > 0) {
      badgeLabel = (sTot >= gTot ? '+' : '-') + '¥' + Math.round(Math.abs(sTot - gTot)).toLocaleString('en-US') + ' vs. Gracery';
    }

    const altOff = probe && probe.alternate && probe.alternate.official;
    const url3p = altOff && isSafeUrl(altOff.url3p || altOff.url2p) ? (altOff.url3p || altOff.url2p) : '';
    const url2p = altOff && isSafeUrl(altOff.url2p || altOff.url3p) ? (altOff.url2p || altOff.url3p) : '';

    return {
      rateKey: '7C_twin_ro',
      g3, g2, gTot,
      s3, s2, sTot,
      qySafe3pMax, hybridWatch2pMax,
      diff3pJpy, diff2pJpy, diffTotJpy,
      qyDeltaJpy, qyDeltaSgd,
      tier, badgeTone, badgeLabel,
      url3p, url2p,
    };
  }

  function buildCombinedHistorySeries(priceHistory, rateKey) {
    const h = priceHistory && priceHistory.hotels && priceHistory.hotels[rateKey];
    const p3 = (h && h.rooms && h.rooms['3p'] && h.rooms['3p'].__default__ && Array.isArray(h.rooms['3p'].__default__.points))
      ? h.rooms['3p'].__default__.points : [];
    const p2 = (h && h.rooms && h.rooms['2p'] && h.rooms['2p'].__default__ && Array.isArray(h.rooms['2p'].__default__.points))
      ? h.rooms['2p'].__default__.points : [];
    const map2 = {};
    p2.forEach((pt) => { if (pt && pt.d && Number(pt.v) > 0) map2[pt.d] = pt; });
    const joined = [];
    p3.forEach((pt) => {
      if (pt && pt.d && Number(pt.v) > 0 && map2[pt.d]) {
        joined.push({
          d: pt.d,
          v: Math.round(Number(pt.v) + Number(map2[pt.d].v)),
          s: (pt.s === 'live' && map2[pt.d].s === 'live') ? 'live' : 'estimate',
          p: pt.p || map2[pt.d].p || '',
        });
      }
    });
    joined.sort((a, b) => String(a.d).localeCompare(String(b.d)));
    return { label: 'Sotetsu Sanchome (3p + 2p Combined)', points: joined };
  }

  const DEFAULT_STOP6_TWIN_WATCH = {
    enabled: true,
    maxExtraJpy: 6500,
    minBelowClassyJpy: 10000,
    includeScenic: true,
  };

  function parseStop6TwinWatch(settings) {
    let parsed = null;
    try {
      const raw = settings && settings.stop6TwinWatchJSON;
      if (raw) parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (_) {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      return Object.assign({}, DEFAULT_STOP6_TWIN_WATCH);
    }
    const maxExtra = Number(parsed.maxExtraJpy);
    const minBelow = Number(parsed.minBelowClassyJpy);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      maxExtraJpy: Number.isFinite(maxExtra) && maxExtra >= 0 ? Math.round(maxExtra) : DEFAULT_STOP6_TWIN_WATCH.maxExtraJpy,
      minBelowClassyJpy: Number.isFinite(minBelow) && minBelow >= 0 ? Math.round(minBelow) : DEFAULT_STOP6_TWIN_WATCH.minBelowClassyJpy,
      includeScenic: typeof parsed.includeScenic === 'boolean' ? parsed.includeScenic : true,
    };
  }

  function isQualifyingStop6TwinName(name, includeScenic) {
    const low = String(name || '').trim().toLowerCase();
    if (!low) return false;
    if (/(classy|luxe|universal|suite|the gate|double)/.test(low)) return false;
    if (low.includes('essential hollywood twin') || low.includes('essential twin')) return true;
    if (includeScenic && (low.includes('scenic hollywood twin') || low.includes('scenic twin'))) return true;
    return false;
  }

  function computeStop6TwinWatch(stopRooms, bwJson, probe, settings, fx, buckets) {
    if (!Array.isArray(stopRooms)) return null;
    const bRoom = stopRooms.find((r) => !r.is3p);
    if (!bRoom || !bRoom.locked || bRoom.paid || bRoom.actualJpy <= 0) return null;
    if (bRoom.selectedOptionName && isQualifyingStop6TwinName(bRoom.selectedOptionName, true)) return null;

    const cfg = parseStop6TwinWatch(settings);
    const officialUrl = getRoomBookingLinks(probe, false, bRoom.rm.OfficialURL, 6).officialUrl;
    if (!cfg.enabled) {
      return { enabled: false, state: 'paused', cfg, actualJpy: bRoom.actualJpy, officialUrl };
    }

    const roomProbe = bwJson && bwJson.rates && bwJson.rates['6A'] && bwJson.rates['6A'].rooms && bwJson.rates['6A'].rooms['2p'];
    if (!roomProbe || String(roomProbe.status || '').toLowerCase() !== 'live') return null;

    const options = Array.isArray(roomProbe.options) ? roomProbe.options : [];
    let classyJpy = 0;
    let bestOpt = null;

    options.forEach((o) => {
      if (!o || !(Number(o.total_jpy) > 0)) return;
      const nm = String(o.name || '').trim();
      const low = nm.toLowerCase();
      const tot = Math.round(Number(o.total_jpy));
      if (low.includes('classy') && low.includes('twin') && !low.includes('universal')) {
        if (!classyJpy || tot < classyJpy) classyJpy = tot;
      }
      if (isQualifyingStop6TwinName(nm, cfg.includeScenic)) {
        if (!bestOpt || tot < Math.round(Number(bestOpt.total_jpy))) bestOpt = o;
      }
    });

    const lockedCapJpy = bRoom.actualJpy + cfg.maxExtraJpy;
    const classyCapJpy = classyJpy > 0 ? Math.max(0, classyJpy - cfg.minBelowClassyJpy) : null;
    const effectiveMaxJpy = classyCapJpy !== null ? Math.min(lockedCapJpy, classyCapJpy) : lockedCapJpy;

    if (!bestOpt) {
      return {
        enabled: true,
        state: 'sold_out',
        cfg,
        actualJpy: bRoom.actualJpy,
        classyJpy,
        effectiveMaxJpy,
        badgeTone: 'sand',
        badgeLabel: 'Sold out',
        officialUrl,
        bestOpt: null,
        extraJpy: null,
        extraPostedSgd: null,
        belowClassyJpy: null,
        overCardCap: false,
      };
    }

    const liveJpy = Math.round(Number(bestOpt.total_jpy));
    const extraJpy = liveJpy - bRoom.actualJpy;
    const belowClassyJpy = classyJpy > 0 ? (classyJpy - liveJpy) : null;
    const safeFx = fx > 0 ? fx : 124.25;
    const fcyMult = 1 + ((bRoom.card && bRoom.card.fcyPct) || 0) / 100;
    const extraPostedSgd = Math.round(((extraJpy / safeFx) * fcyMult) * 100) / 100;
    const bkt = Array.isArray(buckets) ? buckets.find((b) => b.id === (bRoom.month + ':' + bRoom.cardId)) : null;
    const overCardCap = Boolean(bkt && bkt.card && bkt.card.capSgd > 0 && (bkt.totalSgd + extraPostedSgd) > bkt.card.capSgd);
    const qualifies = liveJpy <= effectiveMaxJpy;

    let state = 'above_cap';
    let badgeTone = 'sand';
    let badgeLabel = 'Over Cap (+¥' + extraJpy.toLocaleString('en-US') + ')';
    if (qualifies && extraJpy <= 3000) {
      state = 'grab';
      badgeTone = 'pine-solid';
      badgeLabel = extraJpy < 0
        ? ('In Stock · -¥' + Math.abs(extraJpy).toLocaleString('en-US'))
        : (extraJpy === 0 ? 'In Stock · Same ¥' : 'In Stock · +¥' + extraJpy.toLocaleString('en-US'));
    } else if (qualifies) {
      state = 'in_stock';
      badgeTone = 'amber';
      badgeLabel = 'In Stock · +¥' + extraJpy.toLocaleString('en-US');
    }

    return {
      enabled: true,
      state,
      qualifies,
      cfg,
      bookingKey: bRoom.bookingKey,
      roomName: String(bestOpt.name || ''),
      actualJpy: bRoom.actualJpy,
      liveJpy,
      extraJpy,
      extraPostedSgd,
      classyJpy,
      belowClassyJpy,
      effectiveMaxJpy,
      overCardCap,
      badgeTone,
      badgeLabel,
      officialUrl,
    };
  }

  function render(container, app) {
    const C = root.TripDashboardCore;
    const K = root.DashboardCards;
    if (!container || !C || !K) return;

    const st = app.state;
    const ui = app.ui;
    const fx = C.toNum(st.settings && st.settings.fxRate, 124.25) || 124.25;
    const plan = K.parsePlan(st.settings);
    const hotels = Array.isArray(st.hotelBookings) ? st.hotelBookings : [];

    const metricsList = hotels.map((rm) => K.getRoomMetrics(rm, st.bookingWindows, st.settings, plan, fx));
    const byStop = {};
    metricsList.forEach((m) => {
      if (!byStop[m.stopId]) byStop[m.stopId] = [];
      byStop[m.stopId].push(m);
    });

    const stopIds = Object.keys(byStop).map(Number).sort((a, b) => a - b);
    const stop7Code = (st.settings && st.settings.stop7ActiveCode) || '7A';
    const probeByStop = {};
    stopIds.forEach((sid) => {
      probeByStop[sid] = st.bookingWindows ? C.getStopProbeData(st.bookingWindows, sid, stop7Code) : null;
    });

    const lockedCount = metricsList.filter((m) => m.locked).length;
    const watchedCount = metricsList.filter((m) => m.locked && !m.paid).length;
    const drops = metricsList.filter((m) => m.dropJpy > 0);
    const safePrepay = metricsList.filter((m) => m.rebookSafety && m.rebookSafety.code === 'safe_prepay');
    const soldOutRooms = metricsList.filter((m) => m.rebookSafety && m.rebookSafety.code === 'sold_out');
    const higherRooms = metricsList.filter((m) => m.rebookSafety && m.rebookSafety.code === 'higher');
    const totalDropJpy = drops.reduce((s, d) => s + d.dropJpy, 0);
    const totalJpy = metricsList.reduce((s, m) => s + m.effectiveJpy, 0);
    const totalPosted = C.round2(metricsList.reduce((s, m) => s + m.postedSgd, 0));
    const totalFxFee = C.round2(metricsList.reduce((s, m) => s + m.fxFeeSgd, 0));
    const buckets = K.computeBuckets(metricsList, plan);
    const stop6Watch = byStop[6] ? computeStop6TwinWatch(byStop[6], st.bookingWindows, probeByStop[6], st.settings, fx, buckets) : null;
    const twinRestock = (stop6Watch && (stop6Watch.state === 'grab' || stop6Watch.state === 'in_stock')) ? stop6Watch : null;
    const hasActionItems = drops.length > 0 || safePrepay.length > 0 || soldOutRooms.length > 0 || higherRooms.length > 0 || Boolean(twinRestock);
    const probedSgt = formatProbedSgt(st.bookingWindows && st.bookingWindows.generated_at_jst);

    // Rebook & Drops action drawer
    const actionDrawerHtml = (hasActionItems && ui.dropsPanelOpen) ? `
      <div class="card-surface border-pine-border overflow-hidden">
        ${drops.length > 0 ? `
          <div class="px-4 py-2.5 bg-pine-light border-b border-pine-border flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold uppercase tracking-wider text-pine-dark">
            <span>Price Drops (${drops.length})</span>
            <span class="tabular-nums">Save ${C.formatJpy(totalDropJpy)} (${C.formatSgd(totalDropJpy / fx)})</span>
          </div>
          <div class="divide-y divide-stoneLine">
            ${drops.map((d) => {
              const dLinks = getRoomBookingLinks(probeByStop[d.stopId], d.is3p, d.rm.OfficialURL, d.stopId);
              return `
                <div class="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
                  <div class="min-w-0">
                    <div class="text-base font-semibold text-ink">S${d.stopId} ${C.escHtml(d.rm.HotelName)} <span class="font-normal text-inkSoft">· ${C.escHtml(d.groupLabel)}</span></div>
                    <div class="text-sm text-inkSoft truncate">${C.escHtml(shortRoomName(d.roomTypeLabel))}${d.planTag ? ` · ${C.escHtml(d.planTag)}` : ''}</div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2 tabular-nums shrink-0">
                    <span class="text-sm text-inkSoft">${C.formatJpy(d.actualJpy)} &rarr; <strong class="text-pine">${C.formatJpy(d.liveJpy)}</strong></span>
                    <span class="px-2 py-0.5 rounded-sm text-sm font-semibold bg-pine text-white">-${C.formatJpy(d.dropJpy)}</span>
                    ${dLinks.officialUrl ? `<a href="${C.escHtml(dLinks.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary px-3 py-1.5 rounded-md text-sm font-semibold">Rebook ↗</a>` : ''}
                    <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer" data-action="jump-drop-room" data-key="${C.escHtml(d.bookingKey)}">Jump</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${twinRestock ? `
          <div class="px-4 py-2.5 ${twinRestock.state === 'grab' ? 'bg-pine-light border-pine-border text-pine-dark' : 'bg-amberWarm-light border-amberWarm-border text-amberWarm'} border-y flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold uppercase tracking-wider">
            <span>Room Upgrade Restock (1)</span>
            <span class="tabular-nums">${twinRestock.extraJpy === 0 ? 'Same as Double' : (twinRestock.extraJpy > 0 ? '+' : '-') + C.formatJpy(Math.abs(twinRestock.extraJpy))}</span>
          </div>
          <div class="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
            <div class="min-w-0">
              <div class="text-base font-semibold text-ink">S6 THE GATE HOTEL Sapporo <span class="font-normal text-inkSoft">· ZY + CY (2p)</span></div>
              <div class="text-sm text-inkSoft truncate">${C.escHtml(shortRoomName(twinRestock.roomName))} · ${C.formatJpy(twinRestock.liveJpy)}${twinRestock.belowClassyJpy !== null ? ` · -${C.formatJpy(twinRestock.belowClassyJpy)} vs. Classy` : ''}</div>
            </div>
            <div class="flex flex-wrap items-center gap-2 tabular-nums shrink-0">
              <span class="px-2 py-0.5 rounded-sm text-sm font-semibold ${safetyBadgeCls(twinRestock.badgeTone)}">${C.escHtml(twinRestock.badgeLabel)}</span>
              ${twinRestock.officialUrl ? `<a href="${C.escHtml(twinRestock.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary px-3 py-1.5 rounded-md text-sm font-semibold">Book 2p ↗</a>` : ''}
              <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer" data-action="jump-drop-room" data-key="S6_BROTHERS">Jump</button>
            </div>
          </div>
        ` : ''}

        ${safePrepay.length > 0 ? `
          <div class="px-4 py-2.5 bg-pine-light border-y border-pine-border flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold uppercase tracking-wider text-pine-dark">
            <span>Safe to Prepay (${safePrepay.length})</span>
            <span>Miles Cards</span>
          </div>
          <div class="divide-y divide-stoneLine">
            ${safePrepay.map((m) => {
              const sLinks = getRoomBookingLinks(probeByStop[m.stopId], m.is3p, m.rm.OfficialURL, m.stopId);
              return `
                <div class="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
                  <div class="min-w-0">
                    <div class="text-base font-semibold text-ink">S${m.stopId} ${C.escHtml(m.rm.HotelName)} <span class="font-normal text-inkSoft">· ${C.escHtml(m.groupLabel)}</span></div>
                    <div class="text-sm text-inkSoft">${C.escHtml(K.getMonthLabel(m.month))} · ${C.escHtml(m.card.name)}${m.planTag ? ` · ${C.escHtml(m.planTag)}` : ''}</div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2 tabular-nums shrink-0">
                    <span class="text-sm font-medium text-ink">${C.formatJpy(m.liveJpy)} <span class="text-inkSoft">(Same)</span></span>
                    ${sLinks.officialUrl ? `<a href="${C.escHtml(sLinks.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold text-pine">Official ↗</a>` : ''}
                    <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer" data-action="jump-drop-room" data-key="${C.escHtml(m.bookingKey)}">Jump</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${(soldOutRooms.length > 0 || higherRooms.length > 0) ? `
          <div class="px-4 py-2.5 bg-amberWarm-light border-y border-amberWarm-border text-[13px] font-semibold uppercase tracking-wider text-amberWarm">
            Hold / Do Not Cancel (${soldOutRooms.length + higherRooms.length})
          </div>
          <div class="divide-y divide-stoneLine">
            ${soldOutRooms.map((m) => `
              <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white text-sm">
                <span class="text-ink"><strong>S${m.stopId} ${C.escHtml(m.rm.HotelName)}</strong> · ${C.escHtml(m.groupLabel)}</span>
                <span class="px-2 py-0.5 rounded-sm font-semibold bg-[#FAF0ED] text-maple border border-[#E8C7BF]">Sold out live</span>
              </div>
            `).join('')}
            ${higherRooms.map((m) => `
              <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white text-sm tabular-nums">
                <span class="text-ink"><strong>S${m.stopId} ${C.escHtml(m.rm.HotelName)}</strong> · ${C.escHtml(m.groupLabel)}</span>
                <span class="px-2 py-0.5 rounded-sm font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">+${C.formatJpy(m.liveDiffJpy)} higher live</span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="px-4 py-2.5 bg-paper border-t border-stoneLine text-sm text-inkSoft">
          Book and confirm the replacement room first, then cancel the old Pay-at-Hotel booking.
        </div>
      </div>
    ` : '';

    // Top 3 KPI Strip
    const rebookHighlight = drops.length > 0 || safePrepay.length > 0 || Boolean(twinRestock);
    const rebookHero = drops.length > 0
      ? '-' + C.formatJpy(totalDropJpy)
      : (twinRestock ? '1 Restock' : (safePrepay.length > 0 ? `${safePrepay.length} Safe` : 'All Set'));
    const rebookSub = drops.length > 0
      ? `${drops.length} ${drops.length === 1 ? 'drop' : 'drops'}${twinRestock ? ' · 1 restock' : ''} · ${safePrepay.length} safe · ${ui.dropsPanelOpen ? 'Hide' : 'View'}`
      : (twinRestock
          ? `S6 Hollywood Twin in stock · ${ui.dropsPanelOpen ? 'Hide' : 'View'}`
          : (safePrepay.length > 0
              ? `${safePrepay.length} safe to prepay${soldOutRooms.length ? ` · ${soldOutRooms.length} sold out` : ''} · ${ui.dropsPanelOpen ? 'Hide' : 'View'}`
              : (watchedCount === 0 ? '0 free-cancel rooms watched' : `${watchedCount} watched · No drops`)));

    const kpiHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="card-surface p-5">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Rooms Booked</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl text-ink tabular-nums">${lockedCount} <span class="text-xl text-inkMuted">/ ${metricsList.length}</span></div>
          <div class="mt-1.5 text-sm text-inkSoft">Next: Toya Feb 1 · Tamanoyu May 1</div>
        </div>
        <button type="button" data-action="toggle-drops-panel" class="text-left card-surface p-5 ${rebookHighlight ? 'bg-pine-light border-pine-border hover:bg-[#E3EFE8]' : ''} cursor-pointer transition-colors">
          <div class="text-[13px] font-semibold uppercase tracking-wider ${rebookHighlight ? 'text-pine' : 'text-inkMuted'}">Rebook &amp; Drops</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl ${rebookHighlight ? 'text-pine' : 'text-ink'} tabular-nums whitespace-nowrap">${rebookHero}</div>
          <div class="mt-1.5 text-sm ${rebookHighlight ? 'text-pine-dark font-medium' : 'text-inkSoft'}">${rebookSub}</div>
        </button>
        <div class="card-surface p-5">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Hotels Total (Est.)</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${C.formatSgd(totalPosted)}</div>
          <div class="mt-1.5 text-sm text-inkSoft tabular-nums">${C.formatJpy(totalJpy)} + ${C.formatSgd(totalFxFee)} FX</div>
        </div>
      </div>
      ${actionDrawerHtml}
    `;

    // 7 Stop Cards
    const pendingCharts = [];

    const stopsHtml = stopIds.map((sid) => {
      const stopRooms = byStop[sid].slice().sort((a, b) => (a.is3p === b.is3p ? 0 : (a.is3p ? -1 : 1)));
      const head = stopRooms[0].rm;
      const meta = K.DEFAULT_STOP_META[sid] || { dates: '', meal: '', windowNote: '' };
      const probe = probeByStop[sid];

      const rowsHtml = stopRooms.map((m) => {
        const statusCls = m.paid
          ? 'bg-pine text-white border border-pine'
          : m.locked
            ? 'bg-pine-light text-pine border border-pine-border'
            : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border';
        const statusText = m.paid ? 'Paid' : m.locked ? 'Booked' : 'Waiting';
        const ppvOnlineWarn = m.cardId === 'uob_ppv' && m.month !== '2027-10';

        const optItems = m.options.slice();
        const currentLabel = m.selectedOptionName || m.roomTypeLabel;
        const hasMatch = optItems.some((o) => String(o.name || '').trim().toLowerCase() === currentLabel.trim().toLowerCase());
        const roomSelectElement = `
          <select class="field-input w-full" data-action="change-room-type" data-key="${C.escHtml(m.bookingKey)}" aria-label="Room type for ${C.escHtml(m.bookingKey)}">
            ${!hasMatch ? `<option value="${C.escHtml(currentLabel)}" selected>${C.escHtml(shortRoomName(currentLabel))}</option>` : ''}
            ${optItems.map((o) => {
              const nm = String(o.name || '');
              const sel = (m.selectedOptionName ? m.selectedOptionName.toLowerCase() === nm.toLowerCase() : nm.toLowerCase() === currentLabel.toLowerCase());
              return `<option value="${C.escHtml(nm)}" ${sel ? 'selected' : ''}>${C.escHtml(shortRoomName(nm))} (${C.formatJpy(o.total_jpy)})</option>`;
            }).join('')}
          </select>
        `;
        // Inline room dropdown only for unbooked rooms; booked rooms move selector inside Edit drawer
        const roomDisplayHtml = (!m.locked && !m.paid && optItems.length > 0)
          ? roomSelectElement
          : `<div class="text-sm text-inkSoft truncate" title="${C.escHtml(currentLabel)}">${C.escHtml(shortRoomName(currentLabel))}</div>`;

        const monthOpts = K.MONTHS.map((mo) =>
          `<option value="${mo.id}" ${mo.id === m.month ? 'selected' : ''}>${mo.label}</option>`
        ).join('');
        const cardOpts = K.CARD_ORDER.map((cid) =>
          `<option value="${cid}" ${cid === m.cardId ? 'selected' : ''}>${K.CARDS[cid].name}${K.CARDS[cid].fcyPct ? ' (+' + K.CARDS[cid].fcyPct + '%)' : ' (0%)'}</option>`
        ).join('');

        const chartOpen = !m.paid && ui.expandedChartKey === m.bookingKey;
        const editOpen = ui.expandedEditKey === m.bookingKey;
        const canvasId = 'chart-' + m.bookingKey;
        let histSeries = null;
        if (chartOpen && st.priceHistory) {
          histSeries = C.getHotelRoomHistory(st.priceHistory, m.rateKey, m.paxKey, m.selectedOptionName || '');
          if (histSeries && histSeries.points && histSeries.points.length >= 2) {
            pendingCharts.push({
              canvasId,
              points: histSeries.points,
              fx,
              lockedValue: m.locked && m.actualJpy > 0 ? m.actualJpy : null,
              labelText: m.groupLabel,
            });
          }
        }

        const pdfStatusText = ui.pdfStatus && ui.pdfStatus[m.bookingKey] ? ui.pdfStatus[m.bookingKey] : '';
        const estPostedPlaceholder = C.round2((m.effectiveJpy / fx) * (1 + m.card.fcyPct / 100)).toFixed(2);

        let liveLabel = 'No probe data';
        let liveCls = 'text-inkMuted';
        const tipParts = [];
        if (m.planTag) tipParts.push(m.planTag);
        if (m.regularJpy > m.liveJpy && m.liveJpy > 0) tipParts.push('Regular: ' + C.formatJpy(m.regularJpy));
        if (m.liveJpy > 0 && m.liveMode === 'live') tipParts.push('Live: ' + C.formatJpy(m.liveJpy));
        const liveTitle = tipParts.join(' | ');

        if (m.paid) {
          liveLabel = 'Price watch off';
          liveCls = 'text-inkMuted';
        } else if (m.liveMode === 'sold_out') {
          liveLabel = 'Sold out live';
          liveCls = 'text-maple font-semibold';
        } else if (m.dropJpy > 0) {
          liveLabel = `-${C.formatJpy(m.dropJpy)} (${C.formatJpy(m.liveJpy)})`;
          liveCls = 'text-pine font-semibold';
        } else if (m.liveMode === 'live' && m.liveDiffJpy === 0) {
          liveLabel = (m.planTag && /member/i.test(m.planTag)) ? 'Same (Member)' : 'Same live';
          liveCls = 'text-inkSoft';
        } else if (m.liveMode === 'live' && m.liveDiffJpy > 0) {
          liveLabel = `+${C.formatJpy(m.liveDiffJpy)} live`;
          liveCls = 'text-amberWarm font-semibold';
        } else if (m.liveMode === 'partial') {
          liveLabel = 'Check live site';
          liveCls = 'text-amberWarm';
        } else if (m.liveJpy > 0) {
          liveLabel = `Est. ${C.formatJpy(m.liveJpy)}`;
          liveCls = 'text-inkMuted';
        }

        const links = getRoomBookingLinks(probe, m.is3p, m.rm.OfficialURL, sid);
        const utilLinks = [];
        if (!m.paid && links.officialUrl) {
          utilLinks.push(`<a href="${C.escHtml(links.officialUrl)}" target="_blank" rel="noopener noreferrer" class="hover:text-pine hover:underline">Official ${m.is3p ? '3p' : '2p'} ↗</a>`);
        }
        if (!m.paid) {
          links.otas.forEach((o) => {
            utilLinks.push(`<a href="${C.escHtml(o.url)}" target="_blank" rel="noopener noreferrer" class="hover:text-pine hover:underline">${C.escHtml(o.label)} ↗</a>`);
          });
        }
        if (m.attachmentUrl && C.isSafeHttpUrl(m.attachmentUrl)) {
          utilLinks.push(`<a href="${C.escHtml(m.attachmentUrl)}" target="_blank" rel="noopener noreferrer" class="hover:text-pine hover:underline">PDF ↗</a>`);
        }

        let safetyBadgeHtml = '';
        if (m.rebookSafety) {
          const rs = m.rebookSafety;
          const bCls = safetyBadgeCls(rs.tone);
          if (rs.code === 'drop' && links.officialUrl) {
            safetyBadgeHtml = `<a href="${C.escHtml(links.officialUrl)}" target="_blank" rel="noopener noreferrer" title="${C.escHtml(rs.hint)}" class="px-2 py-0.5 rounded-sm text-sm font-semibold ${bCls}">${C.escHtml(rs.label)} ↗</a>`;
          } else {
            safetyBadgeHtml = `<span title="${C.escHtml(rs.hint)}" class="px-2 py-0.5 rounded-sm text-sm font-semibold ${bCls}">${C.escHtml(rs.label)}</span>`;
          }
        }

        return `
          <div id="room-row-${C.escHtml(m.bookingKey)}" class="border-t border-stoneLine px-4 py-4 sm:px-5 sm:py-5 space-y-3 transition-shadow">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-center">
              <div class="lg:col-span-4 min-w-0 space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-base font-semibold text-ink">${C.escHtml(m.groupLabel)}</span>
                  <span class="px-2 py-0.5 rounded-sm text-sm font-medium ${statusCls}">${statusText}</span>
                  ${safetyBadgeHtml}
                </div>
                ${roomDisplayHtml}
                ${utilLinks.length > 0 ? `<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-inkSoft">${utilLinks.join('<span class="text-stoneLine" aria-hidden="true">·</span>')}</div>` : ''}
              </div>

              <div class="lg:col-span-2 flex lg:block items-baseline justify-between gap-2">
                <div>
                  <div class="text-[13px] text-inkMuted">${m.paid ? 'Paid' : m.locked ? 'Locked' : 'Est.'}</div>
                  <div class="text-lg font-semibold text-ink tabular-nums">${C.formatJpy(m.effectiveJpy)}</div>
                </div>
                <div class="text-sm tabular-nums ${liveCls}"${liveTitle ? ` title="${C.escHtml(liveTitle)}"` : ''}>${liveLabel}</div>
              </div>

              <div class="lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                <select class="field-input w-full" data-action="change-room-month" data-key="${C.escHtml(m.bookingKey)}" aria-label="Charge month">
                  ${monthOpts}
                </select>
                <select class="field-input w-full ${ppvOnlineWarn ? 'border-amberWarm bg-amberWarm-light' : ''}" data-action="change-room-card" data-key="${C.escHtml(m.bookingKey)}" aria-label="Assigned card">
                  ${cardOpts}
                </select>
                ${ppvOnlineWarn ? `<div class="sm:col-span-2 lg:col-span-1 text-sm text-amberWarm">PPV online = 0.4 mpd. Use Oct tap or switch card.</div>` : ''}
              </div>

              <div class="lg:col-span-3 flex items-center justify-between lg:justify-end gap-3">
                <div class="lg:text-right">
                  <div class="text-[13px] text-inkMuted">${m.isManualSgd ? 'Billed S$' : 'Est. Posted'}</div>
                  <div class="text-lg font-semibold text-ink tabular-nums">${C.formatSgd(m.postedSgd)}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${!m.paid ? `<button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer ${chartOpen ? 'bg-pine-light border-pine text-pine' : ''}" data-action="toggle-hotel-chart" data-key="${C.escHtml(m.bookingKey)}">Chart</button>` : ''}
                  <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer ${editOpen ? 'bg-sand border-ink' : ''}" data-action="toggle-hotel-edit" data-key="${C.escHtml(m.bookingKey)}">Edit</button>
                </div>
              </div>
            </div>

            ${chartOpen ? `
              <div class="soft-surface p-4 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span class="font-semibold text-ink">Price Trend · ${C.escHtml(shortRoomName(histSeries && histSeries.label ? histSeries.label : m.roomTypeLabel))}</span>
                  ${histSeries && histSeries.points && histSeries.points.length
                    ? `<span class="text-inkSoft tabular-nums">Low: ${C.formatJpy(Math.min(...histSeries.points.map((p) => p.v)))} · High: ${C.formatJpy(Math.max(...histSeries.points.map((p) => p.v)))}</span>`
                    : ''}
                </div>
                ${histSeries && histSeries.points && histSeries.points.length >= 2
                  ? `<div class="h-44 w-full"><canvas id="${canvasId}"></canvas></div>`
                  : `<div class="py-6 text-center text-sm text-inkMuted">Not enough history points yet.</div>`}
              </div>
            ` : ''}

            ${editOpen ? `
              <div class="soft-surface p-4 space-y-3" data-edit-drawer="${C.escHtml(m.bookingKey)}">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[13px] font-semibold uppercase tracking-wider text-inkSoft">Edit Room (Auto-Saves)</span>
                  <div class="flex flex-wrap items-center gap-2">
                    ${m.attachmentUrl ? `<a href="${C.escHtml(m.attachmentUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold text-pine">Open PDF ↗</a>` : ''}
                    <label class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer inline-flex items-center gap-1.5">
                      <span>Upload PDF</span>
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml,.txt" data-action="upload-hotel-pdf" data-key="${C.escHtml(m.bookingKey)}" class="hidden" />
                    </label>
                  </div>
                </div>
                ${pdfStatusText ? `<div class="text-sm font-medium text-pine bg-pine-light border border-pine-border rounded-md px-3 py-2">${C.escHtml(pdfStatusText)}</div>` : ''}
                ${(!m.paid && m.locked && optItems.length > 0) ? `
                  <label class="block space-y-1">
                    <span class="text-sm text-inkSoft">Room Type</span>
                    ${roomSelectElement}
                  </label>
                ` : ''}
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label class="block space-y-1">
                    <span class="text-sm text-inkSoft">Status</span>
                    <select class="field-input w-full" data-action="edit-hotel-status" data-key="${C.escHtml(m.bookingKey)}">
                      <option value="Waiting" ${m.status === 'Waiting' ? 'selected' : ''}>Waiting</option>
                      <option value="BookedFreeCancel" ${m.status === 'BookedFreeCancel' ? 'selected' : ''}>Booked (Free Cancel)</option>
                      <option value="PaidLocked" ${m.status === 'PaidLocked' ? 'selected' : ''}>Paid (Prepaid)</option>
                    </select>
                  </label>
                  <label class="block space-y-1">
                    <span class="text-sm text-inkSoft">Booking Ref</span>
                    <input type="text" class="field-input w-full tabular-nums" value="${C.escHtml(m.ref)}" placeholder="e.g. ABC123456" data-action="edit-hotel-ref" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                  <label class="block space-y-1">
                    <span class="text-sm text-inkSoft">Locked JPY</span>
                    <input type="number" min="0" step="1" class="field-input w-full tabular-nums" value="${m.actualJpy > 0 ? m.actualJpy : ''}" placeholder="${m.effectiveJpy}" data-action="edit-hotel-jpy" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                  <label class="block space-y-1">
                    <span class="text-sm text-inkSoft">Posted S$</span>
                    <input type="number" min="0" step="0.01" class="field-input w-full tabular-nums" value="${m.isManualSgd ? m.manualSgd.toFixed(2) : ''}" placeholder="${estPostedPlaceholder}" data-action="edit-hotel-sgd" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-inkMuted">
                  <span>Free cancel cutoff: <strong class="text-inkSoft">${C.escHtml(m.cutoff || 'TBD')}</strong></span>
                  <span>Auto-saves to Google Sheet.</span>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      const allLocked = stopRooms.every((r) => r.locked);
      const statusLabel = allLocked ? 'Locked' : meta.windowNote;

      let altWatchHtml = '';
      if (sid === 6 && stop6Watch) {
        if (stop6Watch.state === 'paused') {
          altWatchHtml = `
            <div class="border-t border-stoneLine bg-paper/70 px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <span class="text-sm text-inkMuted">Twin Watch: Paused</span>
              <button type="button" class="btn-ghost px-2.5 py-1 rounded-md text-sm font-semibold cursor-pointer" data-action="toggle-s6-watch">Resume</button>
            </div>
          `;
        } else {
          const wTitle = stop6Watch.roomName ? shortRoomName(stop6Watch.roomName) : 'Hollywood Twin';
          const canBook = (stop6Watch.state === 'grab' || stop6Watch.state === 'in_stock') && Boolean(stop6Watch.officialUrl);
          let wDetail = '';
          if (stop6Watch.state === 'sold_out') {
            wDetail = `Essential / Scenic Twin · Target &lt;= ${C.formatJpy(stop6Watch.effectiveMaxJpy)}${stop6Watch.classyJpy > 0 ? ` · Classy ${C.formatJpy(stop6Watch.classyJpy)}` : ''}`;
          } else {
            const deltaStr = stop6Watch.extraJpy === 0
              ? 'Same as Double'
              : `${stop6Watch.extraJpy > 0 ? '+' : '-'}${C.formatJpy(Math.abs(stop6Watch.extraJpy))} / ${stop6Watch.extraPostedSgd >= 0 ? '+' : '-'}${C.formatSgd(Math.abs(stop6Watch.extraPostedSgd))}`;
            const classyStr = stop6Watch.belowClassyJpy !== null
              ? ` · ${stop6Watch.belowClassyJpy >= 0 ? '-' : '+'}${C.formatJpy(Math.abs(stop6Watch.belowClassyJpy))} vs. Classy`
              : '';
            const capWarn = stop6Watch.overCardCap ? ' · <span class="text-amberWarm font-semibold">Over VS cap</span>' : '';
            wDetail = `${C.formatJpy(stop6Watch.liveJpy)} (${deltaStr})${classyStr}${capWarn}`;
          }
          altWatchHtml = `
            <div class="border-t border-stoneLine bg-paper/70 px-4 py-3 sm:px-5 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <span class="text-sm font-semibold text-inkSoft">Twin Watch: ${C.escHtml(wTitle)}</span>
                  <span class="px-2 py-0.5 rounded-sm text-sm font-semibold ${safetyBadgeCls(stop6Watch.badgeTone)}">${C.escHtml(stop6Watch.badgeLabel)}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-sm shrink-0">
                  ${canBook ? `<a href="${C.escHtml(stop6Watch.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary px-2.5 py-1 rounded-md text-sm font-semibold">Book 2p ↗</a>` : ''}
                  <label class="inline-flex items-center gap-1.5 text-inkSoft">
                    <span>Max +¥</span>
                    <input type="number" step="500" min="0" value="${stop6Watch.cfg.maxExtraJpy}" data-action="edit-s6-watch-cap" aria-label="Max extra yen for Stop 6 Hollywood Twin" class="w-20 px-2 py-1 rounded-md border border-stoneLine bg-white text-right text-sm text-ink tabular-nums outline-none focus:border-pine" />
                  </label>
                  <button type="button" class="btn-ghost px-2.5 py-1 rounded-md text-sm font-semibold cursor-pointer" data-action="toggle-s6-watch">Pause</button>
                </div>
              </div>
              <div class="text-sm text-inkSoft tabular-nums">${wDetail}</div>
            </div>
          `;
        }
      }
      if (sid === 7 && stop7Code === '7A') {
        const aw = computeStop7AltWatch(stopRooms, st.bookingWindows, probe, fx);
        if (aw) {
          const awChartOpen = ui.expandedChartKey === 'ALT_7C';
          const awCanvasId = 'chart-ALT_7C';
          let awHist = null;
          if (awChartOpen && st.priceHistory) {
            awHist = buildCombinedHistorySeries(st.priceHistory, aw.rateKey);
            if (awHist.points.length >= 2) {
              pendingCharts.push({
                canvasId: awCanvasId,
                points: awHist.points,
                fx,
                lockedValue: aw.gTot,
                labelText: 'Sotetsu 3p+2p',
              });
            }
          }
          const qyStr = aw.qyDeltaSgd !== null
            ? (aw.qyDeltaSgd <= 0
              ? `QY -${C.formatSgd(Math.abs(aw.qyDeltaSgd))}`
              : `QY +${C.formatSgd(aw.qyDeltaSgd)}`)
            : '';
          const qyCls = (aw.qyDeltaSgd !== null && aw.qyDeltaSgd <= 0) ? 'text-pine font-semibold' : (aw.qyDeltaSgd !== null && aw.tier === 'qy_trap' ? 'text-amberWarm font-semibold' : 'text-inkSoft');
          const d2Str = aw.diff2pJpy !== null
            ? `(${aw.diff2pJpy <= 0 ? '-' : '+'}${C.formatJpy(Math.abs(aw.diff2pJpy))})`
            : '';
          const dTotStr = aw.diffTotJpy !== null
            ? `(${aw.diffTotJpy <= 0 ? '-' : '+'}${C.formatJpy(Math.abs(aw.diffTotJpy))} vs. Gracery)`
            : '';
          const awMetrics = [];
          if (aw.s3 > 0) awMetrics.push(`3p ${C.formatJpy(aw.s3)} <span class="${qyCls}">(${C.escHtml(qyStr)})</span>`);
          if (aw.s2 > 0) awMetrics.push(`2p ${C.formatJpy(aw.s2)} ${C.escHtml(d2Str)}`);
          if (aw.sTot > 0) awMetrics.push(`Total <strong class="text-ink">${C.formatJpy(aw.sTot)}</strong> ${C.escHtml(dTotStr)}`);

          const awLinks = [];
          if (aw.url3p) awLinks.push(`<a href="${C.escHtml(aw.url3p)}" target="_blank" rel="noopener noreferrer" class="hover:text-pine hover:underline">Official 3p ↗</a>`);
          if (aw.url2p) awLinks.push(`<a href="${C.escHtml(aw.url2p)}" target="_blank" rel="noopener noreferrer" class="hover:text-pine hover:underline">Official 2p ↗</a>`);

          altWatchHtml = `
            <div class="border-t border-stoneLine bg-paper/70 px-4 py-3 sm:px-5 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <span class="text-sm font-semibold text-inkSoft">Alt Watch: Sotetsu Sanchome</span>
                  <span class="px-2 py-0.5 rounded-sm text-sm font-semibold ${safetyBadgeCls(aw.badgeTone)}">${C.escHtml(aw.badgeLabel)}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2.5 text-sm text-inkSoft shrink-0">
                  ${awLinks.join('<span class="text-stoneLine" aria-hidden="true">·</span>')}
                  <button type="button" class="btn-ghost px-2.5 py-1 rounded-md text-sm font-semibold cursor-pointer ${awChartOpen ? 'bg-pine-light border-pine text-pine' : ''}" data-action="toggle-hotel-chart" data-key="ALT_7C">Chart</button>
                </div>
              </div>
              <div class="text-sm text-inkSoft tabular-nums">${awMetrics.join(' · ')}</div>
              ${awChartOpen ? `
                <div class="soft-surface p-3.5 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span class="font-semibold text-ink">Price Trend · Sotetsu Sanchome (3p + 2p vs. Gracery)</span>
                    ${awHist && awHist.points.length
                      ? `<span class="text-inkSoft tabular-nums">Low: ${C.formatJpy(Math.min(...awHist.points.map((p) => p.v)))} · High: ${C.formatJpy(Math.max(...awHist.points.map((p) => p.v)))}</span>`
                      : ''}
                  </div>
                  ${awHist && awHist.points.length >= 2
                    ? `<div class="h-44 w-full"><canvas id="${awCanvasId}"></canvas></div>`
                    : `<div class="py-5 text-center text-sm text-inkMuted">Not enough history points yet.</div>`}
                </div>
              ` : ''}
            </div>
          `;
        }
      }

      return `
        <div class="card-surface overflow-hidden">
          <div class="px-4 sm:px-5 py-3.5 bg-paper flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span class="text-[13px] font-bold uppercase tracking-wider text-maple">Stop ${sid}</span>
              <h2 class="font-serif text-xl font-medium text-ink">${C.escHtml(head.HotelName)}</h2>
              <span class="text-sm text-inkSoft">${C.escHtml(meta.dates)} · ${C.escHtml(meta.meal)}</span>
            </div>
            <div class="text-sm text-inkSoft font-medium">${C.escHtml(statusLabel)}</div>
          </div>
          ${rowsHtml}
          ${altWatchHtml}
        </div>
      `;
    }).join('');

    // Card Limits & FX Summary Grid
    const bucketsHtml = buckets.map((b) => {
      const cap = b.card.capSgd;
      const pct = cap > 0 ? Math.min(100, Math.round((b.totalSgd / cap) * 100)) : 0;
      const barColor = b.status === 'over' ? '#9E4A35' : b.status === 'warn' ? '#9A6324' : '#2E5A47';
      const badgeCls = b.status === 'over'
        ? 'bg-[#FAF0ED] text-maple border border-[#E8C7BF]'
        : b.status === 'warn'
          ? 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'
          : 'bg-pine-light text-pine border border-pine-border';

      return `
        <div class="card-surface p-4 space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">${C.escHtml(K.getMonthLabel(b.month))}</div>
              <div class="text-base font-semibold text-ink">${C.escHtml(b.card.fullName)}</div>
            </div>
            <span class="px-2 py-0.5 rounded-sm text-sm font-semibold shrink-0 ${badgeCls}">${C.escHtml(b.statusLabel)}</span>
          </div>

          ${cap > 0 ? `
            <div class="space-y-1">
              <div class="flex justify-between text-sm tabular-nums">
                <span class="text-inkSoft">Used: <strong class="text-ink">${C.formatSgd(b.totalSgd)}</strong></span>
                <span class="text-inkMuted">Cap: ${C.formatSgd(cap)}</span>
              </div>
              <div class="h-2 rounded-sm bg-sand overflow-hidden">
                <div class="h-full rounded-sm transition-all" style="width:${pct}%; background:${barColor};"></div>
              </div>
            </div>
          ` : `
            <div class="text-sm text-inkSoft tabular-nums">Assigned: <strong class="text-ink">${C.formatSgd(b.totalSgd)}</strong> · Uncapped</div>
          `}

          ${b.warnText ? `<div class="text-sm text-amberWarm bg-amberWarm-light border border-amberWarm-border rounded-md px-3 py-1.5">${C.escHtml(b.warnText)}</div>` : ''}

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stoneLine text-sm">
            <label class="inline-flex items-center gap-1.5 text-inkSoft">
              <span>Pre-used S$</span>
              <input type="number" step="10" min="0" value="${b.preUsedSgd || ''}" placeholder="0" data-action="edit-preused" data-bucket="${C.escHtml(b.id)}" class="w-20 px-2 py-1 rounded-md border border-stoneLine bg-white text-right text-sm text-ink tabular-nums outline-none focus:border-pine" />
            </label>
            <div class="text-right tabular-nums text-inkSoft">
              FX ${C.formatSgd(b.fxFeeSgd)} · <strong class="text-ink">${b.miles.toLocaleString()} mi</strong>
            </div>
          </div>
          <div class="text-sm text-inkMuted">
            ${b.items.length ? b.items.map((m) => `S${m.stopId} ${m.is3p ? '3p' : '2p'}`).join(', ') : (b.preNote || 'No rooms assigned')}
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      ${kpiHtml}
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm text-inkSoft">
        <span class="font-medium text-ink">7 Stops · 16 Nights</span>
        <span class="tabular-nums">Rates checked: ${C.escHtml(probedSgt)}</span>
      </div>
      <div class="space-y-4">${stopsHtml}</div>
      <div class="pt-4 space-y-4">
        <div>
          <h2 class="font-serif text-2xl font-medium text-ink">Card Limits &amp; FX Summary</h2>
          <p class="text-sm text-inkSoft">UOB Visa Sig &amp; Lady's: 1X per-tx S$5 + 9X summed S$5. PPV: per-tx S$5 tap only. Trust: 1.3 mpd, 0% FX.</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">${bucketsHtml}</div>
      </div>
    `;

    pendingCharts.forEach((cfg) => {
      K.mountLineChart(cfg.canvasId, cfg.points, cfg.fx, cfg.lockedValue, cfg.labelText);
    });
  }

  root.TabHotels = {
    render,
    getRoomBookingLinks,
    shortRoomName,
    formatProbedSgt,
    computeStop7AltWatch,
    buildCombinedHistorySeries,
    parseStop6TwinWatch,
    isQualifyingStop6TwinName,
    computeStop6TwinWatch,
  };
})(typeof window !== 'undefined' ? window : globalThis);
