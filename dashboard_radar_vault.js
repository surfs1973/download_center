/**
 * Hokkaido + Tokyo 2027 — Module 1 UI Renderer
 * Unified Hotels, Live Booking Windows & Confirmation Vault
 * (7 Stops × Dual-Room + Embedded Selenium Probe Intelligence + Explicit Official & OTA Channels + Drive Uploads + Stop 7 Swapper)
 */
(function (global) {
  'use strict';

  const PIPELINE_STAGES = [
    { id: 'Waiting', label: 'Waiting for Window', cls: 'bg-sand text-inkSoft border-stoneLine' },
    { id: 'WindowOpen', label: 'Window Open', cls: 'bg-amberWarm-light text-amberWarm border-amberWarm-border' },
    { id: 'BookedFreeCancel', label: 'Booked (Free Cancel)', cls: 'bg-pine-light text-pine border-pine-border' },
    { id: 'Rechecked', label: 'Re-checked', cls: 'bg-plum-light text-plum border-plum-border' },
    { id: 'PaidLocked', label: 'Paid / Locked', cls: 'bg-pine text-white border-pine' },
  ];

  function stageMeta(status) {
    return PIPELINE_STAGES.find((s) => s.id === status) || PIPELINE_STAGES[0];
  }

  function isRoomBooked(status) {
    return ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(String(status || ''));
  }

  function urlHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (_) {
      return '';
    }
  }

  function probeStateBadge(state, allBooked) {
    if (allBooked) {
      return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pine text-white">✓ Both Rooms Booked</span>';
    }
    if (state === 'VERIFIED_OPEN') {
      return '<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amberWarm text-white"><span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>Official Open (Oct 2027 Verified)</span>';
    }
    if (state === 'CLOSED') {
      return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-maple/12 text-maple border border-maple/25">Official Closed · Window Upcoming</span>';
    }
    return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-sand text-inkSoft border border-stoneLine">Official: Check Directly</span>';
  }

  function otaStatusShort(ota) {
    if (!ota) return { text: 'Check', cls: 'bg-sand text-inkSoft' };
    if (ota.probeState === 'VERIFIED_OPEN') {
      if (ota.partialSoldOut) {
        return { text: 'Partial Open', cls: 'bg-amberWarm-light text-amberWarm border border-amberWarm-border' };
      }
      return { text: 'Open', cls: 'bg-pine-light text-pine border border-pine-border' };
    }
    if (ota.probeState === 'CLOSED') {
      return { text: ota.lastBookableDate ? `Closed (${ota.lastBookableDate})` : 'Closed', cls: 'bg-sand text-inkMuted border border-stoneLine' };
    }
    return { text: 'Check Directly', cls: 'bg-sand text-inkSoft border border-stoneLine' };
  }

  function renderUpcomingStrip(app, windows) {
    const C = global.TripDashboardCore;
    const collapsed = Boolean(app.ui && app.ui.hideWindowsStrip);
    const openCount = windows.filter((w) => w.probeState === 'VERIFIED_OPEN').length;
    const upcomingCount = windows.filter((w) => w.probeState === 'CLOSED' || w.probeState === 'CHECK_MANUALLY').length;
    const bookedCount = windows.filter((w) => w.probeState === 'BOOKED').length;

    return `
      <section class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-[0_1px_6px_rgba(30,33,31,0.03)]">
        <div class="px-4 py-3 bg-sand/50 border-b ${collapsed ? 'border-transparent' : 'border-stoneLine'} flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] uppercase tracking-[0.12em] font-semibold text-maple">Upcoming Booking Windows</span>
            <span class="text-xs text-inkSoft tabular-nums">
              <strong class="text-amberWarm">${openCount} open</strong> · ${upcomingCount} upcoming · <strong class="text-pine">${bookedCount} booked</strong>
            </span>
          </div>
          <button type="button" data-action="toggle-windows-strip" class="text-xs font-semibold text-inkSoft hover:text-ink cursor-pointer">
            ${collapsed ? 'Show Timeline ▾' : 'Hide ▲'}
          </button>
        </div>
        ${collapsed ? '' : `
          <div class="p-3.5 flex flex-wrap gap-2">
            ${windows.map((w) => {
              let pillCls = 'bg-paper border-stoneLine text-ink hover:border-ink/40';
              let subCls = 'text-inkMuted';
              let subText = w.openSGT;
              if (w.probeState === 'BOOKED') {
                pillCls = 'bg-pine-light/60 border-pine-border text-pine hover:bg-pine-light';
                subCls = 'text-pine font-semibold';
                subText = '✓ Booked';
              } else if (w.probeState === 'VERIFIED_OPEN') {
                pillCls = 'bg-amberWarm-light/80 border-amberWarm-border text-ink hover:border-amberWarm';
                subCls = 'text-amberWarm font-semibold';
                subText = '● Open Now';
              } else if (w.probeState === 'CLOSED' && w.daysLeft !== null && w.daysLeft !== undefined) {
                subText = w.daysLeft <= 30 ? `In ${w.daysLeft}d · ${w.openSGT.slice(0, 10)}` : w.openSGT.slice(0, 10);
                if (w.daysLeft <= 30) subCls = 'text-maple font-semibold';
              }
              return `
                <button type="button" data-action="jump-window" data-tab="${C.escHtml(w.jumpTab)}" data-target="${C.escHtml(w.jumpTarget)}"
                  class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-left text-xs transition-colors cursor-pointer ${pillCls}">
                  <span class="font-semibold">${C.escHtml(w.shortLabel)}</span>
                  <span class="text-[11px] tabular-nums ${subCls}">${C.escHtml(subText)}</span>
                </button>
              `;
            }).join('')}
          </div>
        `}
      </section>
    `;
  }

  function renderBookingActionTimeline(app, bookings, fx) {
    const C = global.TripDashboardCore;
    const collapsed = Boolean(app.ui && app.ui.hideBookingTimeline);
    const FCY_MULT = 1.0325;

    const findRoom = (sid, is3p) => (bookings || []).find((r) => {
      if (Number(r.StopID) !== sid) return false;
      const isP = String(r.RoomGroup || '').toLowerCase().includes('parent');
      return is3p ? isP : !isP;
    }) || null;

    const roomJpy = (rm, fallback) => {
      if (!rm) return fallback;
      const a = Number(rm.ActualJPY || 0);
      const p = Number(rm.PlannedJPY || 0);
      return a > 0 ? a : (p > 0 ? p : fallback);
    };

    const SLOTS = [
      {
        month: 'Dec 2026',
        badge: 'BOOK & PREPAY',
        badgeCls: 'bg-maple text-white',
        card: 'vs',
        cardLabel: 'UOB Visa Sig (Stmt 1 · S$1K-S$1.2K)',
        items: [{ sid: 7, is3p: true, label: 'Stop 7 · 7A Ginza 3p (Std Triple)', fallbackJpy: 138540 }],
        note: '100% <90d sold out; Nov opens higher. Single-tx S$1K-S$1.2K bullseye.',
      },
      {
        month: 'Dec 2026',
        badge: 'BOOK & PREPAY',
        badgeCls: 'bg-maple text-white',
        card: 'ladys',
        cardLabel: "UOB Lady's (Dec Cal · <=S$1K)",
        items: [{ sid: 6, is3p: true, label: 'Stop 6 · 6A Sapporo 3p (Scenic Triple)', fallbackJpy: 98103 }],
        note: '100% <180d sold out. Counts for Dec-Feb Lady\'s overseas draw.',
      },
      {
        month: 'Jan 2027',
        badge: 'PREPAY (HOLD FLEX NOW)',
        badgeCls: 'bg-amberWarm text-white',
        card: 'ladys',
        cardLabel: "UOB Lady's (Jan Cal · <=S$1K)",
        items: [{ sid: 7, is3p: false, label: 'Stop 7 · 7A Ginza 2p (Std Twin)', fallbackJpy: 117540 }],
        note: '100% <90d sold out. Fills Jan Lady\'s S$1K cap cleanly.',
      },
      {
        month: 'Jan 2027',
        badge: 'PREPAY (HOLD FLEX NOW)',
        badgeCls: 'bg-amberWarm text-white',
        card: 'vs',
        cardLabel: 'UOB Visa Sig (Stmt 2 · S$1K-S$1.2K)',
        items: [
          { sid: 6, is3p: false, label: 'Stop 6 · 6A Sapporo 2p (Ess. Double)', fallbackJpy: 83168 },
          { sid: 1, is3p: false, label: 'Stop 1 · 1A Haneda 2p (Std Twin)', fallbackJpy: 25542 },
          { sid: 1, is3p: true, label: 'Stop 1 · 1A Haneda 3p (Triple)', fallbackJpy: 27216 },
        ],
        note: 'Pairs 6A 2p (+6.1%/mo climb) + 1A (27th-pct floor before <120d +45-74% cliff).',
      },
      {
        month: 'Feb 2027',
        badge: 'PREPAY (HOLD FLEX NOW)',
        badgeCls: 'bg-plum text-white',
        card: 'ladys',
        cardLabel: "UOB Lady's (Feb Cal · <=S$1K)",
        items: [{ sid: 5, is3p: true, label: 'Stop 5 · 5A Hakodate 3p (Corner Twin)', fallbackJpy: 94041 }],
        note: 'Drifting up since Dec 1; final month of Lady\'s overseas draw.',
      },
      {
        month: 'Feb 2027',
        badge: 'PREPAY OR PAY LATER',
        badgeCls: 'bg-pine text-white',
        card: 'vs',
        cardLabel: 'UOB Visa Sig (Stmt 3 · S$1K-S$1.2K)',
        items: [
          { sid: 5, is3p: false, label: 'Stop 5 · 5A Hakodate 2p (Std Twin)', fallbackJpy: 55310 },
          { sid: 2, is3p: false, label: 'Stop 2 · 2A_BF Furano 2p (Hollywood Twin)', fallbackJpy: 80820 },
        ],
        note: 'Pairs 5A 2p + 2A_BF 2p inside S$1K-S$1.2K. Recheck Dormy dips before prepaying.',
      },
      {
        month: 'Mar 2027',
        badge: 'PREPAY LAST / PAY LATER',
        badgeCls: 'bg-pine text-white',
        card: 'vs',
        cardLabel: 'UOB Visa Sig (Stmt 4 · S$1K-S$1.2K)',
        items: [{ sid: 2, is3p: true, label: 'Stop 2 · 2A_BF Furano 3p (Deluxe Twin)', fallbackJpy: 137970 }],
        note: 'Safest to keep Free-Cancel Pay Later until Mar, then prepay or hold for check-in.',
      },
    ];

    const evalSlotMiles = (card, billed) => {
      const blocks = Math.floor(billed / 5) * 5;
      if (card === 'ladys') {
        const c = Math.min(blocks, 1000), ov = Math.max(0, blocks - 1000);
        return { miles: Math.round(c * 4 + ov * 0.4), ok: billed <= 1000 };
      }
      if (billed < 1000) return { miles: Math.round(blocks * 0.4), ok: false };
      const c = Math.min(blocks, 1200), ov = Math.max(0, blocks - 1200);
      return { miles: Math.round(c * 4 + ov * 0.4), ok: billed <= 1200 };
    };

    let openBooked = 0;
    let openPaid = 0;
    let totalMiles = 0;
    const unbookedPayLaterCount = [];

    const slotCardsHtml = SLOTS.map((sl) => {
      let slotJpy = 0;
      const rowsHtml = sl.items.map((it) => {
        const rm = findRoom(it.sid, it.is3p);
        const st = rm ? String(rm.Status || '') : '';
        const isBooked = isRoomBooked(st);
        const isPaid = st === 'PaidLocked';
        if (isBooked) openBooked++;
        if (isPaid) openPaid++;
        if (!isBooked && sl.month !== 'Dec 2026') unbookedPayLaterCount.push(it.label);

        const jpy = roomJpy(rm, it.fallbackJpy);
        slotJpy += jpy;
        const billed = (jpy / fx) * FCY_MULT;
        const rowLabel = (it.sid === 6 && !it.is3p)
          ? `Stop 6 · 6A Sapporo 2p (${jpy < 92000 ? 'Ess. Double' : 'Classy Twin'})`
          : it.label;

        const statusChip = isPaid
          ? '<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-pine text-white shrink-0">✓ Paid</span>'
          : (isBooked
            ? '<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-pine-light text-pine border border-pine-border shrink-0">✓ Flex</span>'
            : '<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-sand text-inkMuted border border-stoneLine shrink-0">To Book</span>');

        return `
          <button type="button" data-action="jump-window" data-tab="hotels" data-target="hotel-stop-${it.sid}"
            class="w-full py-1.5 px-2 rounded-lg hover:bg-sand/60 transition-colors flex items-center justify-between gap-2 text-left cursor-pointer">
            <div class="flex items-center gap-1.5 min-w-0">
              ${statusChip}
              <span class="text-[11.5px] font-medium ${isPaid ? 'line-through text-inkMuted' : 'text-ink'} truncate">${C.escHtml(rowLabel)}</span>
            </div>
            <span class="text-[11px] tabular-nums text-inkSoft shrink-0">${C.formatJpy(jpy)} · <strong class="text-ink">S$${Math.round(billed).toLocaleString('en-US')}</strong></span>
          </button>
        `;
      }).join('');

      const slotBilled = (slotJpy / fx) * FCY_MULT;
      const cap = sl.card === 'ladys' ? 1000 : 1200;
      const ev = evalSlotMiles(sl.card, slotBilled);
      totalMiles += ev.miles;
      const pct = Math.min(100, Math.round((slotBilled / cap) * 100));
      const allPaidInSlot = sl.items.every((it) => {
        const rm = findRoom(it.sid, it.is3p);
        return rm && String(rm.Status || '') === 'PaidLocked';
      });
      const tintCls = allPaidInSlot
        ? 'border-pine-border bg-pine-light/30'
        : (sl.card === 'ladys' ? 'border-plum-border bg-plum-light/20' : 'border-amberWarm-border bg-amberWarm-light/20');

      return `
        <div class="rounded-xl border p-3 space-y-2 ${tintCls}">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-full text-[9.5px] font-bold ${sl.badgeCls}">${C.escHtml(sl.badge)}</span>
              <span class="text-xs font-bold text-ink">${C.escHtml(sl.month)}</span>
            </div>
            <span class="text-[11px] font-bold ${ev.ok ? 'text-pine' : 'text-maple'} tabular-nums">+${ev.miles.toLocaleString('en-US')} mi</span>
          </div>
          <div class="text-[11px] font-semibold text-inkSoft">${C.escHtml(sl.cardLabel)}</div>
          <div class="bg-white/90 rounded-lg border border-stoneLine/70 divide-y divide-stoneLine/50 p-0.5">
            ${rowsHtml}
          </div>
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10.5px] tabular-nums text-inkSoft">
              <span>Est. billed (incl. 3.25% FCY): <strong class="text-ink">S$${Math.round(slotBilled).toLocaleString('en-US')}</strong> / S$${cap.toLocaleString('en-US')}</span>
              <span class="${ev.ok ? 'text-pine font-semibold' : 'text-maple font-semibold'}">${ev.ok ? '4 mpd' : 'Check cap'}</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-sand overflow-hidden">
              <div class="h-full rounded-full ${ev.ok ? 'bg-pine' : 'bg-maple'}" style="width:${pct}%"></div>
            </div>
          </div>
          <div class="text-[10.5px] text-inkSoft leading-snug">${C.escHtml(sl.note)}</div>
        </div>
      `;
    }).join('');

    const stop4Rm = findRoom(4, true);
    const stop3Rm = findRoom(3, true);
    const s4Booked = stop4Rm && isRoomBooked(stop4Rm.Status);
    const s3Booked = stop3Rm && isRoomBooked(stop3Rm.Status);

    return `
      <section class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-[0_1px_6px_rgba(30,33,31,0.03)]">
        <div class="px-4 py-3 bg-gradient-to-r from-pine-light/80 via-sand/50 to-amberWarm-light/50 border-b ${collapsed ? 'border-transparent' : 'border-stoneLine'} flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] uppercase tracking-[0.12em] font-semibold text-pine">Booking &amp; UOB Miles Action Timeline</span>
            <span class="text-xs text-inkSoft tabular-nums">
              <strong class="text-pine">${openBooked}/10 flex locked</strong> · <strong class="text-ink">${openPaid}/10 prepaid</strong> · ~${totalMiles.toLocaleString('en-US')} mi
            </span>
          </div>
          <div class="flex items-center gap-3">
            <a href="hokkaido_tokyo_2027_cost_analysis.html" class="text-[11px] font-semibold text-plum hover:underline whitespace-nowrap">Full Price Curves ↗</a>
            <button type="button" data-action="toggle-booking-timeline" class="text-xs font-semibold text-inkSoft hover:text-ink cursor-pointer">
              ${collapsed ? 'Show Checklist ▾' : 'Hide ▲'}
            </button>
          </div>
        </div>
        ${collapsed ? '' : `
          <div class="p-3.5 sm:p-4 space-y-3">
            ${unbookedPayLaterCount.length > 0 ? `
              <div class="rounded-xl bg-sand/70 border border-stoneLine px-3 py-2 text-[11.5px] text-inkSoft flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span class="inline-block px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-pine text-white mr-1">DAY 1</span>
                  <strong class="text-ink">Book Free-Cancel (Pay Later) today</strong> for all ${unbookedPayLaterCount.length} unbooked Jan-Mar rooms so inventory &amp; prices are capped now, then prepay month-by-month below (FX risk only).
                </div>
                <span class="text-[10.5px] text-inkMuted">Tap any room row to jump &amp; update status</span>
              </div>
            ` : ''}

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${slotCardsHtml}
            </div>

            <div class="rounded-xl bg-paper border border-dashed border-stoneLine px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11.5px]">
              <div class="text-inkSoft">
                <strong class="text-ink">Upcoming Windows (Mid-2027 Caps Clear):</strong>
                <button type="button" data-action="jump-window" data-tab="hotels" data-target="hotel-stop-4" class="ml-1.5 underline decoration-dotted hover:text-ink cursor-pointer">
                  ${s4Booked ? '✓ ' : ''}~Feb-Mar '27: Stop 4 Nonokaze (2N HB)
                </button>
                <span class="mx-1.5 text-stoneLine">·</span>
                <button type="button" data-action="jump-window" data-tab="hotels" data-target="hotel-stop-3" class="underline decoration-dotted hover:text-ink cursor-pointer">
                  ${s3Booked ? '✓ ' : ''}~Jun '27 (Min 1!): Stop 3 Tamanoyu (3 en-suite only)
                </button>
              </div>
              <span class="text-[10.5px] text-inkMuted shrink-0">Lady's S$0-S$1K cal mo · Visa Sig S$1K-S$1.2K stmt mo</span>
            </div>
          </div>
        `}
      </section>
    `;
  }

  function renderStopBookingChannelsPanel(sid, probe, allBooked, parentsRoom, brothersRoom) {
    const C = global.TripDashboardCore;
    const off = probe && probe.official;
    const otas = (probe && probe.otas) || [];
    const offLabel = (off && off.channelLabel) || (parentsRoom && parentsRoom.Channel) || 'Official Site';
    const offUrl3p = (off && off.url3p) || (parentsRoom && parentsRoom.OfficialURL) || '';
    const offUrl2p = (off && off.url2p) || (brothersRoom && brothersRoom.OfficialURL) || offUrl3p;
    const offState = off ? off.probeState : 'CHECK_MANUALLY';
    const maxDate = off && off.lastBookableDate ? off.lastBookableDate : null;
    const ruleLabel = (off && off.ruleLabel) || '';
    const openSGT = (off && off.earliestOpenSGT) || '';
    const openJST = (off && off.earliestOpenJST) || '';
    const uiHint = (off && off.uiHint) || '';

    const liveTot3p = (off && off.probeState === 'VERIFIED_OPEN' && off.matchedTotal3pJPY) ? off.matchedTotal3pJPY : null;
    const liveTot2p = (off && off.probeState === 'VERIFIED_OPEN' && off.matchedTotal2pJPY) ? off.matchedTotal2pJPY : null;

    return `
      <div class="px-4 sm:px-6 py-3.5 bg-paper/90 border-b border-stoneLine space-y-3">
        <!-- Row 1: Official Selenium Probe Intelligence -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            ${probeStateBadge(offState, allBooked)}
            ${maxDate ? `<span class="text-inkSoft">Max date scraped: <code class="px-1.5 py-0.5 rounded bg-white border border-stoneLine text-ink font-semibold text-[11px] tabular-nums">${C.escHtml(maxDate)}</code></span>` : ''}
            ${!allBooked && offState === 'CLOSED' && openSGT ? `<span class="text-maple font-semibold tabular-nums">Est. opens: ${C.escHtml(openSGT)}${openJST && openJST !== openSGT ? ` <span class="text-inkMuted font-normal">(${C.escHtml(openJST)})</span>` : ''}</span>` : ''}
            ${ruleLabel && offState !== 'VERIFIED_OPEN' ? `<span class="text-inkMuted text-[11px]">· ${C.escHtml(ruleLabel)}</span>` : ''}
            ${(liveTot3p || liveTot2p) ? `<span class="text-pine text-[11px] font-medium tabular-nums" title="${C.escHtml([off.matchedRoomLabel3p, off.matchedRoomLabel2p].filter(Boolean).join(' · '))}">· Live Official stay total: ${liveTot3p ? `3p ${C.formatJpy(liveTot3p)}` : ''}${liveTot3p && liveTot2p ? ' / ' : ''}${liveTot2p ? `2p ${C.formatJpy(liveTot2p)}` : ''}</span>` : ''}
          </div>
          ${probe && probe.probedAtJST ? `<span class="text-[10.5px] text-inkMuted tabular-nums shrink-0">Selenium verified ${C.escHtml(probe.probedAtJST)}</span>` : ''}
        </div>

        ${uiHint ? `
          <div class="text-[11.5px] text-amberWarm bg-amberWarm-light/60 border border-amberWarm-border/60 rounded-lg px-2.5 py-1.5">
            <strong>Note:</strong> ${C.escHtml(uiHint)}
          </div>
        ` : ''}

        <!-- Row 2: Explicit Booking Links (Official vs. OTAs side-by-side) -->
        <div class="flex flex-wrap items-center gap-2 pt-0.5">
          <!-- Official Channel Group -->
          <div class="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-pine-light/50 border border-pine-border px-2.5 py-1.5">
            <span class="px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider bg-pine text-white">Official</span>
            <span class="text-xs font-semibold text-ink mr-0.5">${C.escHtml(offLabel)}</span>
            ${offUrl3p ? `<a href="${C.escHtml(offUrl3p)}" target="_blank" rel="noopener" title="${C.escHtml(urlHost(offUrl3p))}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-pine hover:bg-pine-dark text-white transition-colors">${offUrl2p && offUrl2p !== offUrl3p ? '3p Room ↗' : '3p &amp; 2p Search ↗'}</a>` : ''}
            ${offUrl2p && offUrl2p !== offUrl3p ? `<a href="${C.escHtml(offUrl2p)}" target="_blank" rel="noopener" title="${C.escHtml(urlHost(offUrl2p))}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white hover:bg-sand text-pine border border-pine-border transition-colors">2p Room ↗</a>` : ''}
          </div>

          <!-- OTA Channel Pills right next to Official -->
          ${otas.map((ota) => {
            const st = otaStatusShort(ota);
            const host = urlHost(ota.url3p || ota.url2p);
            const tip = ota.uiHint ? `${host}: ${ota.uiHint}` : host;
            return `
              <div class="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-white border border-stoneLine px-2.5 py-1.5" title="${C.escHtml(tip)}">
                <span class="px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider bg-sand text-inkSoft border border-stoneLine">OTA</span>
                <span class="text-xs font-medium text-ink">${C.escHtml(ota.channelLabel)}</span>
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-medium ${st.cls}">${C.escHtml(st.text)}</span>
                ${ota.url3p ? `<a href="${C.escHtml(ota.url3p)}" target="_blank" rel="noopener" class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-sand hover:bg-stoneLine/70 text-ink">3p ↗</a>` : ''}
                ${ota.url2p && ota.url2p !== ota.url3p ? `<a href="${C.escHtml(ota.url2p)}" target="_blank" rel="noopener" class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-sand hover:bg-stoneLine/70 text-ink">2p ↗</a>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODULE 1: UNIFIED HOTELS, LIVE BOOKING WINDOWS & CONFIRMATION VAULT
  // =========================================================================
  function renderHotelsVaultModule(container, app) {
    const C = global.TripDashboardCore;
    const bookings = app.state.hotelBookings || [];
    const fx = C.toNum(app.state.settings.fxRate, 123.57);
    const hotelSummary = C.computePlannedHotels(bookings, fx);
    const bw = app.state.bookingWindows || null;
    const windows = C.buildUpcomingWindowsSummary(app.state, bw, app.state.carRentalWindows);
    const fmtDelta = (sgdDiff) => {
      const v = C.round2(sgdDiff);
      if (Math.abs(v) < 0.01) return '±S$0';
      return `${v > 0 ? '+' : '−'}S$${Math.abs(v).toFixed(2)}`;
    };

    // Group by StopID 1..7
    const groups = {};
    bookings.forEach((b) => {
      const sid = Number(b.StopID);
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(b);
    });

    const bookedCount = bookings.filter((b) => isRoomBooked(b.Status)).length;
    const probeStamp = bw && bw.generated_at_jst ? `Selenium probed: ${C.escHtml(bw.generated_at_jst)}` : 'Loading live probe…';

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 1 · 7 Stops · 14 Rooms (Strict Mode 2 · 3+2 · Room-Based Split)</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Hotels, Booking Windows &amp; Vault</h2>
            <p class="text-sm text-inkSoft mt-1">Live Official vs. OTA booking windows, room-type selector with live per-occupant SGD impact, confirmations, free-cancel cutoffs, and private Google Drive PDFs.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1.5 rounded-full text-xs font-semibold bg-pine-light text-pine border border-pine-border tabular-nums">
              ${bookedCount} / ${bookings.length} Rooms Booked
            </span>
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-sand text-inkSoft border border-stoneLine tabular-nums">
              <span class="w-1.5 h-1.5 rounded-full ${bw ? 'bg-pine' : 'bg-amberWarm'}"></span>${probeStamp}
            </span>
            <a href="hokkaido_tokyo_2027_cost_analysis.html" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-plum-light text-plum border border-plum-border hover:opacity-90 transition-opacity" title="Explore CDP forward price curves, sell-out risk &amp; UOB miles prepayment sequencing across all 5 open hotels">
              Timing &amp; Prepay Analysis ↗
            </a>
            <span data-probe-btn-slot="hotels">${app.renderProbeButtonHtml ? app.renderProbeButtonHtml('hotels') : ''}</span>
          </div>
        </div>

        <!-- Live GitHub Actions Hotels Probe Progress Banner (auto-hides when idle) -->
        <div data-probe-slot="hotels">${app.renderProbeProgressHtml ? app.renderProbeProgressHtml('hotels') : ''}</div>

        <!-- Compact Upcoming Booking Windows Jump Strip -->
        ${renderUpcomingStrip(app, windows)}

        <!-- Live-Synced Month-by-Month Booking & UOB Miles Action Timeline -->
        ${renderBookingActionTimeline(app, bookings, fx)}

        <!-- Stop Cards -->
        <div class="space-y-5">
          ${Object.keys(groups).map(Number).sort((a, b) => a - b).map((sid) => {
            const pair = groups[sid];
            const primary = pair[0] || {};
            const stopEval = hotelSummary.stops.find((s) => s.stopId === sid) || {};
            const isStop3 = sid === 3;
            const parentsRoom = pair.find((r) => String(r.RoomGroup).toLowerCase().includes('parent'));
            const brothersRoom = pair.find((r) => !String(r.RoomGroup).toLowerCase().includes('parent'));
            const allBooked = pair.length > 0 && pair.every((r) => isRoomBooked(r.Status));
            const probe = C.getStopProbeData(bw, sid, '7A');

            return `
              <section id="hotel-stop-${sid}" class="scroll-mt-32 rounded-2xl bg-white border ${!allBooked && probe && probe.official && probe.official.probeState === 'VERIFIED_OPEN' ? 'border-amberWarm/60 shadow-sm' : 'border-stoneLine shadow-[0_1px_6px_rgba(30,33,31,0.03)]'} overflow-hidden">
                <!-- Stop Header -->
                <div class="px-4 sm:px-6 py-4 bg-sand/60 border-b border-stoneLine flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div class="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider font-semibold text-maple">
                      <span>Stop ${sid} · ${C.escHtml(primary.City)}</span>
                      <span class="text-stoneLine">·</span>
                      <span class="tabular-nums">${C.escHtml(primary.CheckIn)} → ${C.escHtml(primary.CheckOut)}</span>
                      <span class="text-stoneLine">·</span>
                      <span>${C.escHtml(primary.MealPlan)}</span>
                    </div>
                    <h3 class="font-serif text-xl sm:text-2xl font-medium text-ink mt-0.5">${C.escHtml(primary.HotelName)}</h3>
                    <div class="text-xs text-inkMuted mt-0.5">
                      ${C.escHtml(primary.HotelNameJP)} · MapCode <code class="px-1.5 py-0.5 rounded bg-white border border-stoneLine text-ink">${C.escHtml(primary.MapCode || '-')}</code> · Check-in ${C.escHtml(primary.CheckInTime || '15:00')} / Out ${C.escHtml(primary.CheckOutTime || '11:00')}
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <div class="text-right px-3 py-1.5 rounded-xl bg-white border border-stoneLine">
                      <div class="text-[10px] uppercase tracking-wider text-inkMuted">Stop Total (${stopEval.hasActual ? 'Actual/Proj' : 'Planned'})</div>
                      <div class="text-sm font-semibold text-ink tabular-nums">${C.formatJpy(stopEval.actualOrProjJPY || 0)} · ${C.formatSgd((stopEval.actualOrProjJPY || 0) / fx)}</div>
                      <div class="text-[10.5px] text-inkSoft tabular-nums mt-0.5">
                        My Total <strong class="text-pine">${C.formatSgd(stopEval.actualMyTotalSGD || 0)}</strong> · Bro <strong class="text-ink">${C.formatSgd(stopEval.actualBro2SGD || 0)}</strong> · Sis <strong class="text-plum">${C.formatSgd(stopEval.actualSisterSGD || 0)}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Live Selenium Booking Window & Explicit Official / OTA Channel Matrix -->
                ${renderStopBookingChannelsPanel(sid, probe, allBooked, parentsRoom, brothersRoom)}

                ${isStop3 ? `
                  <div class="px-4 sm:px-6 py-2.5 bg-amberWarm-light/60 border-b border-amberWarm-border/60 text-xs text-amberWarm flex flex-wrap items-center justify-between gap-2">
                    <span><strong>⚠️ Tamanoyu 2-Tier Rule (Only 3 en-suite rooms):</strong> Lock <strong>Parents+Sister en-suite</strong> first on Official 489pro; if 2nd en-suite is gone, toggle fallback on Brothers’ room for regular non-ensuite + public bath.</span>
                  </div>
                ` : ''}

                <!-- Dual Room Grid -->
                <div class="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stoneLine">
                  ${[parentsRoom, brothersRoom].filter(Boolean).map((rm) => {
                    const isParents = String(rm.RoomGroup).toLowerCase().includes('parent');
                    const stMeta = stageMeta(rm.Status);
                    const effJPY = Number(rm.ActualJPY) > 0 ? Number(rm.ActualJPY) : Number(rm.PlannedJPY || 0);
                    const effSGD = effJPY / fx;
                    const gmailUrl = C.buildGmailSearchUrl(rm.EmailTag);
                    const groupLabel = isParents
                      ? `${C.escHtml(app.state.settings.parent1Name)} & ${C.escHtml(app.state.settings.parent2Name)} + ${C.escHtml(app.state.settings.sisterName)} (3p)`
                      : `${C.escHtml(app.state.settings.meName)} & ${C.escHtml(app.state.settings.bro2Name)} (2p)`;
                    const off = probe && probe.official;
                    const roomOfficialUrl = (isParents ? (off && off.url3p) : (off && off.url2p)) || rm.OfficialURL || '';
                    const roomOccLabel = isParents ? '3p' : '2p';
                    const isBookedRm = Number(rm.ActualJPY) > 0 || isRoomBooked(rm.Status);
                    const ssotOpts = Array.isArray(rm.AvailableRoomOptions) ? rm.AvailableRoomOptions : [];
                    const fallbackOpts = (off && off.probeState === 'VERIFIED_OPEN')
                      ? (isParents ? (off.roomOptions3p || []) : (off.roomOptions2p || []))
                      : [];
                    const roomOpts = ssotOpts.length > 0 ? ssotOpts : fallbackOpts;
                    const defaultRoomJPY = C.toNum(rm.CatalogBenchmarkJPY, 0) || (isParents ? C.toNum(off && off.matchedTotal3pJPY, 0) : C.toNum(off && off.matchedTotal2pJPY, 0)) || effJPY;
                    const isManualLock = !isBookedRm && rm.PriceSource === 'manual';
                    const isLiveOff = !isBookedRm && rm.LiveOfficialPriceApplied;
                    const isProxyEst = !isBookedRm && !isManualLock && !isLiveOff && Boolean(rm.ProxyDates);
                    const priceHeaderLabel = Number(rm.ActualJPY) > 0
                      ? 'Actual JPY'
                      : (isManualLock
                        ? 'Custom Est. JPY (Locked)'
                        : (isLiveOff
                          ? '● Live Official JPY'
                          : (isProxyEst ? 'Estimate JPY (Closest Date)' : 'Estimate JPY (Closed)')));
                    const priceHeaderCls = Number(rm.ActualJPY) > 0
                      ? 'text-pine font-semibold'
                      : (isManualLock
                        ? 'text-plum font-semibold'
                        : (isLiveOff
                          ? 'text-pine font-semibold'
                          : (isProxyEst ? 'text-amberWarm font-semibold' : 'text-inkMuted')));
                    let priceSubLine = '';
                    if (Number(rm.ActualJPY) <= 0) {
                      if (isLiveOff && rm.LiveOfficialPriceLabel) {
                        priceSubLine = `<div class="text-[10px] text-pine leading-snug mt-0.5">${C.escHtml(rm.LiveOfficialPriceLabel)}</div>`;
                      } else if (isManualLock && rm.LiveOfficialPriceLabel) {
                        priceSubLine = `<div class="text-[10px] text-plum leading-snug mt-0.5">${C.escHtml(rm.LiveOfficialPriceLabel)}</div>`;
                      } else {
                        const pickedBit = rm.LiveOfficialPriceLabel
                          ? `<div class="text-[10px] text-amberWarm font-medium leading-snug mt-0.5">${C.escHtml(rm.LiveOfficialPriceLabel)}</div>`
                          : '';
                        const srcBit = rm.EstimateSource
                          ? `<div class="text-[10px] text-inkSoft leading-snug mt-0.5" title="${C.escHtml(rm.EstimateSource)}">${C.escHtml(rm.EstimateSource)}</div>`
                          : '';
                        priceSubLine = pickedBit + srcBit;
                      }
                    }
                    const roomPickBadge = isLiveOff
                      ? `Live · ${roomOpts.length}`
                      : (rm.ProxyDates ? `Est. ${C.escHtml(rm.ProxyDates)} · ${roomOpts.length}` : `${roomOpts.length}`);
                    const roomSplitLine = isParents
                      ? `Parents (2/3): ${C.formatSgd((effJPY * 2) / 3 / fx)} · Sister (1/3): ${C.formatSgd(effJPY / 3 / fx)}`
                      : `Each Bro (1/2): ${C.formatSgd(effJPY / 2 / fx)}`;
                    const PC = global.DashboardPriceCharts;
                    const roomHistSeries = (C.getHotelRoomHistory && app.state.priceHistory)
                      ? C.getHotelRoomHistory(app.state.priceHistory, rm.RateKey, roomOccLabel, rm.SelectedOfficialOption || '__auto__')
                      : null;
                    const roomRelativityHtml = (PC && roomHistSeries)
                      ? PC.renderInlineRelativityStrip({
                          kind: 'hotel',
                          series: roomHistSeries,
                          fx,
                          bookedPrice: isBookedRm ? effJPY : 0,
                          rateKey: rm.RateKey,
                          paxKey: roomOccLabel,
                          bookingKey: rm.BookingKey,
                          seriesTitle: rm.SelectedOfficialOption || rm.RoomType,
                        })
                      : '';

                    const displayRoomType = (!isBookedRm && rm.SelectedOfficialOption) ? rm.SelectedOfficialOption : rm.RoomType;

                    return `
                      <div class="p-4 sm:p-5 space-y-3">
                        <div class="flex items-start justify-between gap-2">
                          <div>
                            <div class="flex items-center gap-2">
                              <span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${isParents ? 'bg-plum-light text-plum border border-plum-border' : 'bg-pine-light text-pine border border-pine-border'}">
                                ${isParents ? 'Room 1 · Parents + Sister' : 'Room 2 · 2 Brothers'}
                              </span>
                              ${rm.FallbackUsed === 'TRUE' ? '<span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">Regular Room + Public Bath</span>' : ''}
                            </div>
                            <div class="text-xs font-medium text-inkSoft mt-1">${groupLabel}</div>
                            <div class="text-sm font-semibold text-ink mt-0.5">${C.escHtml(displayRoomType)}</div>
                          </div>
                          <select data-action="quick-hotel-status" data-key="${C.escHtml(rm.BookingKey)}" class="text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer ${stMeta.cls}">
                            ${PIPELINE_STAGES.map((ps) => `<option value="${ps.id}" ${rm.Status === ps.id ? 'selected' : ''}>${ps.label}</option>`).join('')}
                          </select>
                        </div>

                        ${!isBookedRm && roomOpts.length > 0 ? `
                          <div class="rounded-xl bg-sand/50 border border-stoneLine px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                            <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkSoft shrink-0">Official Room Pick (${roomPickBadge}):</span>
                            <select data-action="pick-official-room" data-key="${C.escHtml(rm.BookingKey)}" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine text-xs text-ink font-medium cursor-pointer">
                              <option value="__auto__" ${!rm.SelectedOfficialOption && !isManualLock ? 'selected' : ''}>Auto Target (${defaultRoomJPY ? C.formatJpy(defaultRoomJPY) : 'Default'})</option>
                              ${isManualLock ? `<option value="__manual__" selected>Custom Locked Estimate (${C.formatJpy(effJPY)})</option>` : ''}
                              ${roomOpts.map((opt) => {
                                const dJpy = C.toNum(opt.total_jpy, 0) - defaultRoomJPY;
                                const deltaHint = Math.abs(dJpy) < 1
                                  ? 'base'
                                  : isParents
                                    ? `Sis ${fmtDelta(dJpy / 3 / fx)} · Par ${fmtDelta((dJpy * 2) / 3 / fx)}`
                                    : `Each Bro ${fmtDelta(dJpy / 2 / fx)}`;
                                return `<option value="${C.escHtml(opt.name)}" ${rm.SelectedOfficialOption === opt.name ? 'selected' : ''}>${C.escHtml(opt.name)} · ${C.formatJpy(opt.total_jpy)} (${deltaHint})</option>`;
                              }).join('')}
                            </select>
                          </div>
                        ` : ''}

                        <!-- Financials & Channel Grid -->
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-paper rounded-xl p-3 border border-stoneLine/70">
                          <div>
                            <div class="text-[10px] uppercase tracking-wider text-inkMuted">Booking Ref</div>
                            <div class="font-semibold text-ink tabular-nums mt-0.5 truncate">${C.escHtml(rm.BookingRef || 'Not booked yet')}</div>
                          </div>
                          <div title="${C.escHtml(rm.LiveOfficialPriceLabel || rm.EstimateSource || '')}">
                            <div class="text-[10px] uppercase tracking-wider ${priceHeaderCls}">${priceHeaderLabel}</div>
                            <div class="font-semibold text-ink tabular-nums mt-0.5">${C.formatJpy(effJPY)} <span class="text-inkMuted font-normal">(${C.formatSgd(effSGD)})</span></div>
                            <div class="text-[10px] text-inkSoft tabular-nums mt-0.5">${roomSplitLine}</div>
                            ${priceSubLine}
                          </div>
                          <div>
                            <div class="text-[10px] uppercase tracking-wider text-inkMuted">Payment</div>
                            <div class="font-medium text-ink mt-0.5 truncate">${C.escHtml(rm.PaymentTiming === 'PayNow' ? 'Pay Now' : 'Pay at Property')} · ${C.escHtml(rm.PaymentMode || 'TBD')}</div>
                          </div>
                        </div>

                        ${roomRelativityHtml}

                        <!-- Metadata Details -->
                        <div class="space-y-1 text-xs text-inkSoft">
                          <div><strong class="text-ink">Member Login:</strong> ${C.escHtml(rm.MemberAccount)}</div>
                          <div><strong class="text-ink">Free Cancel Cutoff:</strong> <span class="text-maple font-medium">${C.escHtml(rm.FreeCancelCutoff || 'Verify on booking')}</span></div>
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span><strong class="text-ink">Onsite Tax (${(C.parseSharedPotConfig ? C.parseSharedPotConfig(app.state.settings, app.state.itinerary).includeHotelTaxesInPot : false) ? 'Paid from Shared Pot' : 'Standalone Budget'}):</strong> ${C.formatJpy(rm.OnsiteTaxEstJPY || 0)} est. (paid onsite in JPY)</span>
                            ${(C.parseSharedPotConfig && C.parseSharedPotConfig(app.state.settings, app.state.itinerary).includeHotelTaxesInPot)
                              ? `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-pine-light text-pine border border-pine-border">✓ Folded into Shared Pot</span>`
                              : ''}
                          </div>
                          ${rm.SpecialRequests ? `<div><strong class="text-ink">Requests:</strong> ${C.escHtml(rm.SpecialRequests)}</div>` : ''}
                        </div>

                        <!-- Confirmation Tag, Drive Attachment & Actions -->
                        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-stoneLine/70">
                          <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(rm.BookingKey)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-ink text-paper hover:opacity-90 cursor-pointer">
                            Edit / Confirm Details
                          </button>
                          <label class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-white hover:bg-sand text-ink border border-stoneLine cursor-pointer">
                            <span>📎 Upload to Drive</span>
                            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml,.txt" data-action="upload-hotel-file" data-key="${C.escHtml(rm.BookingKey)}" class="hidden" />
                          </label>
                          ${rm.AttachmentURL ? `<a href="${C.escHtml(rm.AttachmentURL)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pine-light text-pine border border-pine-border">📄 ${C.escHtml(rm.AttachmentName || 'View PDF')} ↗</a>` : ''}
                          ${gmailUrl ? `<a href="${C.escHtml(gmailUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-plum-light text-plum border border-plum-border">✉ Gmail Tag ↗</a>` : ''}
                          ${roomOfficialUrl ? `<a href="${C.escHtml(roomOfficialUrl)}" target="_blank" rel="noopener" title="${C.escHtml(urlHost(roomOfficialUrl))}" class="ml-auto text-xs font-semibold text-pine hover:underline">Official (${roomOccLabel}) ↗</a>` : ''}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  global.DashboardModules12 = {
    PIPELINE_STAGES,
    renderHotelsVaultModule,
    renderRadarModule: renderHotelsVaultModule,
  };
})(window);
