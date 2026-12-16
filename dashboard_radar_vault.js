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
    const showSettings = Boolean(app.ui && app.ui.showPrepaySettings);

    const plan = C.parsePrepayPlanConfig(app.state.settings);
    const rooms = C.buildNormalizedPlannerRooms(bookings, app.state.bookingWindows, plan);
    const ev = C.evaluatePrepayPlan(rooms, plan, fx);
    const tot = ev.totals;
    const baseTrust = ev.baselines.trustAll;
    const baseOct = ev.baselines.octWithTrust;

    const cardMeta = (cardId) => {
      if (cardId === 'uob_ladys') return { cls: 'border-plum-border bg-plum-light/25', pillCls: 'bg-plum text-white', label: "UOB Lady's (Cal Mo)" };
      if (cardId === 'uob_vs') return { cls: 'border-amberWarm-border bg-amberWarm-light/25', pillCls: 'bg-amberWarm text-white', label: 'UOB Visa Sig (Stmt)' };
      if (cardId === 'trust_freedom') return { cls: 'border-pine-border bg-pine-light/30', pillCls: 'bg-pine text-white', label: 'Trust Freedom (0% FX · 1.3 mpd)' };
      return { cls: 'border-stoneLine bg-paper', pillCls: 'bg-inkSoft text-white', label: 'Pay at Property (Oct 2027)' };
    };

    const statusBadge = (rw) => {
      if (rw.status === 'CAP_FULL') return { text: 'Cap Maxed (Pre-Used)', cls: 'text-plum font-semibold' };
      if (rw.status === 'UNDER_MIN') return { text: `Under S$${rw.rule.minSpendSgd} Min (0.4 mpd)`, cls: 'text-maple font-bold' };
      if (rw.status === 'OVERFLOW') return { text: `+S$${Math.round(rw.overflowSgd)} Overflow`, cls: 'text-maple font-bold' };
      if (rw.status === 'TIGHT_MIN') return { text: 'Tight Min Buffer', cls: 'text-amberWarm font-semibold' };
      if (rw.status === 'UNCAPPED') return { text: '0% FX · 1.3 mpd', cls: 'text-pine font-semibold' };
      if (rw.status === 'DEFERRED') return { text: 'Deferred to Oct', cls: 'text-inkMuted font-medium' };
      if (rw.status === 'OPTIMAL') return { text: `${rw.effMpd.toFixed(2)} mpd`, cls: 'text-pine font-semibold' };
      return { text: 'Empty', cls: 'text-inkMuted' };
    };

    const monthOptsHtml = (selectedId) => C.PREPAY_MONTHS.map((m) =>
      `<option value="${m.id}" ${m.id === selectedId ? 'selected' : ''}>${C.escHtml(m.short)}</option>`
    ).join('');

    const cardOptsHtml = (selectedCard) => C.PREPAY_CARD_ORDER.map((cid) => {
      const r = C.DEFAULT_PREPAY_CARDS[cid];
      return `<option value="${cid}" ${cid === selectedCard ? 'selected' : ''}>${C.escHtml(r.shortLabel)}</option>`;
    }).join('');

    const bucketCardsHtml = ev.buckets.map((b) => {
      const rw = b.rewards;
      const cm = cardMeta(b.cardId);
      const sb = statusBadge(rw);
      const hasCap = rw.rule.capSgd > 0;
      const barCls = (rw.status === 'OVERFLOW' || rw.status === 'UNDER_MIN')
        ? 'bg-maple'
        : (rw.status === 'CAP_FULL' ? 'bg-plum' : (rw.status === 'TIGHT_MIN' ? 'bg-amberWarm' : 'bg-pine'));
      const tintCls = b.allPaid ? 'border-pine-border bg-pine-light/35' : cm.cls;

      const roomsHtml = b.rooms.length > 0 ? b.rooms.map((rm) => {
        const billedRoom = C.round2((rm.jpy / fx) * (1 + rw.rule.fcyPct / 100));
        const stBtnCls = rm.isPaid
          ? 'bg-pine text-white border-pine hover:bg-pine-dark'
          : (rm.isBooked
            ? 'bg-pine-light text-pine border-pine-border hover:bg-pine hover:text-white'
            : 'bg-white text-ink border-ink/30 hover:border-pine hover:text-pine hover:bg-pine-light/40 shadow-2xs');
        const stBtnTxt = rm.isPaid ? '✓ Paid' : (rm.isBooked ? '✓ Flex' : '☐ To Book');

        return `
          <div data-room-row="${C.escHtml(rm.bookingKey)}"
            class="py-2 px-2 hover:bg-sand/40 transition-colors space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                <span draggable="true" data-drag-room="${C.escHtml(rm.bookingKey)}" title="Drag to move to another month or card" aria-hidden="true"
                  class="hidden sm:inline-flex items-center px-0.5 text-[11px] leading-none text-inkMuted hover:text-ink cursor-grab active:cursor-grabbing select-none shrink-0">⋮⋮</span>
                <button type="button" draggable="false" data-action="prepay-cycle-status" data-key="${C.escHtml(rm.bookingKey)}" title="Tap to cycle status: To Book -> Flex Booked -> Paid Locked"
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 cursor-pointer select-none transition-colors active:scale-95 ${stBtnCls}">
                  ${stBtnTxt}
                </button>
                <span class="text-[11.5px] font-medium ${rm.isPaid ? 'line-through text-inkMuted' : 'text-ink'} truncate" title="${C.escHtml(rm.hotelName + ' · ' + rm.roomType)}">
                  ${C.escHtml(rm.label)}
                </span>
                <button type="button" data-action="jump-window" data-tab="hotels" data-target="hotel-stop-${rm.stopId}" title="Jump to Stop ${rm.stopId} Card"
                  class="text-[10px] text-inkMuted hover:text-ink shrink-0 cursor-pointer">↗</button>
              </div>
              <span class="text-[11px] tabular-nums text-inkSoft shrink-0">
                ${C.formatJpy(rm.jpy)} · <strong class="text-ink">S$${Math.round(billedRoom).toLocaleString('en-US')}</strong>
              </span>
            </div>
            <div class="flex items-center justify-between gap-1.5 pl-0.5">
              <span class="text-[10px] text-inkMuted truncate">${rm.isOpen ? 'Free Cancel' : 'Upcoming Window'}</span>
              <div class="flex items-center gap-1 shrink-0">
                <select aria-label="Target month for ${C.escHtml(rm.bookingKey)}" data-action="prepay-assign-month" data-key="${C.escHtml(rm.bookingKey)}"
                  class="rounded-md bg-paper border border-stoneLine px-1.5 py-0.5 text-[10.5px] font-medium text-ink cursor-pointer">
                  ${monthOptsHtml(b.monthId)}
                </select>
                <select aria-label="Target card for ${C.escHtml(rm.bookingKey)}" data-action="prepay-assign-card" data-key="${C.escHtml(rm.bookingKey)}"
                  class="rounded-md bg-paper border border-stoneLine px-1.5 py-0.5 text-[10.5px] font-medium text-ink cursor-pointer">
                  ${cardOptsHtml(b.cardId)}
                </select>
              </div>
            </div>
          </div>
        `;
      }).join('') : `
        <div class="py-2.5 px-2.5 text-[11px] text-inkSoft flex items-center justify-between gap-2">
          <span>No hotel rooms assigned here${b.preUsedSgd > 0 ? ' (cap reserved for pre-used spend)' : ''}.</span>
          <button type="button" data-action="prepay-toggle-settings" class="text-[10.5px] font-semibold text-plum hover:underline shrink-0 cursor-pointer">Edit Pre-Used</button>
        </div>
      `;

      const preUsedRow = b.preUsedSgd > 0 ? `
        <div class="rounded-lg bg-white/80 border border-plum-border/70 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <div class="min-w-0 truncate">
            <span class="px-1.5 py-0.5 rounded bg-plum/15 text-plum font-bold text-[9.5px] mr-1">PRE-USED</span>
            <span class="font-medium text-ink">${C.escHtml(b.preUsedNote || 'Other spend')}</span>
          </div>
          <span class="font-bold text-plum tabular-nums shrink-0">S$${Math.round(b.preUsedSgd).toLocaleString('en-US')}</span>
        </div>
      ` : '';

      const capSummaryLine = hasCap
        ? `<span>Used: <strong class="text-ink">S$${Math.round(rw.combinedPeriodSgd).toLocaleString('en-US')}</strong> / S$${rw.rule.capSgd.toLocaleString('en-US')}${rw.fcyFeeSgd > 0 ? ` <span class="text-inkMuted">(FX S$${Math.round(rw.fcyFeeSgd)})</span>` : ''}</span>`
        : `<span>Billed: <strong class="text-ink">S$${Math.round(rw.billedSgd).toLocaleString('en-US')}</strong> · <span class="text-pine font-medium">0% FX · No Cap</span></span>`;

      const exactMathTip = rw.totalMiles > 0
        ? (rw.rule.roundingMode === 'uob_split'
          ? `1X base ${rw.baseMiles.toLocaleString('en-US')} + 9X bonus ${rw.bonusMiles.toLocaleString('en-US')} mi${rw.roundingLossMiles > 0 ? ` (-${rw.roundingLossMiles} S$5-block loss)` : ''}`
          : `Per-tx S$5 blocks (${rw.rule.baseMpd} mpd)${rw.roundingLossMiles > 0 ? ` · -${rw.roundingLossMiles} mi rounding` : ''}`)
        : (b.cardId === 'pay_later' ? 'Book Free-Cancel now; pick a card before Oct 2027' : (rw.status === 'CAP_FULL' ? 'S$0 hotel cap left this month' : ''));

      return `
        <div data-drop-bucket="1" data-drop-month="${C.escHtml(b.monthId)}" data-drop-card="${C.escHtml(b.cardId)}"
          class="rounded-xl border p-3 space-y-2 transition-all ${tintCls}">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-full text-[9.5px] font-bold ${cm.pillCls}">${C.escHtml(b.monthShort)}</span>
              <span class="text-xs font-bold text-ink">${C.escHtml(cm.label)}</span>
            </div>
            <div class="flex items-center gap-1.5 tabular-nums">
              <span class="text-[10.5px] ${sb.cls}">${C.escHtml(sb.text)}</span>
              ${rw.totalMiles > 0 ? `<span class="text-[11px] font-bold text-pine">+${rw.totalMiles.toLocaleString('en-US')} mi</span>` : ''}
            </div>
          </div>

          ${preUsedRow}

          <div class="bg-white/95 rounded-lg border border-stoneLine/70 divide-y divide-stoneLine/50">
            ${roomsHtml}
          </div>

          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10.5px] tabular-nums text-inkSoft">
              ${capSummaryLine}
              ${rw.netBenefitSgd !== 0 ? `<span class="${rw.netBenefitSgd >= 0 ? 'text-pine' : 'text-maple'} font-semibold">${rw.netBenefitSgd >= 0 ? '+' : ''}S$${Math.round(rw.netBenefitSgd)} net</span>` : ''}
            </div>
            ${hasCap ? `
              <div class="w-full h-1.5 rounded-full bg-sand overflow-hidden">
                <div class="h-full rounded-full transition-all ${barCls}" style="width:${rw.capUtilizationPct}%"></div>
              </div>
            ` : ''}
            ${exactMathTip ? `<div class="text-[10px] text-inkMuted leading-snug">${C.escHtml(exactMathTip)}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    // Settings drawer: editable pre-used caps + future-proof card rules + mile valuation
    const preUsedEntries = Object.keys(plan.preUsed || {}).sort();
    const vsRule = C.resolvePrepayCardRule('uob_vs', plan.cardRules);
    const ladysRule = C.resolvePrepayCardRule('uob_ladys', plan.cardRules);
    const trustRule = C.resolvePrepayCardRule('trust_freedom', plan.cardRules);

    const settingsDrawerHtml = showSettings ? `
      <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-3.5 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stoneLine/70">
          <div>
            <div class="font-semibold text-ink">Pre-Used Card Spend &amp; Editable Card Rules (Future-Proof)</div>
            <div class="text-[11px] text-inkMuted">Synced to localStorage + Google Sheet Settings. Adjust anytime if flights, dining, or bank caps change.</div>
          </div>
          <div class="flex items-center gap-2">
            <label class="inline-flex items-center gap-1.5 rounded-lg bg-white border border-stoneLine px-2 py-1 text-[11px]">
              <span class="text-inkSoft">Mile Value</span>
              <input type="number" step="0.1" min="0.5" max="5" value="${plan.mileValueCents}" data-action="prepay-set-mileval"
                class="w-11 text-right font-bold text-ink tabular-nums focus:outline-none" />
              <span class="text-inkMuted">c/mi</span>
            </label>
            <button type="button" data-action="prepay-reset-plan" class="px-2.5 py-1 rounded-lg bg-white border border-stoneLine text-[11px] font-semibold text-maple hover:bg-sand cursor-pointer">
              Reset Plan
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="text-[10.5px] uppercase tracking-wider font-semibold text-plum">Pre-Used Monthly Card Spend (e.g. Plane Tickets, Car Rental)</div>
          <div class="space-y-1.5">
            ${preUsedEntries.map((k) => {
              const [mId, cId] = k.split(':');
              const mMeta = C.PREPAY_MONTHS.find((m) => m.id === mId) || { short: mId };
              const cMeta = C.DEFAULT_PREPAY_CARDS[cId] || { label: cId };
              const item = plan.preUsed[k];
              return `
                <div class="flex flex-wrap items-center gap-2 rounded-lg bg-white border border-stoneLine px-2.5 py-1.5">
                  <span class="font-semibold text-ink">${C.escHtml(mMeta.short)} · ${C.escHtml(cMeta.label)}</span>
                  <input type="number" step="10" min="0" value="${Math.round(item.amountSgd || 0)}" data-action="prepay-edit-preused-amt" data-preused-key="${C.escHtml(k)}"
                    class="w-20 px-2 py-0.5 rounded bg-paper border border-stoneLine text-right font-semibold tabular-nums" />
                  <span class="text-[10.5px] text-inkMuted">SGD</span>
                  <input type="text" value="${C.escHtml(item.note || '')}" placeholder="Note (e.g. Plane Tickets)" data-action="prepay-edit-preused-note" data-preused-key="${C.escHtml(k)}"
                    class="flex-1 min-w-[130px] px-2 py-0.5 rounded bg-paper border border-stoneLine text-[11px]" />
                  <button type="button" data-action="prepay-remove-preused" data-preused-key="${C.escHtml(k)}"
                    class="text-[11px] text-maple hover:underline cursor-pointer">Remove</button>
                </div>
              `;
            }).join('')}
          </div>
          <form id="prepay-add-preused-form" class="flex flex-wrap items-center gap-1.5 pt-1">
            <select name="month" class="rounded-lg bg-white border border-stoneLine px-2 py-1 text-[11px]">
              ${monthOptsHtml('2027-01')}
            </select>
            <select name="card" class="rounded-lg bg-white border border-stoneLine px-2 py-1 text-[11px]">
              <option value="uob_ladys">UOB Lady's</option>
              <option value="uob_vs">UOB Visa Sig</option>
            </select>
            <input name="amountSgd" type="number" step="10" min="0" placeholder="SGD e.g. 500" required
              class="w-28 rounded-lg bg-white border border-stoneLine px-2 py-1 text-[11px] tabular-nums" />
            <input name="note" type="text" placeholder="Reason (e.g. Domestic Flights)"
              class="flex-1 min-w-[140px] rounded-lg bg-white border border-stoneLine px-2 py-1 text-[11px]" />
            <button type="submit" class="px-3 py-1 rounded-lg bg-plum text-white text-[11px] font-semibold cursor-pointer">+ Add</button>
          </form>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
          <div class="rounded-lg bg-white border border-stoneLine p-2.5 space-y-1.5">
            <div class="font-semibold text-amberWarm text-[11px]">UOB Visa Sig (S$5 split)</div>
            <div class="grid grid-cols-3 gap-1.5 text-[10.5px]">
              <label class="block"><span class="text-inkMuted">Min S$</span><input type="number" value="${vsRule.minSpendSgd}" data-action="prepay-card-rule" data-card="uob_vs" data-field="minSpendSgd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">Cap S$</span><input type="number" value="${vsRule.capSgd}" data-action="prepay-card-rule" data-card="uob_vs" data-field="capSgd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">FX %</span><input type="number" step="0.05" value="${vsRule.fcyPct}" data-action="prepay-card-rule" data-card="uob_vs" data-field="fcyPct" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
            </div>
          </div>
          <div class="rounded-lg bg-white border border-stoneLine p-2.5 space-y-1.5">
            <div class="font-semibold text-plum text-[11px]">UOB Lady's (S$5 split)</div>
            <div class="grid grid-cols-3 gap-1.5 text-[10.5px]">
              <label class="block"><span class="text-inkMuted">Min S$</span><input type="number" value="${ladysRule.minSpendSgd}" data-action="prepay-card-rule" data-card="uob_ladys" data-field="minSpendSgd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">Cap S$</span><input type="number" value="${ladysRule.capSgd}" data-action="prepay-card-rule" data-card="uob_ladys" data-field="capSgd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">FX %</span><input type="number" step="0.05" value="${ladysRule.fcyPct}" data-action="prepay-card-rule" data-card="uob_ladys" data-field="fcyPct" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
            </div>
          </div>
          <div class="rounded-lg bg-white border border-stoneLine p-2.5 space-y-1.5">
            <div class="font-semibold text-pine text-[11px]">Trust Freedom (Miles Mode)</div>
            <div class="grid grid-cols-3 gap-1.5 text-[10.5px]">
              <label class="block"><span class="text-inkMuted">MPD</span><input type="number" step="0.1" value="${trustRule.baseMpd}" data-action="prepay-card-rule" data-card="trust_freedom" data-field="baseMpd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">Block S$</span><input type="number" value="${trustRule.blockSizeSgd}" data-action="prepay-card-rule" data-card="trust_freedom" data-field="blockSizeSgd" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
              <label class="block"><span class="text-inkMuted">FX %</span><input type="number" step="0.05" value="${trustRule.fcyPct}" data-action="prepay-card-rule" data-card="trust_freedom" data-field="fcyPct" class="mt-0.5 w-full px-1.5 py-0.5 rounded bg-paper border border-stoneLine tabular-nums" /></label>
            </div>
          </div>
        </div>
      </div>
    ` : '';

    return `
      <section class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-[0_1px_6px_rgba(30,33,31,0.03)]">
        <div class="px-4 py-3 bg-gradient-to-r from-pine-light/80 via-sand/50 to-amberWarm-light/50 border-b ${collapsed ? 'border-transparent' : 'border-stoneLine'} flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] uppercase tracking-[0.12em] font-semibold text-pine">Booking &amp; 3-Card Miles Planner</span>
            <span class="text-xs text-inkSoft tabular-nums">
              <strong class="text-pine">${ev.counts.booked}/${ev.counts.total} flex</strong> · <strong class="text-ink">${ev.counts.paid}/${ev.counts.total} paid</strong> · <strong class="text-pine">${tot.totalMiles.toLocaleString('en-US')} mi</strong> (${tot.effMpd.toFixed(2)} mpd · <strong class="${tot.totalNetBenefitSgd >= 0 ? 'text-pine' : 'text-maple'}">${tot.totalNetBenefitSgd >= 0 ? '+' : ''}S$${Math.round(tot.totalNetBenefitSgd)}</strong> @ ${ev.mileValueCents}c)
            </span>
          </div>
          <div class="flex items-center gap-3">
            <a href="hokkaido_tokyo_2027_cost_analysis.html" class="text-[11px] font-semibold text-plum hover:underline whitespace-nowrap">Price Simulator &amp; Curves ↗</a>
            <button type="button" data-action="toggle-booking-timeline" class="text-xs font-semibold text-inkSoft hover:text-ink cursor-pointer">
              ${collapsed ? 'Show Planner ▾' : 'Hide ▲'}
            </button>
          </div>
        </div>

        ${collapsed ? '' : `
          <div class="p-3.5 sm:p-4 space-y-3">
            <!-- MALLEABLE TOOLBAR -->
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex flex-wrap items-center gap-1.5">
                <select aria-label="Choose booking strategy preset" data-action="prepay-apply-preset"
                  class="rounded-xl bg-paper border border-stoneLine px-2.5 py-1.5 text-xs font-semibold text-ink cursor-pointer">
                  <option value="rec_4mo" ${plan.presetKey === 'rec_4mo' ? 'selected' : ''}>Rec: 4-Mo UOB Max (Dec Lady's Full)</option>
                  <option value="fast_dec_trust" ${plan.presetKey === 'fast_dec_trust' ? 'selected' : ''}>Fast Dec Lock (Visa Sig + Trust 0%)</option>
                  <option value="all_trust" ${plan.presetKey === 'all_trust' ? 'selected' : ''}>Zero-FX Cash Saver (All Trust 0%)</option>
                  <option value="all_pay_later" ${plan.presetKey === 'all_pay_later' ? 'selected' : ''}>Pay All at Property (Oct 2027)</option>
                  ${!['rec_4mo', 'fast_dec_trust', 'all_trust', 'all_pay_later'].includes(plan.presetKey) ? `<option value="${C.escHtml(plan.presetKey)}" selected>${plan.presetKey === 'auto_fit' ? 'Auto-Fitted Caps' : 'Custom Plan'}</option>` : ''}
                </select>
                <button type="button" data-action="prepay-autofit"
                  class="px-2.5 py-1.5 rounded-xl bg-pine-light text-pine border border-pine-border font-semibold hover:bg-pine hover:text-white transition-colors cursor-pointer">
                  ⚡ Auto-Fit Caps
                </button>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" data-action="prepay-toggle-upcoming"
                  class="px-2.5 py-1.5 rounded-xl border font-semibold transition-colors cursor-pointer ${plan.includeUpcomingStops ? 'bg-plum text-white border-plum' : 'bg-paper text-inkSoft border-stoneLine hover:text-ink'}">
                  ${plan.includeUpcomingStops ? '✓ All 7 Stops (14 Rm)' : `+ Stops 3 & 4 (${ev.upcomingRooms.length} Upcoming)`}
                </button>
                <button type="button" data-action="prepay-toggle-settings"
                  class="px-2.5 py-1.5 rounded-xl border font-semibold transition-colors cursor-pointer ${showSettings ? 'bg-ink text-paper border-ink' : 'bg-paper text-inkSoft border-stoneLine hover:text-ink'}">
                  ⚙ Pre-Used &amp; Rules
                </button>
              </div>
            </div>

            ${settingsDrawerHtml}

            ${ev.warnings.length > 0 ? `
              <div class="rounded-xl bg-maple/8 border border-maple/25 px-3 py-2 text-[11.5px] text-maple space-y-0.5">
                ${ev.warnings.map((w) => `<div><strong>!</strong> ${C.escHtml(w)}</div>`).join('')}
              </div>
            ` : ''}

            ${ev.counts.unbooked > 0 ? `
              <div class="rounded-xl bg-sand/70 border border-stoneLine px-3 py-2 text-[11.5px] text-inkSoft flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span class="inline-block px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-pine text-white mr-1">DAY 1</span>
                  <strong class="text-ink">Book Free-Cancel (Pay Later) now</strong> for ${ev.counts.unbooked} unbooked room${ev.counts.unbooked === 1 ? '' : 's'}, then prepay on each target month below.
                </div>
                <span class="text-[10.5px] text-inkMuted">Drag ⋮⋮ or use Month/Card dropdowns · Tap "☐ To Book" pill to cycle (Flex -> Paid)</span>
              </div>
            ` : ''}

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${bucketCardsHtml}
            </div>

            <!-- 3-CARD OUTCOME COMPARISON STRIP -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
              <div class="rounded-xl bg-pine-light/60 border border-pine-border px-3 py-2">
                <div class="text-[10px] uppercase tracking-wider font-bold text-pine">Your Current Plan</div>
                <div class="font-bold text-ink mt-0.5">${tot.totalMiles.toLocaleString('en-US')} mi · FX S$${Math.round(tot.totalFcyFeeSgd)} · <span class="text-pine">${tot.totalNetBenefitSgd >= 0 ? '+' : ''}S$${Math.round(tot.totalNetBenefitSgd)} net</span></div>
                <div class="text-[10px] text-inkSoft">${tot.deltaMilesVsTrust > 0 ? `+${tot.deltaMilesVsTrust.toLocaleString('en-US')} mi vs Trust (${tot.incrementalCpmVsTrust.toFixed(2)}c/mi incr.)` : 'Same/lower FX vs Trust Freedom'}</div>
              </div>
              <div class="rounded-xl bg-paper border border-stoneLine px-3 py-2">
                <div class="text-[10px] uppercase tracking-wider font-bold text-inkSoft">All Trust Freedom (0% FX)</div>
                <div class="font-bold text-ink mt-0.5">${baseTrust.totalMiles.toLocaleString('en-US')} mi · FX S$0 · <span class="text-pine">+S$${Math.round(baseTrust.netBenefitSgd)} net</span></div>
                <div class="text-[10px] text-inkSoft">Uncapped 1.3 mpd · Per-tx S$5 blocks · Zero cap juggling</div>
              </div>
              <div class="rounded-xl bg-paper border border-stoneLine px-3 py-2">
                <div class="text-[10px] uppercase tracking-wider font-bold text-inkSoft">Pay All Oct '27 (UOB + Trust Ovf)</div>
                <div class="font-bold text-ink mt-0.5">${baseOct.totalMiles.toLocaleString('en-US')} mi · FX S$${Math.round(baseOct.fcyFeeSgd)} · <span class="text-pine">+S$${Math.round(baseOct.netBenefitSgd)} net</span></div>
                <div class="text-[10px] text-inkSoft">Plan beats Oct by <strong class="${tot.totalNetBenefitSgd - baseOct.netBenefitSgd >= 0 ? 'text-pine' : 'text-maple'}">${tot.totalNetBenefitSgd - baseOct.netBenefitSgd >= 0 ? '+' : ''}S$${Math.round(tot.totalNetBenefitSgd - baseOct.netBenefitSgd)}</strong> net</div>
              </div>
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
