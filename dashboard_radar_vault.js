/**
 * Hokkaido + Tokyo 2027 — Modules 1 & 2 UI Renderer
 * Module 1: Booking Action Radar & Countdown ("What Opens Next")
 * Module 2: Hotel Booking & Confirmation Vault (7 Stops × Dual-Room + Drive Uploads + Stop 7 Swapper)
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

  function classifyRadarStatus(item) {
    const raw = String(item.Status || '').toUpperCase();
    if (raw === 'BOOKED') return 'BOOKED';
    if (raw === 'OPEN_NOW' || item.EarliestOpenSGT === 'OPEN NOW') return 'OPEN_NOW';
    const d = global.TripDashboardCore.daysUntil(item.EarliestOpenSGT || item.EarliestOpenJST);
    if (d !== null && d <= 0) return 'OPEN_NOW';
    if (d !== null && d <= 30) return 'OPENS_SOON';
    return 'UPCOMING';
  }

  function statusBadgeHtml(cat) {
    if (cat === 'OPEN_NOW') return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amberWarm text-white"><span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>Open Now</span>';
    if (cat === 'OPENS_SOON') return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-maple/15 text-maple border border-maple/30">Opens Soon (≤30d)</span>';
    if (cat === 'BOOKED') return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pine text-white">✓ Booked</span>';
    return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-sand text-inkSoft border border-stoneLine">Upcoming</span>';
  }

  // =========================================================================
  // MODULE 1: BOOKING ACTION RADAR & COUNTDOWN
  // =========================================================================
  function renderRadarModule(container, app) {
    const C = global.TripDashboardCore;
    const items = (app.state.bookingRadar || []).slice();
    const filter = app.ui.radarFilter || 'ALL';
    const catFilter = app.ui.radarCatFilter || 'ALL';

    // Sort chronologically (Open Now first, then earliest open date, Booked last)
    items.sort((a, b) => {
      const ca = classifyRadarStatus(a);
      const cb = classifyRadarStatus(b);
      const rank = { OPEN_NOW: 0, OPENS_SOON: 1, UPCOMING: 2, BOOKED: 3 };
      if (rank[ca] !== rank[cb]) return rank[ca] - rank[cb];
      const da = String(a.EarliestOpenJST || '9999');
      const db = String(b.EarliestOpenJST || '9999');
      return da.localeCompare(db);
    });

    const counts = { ALL: items.length, OPEN_NOW: 0, OPENS_SOON: 0, UPCOMING: 0, BOOKED: 0 };
    items.forEach((it) => { counts[classifyRadarStatus(it)]++; });

    const filtered = items.filter((it) => {
      const st = classifyRadarStatus(it);
      if (filter !== 'ALL' && st !== filter) return false;
      if (catFilter !== 'ALL' && String(it.Category || '').toLowerCase() !== catFilter.toLowerCase()) return false;
      return true;
    });

    const probeMeta = app.state.bookingWindowsMeta;
    const probeStamp = probeMeta && probeMeta.generated_at_jst ? `Selenium verified: ${C.escHtml(probeMeta.generated_at_jst)}` : 'Pre-seeded from Selenium probe';

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header + Tamanoyu Critical Callout -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 1 · Chronological Release Radar</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">What opens next</h2>
            <p class="text-sm text-inkSoft mt-1">Rolling booking windows discovered via Selenium across Official sites, JAPANiCAN, Ikyu, SQ/ANA flights, Toyota JP, and JR Hokkaido — shown in both <strong>JST</strong> &amp; <strong>SGT</strong>.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-sand text-inkSoft border border-stoneLine">
              <span class="w-1.5 h-1.5 rounded-full bg-pine"></span>${probeStamp}
            </span>
            <button type="button" data-action="open-add-radar" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-pine hover:bg-pine-dark text-white transition-colors cursor-pointer">
              + Add Window
            </button>
          </div>
        </div>

        <!-- Tamanoyu Two-Tier Strategy Alert -->
        <div class="rounded-2xl bg-amberWarm-light/80 border border-amberWarm-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="space-y-1">
            <div class="flex items-center gap-2 text-xs font-semibold text-amberWarm uppercase tracking-wider">
              <span>⚠️ Highest-Priority Booking Window · Stop 3 Noboribetsu</span>
            </div>
            <p class="text-sm text-ink">
              <strong>Takinoya Bekkan Tamanoyu</strong> has only <strong>3 en-suite rooms</strong> in the entire ryokan.
              <strong>Priority 1:</strong> lock 1 en-suite Two-Room Jap-West for ${C.escHtml(app.state.settings.parent1Name)}/${C.escHtml(app.state.settings.parent2Name)} + ${C.escHtml(app.state.settings.sisterName)} (3p) first.
              <strong>Priority 2:</strong> try for the 2nd en-suite for ${C.escHtml(app.state.settings.meName)} &amp; ${C.escHtml(app.state.settings.bro2Name)} — if sold out, immediately grab a <em>regular non-ensuite room</em> and use the milky sulfur public / private bath!
            </p>
          </div>
          <button type="button" data-action="jump-tab" data-tab="hotels" class="shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amberWarm text-white hover:opacity-90 cursor-pointer">
            Open Stop 3 Vault →
          </button>
        </div>

        <!-- Status Filter Pills & Category Filter -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-stoneLine">
          <div class="flex flex-wrap gap-1.5">
            ${[
              ['ALL', `All (${counts.ALL})`],
              ['OPEN_NOW', `Open Now (${counts.OPEN_NOW})`],
              ['OPENS_SOON', `Opens Soon (${counts.OPENS_SOON})`],
              ['UPCOMING', `Upcoming (${counts.UPCOMING})`],
              ['BOOKED', `Booked (${counts.BOOKED})`],
            ].map(([k, lbl]) => `
              <button type="button" data-action="filter-radar" data-val="${k}" class="px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${filter === k ? 'bg-ink text-paper' : 'bg-white text-inkSoft hover:bg-sand border border-stoneLine'}">
                ${lbl}
              </button>
            `).join('')}
          </div>
          <div class="flex items-center gap-1.5 text-xs">
            <span class="text-inkMuted">Type:</span>
            <select data-action="filter-radar-cat" class="px-2.5 py-1.5 rounded-xl bg-white border border-stoneLine text-ink text-xs font-medium">
              ${['ALL', 'Hotel', 'Flight', 'Car', 'Train', 'Dining'].map((c) => `<option value="${c}" ${catFilter === c ? 'selected' : ''}>${c === 'ALL' ? 'All Categories' : c}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Timeline Cards -->
        <div class="space-y-3">
          ${filtered.length === 0 ? `
            <div class="rounded-2xl bg-white border border-stoneLine p-8 text-center text-sm text-inkMuted">
              No booking windows match this filter.
            </div>
          ` : filtered.map((it) => {
            const st = classifyRadarStatus(it);
            const dLeft = C.daysUntil(it.EarliestOpenSGT || it.EarliestOpenJST);
            const countdownTxt = st === 'BOOKED'
              ? 'Secured'
              : (st === 'OPEN_NOW' ? 'Bookable now' : (dLeft !== null ? `In ${dLeft} days` : 'Check window'));
            const isStop7Candidate = String(it.ItemID || '').includes('7C');
            return `
              <div class="rounded-2xl bg-white border ${st === 'OPEN_NOW' ? 'border-amberWarm/60 shadow-sm' : 'border-stoneLine'} p-4 sm:p-5 transition-all hover:border-ink/30">
                <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div class="space-y-1.5 min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      ${statusBadgeHtml(st)}
                      <span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold uppercase tracking-wider bg-sand text-inkSoft">${C.escHtml(it.Category || 'Hotel')}${it.StopID ? ' · Stop ' + C.escHtml(it.StopID) : ''}</span>
                      ${isStop7Candidate ? '<span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-plum-light text-plum border border-plum-border">Pending Sister Decision</span>' : ''}
                      <span class="text-xs font-medium text-inkMuted tabular-nums">${C.escHtml(it.TargetCheckIn || '')}${it.TargetCheckOut ? ' → ' + C.escHtml(it.TargetCheckOut) : ''}</span>
                    </div>
                    <h3 class="font-serif text-lg sm:text-xl font-medium text-ink">${C.escHtml(it.Title)}</h3>
                    <div class="text-xs text-inkSoft leading-relaxed">
                      <strong class="text-ink">Target Rooms / Specs:</strong> ${C.escHtml(it.RoomTarget || '—')}
                    </div>
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-inkSoft pt-0.5">
                      <span><strong class="text-ink">Channel:</strong> ${C.escHtml(it.Channel || '—')}</span>
                      ${it.LastBookableObserved ? `<span><strong class="text-ink">Selenium Max Observed:</strong> <code class="px-1.5 py-0.5 rounded bg-sand text-[11px]">${C.escHtml(it.LastBookableObserved)}</code></span>` : ''}
                      ${it.WindowRule ? `<span><strong class="text-ink">Rule:</strong> ${C.escHtml(it.WindowRule)}</span>` : ''}
                    </div>
                    ${it.BackupOption ? `<div class="text-xs text-amberWarm bg-amberWarm-light/60 border border-amberWarm-border/60 rounded-lg px-2.5 py-1.5 mt-1"><strong>Backup / Fallback:</strong> ${C.escHtml(it.BackupOption)}</div>` : ''}
                    ${it.Notes ? `<p class="text-xs text-inkMuted pt-0.5">${C.escHtml(it.Notes)}</p>` : ''}
                  </div>

                  <div class="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 shrink-0 lg:min-w-[215px] pt-2 lg:pt-0 border-t lg:border-t-0 border-stoneLine">
                    <div class="text-left lg:text-right">
                      <div class="text-[11px] uppercase tracking-wider font-semibold ${st === 'OPEN_NOW' ? 'text-amberWarm' : 'text-maple'}">${countdownTxt}</div>
                      <div class="text-sm font-semibold text-ink tabular-nums mt-0.5">${C.escHtml(it.EarliestOpenSGT || 'TBD')}</div>
                      ${it.EarliestOpenJST && it.EarliestOpenJST !== it.EarliestOpenSGT ? `<div class="text-[11px] text-inkMuted tabular-nums">${C.escHtml(it.EarliestOpenJST)}</div>` : ''}
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      ${it.ChannelURL ? `<a href="${C.escHtml(it.ChannelURL)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine hover:bg-pine-dark text-white transition-colors">Book / Check ↗</a>` : ''}
                      <button type="button" data-action="toggle-radar-booked" data-id="${C.escHtml(it.ItemID)}" class="px-2.5 py-1.5 rounded-xl text-xs font-medium border border-stoneLine bg-white hover:bg-sand text-ink cursor-pointer">
                        ${st === 'BOOKED' ? 'Re-open' : 'Mark Booked'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODULE 2: HOTEL BOOKING & CONFIRMATION VAULT (7 STOPS × DUAL-ROOM)
  // =========================================================================
  function renderHotelsVaultModule(container, app) {
    const C = global.TripDashboardCore;
    const bookings = app.state.hotelBookings || [];
    const fx = C.toNum(app.state.settings.fxRate, 123.57);
    const hotelSummary = C.computePlannedHotels(bookings, fx, app.state.settings.brothersAbsorbTokyoTwin);
    const activeStop7 = app.state.settings.stop7ActiveCode || '7A';

    // Group by StopID 1..7
    const groups = {};
    bookings.forEach((b) => {
      const sid = Number(b.StopID);
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(b);
    });

    const bookedCount = bookings.filter((b) => ['BookedFreeCancel', 'Rechecked', 'PaidLocked'].includes(b.Status)).length;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 2 · 7 Stops · 14 Rooms (Strict Mode 2 · 3+2)</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Hotel Booking &amp; Confirmation Vault</h2>
            <p class="text-sm text-inkSoft mt-1">Track both rooms per stop, pipeline stage, free-cancellation deadlines, onsite taxes, Gmail tags, and private Google Drive PDF/screenshot confirmations.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1.5 rounded-full text-xs font-semibold bg-pine-light text-pine border border-pine-border tabular-nums">
              ${bookedCount} / ${bookings.length} Rooms Booked
            </span>
            <span class="px-3 py-1.5 rounded-full text-xs font-medium bg-sand text-inkSoft border border-stoneLine tabular-nums">
              Est. Onsite Taxes: ${C.formatJpy(hotelSummary.onsiteTaxTotalJPY)} (${C.formatSgd(hotelSummary.onsiteTaxTotalSGD)})
            </span>
          </div>
        </div>

        <!-- Stop Cards -->
        <div class="space-y-5">
          ${Object.keys(groups).map(Number).sort((a, b) => a - b).map((sid) => {
            const pair = groups[sid];
            const primary = pair[0] || {};
            const stopEval = hotelSummary.stops.find((s) => s.stopId === sid) || {};
            const isStop3 = sid === 3;
            const isStop7 = sid === 7;
            const parentsRoom = pair.find((r) => String(r.RoomGroup).toLowerCase().includes('parent'));
            const brothersRoom = pair.find((r) => !String(r.RoomGroup).toLowerCase().includes('parent'));

            return `
              <section class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-[0_1px_6px_rgba(30,33,31,0.03)]">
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
                      ${C.escHtml(primary.HotelNameJP)} · MapCode <code class="px-1.5 py-0.5 rounded bg-white border border-stoneLine text-ink">${C.escHtml(primary.MapCode || '—')}</code> · Check-in ${C.escHtml(primary.CheckInTime || '15:00')} / Out ${C.escHtml(primary.CheckOutTime || '11:00')}
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    ${isStop7 ? `
                      <div class="inline-flex p-0.5 rounded-xl bg-white border border-stoneLine text-xs">
                        <button type="button" data-action="swap-stop7" data-code="7A" class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${activeStop7 === '7A' ? 'bg-pine text-white' : 'text-inkSoft hover:text-ink'}">7A Gracery</button>
                        <button type="button" data-action="swap-stop7" data-code="7C" class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${activeStop7 === '7C' ? 'bg-plum text-white' : 'text-inkSoft hover:text-ink'}">7C Sotetsu (2 Baths)</button>
                      </div>
                    ` : ''}
                    <div class="text-right px-3 py-1.5 rounded-xl bg-white border border-stoneLine">
                      <div class="text-[10px] uppercase tracking-wider text-inkMuted">Stop Total (${stopEval.hasActual ? 'Actual/Proj' : 'Planned'})</div>
                      <div class="text-sm font-semibold text-ink tabular-nums">${C.formatJpy(stopEval.actualOrProjJPY || 0)} · ${C.formatSgd((stopEval.actualOrProjJPY || 0) / fx)}</div>
                    </div>
                  </div>
                </div>

                ${isStop3 ? `
                  <div class="px-4 sm:px-6 py-2.5 bg-amberWarm-light/60 border-b border-amberWarm-border/60 text-xs text-amberWarm flex flex-wrap items-center justify-between gap-2">
                    <span><strong>Tamanoyu 2-Tier Rule:</strong> Book <strong>Parents+Sister en-suite</strong> first; if 2nd en-suite is gone, toggle fallback on Brothers’ room for regular non-ensuite + public bath.</span>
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
                            <div class="text-sm font-semibold text-ink mt-0.5">${C.escHtml(rm.RoomType)}</div>
                          </div>
                          <select data-action="quick-hotel-status" data-key="${C.escHtml(rm.BookingKey)}" class="text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer ${stMeta.cls}">
                            ${PIPELINE_STAGES.map((ps) => `<option value="${ps.id}" ${rm.Status === ps.id ? 'selected' : ''}>${ps.label}</option>`).join('')}
                          </select>
                        </div>

                        <!-- Financials & Channel Grid -->
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-paper rounded-xl p-3 border border-stoneLine/70">
                          <div>
                            <div class="text-[10px] uppercase tracking-wider text-inkMuted">Booking Ref</div>
                            <div class="font-semibold text-ink tabular-nums mt-0.5 truncate">${C.escHtml(rm.BookingRef || 'Not booked yet')}</div>
                          </div>
                          <div>
                            <div class="text-[10px] uppercase tracking-wider text-inkMuted">${Number(rm.ActualJPY) > 0 ? 'Actual JPY' : 'Planned JPY'}</div>
                            <div class="font-semibold text-ink tabular-nums mt-0.5">${C.formatJpy(effJPY)} <span class="text-inkMuted font-normal">(${C.formatSgd(effSGD)})</span></div>
                          </div>
                          <div>
                            <div class="text-[10px] uppercase tracking-wider text-inkMuted">Payment</div>
                            <div class="font-medium text-ink mt-0.5 truncate">${C.escHtml(rm.PaymentTiming === 'PayNow' ? 'Pay Now' : 'Pay at Property')} · ${C.escHtml(rm.PaymentMode || 'TBD')}</div>
                          </div>
                        </div>

                        <!-- Metadata Details -->
                        <div class="space-y-1 text-xs text-inkSoft">
                          <div><strong class="text-ink">Channel / Login:</strong> ${C.escHtml(rm.Channel)} · ${C.escHtml(rm.MemberAccount)}</div>
                          <div><strong class="text-ink">Free Cancel Cutoff:</strong> <span class="text-maple font-medium">${C.escHtml(rm.FreeCancelCutoff || 'Verify on booking')}</span></div>
                          <div><strong class="text-ink">Onsite Tax Reminder:</strong> ${C.formatJpy(rm.OnsiteTaxEstJPY || 0)} est. (paid onsite in JPY)</div>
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
                          ${rm.OfficialURL ? `<a href="${C.escHtml(rm.OfficialURL)}" target="_blank" rel="noopener" class="ml-auto text-xs font-medium text-pine hover:underline">Booking Page ↗</a>` : ''}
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
    classifyRadarStatus,
    renderRadarModule,
    renderHotelsVaultModule,
  };
})(window);
