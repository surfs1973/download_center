/**
 * Hokkaido + Tokyo 2027 - Hotels Tab (Price Drop Watch, Room Types, Inline Edit + PDF Auto-Parse, 4-Card Tracker)
 * Exposes window.TabHotels. Zero pills, zero em dashes, zero GPS/Gmail clutter.
 */
(function (root) {
  'use strict';

  function shortOtaLabel(label) {
    const s = String(label || '');
    if (/japanican/i.test(s)) return 'JAPANiCAN';
    if (/ikyu/i.test(s)) return 'Ikyu';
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
    const totalDropJpy = drops.reduce((s, d) => s + d.dropJpy, 0);
    const totalJpy = metricsList.reduce((s, m) => s + m.effectiveJpy, 0);
    const totalPosted = C.round2(metricsList.reduce((s, m) => s + m.postedSgd, 0));
    const totalFxFee = C.round2(metricsList.reduce((s, m) => s + m.fxFeeSgd, 0));
    const buckets = K.computeBuckets(metricsList, plan);

    // Multi-drop expandable list
    const dropsListHtml = (drops.length > 0 && ui.dropsPanelOpen) ? `
      <div class="card-surface border-pine-border bg-pine-light overflow-hidden">
        <div class="px-4 py-2.5 border-b border-pine-border flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-pine-dark">
          <span>Active Live Price Drops (${drops.length} ${drops.length === 1 ? 'room' : 'rooms'})</span>
          <span class="tabular-nums">Total potential savings: -${C.formatJpy(totalDropJpy)} (${C.formatSgd(totalDropJpy / fx)})</span>
        </div>
        <div class="divide-y divide-pine-border">
          ${drops.map((d) => {
            const dLinks = getRoomBookingLinks(probeByStop[d.stopId], d.is3p, d.rm.OfficialURL, d.stopId);
            return `
            <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm bg-white/80">
              <div class="min-w-0">
                <strong class="text-ink">S${d.stopId} ${C.escHtml(d.rm.HotelName)}</strong>
                <span class="text-inkSoft"> · ${C.escHtml(d.groupLabel)}</span>
                <div class="text-xs text-inkMuted truncate">${C.escHtml(d.roomTypeLabel)}</div>
              </div>
              <div class="flex items-center gap-2 tabular-nums shrink-0">
                <span class="text-xs text-inkSoft">${C.formatJpy(d.actualJpy)} &rarr; <strong class="text-pine">${C.formatJpy(d.liveJpy)}</strong></span>
                <span class="px-2 py-0.5 rounded-sm text-xs font-semibold bg-pine text-white">-${C.formatJpy(d.dropJpy)}</span>
                ${dLinks.officialUrl ? `<a href="${C.escHtml(dLinks.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary px-2.5 py-1 rounded-md text-xs font-semibold">Rebook ↗</a>` : ''}
                <button type="button" class="btn-ghost px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer" data-action="jump-drop-room" data-key="${C.escHtml(d.bookingKey)}">Jump</button>
              </div>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    ` : '';

    // Top 3 KPI Strip
    const kpiHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="card-surface p-5">
          <div class="text-xs font-semibold uppercase tracking-wider text-inkMuted">Rooms Booked</div>
          <div class="mt-1 font-serif text-3xl text-ink tabular-nums">${lockedCount} <span class="text-lg text-inkMuted">/ ${metricsList.length}</span></div>
          <div class="mt-1 text-xs text-inkSoft">Next open: Nonokaze Feb 1, Tamanoyu May 1</div>
        </div>
        <button type="button" data-action="toggle-drops-panel" class="text-left card-surface p-5 ${drops.length ? 'bg-pine-light border-pine-border hover:bg-[#E3EFE8]' : ''} cursor-pointer transition-colors">
          <div class="text-xs font-semibold uppercase tracking-wider ${drops.length ? 'text-pine' : 'text-inkMuted'}">Price Drop Watch</div>
          <div class="mt-1 font-serif text-3xl ${drops.length ? 'text-pine' : 'text-ink'} tabular-nums">${drops.length ? '-' + C.formatJpy(totalDropJpy) : 'No Drops'}</div>
          <div class="mt-1 text-xs ${drops.length ? 'text-pine-dark font-medium' : 'text-inkSoft'}">${drops.length ? `${drops.length} of ${watchedCount} free-cancel ${watchedCount === 1 ? 'room' : 'rooms'} lower · Click to ${ui.dropsPanelOpen ? 'hide' : 'view'}` : `Monitoring ${watchedCount} free-cancel ${watchedCount === 1 ? 'room' : 'rooms'} nightly (prepaid excluded)`}</div>
        </button>
        <div class="card-surface p-5">
          <div class="text-xs font-semibold uppercase tracking-wider text-inkMuted">Total Hotels (Posted Est.)</div>
          <div class="mt-1 font-serif text-3xl text-ink tabular-nums">${C.formatSgd(totalPosted)}</div>
          <div class="mt-1 text-xs text-inkSoft tabular-nums">${C.formatJpy(totalJpy)} base + ${C.formatSgd(totalFxFee)} card FX fees</div>
        </div>
      </div>
      ${dropsListHtml}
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

        // Room type options (always include current label if not in probe options)
        const optItems = m.options.slice();
        const currentLabel = m.selectedOptionName || m.roomTypeLabel;
        const hasMatch = optItems.some((o) => String(o.name || '').trim().toLowerCase() === currentLabel.trim().toLowerCase());
        const roomSelectHtml = (!m.paid && optItems.length > 0)
          ? `
            <select class="field-input w-full" data-action="change-room-type" data-key="${C.escHtml(m.bookingKey)}" aria-label="Room type for ${C.escHtml(m.bookingKey)}">
              ${!hasMatch ? `<option value="${C.escHtml(currentLabel)}" selected>${C.escHtml(currentLabel)}</option>` : ''}
              ${optItems.map((o) => {
                const nm = String(o.name || '');
                const sel = (m.selectedOptionName ? m.selectedOptionName.toLowerCase() === nm.toLowerCase() : nm.toLowerCase() === currentLabel.toLowerCase());
                return `<option value="${C.escHtml(nm)}" ${sel ? 'selected' : ''}>${C.escHtml(nm)} (${C.formatJpy(o.total_jpy)})</option>`;
              }).join('')}
            </select>
          `
          : `<div class="text-sm text-inkSoft truncate" title="${C.escHtml(currentLabel)}">${C.escHtml(currentLabel)}</div>`;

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
        const liveLabel = m.liveJpy > 0
          ? (m.liveMode === 'live' ? 'Live: ' + C.formatJpy(m.liveJpy) : m.liveMode === 'partial' ? 'Probe partial' : 'Proxy: ' + C.formatJpy(m.liveJpy))
          : 'No probe data';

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

        return `
          <div id="room-row-${C.escHtml(m.bookingKey)}" class="border-t border-stoneLine px-4 py-4 sm:px-5 sm:py-5 space-y-3 transition-shadow">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-center">
              <div class="lg:col-span-4 min-w-0 space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-semibold text-ink">${C.escHtml(m.groupLabel)}</span>
                  <span class="px-2 py-0.5 rounded-sm text-xs font-medium ${statusCls}">${statusText}</span>
                  ${m.dropJpy > 0
                    ? (links.officialUrl
                      ? `<a href="${C.escHtml(links.officialUrl)}" target="_blank" rel="noopener noreferrer" title="Open room booking page to rebook" class="px-2 py-0.5 rounded-sm text-xs font-semibold bg-pine text-white hover:bg-pine-dark">Drop -${C.formatJpy(m.dropJpy)} ↗</a>`
                      : `<span class="px-2 py-0.5 rounded-sm text-xs font-semibold bg-pine text-white">Drop -${C.formatJpy(m.dropJpy)}</span>`)
                    : ''}
                </div>
                ${roomSelectHtml}
                ${utilLinks.length > 0 ? `<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-inkSoft">${utilLinks.join('<span class="text-stoneLine" aria-hidden="true">·</span>')}</div>` : ''}
              </div>

              <div class="lg:col-span-2 flex lg:block items-baseline justify-between gap-2">
                <div>
                  <div class="text-xs text-inkMuted">${m.paid ? 'Paid' : m.locked ? 'Locked' : 'Estimate'}</div>
                  <div class="text-base font-semibold text-ink tabular-nums">${C.formatJpy(m.effectiveJpy)}</div>
                </div>
                <div class="text-xs tabular-nums ${m.paid ? 'text-inkMuted' : (m.dropJpy > 0 ? 'text-pine font-semibold' : 'text-inkMuted')}">${m.paid ? 'Price watch off' : liveLabel}</div>
              </div>

              <div class="lg:col-span-3 grid grid-cols-2 gap-2">
                <select class="field-input w-full" data-action="change-room-month" data-key="${C.escHtml(m.bookingKey)}" aria-label="Charge month">
                  ${monthOpts}
                </select>
                <select class="field-input w-full ${ppvOnlineWarn ? 'border-amberWarm bg-amberWarm-light' : ''}" data-action="change-room-card" data-key="${C.escHtml(m.bookingKey)}" aria-label="Assigned card">
                  ${cardOpts}
                </select>
                ${ppvOnlineWarn ? `<div class="col-span-2 text-xs text-amberWarm">PPV online excludes hotels (0.4 mpd). Use Oct tap or another card.</div>` : ''}
              </div>

              <div class="lg:col-span-3 flex items-center justify-between lg:justify-end gap-3">
                <div class="lg:text-right">
                  <div class="text-xs text-inkMuted">${m.isManualSgd ? 'Billed S$' : 'Est. Posted'}</div>
                  <div class="text-base font-semibold text-ink tabular-nums">${C.formatSgd(m.postedSgd)}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${!m.paid ? `<button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${chartOpen ? 'bg-pine-light border-pine text-pine' : ''}" data-action="toggle-hotel-chart" data-key="${C.escHtml(m.bookingKey)}">Chart</button>` : ''}
                  <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${editOpen ? 'bg-sand border-ink' : ''}" data-action="toggle-hotel-edit" data-key="${C.escHtml(m.bookingKey)}">Edit</button>
                </div>
              </div>
            </div>

            ${chartOpen ? `
              <div class="soft-surface p-4 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span class="font-semibold text-ink">Price Trend · ${C.escHtml(histSeries && histSeries.label ? histSeries.label : m.roomTypeLabel)}</span>
                  ${histSeries && histSeries.points && histSeries.points.length
                    ? `<span class="text-inkSoft tabular-nums">Low: ${C.formatJpy(Math.min(...histSeries.points.map((p) => p.v)))} · High: ${C.formatJpy(Math.max(...histSeries.points.map((p) => p.v)))}</span>`
                    : ''}
                </div>
                ${histSeries && histSeries.points && histSeries.points.length >= 2
                  ? `<div class="h-44 w-full"><canvas id="${canvasId}"></canvas></div>`
                  : `<div class="py-6 text-center text-xs text-inkMuted">Not enough recorded price history points for this room yet.</div>`}
              </div>
            ` : ''}

            ${editOpen ? `
              <div class="soft-surface p-4 space-y-3" data-edit-drawer="${C.escHtml(m.bookingKey)}">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-semibold uppercase tracking-wider text-inkSoft">Edit Room (Auto-Saves)</span>
                  <div class="flex flex-wrap items-center gap-2">
                    ${m.attachmentUrl ? `<a href="${C.escHtml(m.attachmentUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost px-3 py-1.5 rounded-md text-xs font-semibold text-pine">Open PDF ↗</a>` : ''}
                    <label class="btn-ghost px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                      <span>Upload PDF (Auto-Parse)</span>
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml,.txt" data-action="upload-hotel-pdf" data-key="${C.escHtml(m.bookingKey)}" class="hidden" />
                    </label>
                  </div>
                </div>
                ${pdfStatusText ? `<div class="text-xs font-medium text-pine bg-pine-light border border-pine-border rounded-md px-3 py-2">${C.escHtml(pdfStatusText)}</div>` : ''}
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label class="block space-y-1">
                    <span class="text-xs text-inkSoft">Status</span>
                    <select class="field-input w-full" data-action="edit-hotel-status" data-key="${C.escHtml(m.bookingKey)}">
                      <option value="Waiting" ${m.status === 'Waiting' ? 'selected' : ''}>Waiting</option>
                      <option value="BookedFreeCancel" ${m.status === 'BookedFreeCancel' ? 'selected' : ''}>Booked (Free Cancel)</option>
                      <option value="PaidLocked" ${m.status === 'PaidLocked' ? 'selected' : ''}>Paid (Prepaid)</option>
                    </select>
                  </label>
                  <label class="block space-y-1">
                    <span class="text-xs text-inkSoft">Booking Ref</span>
                    <input type="text" class="field-input w-full tabular-nums" value="${C.escHtml(m.ref)}" placeholder="e.g. ABC123456" data-action="edit-hotel-ref" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                  <label class="block space-y-1">
                    <span class="text-xs text-inkSoft">Locked JPY</span>
                    <input type="number" min="0" step="1" class="field-input w-full tabular-nums" value="${m.actualJpy > 0 ? m.actualJpy : ''}" placeholder="${m.effectiveJpy}" data-action="edit-hotel-jpy" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                  <label class="block space-y-1">
                    <span class="text-xs text-inkSoft">Actual Posted S$ (fixes SGD)</span>
                    <input type="number" min="0" step="0.01" class="field-input w-full tabular-nums" value="${m.isManualSgd ? m.manualSgd.toFixed(2) : ''}" placeholder="${estPostedPlaceholder}" data-action="edit-hotel-sgd" data-key="${C.escHtml(m.bookingKey)}" />
                  </label>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-inkMuted">
                  <span>Free cancel cutoff: <strong class="text-inkSoft">${C.escHtml(m.cutoff || 'TBD')}</strong></span>
                  <span>Changes auto-save to Google Sheet when connected.</span>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      const allLocked = stopRooms.every((r) => r.locked);
      const statusLabel = allLocked ? 'Open & Locked' : meta.windowNote;

      return `
        <div class="card-surface overflow-hidden">
          <div class="px-4 sm:px-5 py-3.5 bg-paper flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span class="text-xs font-bold uppercase tracking-wider text-maple">Stop ${sid}</span>
              <h2 class="font-serif text-lg sm:text-xl font-medium text-ink">${C.escHtml(head.HotelName)}</h2>
              <span class="text-xs text-inkSoft">${C.escHtml(meta.dates)} · ${C.escHtml(meta.meal)}</span>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-xs">
              <span class="text-inkSoft font-medium">${C.escHtml(statusLabel)}</span>
            </div>
          </div>
          ${rowsHtml}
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
              <div class="text-xs font-semibold uppercase tracking-wider text-inkMuted">${C.escHtml(K.getMonthLabel(b.month))}</div>
              <div class="text-base font-semibold text-ink">${C.escHtml(b.card.fullName)}</div>
            </div>
            <span class="px-2 py-0.5 rounded-sm text-xs font-semibold shrink-0 ${badgeCls}">${C.escHtml(b.statusLabel)}</span>
          </div>

          ${cap > 0 ? `
            <div class="space-y-1">
              <div class="flex justify-between text-xs tabular-nums">
                <span class="text-inkSoft">Used: <strong class="text-ink">${C.formatSgd(b.totalSgd)}</strong></span>
                <span class="text-inkMuted">Cap: ${C.formatSgd(cap)}</span>
              </div>
              <div class="h-2 rounded-sm bg-sand overflow-hidden">
                <div class="h-full rounded-sm transition-all" style="width:${pct}%; background:${barColor};"></div>
              </div>
            </div>
          ` : `
            <div class="text-xs text-inkSoft tabular-nums">Assigned: <strong class="text-ink">${C.formatSgd(b.totalSgd)}</strong> · No monthly cap</div>
          `}

          ${b.warnText ? `<div class="text-xs text-amberWarm bg-amberWarm-light border border-amberWarm-border rounded-md px-2.5 py-1.5">${C.escHtml(b.warnText)}</div>` : ''}

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stoneLine text-xs">
            <label class="inline-flex items-center gap-1.5 text-inkSoft">
              <span>Pre-used S$</span>
              <input type="number" step="10" min="0" value="${b.preUsedSgd || ''}" placeholder="0" data-action="edit-preused" data-bucket="${C.escHtml(b.id)}" class="w-16 px-2 py-1 rounded-md border border-stoneLine bg-white text-right text-ink tabular-nums outline-none focus:border-pine" />
            </label>
            <div class="text-right tabular-nums text-inkSoft">
              FX ${C.formatSgd(b.fxFeeSgd)} · <strong class="text-ink">${b.miles.toLocaleString()} mi</strong>
            </div>
          </div>
          <div class="text-xs text-inkMuted">
            ${b.items.length ? b.items.map((m) => `S${m.stopId} ${m.is3p ? '3p' : '2p'}`).join(', ') : (b.preNote || 'No hotel rooms assigned')}
          </div>
          <div class="text-xs text-inkSoft border-t border-dashed border-stoneLine pt-1.5">${C.escHtml(b.formulaNote)}</div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      ${kpiHtml}
      <div class="space-y-4">${stopsHtml}</div>
      <div class="pt-4 space-y-4">
        <div>
          <h2 class="font-serif text-2xl font-medium text-ink">Card Limits &amp; FX Summary</h2>
          <p class="text-sm text-inkSoft">Assign any room's Month and Card above to check caps, FX fees, and exact miles math.</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">${bucketsHtml}</div>
      </div>
    `;

    pendingCharts.forEach((cfg) => {
      K.mountLineChart(cfg.canvasId, cfg.points, cfg.fx, cfg.lockedValue, cfg.labelText);
    });
  }

  root.TabHotels = { render, getRoomBookingLinks };
})(typeof window !== 'undefined' ? window : globalThis);
