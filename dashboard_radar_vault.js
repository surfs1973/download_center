/**
 * Hokkaido + Tokyo 2027 - Module 1 UI Renderer
 * KISS Month-by-Month Booking Timeline + Secondary Hotel Details & Vault View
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

  function formatShortDates(checkIn, checkOut) {
    const fmt = (iso) => {
      const m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/);
      if (!m) return String(iso || '');
      const mos = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${mos[Number(m[1]) - 1] || m[1]} ${Number(m[2])}`;
    };
    if (!checkIn && !checkOut) return '';
    return `${fmt(checkIn)} - ${fmt(checkOut)}`;
  }

  function shortOtaName(label) {
    const s = String(label || '').trim();
    if (/japanican/i.test(s)) return 'JAPANiCAN';
    if (/ikyu/i.test(s)) return 'Ikyu';
    if (/booking/i.test(s)) return 'Booking';
    if (/agoda/i.test(s)) return 'Agoda';
    return s.split('(')[0].trim().slice(0, 14) || 'OTA';
  }

  function getRoomLinks(bw, rawRm, is3p, stop7Code) {
    const C = global.TripDashboardCore;
    const sid = Number(rawRm && rawRm.StopID || 0);
    const probe = C.getStopProbeData(bw, sid, stop7Code || '7A');
    const off = probe && probe.official;
    const officialUrl = (is3p ? (off && off.url3p) : (off && off.url2p)) || (rawRm && rawRm.OfficialURL) || '';
    const otas = [];
    // Strictly ONLY Stop 3 (Noboribetsu / Tamanoyu) includes OTA links
    if (sid === 3 && probe && Array.isArray(probe.otas)) {
      probe.otas.forEach((o) => {
        const u = is3p ? (o.url3p || o.url2p) : (o.url2p || o.url3p);
        if (u) otas.push({ label: shortOtaName(o.channelLabel), url: u });
      });
    }
    return { officialUrl, otas, probe };
  }

  function renderLinksHtml(links, includeOtas) {
    const C = global.TripDashboardCore;
    const parts = [];
    if (links.officialUrl) {
      parts.push(`
        <a href="${C.escHtml(links.officialUrl)}" target="_blank" rel="noopener"
          class="inline-flex items-center px-2.5 py-1 rounded-lg bg-paper hover:bg-sand text-pine border border-pine-border text-xs font-semibold transition-colors whitespace-nowrap">
          Official ↗
        </a>
      `);
    }
    if (includeOtas && links.otas.length > 0) {
      links.otas.forEach((o) => {
        parts.push(`
          <a href="${C.escHtml(o.url)}" target="_blank" rel="noopener"
            class="inline-flex items-center px-2 py-1 rounded-lg bg-white hover:bg-sand text-inkSoft hover:text-ink border border-stoneLine text-xs font-medium transition-colors whitespace-nowrap">
            ${C.escHtml(o.label)} ↗
          </a>
        `);
      });
    }
    return parts.join('');
  }

  function renderRoomTitleLine(app, item) {
    const C = global.TripDashboardCore;
    const raw = item.raw || {};
    const groupText = item.is3p
      ? `${app.state.settings.parent1Name || 'Dad'} + ${app.state.settings.parent2Name || 'Mum'} + ${app.state.settings.sisterName || 'QY'} (3p)`
      : `${app.state.settings.meName || 'ZY'} + ${app.state.settings.bro2Name || 'CY'} (2p)`;
    const dates = formatShortDates(raw.CheckIn, raw.CheckOut);
    const roomType = (!item.isLocked && raw.SelectedOfficialOption) ? raw.SelectedOfficialOption : (raw.RoomType || '');
    const refBit = raw.BookingRef ? ` · Ref ${C.escHtml(raw.BookingRef)}` : '';
    const struck = item.isPaid ? 'line-through text-inkMuted' : 'text-ink';

    return `
      <div class="min-w-0">
        <div class="text-[13.5px] font-semibold ${struck} leading-snug">
          Stop ${item.stopId} · ${C.escHtml(raw.HotelName || '')}
          <span class="font-normal text-inkSoft text-xs">(${C.escHtml(groupText)})</span>
        </div>
        <div class="text-xs text-inkMuted mt-0.5 leading-snug">
          ${C.escHtml(dates)}${roomType ? ` · ${C.escHtml(roomType)}` : ''}${refBit}
        </div>
      </div>
    `;
  }

  // Row inside Dec 2026 (Part 1: Prepay Now, or Part 2: Lock Pay-at-Hotel Now)
  function renderDecTimelineRow(app, item, mode, fx, bw, stop7Code) {
    const C = global.TripDashboardCore;
    const links = getRoomLinks(bw, item.raw, item.is3p, stop7Code);
    const isPrepayMode = mode === 'prepay';
    const done = isPrepayMode ? item.isPaid : item.isLocked;
    const fcyMult = isPrepayMode ? 1.0325 : 1.0;
    const sgdEst = Math.round((item.jpy / fx) * fcyMult);
    const priceLabel = item.actualJpy > 0 ? 'Locked' : (item.simJpy > 0 ? 'Edited' : 'Live');

    const actionBtnHtml = isPrepayMode
      ? (item.isPaid
        ? `<button type="button" data-action="timeline-uncheck" data-key="${C.escHtml(item.bookingKey)}" title="Click to undo"
            class="px-3 py-1.5 rounded-lg bg-pine text-white text-xs font-semibold cursor-pointer hover:bg-pine-dark whitespace-nowrap">✓ Prepaid</button>`
        : `<button type="button" data-action="timeline-mark-prepaid" data-key="${C.escHtml(item.bookingKey)}"
            class="px-3 py-1.5 rounded-lg bg-ink hover:opacity-90 text-paper text-xs font-semibold cursor-pointer whitespace-nowrap">Mark Prepaid</button>`)
      : (item.isLocked
        ? `<button type="button" data-action="timeline-uncheck" data-key="${C.escHtml(item.bookingKey)}" title="Click to undo"
            class="px-3 py-1.5 rounded-lg bg-pine-light text-pine border border-pine-border text-xs font-semibold cursor-pointer hover:bg-sand whitespace-nowrap">${item.isPaid ? '✓ Prepaid' : '✓ Locked'}</button>`
        : `<button type="button" data-action="timeline-mark-locked" data-key="${C.escHtml(item.bookingKey)}"
            class="px-3 py-1.5 rounded-lg bg-white hover:bg-pine-light text-ink hover:text-pine border border-ink/30 hover:border-pine text-xs font-semibold cursor-pointer whitespace-nowrap">Mark Locked</button>`);

    return `
      <div data-timeline-row="${C.escHtml(item.bookingKey)}" class="py-3 px-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${done ? 'bg-pine-light/20' : ''}">
        ${renderRoomTitleLine(app, item)}

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <div class="inline-flex items-center gap-1.5 tabular-nums">
            <label class="inline-flex items-center rounded-lg border px-2 py-1 bg-white ${item.actualJpy > 0 ? 'border-pine-border' : 'border-stoneLine focus-within:border-ink'}" title="Enter exact JPY rate from booking website">
              <span class="text-xs text-inkMuted mr-0.5">¥</span>
              <input type="number" step="100" min="0" value="${Math.round(item.jpy)}"
                data-action="timeline-edit-jpy" data-key="${C.escHtml(item.bookingKey)}"
                aria-label="JPY price for ${C.escHtml(item.bookingKey)}"
                class="w-[78px] text-right text-xs font-semibold text-ink bg-transparent focus:outline-none tabular-nums" />
            </label>
            <span class="text-xs text-inkSoft w-[54px] text-right">S$${sgdEst.toLocaleString('en-US')}</span>
            <span class="text-[10.5px] ${item.actualJpy > 0 ? 'text-pine font-semibold' : 'text-inkMuted'} w-[40px]">${priceLabel}</span>
          </div>

          ${renderLinksHtml(links, false)}
          ${actionBtnHtml}

          <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(item.bookingKey)}"
            class="text-xs ${item.raw && item.raw.AttachmentURL ? 'text-pine font-semibold' : 'text-inkMuted'} hover:text-ink underline underline-offset-2 cursor-pointer px-1 whitespace-nowrap">
            ${item.raw && item.raw.AttachmentURL ? 'Ref / PDF ✓' : 'Ref / PDF'}
          </button>
        </div>
      </div>
    `;
  }

  // Row inside Jan / Feb / Mar 2027 (Optional Prepay Rebook if price <= locked)
  function renderRebookTimelineRow(app, item, cardId, fx, bw, stop7Code) {
    const C = global.TripDashboardCore;
    const links = getRoomLinks(bw, item.raw, item.is3p, stop7Code);
    const billedSgd = Math.round((item.jpy / fx) * 1.0325);

    let compareNote = '';
    if (item.isPaid) {
      compareNote = `<span class="text-pine font-medium">Prepaid at ${C.formatJpy(item.jpy)}</span>`;
    } else if (item.isSkippedRebook) {
      compareNote = `<span class="text-inkSoft">Skipped rebook - keeping locked Pay-at-Hotel (${C.formatJpy(item.jpy)}) -> Trust 0% in Oct '27</span>`;
    } else if (item.actualJpy > 0 && item.liveDeltaVsLocked !== null) {
      if (item.liveDeltaVsLocked > 0) {
        compareNote = `<span class="text-maple font-medium">Locked ${C.formatJpy(item.actualJpy)} · Live is ${C.formatJpy(item.liveWebsiteJpy)} (+${C.formatJpy(item.liveDeltaVsLocked)} higher - Skip recommended)</span>`;
      } else if (item.liveDeltaVsLocked < 0) {
        compareNote = `<span class="text-pine font-medium">Locked ${C.formatJpy(item.actualJpy)} · Live dropped to ${C.formatJpy(item.liveWebsiteJpy)} (Good to rebook!)</span>`;
      } else {
        compareNote = `<span class="text-pine">Locked ${C.formatJpy(item.actualJpy)} · Live unchanged (${C.formatJpy(item.liveWebsiteJpy)} - OK to rebook)</span>`;
      }
    } else if (item.isLocked) {
      compareNote = `<span class="text-inkSoft">Locked Pay-at-Hotel · Check Official rate before rebooking</span>`;
    } else {
      compareNote = `<span class="text-inkMuted">Lock Pay-at-Hotel in Dec 2026 first</span>`;
    }

    let actionBtns = '';
    if (item.isPaid) {
      actionBtns = `
        <button type="button" data-action="timeline-uncheck-paid" data-key="${C.escHtml(item.bookingKey)}" title="Revert back to Locked (Pay at Hotel)"
          class="px-3 py-1.5 rounded-lg bg-pine text-white text-xs font-semibold cursor-pointer hover:bg-pine-dark whitespace-nowrap">✓ Prepaid</button>
      `;
    } else if (item.isSkippedRebook) {
      actionBtns = `
        <button type="button" data-action="timeline-undo-skip" data-key="${C.escHtml(item.bookingKey)}"
          class="px-3 py-1.5 rounded-lg bg-sand hover:bg-stoneLine/70 text-inkSoft hover:text-ink border border-stoneLine text-xs font-medium cursor-pointer whitespace-nowrap">Undo Skip</button>
      `;
    } else {
      actionBtns = `
        <button type="button" data-action="timeline-mark-prepaid" data-key="${C.escHtml(item.bookingKey)}"
          class="px-3 py-1.5 rounded-lg bg-ink hover:opacity-90 text-paper text-xs font-semibold cursor-pointer whitespace-nowrap">Mark Prepaid</button>
        <button type="button" data-action="timeline-skip-rebook" data-key="${C.escHtml(item.bookingKey)}" title="Price went up or sold out? Keep your locked Dec Pay-at-Hotel booking and pay on Trust 0% FX in Oct 2027"
          class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-sand text-inkSoft hover:text-ink border border-stoneLine text-xs font-medium cursor-pointer whitespace-nowrap">Skip (Pay at Hotel)</button>
      `;
    }

    return `
      <div data-timeline-row="${C.escHtml(item.bookingKey)}" class="py-3 px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${item.isSkippedRebook ? 'opacity-65 bg-paper' : (item.isPaid ? 'bg-pine-light/20' : '')}">
        <div class="min-w-0">
          ${renderRoomTitleLine(app, item)}
          <div class="text-[11.5px] mt-1">${compareNote}</div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          ${!item.isSkippedRebook ? `
            <div class="inline-flex items-center gap-1.5 tabular-nums">
              <label class="inline-flex items-center rounded-lg border border-stoneLine focus-within:border-ink px-2 py-1 bg-white">
                <span class="text-xs text-inkMuted mr-0.5">¥</span>
                <input type="number" step="100" min="0" value="${Math.round(item.jpy)}"
                  data-action="timeline-edit-jpy" data-key="${C.escHtml(item.bookingKey)}"
                  aria-label="JPY price for ${C.escHtml(item.bookingKey)}"
                  class="w-[78px] text-right text-xs font-semibold text-ink bg-transparent focus:outline-none tabular-nums" />
              </label>
              <span class="text-xs text-inkSoft w-[54px] text-right">S$${billedSgd.toLocaleString('en-US')}</span>
            </div>
            ${renderLinksHtml(links, false)}
          ` : ''}
          ${actionBtns}
          <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(item.bookingKey)}"
            class="text-xs ${item.raw && item.raw.AttachmentURL ? 'text-pine font-semibold' : 'text-inkMuted'} hover:text-ink underline underline-offset-2 cursor-pointer px-1 whitespace-nowrap">
            ${item.raw && item.raw.AttachmentURL ? 'Ref / PDF ✓' : 'Ref / PDF'}
          </button>
        </div>
      </div>
    `;
  }

  // Row inside Feb 2027 (Stop 4) & May 2027 (Stop 3 - includes OTAs!)
  function renderWindowOpenRow(app, item, bucket, includeOtas, fx, bw, stop7Code) {
    const C = global.TripDashboardCore;
    const links = getRoomLinks(bw, item.raw, item.is3p, stop7Code);
    const isPrepay = bucket.actionMode === 'prepay';
    const done = isPrepay ? item.isPaid : item.isLocked;
    const fcyMult = isPrepay ? 1.0325 : 1.0;
    const sgdEst = Math.round((item.jpy / fx) * fcyMult);

    const actionBtnHtml = isPrepay
      ? (item.isPaid
        ? `<button type="button" data-action="timeline-uncheck" data-key="${C.escHtml(item.bookingKey)}" class="px-3 py-1.5 rounded-lg bg-pine text-white text-xs font-semibold cursor-pointer whitespace-nowrap">✓ Prepaid</button>`
        : `<button type="button" data-action="timeline-mark-prepaid" data-key="${C.escHtml(item.bookingKey)}" class="px-3 py-1.5 rounded-lg bg-ink hover:opacity-90 text-paper text-xs font-semibold cursor-pointer whitespace-nowrap">Mark Prepaid</button>`)
      : (item.isLocked
        ? `<button type="button" data-action="timeline-uncheck" data-key="${C.escHtml(item.bookingKey)}" class="px-3 py-1.5 rounded-lg bg-pine-light text-pine border border-pine-border text-xs font-semibold cursor-pointer whitespace-nowrap">✓ Locked</button>`
        : `<button type="button" data-action="timeline-mark-locked" data-key="${C.escHtml(item.bookingKey)}" class="px-3 py-1.5 rounded-lg bg-white hover:bg-pine-light text-ink hover:text-pine border border-ink/30 hover:border-pine text-xs font-semibold cursor-pointer whitespace-nowrap">Mark Locked</button>`);

    return `
      <div data-timeline-row="${C.escHtml(item.bookingKey)}" class="py-3 px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${done ? 'bg-pine-light/20' : ''}">
        ${renderRoomTitleLine(app, item)}

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <div class="inline-flex items-center gap-1.5 tabular-nums">
            <label class="inline-flex items-center rounded-lg border border-stoneLine focus-within:border-ink px-2 py-1 bg-white">
              <span class="text-xs text-inkMuted mr-0.5">¥</span>
              <input type="number" step="100" min="0" value="${Math.round(item.jpy)}"
                data-action="timeline-edit-jpy" data-key="${C.escHtml(item.bookingKey)}"
                aria-label="JPY price for ${C.escHtml(item.bookingKey)}"
                class="w-[78px] text-right text-xs font-semibold text-ink bg-transparent focus:outline-none tabular-nums" />
            </label>
            <span class="text-xs text-inkSoft w-[54px] text-right">S$${sgdEst.toLocaleString('en-US')}</span>
          </div>

          ${renderLinksHtml(links, Boolean(includeOtas))}
          ${actionBtnHtml}

          <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(item.bookingKey)}"
            class="text-xs ${item.raw && item.raw.AttachmentURL ? 'text-pine font-semibold' : 'text-inkMuted'} hover:text-ink underline underline-offset-2 cursor-pointer px-1 whitespace-nowrap">
            ${item.raw && item.raw.AttachmentURL ? 'Ref / PDF ✓' : 'Ref / PDF'}
          </button>
        </div>
      </div>
    `;
  }

  function renderCapBarLine(cardLabel, capNote, rewards) {
    const hasCap = rewards.rule.capSgd > 0;
    const isWarn = rewards.status === 'OVERFLOW' || rewards.status === 'UNDER_MIN';
    const barCls = isWarn ? 'bg-maple' : 'bg-pine';
    const statusText = rewards.billedSgd <= 0
      ? 'No active rooms'
      : (hasCap
        ? `S$${Math.round(rewards.billedSgd).toLocaleString('en-US')} / S$${rewards.rule.capSgd.toLocaleString('en-US')} · +${rewards.totalMiles.toLocaleString('en-US')} mi`
        : `S$${Math.round(rewards.billedSgd).toLocaleString('en-US')} · 0% FX · +${rewards.totalMiles.toLocaleString('en-US')} mi`);

    return `
      <div class="px-4 py-2.5 bg-paper/80 border-b border-stoneLine/70 space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span class="font-semibold text-ink">${cardLabel}</span>
            <span class="text-inkMuted ml-1.5">${capNote}</span>
          </div>
          <span class="tabular-nums font-semibold ${isWarn ? 'text-maple' : 'text-pine'}">${statusText}</span>
        </div>
        ${hasCap && rewards.billedSgd > 0 ? `
          <div class="w-full h-1 rounded-full bg-sand overflow-hidden">
            <div class="h-full rounded-full ${barCls}" style="width:${rewards.capUtilizationPct}%"></div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderKissTimelineView(app, tl, bw, stop7Code) {
    const C = global.TripDashboardCore;
    const fx = tl.fx;
    const collapsedMonths = (app.ui && app.ui.collapsedTimelineMonths) || {};

    const renderMonthCard = (id, title, subtitle, doneLabel, isDone, bodyHtml, defaultOpen) => {
      const isOpen = collapsedMonths[id] !== undefined ? !collapsedMonths[id] : Boolean(defaultOpen);
      return `
        <section class="rounded-2xl bg-white border ${isDone ? 'border-pine-border' : 'border-stoneLine'} overflow-hidden shadow-[0_1px_4px_rgba(30,33,31,0.03)]">
          <button type="button" data-action="timeline-toggle-month" data-month="${C.escHtml(id)}"
            class="w-full px-5 py-3.5 text-left flex flex-wrap items-center justify-between gap-2 ${id === 'dec_2026' ? 'bg-sand/70' : 'bg-paper/70'} hover:bg-sand/80 transition-colors cursor-pointer ${isOpen ? 'border-b border-stoneLine' : ''}">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="font-serif text-lg sm:text-xl font-medium text-ink">${C.escHtml(title)}</h3>
                ${doneLabel ? `<span class="text-xs font-semibold tabular-nums ${isDone ? 'text-pine' : 'text-inkSoft'}">${C.escHtml(doneLabel)}</span>` : ''}
              </div>
              ${subtitle ? `<p class="text-xs text-inkSoft mt-0.5">${C.escHtml(subtitle)}</p>` : ''}
            </div>
            <span class="text-xs font-medium text-inkMuted shrink-0">${isOpen ? 'Hide ▲' : 'Show ▾'}</span>
          </button>
          ${isOpen ? `<div class="divide-y divide-stoneLine/70">${bodyHtml}</div>` : ''}
        </section>
      `;
    };

    // 1. DEC 2026 (THIS MONTH - Always open by default)
    const decBodyHtml = `
      <!-- Part 1: Book & Prepay Now -->
      <div>
        <div class="px-4 py-2.5 bg-amberWarm-light/40 border-b border-stoneLine/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span class="font-semibold text-ink">Step 1 · Book &amp; Prepay Now (1 room)</span>
            <span class="text-inkSoft ml-1.5">Use Dec UOB Visa Signature (${C.escHtml(tl.decPrepay.capNote)})</span>
          </div>
          <span class="tabular-nums font-semibold text-pine">S$${Math.round(tl.decPrepay.rewards.billedSgd).toLocaleString('en-US')} / S$1,200 · +${tl.decPrepay.rewards.totalMiles.toLocaleString('en-US')} mi</span>
        </div>
        <div class="divide-y divide-stoneLine/60">
          ${tl.decPrepay.items.map((it) => renderDecTimelineRow(app, it, 'prepay', fx, bw, stop7Code)).join('')}
        </div>
      </div>

      <!-- Part 2: Book Pay-at-Hotel Now -->
      <div>
        <div class="px-4 py-2.5 bg-sand/40 border-b border-stoneLine/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span class="font-semibold text-ink">Step 2 · Book Pay-at-Hotel Now (9 rooms)</span>
            <span class="text-inkSoft ml-1.5">Lock room &amp; rate today with Free Cancellation (S$0 charged today). Type your booked ¥ and click Mark Locked.</span>
          </div>
          <span class="tabular-nums font-semibold text-inkSoft">${tl.counts.decLocked}/${tl.counts.decLockTotal} locked</span>
        </div>

        <div class="px-4 py-1.5 bg-paper text-[11px] font-semibold text-maple border-b border-stoneLine/50">
          Book first - sells out earliest (Sapporo &amp; Gracery)
        </div>
        <div class="divide-y divide-stoneLine/60">
          ${tl.decPriorityItems.map((it) => renderDecTimelineRow(app, it, 'lock', fx, bw, stop7Code)).join('')}
        </div>

        <div class="px-4 py-1.5 bg-paper text-[11px] font-semibold text-inkSoft border-y border-stoneLine/50">
          Book today - lock Free-Cancel rate (Haneda, Hakodate &amp; Furano)
        </div>
        <div class="divide-y divide-stoneLine/60">
          ${tl.decStandardItems.map((it) => renderDecTimelineRow(app, it, 'lock', fx, bw, stop7Code)).join('')}
        </div>
      </div>
    `;

    const decDone = tl.counts.decPrepaid >= tl.counts.decPrepayTotal && tl.counts.decLocked >= tl.counts.decLockTotal;
    const decHtml = renderMonthCard(
      'dec_2026',
      'Dec 2026 · This Month (Mass Booking)',
      'Lock all 10 open rooms today: prepay 1 room on UOB Visa Signature, and book the other 9 Pay-at-Hotel.',
      `${tl.counts.decPrepaid}/${tl.counts.decPrepayTotal} prepaid · ${tl.counts.decLocked}/${tl.counts.decLockTotal} locked`,
      decDone,
      decBodyHtml,
      true
    );

    // 2 & 3. JAN - MAY 2027 (Chronological: Jan Rebook -> Feb Stop 4 Nonokaze Open -> Feb Rebook -> Mar Rebook -> May Stop 3 Tamanoyu Open)
    const chronoEntries = [];
    tl.windowOpenMonths.forEach((mo) => {
      const probe = C.getStopProbeData(bw, mo.stopId, stop7Code);
      const openSgt = probe && probe.official && probe.official.earliestOpenSGT ? `Est. open: ${probe.official.earliestOpenSGT}` : '';
      const sub = openSgt ? `${openSgt} · ${mo.subtitle}` : mo.subtitle;
      const body = mo.buckets.map((b) => `
        <div>
          ${renderCapBarLine(C.escHtml(b.cardLabel), C.escHtml(b.capNote), b.rewards)}
          <div class="divide-y divide-stoneLine/60">
            ${b.items.map((it) => renderWindowOpenRow(app, it, b, mo.includeOtas, fx, bw, stop7Code)).join('')}
          </div>
        </div>
      `).join('');

      chronoEntries.push({
        sortKey: `${mo.monthId}_0_window`,
        html: renderMonthCard(
          `win_${mo.monthId}`,
          `${mo.monthLabel} · ${mo.title}`,
          sub,
          mo.allDone ? '✓ Done' : 'Window upcoming',
          mo.allDone,
          body,
          true
        ),
      });
    });

    tl.rebookMonths.forEach((mo) => {
      const doneCnt = mo.buckets.reduce((a, b) => a + b.items.filter((r) => r.isPaid || r.isSkippedRebook).length, 0);
      const totCnt = mo.buckets.reduce((a, b) => a + b.items.length, 0);
      const body = mo.buckets.map((b) => `
        <div>
          ${renderCapBarLine(C.escHtml(b.cardLabel), C.escHtml(b.capNote), b.rewards)}
          ${b.warning ? `<div class="px-4 py-2 bg-maple/8 border-b border-maple/20 text-xs text-maple font-medium">${C.escHtml(b.warning)}</div>` : ''}
          <div class="divide-y divide-stoneLine/60">
            ${b.items.map((it) => renderRebookTimelineRow(app, it, b.cardId, fx, bw, stop7Code)).join('')}
          </div>
        </div>
      `).join('');

      chronoEntries.push({
        sortKey: `${mo.monthId}_1_rebook`,
        html: renderMonthCard(
          `rebook_${mo.monthId}`,
          `${mo.monthLabel} · Optional Rebook to Prepay`,
          mo.subtitle,
          `${doneCnt}/${totCnt} settled`,
          mo.allDone,
          body,
          true
        ),
      });
    });

    chronoEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    const rebookHtml = chronoEntries.map((e) => e.html).join('');
    const windowHtml = '';

    // 4. OCT 2027 (Check-In · Pay at Hotel on Trust Freedom 0% FX)
    const octTotalJpy = tl.octTrust.items.reduce((a, r) => a + (r.jpy || 0), 0);
    const octTotalSgd = Math.round(octTotalJpy / fx);
    const octBodyHtml = `
      <div>
        ${renderCapBarLine('Trust Freedom Card (Miles Mode)', '0% FX fee · 1.3 mpd · Uncapped - pay at front desk on check-in', tl.octTrust.rewards)}
        <div class="divide-y divide-stoneLine/60">
          ${tl.octTrust.items.map((it) => {
            const sgd = Math.round((it.jpy || 0) / fx);
            const reason = it.isSkippedRebook
              ? 'Skipped earlier rebook (locked Dec price preserved)'
              : 'Exceeds UOB monthly cap - better on Trust 0% FX';
            return `
              <div class="py-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="min-w-0">
                  ${renderRoomTitleLine(app, it)}
                  <div class="text-[11.5px] text-inkSoft mt-0.5">${C.escHtml(reason)}</div>
                </div>
                <div class="flex items-center gap-3 shrink-0 tabular-nums text-xs">
                  <span class="font-semibold text-ink">${C.formatJpy(it.jpy)} <span class="font-normal text-inkSoft">(S$${sgd.toLocaleString('en-US')})</span></span>
                  ${it.isSkippedRebook ? `
                    <button type="button" data-action="timeline-undo-skip" data-key="${C.escHtml(it.bookingKey)}"
                      class="text-xs text-inkMuted hover:text-ink underline cursor-pointer">Restore to UOB</button>
                  ` : ''}
                  <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(it.bookingKey)}"
                    class="text-xs ${it.raw && it.raw.AttachmentURL ? 'text-pine font-semibold' : 'text-inkMuted'} hover:text-ink underline cursor-pointer">${it.raw && it.raw.AttachmentURL ? 'Ref / PDF ✓' : 'Ref / PDF'}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const octHtml = renderMonthCard(
      'oct_2027',
      'Oct 2027 · Pay at Hotel (Check-In)',
      'Rooms that exceed UOB caps or where you skipped rebooking. No need to prepay early - swipe Trust Freedom (0% FX) at check-in.',
      `${tl.octTrust.items.length} rooms · ${C.formatJpy(octTotalJpy)} (S$${octTotalSgd.toLocaleString('en-US')})`,
      false,
      octBodyHtml,
      true
    );

    return `
      <div class="space-y-4">
        ${decHtml}
        ${rebookHtml}
        ${windowHtml}
        ${octHtml}
      </div>
    `;
  }

  // Secondary Tab: Full Hotel Details & Vault (Stops 1-7)
  function renderHotelDetailsVault(app, bookings, groups, hotelSummary, bw, fx, stop7Code) {
    const C = global.TripDashboardCore;
    const fmtDelta = (sgdDiff) => {
      const v = C.round2(sgdDiff);
      if (Math.abs(v) < 0.01) return '±S$0';
      return `${v > 0 ? '+' : '−'}S$${Math.abs(v).toFixed(2)}`;
    };

    return `
      <div class="space-y-5">
        ${Object.keys(groups).map(Number).sort((a, b) => a - b).map((sid) => {
          const pair = groups[sid];
          const primary = pair[0] || {};
          const stopEval = hotelSummary.stops.find((s) => s.stopId === sid) || {};
          const parentsRoom = pair.find((r) => String(r.RoomGroup).toLowerCase().includes('parent'));
          const brothersRoom = pair.find((r) => !String(r.RoomGroup).toLowerCase().includes('parent'));
          const probe = C.getStopProbeData(bw, sid, stop7Code);
          const off = probe && probe.official;

          return `
            <section id="hotel-stop-${sid}" class="scroll-mt-32 rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-[0_1px_4px_rgba(30,33,31,0.03)]">
              <div class="px-5 py-4 bg-sand/60 border-b border-stoneLine flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div class="text-[11px] uppercase tracking-wider font-semibold text-maple">
                    Stop ${sid} · ${C.escHtml(primary.City)} · ${C.escHtml(primary.CheckIn)} -> ${C.escHtml(primary.CheckOut)} · ${C.escHtml(primary.MealPlan)}
                  </div>
                  <h3 class="font-serif text-xl font-medium text-ink mt-0.5">${C.escHtml(primary.HotelName)}</h3>
                  <div class="text-xs text-inkMuted mt-0.5">
                    ${C.escHtml(primary.HotelNameJP)} · MapCode <code class="px-1.5 py-0.5 rounded bg-white border border-stoneLine text-ink">${C.escHtml(primary.MapCode || '-')}</code> · Check-in ${C.escHtml(primary.CheckInTime || '15:00')} / Out ${C.escHtml(primary.CheckOutTime || '11:00')}
                  </div>
                </div>
                <div class="text-right px-3 py-1.5 rounded-xl bg-white border border-stoneLine">
                  <div class="text-[10px] uppercase tracking-wider text-inkMuted">Stop Total (${stopEval.hasActual ? 'Actual/Proj' : 'Planned'})</div>
                  <div class="text-sm font-semibold text-ink tabular-nums">${C.formatJpy(stopEval.actualOrProjJPY || 0)} · ${C.formatSgd((stopEval.actualOrProjJPY || 0) / fx)}</div>
                  <div class="text-[10.5px] text-inkSoft tabular-nums mt-0.5">
                    My Total <strong class="text-pine">${C.formatSgd(stopEval.actualMyTotalSGD || 0)}</strong> · Bro <strong class="text-ink">${C.formatSgd(stopEval.actualBro2SGD || 0)}</strong> · Sis <strong class="text-plum">${C.formatSgd(stopEval.actualSisterSGD || 0)}</strong>
                  </div>
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stoneLine">
                ${[parentsRoom, brothersRoom].filter(Boolean).map((rm) => {
                  const isParents = String(rm.RoomGroup).toLowerCase().includes('parent');
                  const stMeta = stageMeta(rm.Status);
                  const effJPY = Number(rm.ActualJPY) > 0 ? Number(rm.ActualJPY) : Number(rm.PlannedJPY || 0);
                  const effSGD = effJPY / fx;
                  const roomOccLabel = isParents ? '3p' : '2p';
                  const isBookedRm = Number(rm.ActualJPY) > 0 || isRoomBooked(rm.Status);
                  const links = getRoomLinks(bw, rm, isParents, stop7Code);
                  const gmailUrl = C.buildGmailSearchUrl(rm.EmailTag);
                  const groupLabel = isParents
                    ? `${C.escHtml(app.state.settings.parent1Name)} & ${C.escHtml(app.state.settings.parent2Name)} + ${C.escHtml(app.state.settings.sisterName)} (3p)`
                    : `${C.escHtml(app.state.settings.meName)} & ${C.escHtml(app.state.settings.bro2Name)} (2p)`;
                  const ssotOpts = Array.isArray(rm.AvailableRoomOptions) ? rm.AvailableRoomOptions : [];
                  const fallbackOpts = (off && off.probeState === 'VERIFIED_OPEN')
                    ? (isParents ? (off.roomOptions3p || []) : (off.roomOptions2p || []))
                    : [];
                  const roomOpts = ssotOpts.length > 0 ? ssotOpts : fallbackOpts;
                  const defaultRoomJPY = C.toNum(rm.CatalogBenchmarkJPY, 0) || effJPY;
                  const isManualLock = !isBookedRm && rm.PriceSource === 'manual';
                  const displayRoomType = (!isBookedRm && rm.SelectedOfficialOption) ? rm.SelectedOfficialOption : rm.RoomType;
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

                  return `
                    <div class="p-4 sm:p-5 space-y-3">
                      <div class="flex items-start justify-between gap-2">
                        <div>
                          <div class="text-xs font-medium text-inkSoft">${groupLabel}</div>
                          <div class="text-sm font-semibold text-ink mt-0.5">${C.escHtml(displayRoomType)}</div>
                        </div>
                        <select data-action="quick-hotel-status" data-key="${C.escHtml(rm.BookingKey)}" class="text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer ${stMeta.cls}">
                          ${PIPELINE_STAGES.map((ps) => `<option value="${ps.id}" ${rm.Status === ps.id ? 'selected' : ''}>${ps.label}</option>`).join('')}
                        </select>
                      </div>

                      ${!isBookedRm && roomOpts.length > 0 ? `
                        <div class="rounded-xl bg-sand/50 border border-stoneLine px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                          <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkSoft shrink-0">Room Pick:</span>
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

                      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-paper rounded-xl p-3 border border-stoneLine/70">
                        <div>
                          <div class="text-[10px] uppercase tracking-wider text-inkMuted">Booking Ref</div>
                          <div class="font-semibold text-ink tabular-nums mt-0.5 truncate">${C.escHtml(rm.BookingRef || 'Not booked yet')}</div>
                        </div>
                        <div>
                          <div class="text-[10px] uppercase tracking-wider text-inkMuted">${Number(rm.ActualJPY) > 0 ? 'Locked JPY' : 'Live / Est. JPY'}</div>
                          <div class="font-semibold text-ink tabular-nums mt-0.5">${C.formatJpy(effJPY)} <span class="text-inkMuted font-normal">(${C.formatSgd(effSGD)})</span></div>
                        </div>
                        <div>
                          <div class="text-[10px] uppercase tracking-wider text-inkMuted">Payment</div>
                          <div class="font-medium text-ink mt-0.5 truncate">${C.escHtml(rm.PaymentTiming === 'PayNow' ? 'Pay Now' : 'Pay at Property')} · ${C.escHtml(rm.PaymentMode || 'TBD')}</div>
                        </div>
                      </div>

                      ${roomRelativityHtml}

                      <div class="space-y-1 text-xs text-inkSoft">
                        <div><strong class="text-ink">Member Login:</strong> ${C.escHtml(rm.MemberAccount || '-')}</div>
                        <div><strong class="text-ink">Free Cancel Cutoff:</strong> <span class="text-maple font-medium">${C.escHtml(rm.FreeCancelCutoff || 'Verify on booking')}</span></div>
                        <div><strong class="text-ink">Onsite Tax:</strong> ${C.formatJpy(rm.OnsiteTaxEstJPY || 0)} est. (paid onsite in JPY)</div>
                        ${rm.SpecialRequests ? `<div><strong class="text-ink">Requests:</strong> ${C.escHtml(rm.SpecialRequests)}</div>` : ''}
                      </div>

                      <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-stoneLine/70">
                        <button type="button" data-action="edit-hotel-room" data-key="${C.escHtml(rm.BookingKey)}" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-ink text-paper hover:opacity-90 cursor-pointer">
                          Edit / Confirm Details
                        </button>
                        <label class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-white hover:bg-sand text-ink border border-stoneLine cursor-pointer">
                          <span>📎 Upload PDF</span>
                          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml,.txt" data-action="upload-hotel-file" data-key="${C.escHtml(rm.BookingKey)}" class="hidden" />
                        </label>
                        ${rm.AttachmentURL ? `<a href="${C.escHtml(rm.AttachmentURL)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pine-light text-pine border border-pine-border">📄 View PDF ↗</a>` : ''}
                        ${gmailUrl ? `<a href="${C.escHtml(gmailUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-plum-light text-plum border border-plum-border">✉ Gmail ↗</a>` : ''}
                        <div class="ml-auto flex items-center gap-1.5">${renderLinksHtml(links, sid === 3)}</div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </section>
          `;
        }).join('')}
      </div>
    `;
  }

  // =========================================================================
  // MODULE 1: KISS MONTH-BY-MONTH TIMELINE + HOTEL VAULT
  // =========================================================================
  function renderHotelsVaultModule(container, app) {
    const C = global.TripDashboardCore;
    const bookings = app.state.hotelBookings || [];
    const fx = C.toNum(app.state.settings.fxRate, 123.57);
    const bw = app.state.bookingWindows || null;
    const stop7Code = (app.state.settings && app.state.settings.stop7ActiveCode) || '7A';
    const plan = C.parsePrepayPlanConfig(app.state.settings);
    const tl = C.evaluateFixedTimeline(bookings, bw, plan, fx);
    const viewMode = (app.ui && app.ui.hotelsViewMode) === 'stops' ? 'stops' : 'timeline';
    const probeStamp = bw && bw.generated_at_jst ? `Probed ${C.escHtml(bw.generated_at_jst)}` : 'Loading rates…';

    const groups = {};
    bookings.forEach((b) => {
      const sid = Number(b.StopID);
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(b);
    });
    const hotelSummary = viewMode === 'stops' ? C.computePlannedHotels(bookings, fx) : null;

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Minimal Calm Header -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 1 · 7 Stops · 14 Rooms</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Hotel Booking Timeline</h2>
            <p class="text-sm text-inkSoft mt-1 tabular-nums">
              <strong class="text-ink">${tl.counts.locked}/14</strong> rooms locked ·
              <strong class="text-pine">${tl.counts.paid}/14</strong> prepaid ·
              est. <strong class="text-pine">${tl.totals.totalMiles.toLocaleString('en-US')} mi</strong> (+S$${Math.round(tl.totals.totalNetBenefitSgd)} net @ ${tl.mileValueCents}c) ·
              <span class="text-inkMuted">${probeStamp}</span>
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-xl bg-white border border-stoneLine p-0.5 text-xs font-semibold">
              <button type="button" data-action="prepay-set-view" data-view="timeline"
                class="px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${viewMode === 'timeline' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">
                Timeline
              </button>
              <button type="button" data-action="prepay-set-view" data-view="stops"
                class="px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${viewMode === 'stops' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">
                Hotel Details &amp; Vault
              </button>
            </div>
            <span data-probe-btn-slot="hotels">${app.renderProbeButtonHtml ? app.renderProbeButtonHtml('hotels') : ''}</span>
          </div>
        </div>

        <!-- Live GitHub Actions Hotels Probe Progress Banner (auto-hides when idle) -->
        <div data-probe-slot="hotels">${app.renderProbeProgressHtml ? app.renderProbeProgressHtml('hotels') : ''}</div>

        ${viewMode === 'timeline'
          ? renderKissTimelineView(app, tl, bw, stop7Code)
          : renderHotelDetailsVault(app, bookings, groups, hotelSummary, bw, fx, stop7Code)}
      </div>
    `;
  }

  global.DashboardModules12 = {
    PIPELINE_STAGES,
    renderHotelsVaultModule,
    renderRadarModule: renderHotelsVaultModule,
  };
})(window);
