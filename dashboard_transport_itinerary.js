/**
 * Hokkaido + Tokyo 2027 — Modules 3 & 4 UI Renderer
 * Module 3: Flights (SQ 634 / NH 53 / NH 54 / SQ 633), Hokkaido Self-Drive Hub & Hokuto Train
 * Module 4: Wanderlog-Synced 17-Day Itinerary + Real Zero-Cost Google Maps Right Pane
 */
(function (global) {
  'use strict';

  const DRIVE_LEGS = [
    { day: 'Day 2 · Oct 16', leg: 'New Chitose Airport (CTS) → Furano (La Vista)', dist: '~120 km', time: '2h 15m', mapCode: '349 032 238*72', parking: 'La Vista ¥1,000/nt', note: 'Pick up ~10:30 after NH 53 (09:30); ample light before 16:40 sunset!' },
    { day: 'Day 3 · Oct 17', leg: 'Furano ↔ Biei Loop (Blue Pond · Shirahige · Shikisai)', dist: '~95 km', time: 'Full day', mapCode: '349 568 888*00', parking: 'Blue Pond ¥500', note: 'Peak autumn colors; wrap outdoor drives before ~16:15' },
    { day: 'Day 4 · Oct 18', leg: 'Furano → Noboribetsu (Tamanoyu)', dist: '~210 km', time: '3h 15m', mapCode: '603 288 308*44', parking: 'Free onsite', note: 'Doto/Doo Expwy (covered by HEP); arrive ≤17:30 for Kaiseki dinner' },
    { day: 'Day 6 · Oct 20', leg: 'Noboribetsu → Lake Toya (Nonokaze Club)', dist: '~55 km', time: '1h 00m', mapCode: '321 519 422*03', parking: 'Free onsite', note: 'Take scenic Orofure Pass (autumn koyo! Check studless tires if frosty)' },
    { day: 'Day 8 · Oct 22', leg: 'Lake Toya → Hakodate (Drop Bags → Return Car)', dist: '~165 km', time: '2h 30m', mapCode: '86 072 197*25', parking: 'Car returned!', note: 'Refuel full tank near Hakodate Station before drop-off (~15:00)' },
  ];

  // =========================================================================
  // MODULE 3: FLIGHTS, TRANSPORT & HOKKAIDO SELF-DRIVE HUB
  // =========================================================================
  function renderTransportModule(container, app) {
    const C = global.TripDashboardCore;
    const rows = app.state.flightsTransport || [];
    const flights = rows.filter((r) => r.Type === 'IntlFlight' || r.Type === 'DomFlight');
    const flt1 = flights.find((f) => f.LegID === 'FLT_1') || flights[0] || {};
    const car = rows.find((r) => r.Type === 'RentalCar') || {};
    const train = rows.find((r) => r.Type === 'Train') || {};
    const bw = app.state.bookingWindows || {};
    const rc = bw.rental_car || {};
    const rl = bw.rail || {};
    const fx = C.toNum(app.state.settings.fxRate, 123.57) || 123.57;
    const carLiveSGD = String(car.CostCurrency || 'JPY').toUpperCase() === 'JPY' ? C.round2(C.toNum(car.CostAmount, 115000) / fx) : C.toNum(car.CostSGD, 930);
    const trnLiveSGD = String(train.CostCurrency || 'JPY').toUpperCase() === 'JPY' ? C.round2(C.toNum(train.CostAmount, 48850) / fx) : C.toNum(train.CostSGD, 395);
    const isBooked = (st) => ['Booked', 'Confirmed'].includes(String(st || ''));
    const carProviders = C.CAR_RENTAL_PROVIDERS || [];
    const carWin = app.state.carRentalWindows || null;
    const carWinProviders = (carWin && carWin.providers) || {};
    const curVendorLow = String(car.CarrierOrVendor || '').toLowerCase();
    const activeProviderId = car.CarActiveProviderId || (carProviders.find((p) => curVendorLow.includes(p.id) || (p.id === 'jr' && curVendorLow.includes('ekiren'))) || {}).id || '';
    const activeVariantKey = car.CarActiveVariantKey || '';
    const carBreakdown = car.CarBreakdown || null;
    const carIsLive = car.CarPriceSource === 'live_official';
    const carIsManual = car.CarPriceSource === 'manual';
    const carStatusPill = isBooked(car.Status)
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine text-white">✓ Booked</span>'
      : carIsManual
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-plum-light text-plum border border-plum-border">🔒 Custom Locked Estimate</span>'
        : carIsLive
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine text-white">● LIVE Oct 16–22, 2027</span>'
          : `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border tabular-nums">Est. based on ${C.escHtml(car.CarProxyDates || '6 mo proxy')} · Opens ${C.escHtml(car.CarEarliestOpenSgt || rc.earliest_open_sgt || '2027-04-15 23:00 SGT')}</span>`;
    const fltTotal5PaxSGD = C.toNum(flt1.CostSGD, 0) || C.toNum(flt1.CostAmount, 0) || 6997.5;
    const fltPerAdultSGD = C.round2(fltTotal5PaxSGD / 5);
    const flt3SiblingsSGD = C.round2(fltPerAdultSGD * 3);
    const fltWin = app.state.flightWindows || null;
    const fltSel = C.parseFlightSelection ? C.parseFlightSelection(app.state.settings) : {};
    const fltPricing = (fltWin && C.computeFlightSelectionPricing) ? C.computeFlightSelectionPricing(fltWin, fltSel) : null;
    const fltIsBooked = isBooked(flt1.Status);
    const fltIsManual = !fltIsBooked && flt1.FlightPriceSource === 'manual';
    const fltIsLive = !fltIsBooked && !fltIsManual && Boolean(fltPricing && fltPricing.isLive);
    const fltHasCustomLegPick = Boolean(fltSel && fltSel.legs && Object.keys(fltSel.legs).length > 0);
    const fltHasProbe = Boolean(fltWin && (fltWin.generated_at_sgt || fltWin.generated_at_jst));
    const fltProbeStamp = fltIsLive
      ? `Flights probed: ${C.escHtml(fltWin.generated_at_sgt || fltWin.generated_at_jst)}`
      : (fltHasProbe ? `Quote date: ${C.escHtml(fltWin.generated_at_sgt || fltWin.generated_at_jst)}` : 'No flight probe yet');
    const fltStatusPill = fltIsBooked
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine text-white">✓ Booked</span>'
      : fltIsManual
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-plum-light text-plum border border-plum-border">🔒 Custom Locked Fare</span>'
        : fltIsLive
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine text-white">● LIVE SIA Economy Value</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amberWarm text-white">● Window Open · Seeded Quote</span>';
    const fmtSignedSgd = (v) => {
      const n = C.round2(C.toNum(v, 0));
      if (Math.abs(n) < 0.005) return '±S$0';
      return `${n > 0 ? '+' : '−'}${C.formatSgd(Math.abs(n))}`;
    };
    const fltLegsMap = {};
    if (fltWin && Array.isArray(fltWin.legs)) {
      fltWin.legs.forEach((lg) => { if (lg && lg.leg_id) fltLegsMap[lg.leg_id] = lg; });
    }
    const carHasProbe = !!(carWin && carWin.generated_at_jst);
    const carProbeStamp = carHasProbe ? `Selenium probed: ${C.escHtml(carWin.generated_at_jst)}` : 'Loading live probe…';

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 2 · Air, Road &amp; Rail Logistics</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Flights, Self-Drive &amp; Train Hub</h2>
            <p class="text-sm text-inkSoft mt-1">Single Singapore Airlines multi-city ticket (4 non-stop legs · Economy Value), nightly-probed 7-day Hokkaido MPV rental (CTS → Hakodate Station · 5 pax + 6 suitcases · EN vs JP), and Limited Express Hokuto train.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1.5 rounded-full text-xs font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border tabular-nums">
              SQ Multi-City: ${C.formatSgd(flt3SiblingsSGD)} (3 Siblings) · ${C.formatSgd(fltPerAdultSGD)}/pax
            </span>
          </div>
        </div>

        <!-- Multi-City Flight Itinerary Summary Banner -->
        <div id="transport-flights" class="scroll-mt-32 rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[11px] uppercase tracking-wider font-semibold text-pine">Single Multi-City Ticket · Singapore Airlines Website (4 Non-Stop Legs · Economy Value)</span>
                ${fltStatusPill}
              </div>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Singapore ⇄ Tokyo Haneda (HND) ⇄ Sapporo (CTS)</h3>
              <p class="text-xs text-inkSoft mt-0.5">Book all 4 non-stop legs together as one <strong>Multi-City Economy Value itinerary on singaporeair.com</strong> (5 adults searched directly). Select any timing below to see live total &amp; per-adult fare impact.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-medium bg-sand text-inkSoft border border-stoneLine tabular-nums">
                <span class="w-1.5 h-1.5 rounded-full ${fltIsLive ? 'bg-pine' : 'bg-amberWarm'}"></span>${fltProbeStamp}
              </span>
              <span data-probe-btn-slot="flights">${app.renderProbeButtonHtml ? app.renderProbeButtonHtml('flights') : ''}</span>
              <button type="button" data-action="refresh-flight-probe" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-sand text-ink border border-stoneLine cursor-pointer" title="Reload latest flight_windows_2027.json from main branch (GitHub Actions or local SIA probe)">
                ↻ Refresh JSON
              </button>
              <a href="https://www.singaporeair.com/en_UK/sg/plan-travel/yourbooking/book-flights/" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine hover:bg-pine-dark text-white">
                <span class="px-1 py-0.2 rounded text-[9px] uppercase bg-white/20">Official</span>SQ Multi-City Booking ↗
              </a>
              <button type="button" data-action="edit-multicity-flights" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-ink text-paper hover:opacity-90 cursor-pointer">
                Edit Multi-City Ticket
              </button>
            </div>
          </div>

          <!-- Live GitHub Actions Flights Probe Progress Banner (auto-hides when idle) -->
          <div data-probe-slot="flights">${app.renderProbeProgressHtml ? app.renderProbeProgressHtml('flights') : ''}</div>

          <!-- Unified Multi-City Ticket Summary Bar -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-sand/50 rounded-xl p-3.5 border border-stoneLine">
            <div>
              <span class="text-inkMuted block text-[10px] uppercase">Shared Multi-City PNR</span>
              <strong class="font-mono text-ink text-sm">${C.escHtml(flt1.PNR || 'Pending booking')}</strong>
              <div class="text-[10.5px] text-inkSoft mt-0.5">${C.escHtml((fltWin && fltWin.fare_family) || 'Economy Value')} · 5 Adults</div>
            </div>
            <div>
              <span class="text-inkMuted block text-[10px] uppercase">5 Adults Total (SIA Quote)</span>
              <strong class="text-ink text-sm tabular-nums">${C.formatSgd(fltTotal5PaxSGD)}</strong> <span class="text-inkMuted tabular-nums">(${C.formatSgd(fltPerAdultSGD)}/adult)</span>
              ${fltPricing && !fltIsManual && !fltIsBooked ? `
                <div class="text-[10.5px] text-inkSoft tabular-nums mt-0.5">
                  Base ${C.formatSgd(fltPricing.baseTotalSgd)} ${fltPricing.totalDeltaSgd === 0 ? '· Base timings' : `${fmtSignedSgd(fltPricing.totalDeltaSgd)} leg Δ`}
                </div>
              ` : ''}
            </div>
            <div>
              <span class="text-inkMuted block text-[10px] uppercase">3 Siblings Share (Parents Self-Paid)</span>
              <strong class="text-pine text-sm tabular-nums">${C.formatSgd(flt3SiblingsSGD)}</strong> <span class="text-inkMuted tabular-nums">(${C.formatSgd(fltPerAdultSGD)}/sibling)</span>
              <div class="text-[10.5px] text-inkSoft mt-0.5">3,294 KrisFlyer mi/pax · Chg S$70 / Cancel S$200</div>
            </div>
            <div class="flex flex-wrap items-center gap-2 sm:justify-end">
              ${(fltIsManual || fltHasCustomLegPick) && !fltIsBooked ? `
                <button type="button" data-action="reset-flight-selection" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-sand text-maple border border-maple/30 cursor-pointer">
                  ${fltIsManual ? 'Unlock Live SIA Fare' : 'Reset Base Timings'}
                </button>
              ` : ''}
              <label class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white hover:bg-sand border border-stoneLine cursor-pointer">
                📎 Upload Multi-City E-Ticket
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml" data-action="upload-transport-file" data-id="${C.escHtml(flt1.LegID || 'FLT_1')}" class="hidden" />
              </label>
              ${flt1.AttachmentURL ? `<a href="${C.escHtml(flt1.AttachmentURL)}" target="_blank" rel="noopener" class="text-[11px] font-semibold text-pine hover:underline">📄 View Ticket ↗</a>` : ''}
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${flights.map((f, idx) => {
              const legObj = fltLegsMap[f.LegID] || null;
              const legOpts = (legObj && C.getFlightLegOptions) ? C.getFlightLegOptions(legObj) : [];
              const pickedOpt = (fltPricing && fltPricing.pickedByLeg && fltPricing.pickedByLeg[f.LegID]) || null;
              const activeOptId = f.FlightActiveOptionId || (pickedOpt && pickedOpt.option_id) || '';
              const legDeltaTot = pickedOpt ? C.toNum(pickedOpt.delta_total_sgd, 0) : 0;
              const legDeltaPax = pickedOpt ? C.toNum(pickedOpt.delta_per_adult_sgd, 0) : 0;
              const deltaBadgeCls = Math.abs(legDeltaTot) < 0.005
                ? 'bg-sand text-inkSoft border-stoneLine'
                : (legDeltaTot > 0
                  ? 'bg-maple/10 text-maple border-maple/25'
                  : 'bg-pine-light text-pine border-pine-border');

              return `
              <div class="rounded-xl bg-paper border border-stoneLine p-4 space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-ink text-paper">Leg ${idx + 1}</span>
                      <span class="text-xs font-semibold text-maple">${C.escHtml(f.Date)}</span>
                      ${legOpts.length > 0 && !fltIsBooked && !fltIsManual ? `
                        <span class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold border tabular-nums ${deltaBadgeCls}">
                          ${Math.abs(legDeltaTot) < 0.005 ? 'Base fare (±S$0)' : `${fmtSignedSgd(legDeltaTot)} (${fmtSignedSgd(legDeltaPax)}/pax)`}
                        </span>
                      ` : ''}
                    </div>
                    <h4 class="font-serif text-lg font-medium text-ink mt-1">${C.escHtml(f.Route)}</h4>
                    <div class="text-xs font-semibold text-pine">${C.escHtml(f.FlightOrModel)}</div>
                  </div>
                  <button type="button" data-action="edit-transport" data-id="${C.escHtml(f.LegID)}" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-stoneLine hover:bg-sand cursor-pointer">Edit Leg</button>
                </div>

                ${!fltIsBooked && legOpts.length > 0 ? `
                  <div class="rounded-lg bg-white border border-stoneLine/80 p-2.5 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <label class="text-[10px] uppercase tracking-wider font-semibold text-inkMuted">Economy Value Non-Stop Timing (${legOpts.length} option${legOpts.length === 1 ? '' : 's'})</label>
                      ${fltIsLive ? '<span class="text-[10px] font-semibold text-pine">Live SIA</span>' : '<span class="text-[10px] text-inkMuted">Run PC probe for all timings</span>'}
                    </div>
                    <select data-action="pick-flight-leg" data-leg="${C.escHtml(f.LegID)}" class="w-full px-2.5 py-1.5 rounded-lg text-[11.5px] bg-paper border border-stoneLine text-ink font-medium cursor-pointer">
                      ${legOpts.map((opt) => {
                        const dt = C.round2(C.toNum(opt.delta_total_sgd, 0));
                        const dp = opt.delta_per_adult_sgd !== undefined ? C.round2(C.toNum(opt.delta_per_adult_sgd, 0)) : C.round2(dt / 5);
                        const deltaTxt = Math.abs(dt) < 0.005
                          ? 'Base (±S$0)'
                          : `${fmtSignedSgd(dt)} (${fmtSignedSgd(dp)}/pax)`;
                        const arrNext = opt.next_day ? '+1d' : '';
                        const routeAirports = (opt.dep_airport && opt.arr_airport) ? `${opt.dep_airport}→${opt.arr_airport}` : '';
                        const dur = opt.duration ? ` · ${opt.duration}` : '';
                        const label = `${opt.flight_number || opt.option_id} · ${opt.dep_time || ''}→${opt.arr_time || ''}${arrNext} ${routeAirports}${dur} · ${deltaTxt}`;
                        return `<option value="${C.escHtml(opt.option_id)}" ${opt.option_id === activeOptId ? 'selected' : ''}>${C.escHtml(label)}</option>`;
                      }).join('')}
                    </select>
                  </div>
                ` : ''}

                <div class="grid grid-cols-2 gap-2 text-xs bg-white rounded-lg p-2.5 border border-stoneLine/70">
                  <div>
                    <div class="text-[10px] uppercase text-inkMuted">Departure</div>
                    <div class="font-semibold text-ink tabular-nums">${C.escHtml(f.DepTime)}</div>
                    <div class="text-[11px] text-inkSoft">${C.escHtml(f.TerminalOrPickup)}</div>
                  </div>
                  <div>
                    <div class="text-[10px] uppercase text-inkMuted">Arrival</div>
                    <div class="font-semibold text-ink tabular-nums">${C.escHtml(f.ArrTime)}</div>
                    <div class="text-[11px] text-inkSoft">${C.escHtml(f.Dropoff)}</div>
                  </div>
                </div>

                <div class="space-y-1 text-xs text-inkSoft">
                  <div><strong class="text-ink">PNR:</strong> <span class="font-mono text-ink">${C.escHtml(f.PNR || flt1.PNR || 'Pending booking')}</span></div>
                  <div><strong class="text-ink">Baggage:</strong> ${C.escHtml(f.BaggageOrLuggage)}</div>
                  <div><strong class="text-ink">Seats &amp; Miles:</strong> ${C.escHtml(f.SeatOrOptions)}</div>
                </div>
              </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Hokkaido Self-Drive Hub (CTS -> Hakodate Station · Nightly EN vs JP Official Probe) -->
        <div id="transport-car" class="scroll-mt-32 rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[11px] uppercase tracking-wider font-semibold text-maple">Hokkaido Self-Drive · 6d 4.5h / 7 Billing Days (Oct 16 10:30 → Oct 22 15:00)</span>
                ${carStatusPill}
              </div>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">${C.escHtml(car.CarrierOrVendor || 'Hokkaido 8-Seater MPV (CTS → Hakodate Station)')}</h3>
              <p class="text-xs text-inkSoft mt-0.5">${C.escHtml(car.FlightOrModel || '7–8 Seater MPV (Noah / Voxy / Serena / Alphard · 5 adults + 6 suitcases · 2WD)')}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-sand text-inkSoft border border-stoneLine tabular-nums">
                <span class="w-1.5 h-1.5 rounded-full ${carHasProbe ? 'bg-pine' : 'bg-amberWarm'}"></span>${carProbeStamp}
              </span>
              <span data-probe-btn-slot="cars">${app.renderProbeButtonHtml ? app.renderProbeButtonHtml('cars') : ''}</span>
              <button type="button" data-action="edit-transport" data-id="${C.escHtml(car.LegID || 'CAR_1')}" class="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-ink text-paper hover:opacity-90 cursor-pointer">
                Edit Car / Vendor / Price
              </button>
            </div>
          </div>

          <div data-probe-slot="cars-inline">${app.renderProbeProgressHtml ? app.renderProbeProgressHtml('cars') : ''}</div>

          <!-- Multi-Vendor Hakodate Station Live EN vs JP Comparison & Interactive Variant Picker -->
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-semibold text-ink">Compare ${carProviders.length} Official Providers with Hakodate Station Drop-Off <span class="text-inkMuted font-normal">(All-in 2WD totals: Base + Model + One-Way + CDW &amp; NOC Full Cover + ETC · Excludes HEP &amp; Winter Tires)</span></span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              ${carProviders.map((p) => {
                const isActive = activeProviderId === p.id;
                const sp = carWinProviders[p.id] || null;
                const jpP = sp && sp.jp ? sp.jp : null;
                const enP = sp && sp.en ? sp.en : null;
                const jpMin = jpP && jpP.cheapestTotalJpy ? jpP.cheapestTotalJpy : null;
                const enMin = enP && enP.cheapestTotalJpy ? enP.cheapestTotalJpy : null;
                const gapJpy = sp && sp.enTaxGapJpy != null ? sp.enTaxGapJpy : null;
                const gapPct = sp && sp.enTaxPct != null ? sp.enTaxPct : null;
                const isProvLive = sp && sp.status === 'live';
                const maxRet = (jpP && jpP.maxReturnDate) || (enP && enP.maxReturnDate) || '';
                const proxyDates = (jpP && jpP.proxyDates) || (enP && enP.proxyDates) || '';
                const earliestOpen = (jpP && jpP.earliestOpenSgt) || (enP && enP.earliestOpenSgt) || p.windowLabel;
                const allVars = sp ? C.getCarProviderVariants(sp) : [];
                const jpUrl = (jpP && jpP.url) || p.officialUrl;
                const enUrl = (enP && enP.url) || p.altUrl || p.officialUrl;

                return `
                  <div class="rounded-xl p-4 border flex flex-col justify-between gap-3 transition-colors ${isActive ? 'bg-pine-light/40 border-pine shadow-xs' : 'bg-paper border-stoneLine'}">
                    <div class="space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <div>
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="font-semibold text-ink text-[13.5px]">${C.escHtml(sp ? sp.name : p.shortName)}</span>
                            ${isProvLive
                              ? '<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-pine text-white">● LIVE Oct 2027</span>'
                              : `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">Est. (${C.escHtml(proxyDates || 'Proxy')})</span>`
                            }
                          </div>
                          <div class="text-[11px] font-medium text-pine mt-0.5">${C.escHtml(p.hakodateWalk)} · <span class="text-inkMuted font-normal tabular-nums">Window max: ${C.escHtml(maxRet || p.windowLabel)}</span></div>
                        </div>
                        ${isActive
                          ? '<span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine text-white">✓ Active</span>'
                          : `<button type="button" data-action="select-car-vendor" data-provider="${C.escHtml(p.id)}" class="shrink-0 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-white hover:bg-sand text-ink border border-stoneLine cursor-pointer">Select</button>`
                        }
                      </div>

                      <!-- EN vs JP Side-by-Side Cheapest All-In Comparison -->
                      <div class="grid grid-cols-2 gap-2 text-[11.5px] bg-white rounded-lg p-2.5 border border-stoneLine/70">
                        <div>
                          <span class="text-[9.5px] uppercase tracking-wider font-semibold text-pine block">JP Official (Best)</span>
                          ${jpMin
                            ? `<div class="font-bold text-ink tabular-nums">${C.formatJpy(jpMin)} <span class="font-normal text-inkSoft">(${C.formatSgd(jpMin / fx)})</span></div>`
                            : '<div class="text-inkMuted">No quote</div>'
                          }
                        </div>
                        <div class="border-l border-stoneLine/70 pl-2.5">
                          <span class="text-[9.5px] uppercase tracking-wider font-semibold text-inkMuted block">EN Official (Best)</span>
                          ${enMin
                            ? `<div class="font-semibold text-ink tabular-nums">${C.formatJpy(enMin)} <span class="font-normal text-inkSoft">(${C.formatSgd(enMin / fx)})</span></div>`
                            : '<div class="text-inkMuted">No quote</div>'
                          }
                        </div>
                      </div>

                      ${gapJpy !== null && gapJpy > 0 ? `
                        <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-maple/10 text-maple border border-maple/20 tabular-nums">
                          EN Tax: +${C.formatJpy(gapJpy)} (+${gapPct}%) · Book JP site to save!
                        </div>
                      ` : (gapJpy !== null && gapJpy <= 0 ? `
                        <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-pine-light text-pine border border-pine-border tabular-nums">
                          ${gapJpy === 0 ? 'EN &amp; JP Parity (¥0 diff)' : `EN Cheaper by ${C.formatJpy(Math.abs(gapJpy))}`}
                        </div>
                      ` : '')}

                      <!-- Interactive Variant Picker (Updates CAR_1 & Tab 4 Budget immediately!) -->
                      ${allVars.length > 0 ? `
                        <div class="pt-1">
                          <label class="block text-[10px] uppercase tracking-wider font-semibold text-inkMuted mb-1">Pick Scraped Model / Year Variant (${allVars.length} probed · updates Budget &amp; Trend)</label>
                          <select data-action="pick-car-variant" data-provider="${C.escHtml(p.id)}" class="w-full px-2.5 py-1.5 rounded-lg text-[11px] bg-white border ${isActive ? 'border-pine font-medium' : 'border-stoneLine'} text-ink cursor-pointer">
                            ${!isActive ? '<option value="">Select a variant to activate ' + C.escHtml(p.shortName) + '</option>' : ''}
                            ${allVars.map((v) => {
                              const tag = v.portal === 'jp' ? '[JP]' : '[EN]';
                              const sel = isActive && activeVariantKey === v.key ? 'selected' : '';
                              const unav = !v.available ? ' (Sold Out)' : '';
                              return `<option value="${C.escHtml(v.key)}" ${sel}>${tag} ${C.escHtml(v.name)} · ${C.formatJpy(v.totalJpy)} (${C.formatSgd(v.totalJpy / fx)})${unav}</option>`;
                            }).join('')}
                          </select>
                        </div>
                      ` : `<div class="text-[11px] text-inkSoft">${C.escHtml(p.models)}</div>`}

                      ${(() => {
                        const PC = global.DashboardPriceCharts;
                        if (!PC || !C.getCarVariantHistory || !app.state.priceHistory) return '';
                        const carHistSeries = C.getCarVariantHistory(app.state.priceHistory, p.id, isActive ? activeVariantKey : '', 'jp');
                        if (!carHistSeries) return '';
                        return PC.renderInlineRelativityStrip({
                          kind: 'car',
                          series: carHistSeries,
                          fx,
                          providerId: p.id,
                          seriesTitle: (isActive && car.CarActiveVariantName) ? car.CarActiveVariantName : carHistSeries.label,
                        });
                      })()}

                      <div class="text-[10.5px] text-inkMuted tabular-nums">
                        ${isProvLive ? 'Booking window OPEN NOW for Oct 16–22, 2027' : `Est. Oct 2027 open: ${C.escHtml(earliestOpen)}`}
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stoneLine/60">
                      <a href="${C.escHtml(jpUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-pine hover:bg-pine-dark text-white">
                        <span class="px-1 rounded text-[8.5px] uppercase bg-white/20">JP</span>Official ↗
                      </a>
                      <a href="${C.escHtml(enUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white hover:bg-sand text-ink border border-stoneLine">
                        <span class="px-1 rounded text-[8.5px] uppercase bg-sand text-inkSoft">EN</span>Official ↗
                      </a>
                      ${p.altUrl && p.altUrl !== enUrl ? `<a href="${C.escHtml(p.altUrl)}" target="_blank" rel="noopener" class="px-2 py-1 rounded-lg text-[11px] font-medium text-inkSoft hover:text-ink">${C.escHtml(p.altLabel || 'Branch')} ↗</a>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Active CAR_1 Itemized Cost Breakdown (All-In 2WD + Separate HEP / Winter Tire Notes) -->
          ${carBreakdown ? `
            <div class="rounded-xl bg-pine-light/30 border border-pine-border p-3.5 text-xs space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-semibold text-pine">Active Pick Breakdown · ${C.escHtml(car.CarActiveVariantName || car.FlightOrModel)}</span>
                <span class="font-bold text-ink tabular-nums">${C.formatJpy(carBreakdown.totalJpy)} (${C.formatSgd(carBreakdown.totalJpy / fx)}) · 100% Covered by Me</span>
              </div>
              <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-inkSoft tabular-nums">
                <span>Base 7d (2WD): <strong class="text-ink">${C.formatJpy(carBreakdown.baseJpy)}</strong></span>
                ${carBreakdown.modelFeeJpy > 0 ? `<span>Model Spec Fee: <strong class="text-ink">${C.formatJpy(carBreakdown.modelFeeJpy)}</strong></span>` : ''}
                <span>CTS→Hakodate One-Way: <strong class="text-ink">${C.formatJpy(carBreakdown.oneWayFeeJpy)}</strong></span>
                <span>Full Cover (CDW+NOC): <strong class="text-ink">${C.formatJpy(carBreakdown.coverageJpy)}</strong></span>
                <span>ETC Card: <strong class="text-ink">${C.formatJpy(carBreakdown.etcCardJpy)}</strong></span>
              </div>
              <div class="text-[11px] text-inkMuted">${C.escHtml(car.CarSourceLabel || carBreakdown.note)}</div>
            </div>
          ` : ''}

          <!-- 4 Critical Self-Drive Readiness Checks (HEP & Mid-Oct Winter Tires Surfaced Separately) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🚐 5 Adults + 6 Suitcases (2WD)</div>
              <p class="text-inkSoft mt-1">Filtered strictly to <strong>7–10 seater MPVs</strong> (<strong>Noah / Voxy / Serena / Alphard / HiAce</strong>) with 3rd row folded. 2WD selected (no 4WD surcharge).</p>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🛣️ Excluded: 7-Day HEP (~¥9,700–¥10k)</div>
              <p class="text-inkSoft mt-1"><strong>Not rolled into totals above.</strong> Paid at CTS counter with your ETC card. Covers CTS → Furano → Noboribetsu → Toya → Hakodate expressways.</p>
            </div>
            <div class="rounded-xl bg-amberWarm-light/70 border border-amberWarm-border p-3">
              <div class="font-semibold text-amberWarm">❄️ Excluded: Mid-Oct Winter Tires</div>
              <p class="text-ink mt-1"><strong>Not rolled into totals above.</strong> Confirm <strong>studless snow tires</strong> at CTS pickup (often ¥0–¥2,200/day pre-Nov 1) for Furano / Orofure Pass frost.</p>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🪪 1949 Geneva IDP &amp; Booking Tip</div>
              <p class="text-inkSoft mt-1">Mandatory for every driver + physical SG licence. <strong>ORIX is open now (12 mo ahead)</strong>; Nippon opens 210d ahead (~Mar 2027); Toyota &amp; Nissan open 6 mo ahead (~Apr 2027).</p>
            </div>
          </div>

          <!-- Car Booking Summary Row -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs bg-sand/50 rounded-xl p-3.5 border border-stoneLine">
            <div><span class="text-inkMuted block text-[10px] uppercase">Pickup</span><strong>${C.escHtml(car.DepTime)}</strong><br/>${C.escHtml(car.TerminalOrPickup)}</div>
            <div><span class="text-inkMuted block text-[10px] uppercase">Drop-off (Hakodate Sta.)</span><strong>${C.escHtml(car.ArrTime)}</strong><br/>${C.escHtml(car.Dropoff)}</div>
            <div><span class="text-inkMuted block text-[10px] uppercase">Confirmation #</span><strong class="font-mono">${C.escHtml(car.PNR || (carIsLive ? 'Ready to Book!' : (car.CarEarliestOpenSgt || 'Opens ~Apr 2027')))}</strong></div>
            <div><span class="text-inkMuted block text-[10px] uppercase">${carIsLive ? 'Live Quoted Total' : 'Est. Quoted Total'} (100% Me)</span><strong class="tabular-nums">${String(car.CostCurrency || 'JPY').toUpperCase() === 'JPY' ? C.formatJpy(car.CostAmount || 115000) : C.formatSgd(car.CostAmount || 0)}</strong> (${C.formatSgd(carLiveSGD)})</div>
            <div class="flex flex-wrap items-center gap-2 lg:justify-end">
              <label class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white hover:bg-sand border border-stoneLine cursor-pointer">
                📎 Upload Car Voucher
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml" data-action="upload-transport-file" data-id="${C.escHtml(car.LegID || 'CAR_1')}" class="hidden" />
              </label>
              ${car.AttachmentURL ? `<a href="${C.escHtml(car.AttachmentURL)}" target="_blank" rel="noopener" class="text-[11px] font-semibold text-pine hover:underline">📄 View Voucher ↗</a>` : ''}
            </div>
          </div>

          <!-- Drive Legs + MapCodes Table -->
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                  <th class="py-2 pr-3">Day</th>
                  <th class="py-2 pr-3">Drive Leg</th>
                  <th class="py-2 pr-3">Est. Time / Dist</th>
                  <th class="py-2 pr-3">GPS MapCode</th>
                  <th class="py-2 pr-3">Parking</th>
                  <th class="py-2">Notes</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/60">
                ${DRIVE_LEGS.map((l) => `
                  <tr class="hover:bg-paper">
                    <td class="py-2.5 pr-3 font-semibold text-ink whitespace-nowrap">${l.day}</td>
                    <td class="py-2.5 pr-3 font-medium text-ink">${l.leg}</td>
                    <td class="py-2.5 pr-3 tabular-nums whitespace-nowrap text-inkSoft">${l.time} · ${l.dist}</td>
                    <td class="py-2.5 pr-3"><code class="px-1.5 py-0.5 rounded bg-sand text-ink font-semibold whitespace-nowrap">${l.mapCode}</code></td>
                    <td class="py-2.5 pr-3 whitespace-nowrap text-inkSoft">${l.parking}</td>
                    <td class="py-2.5 text-inkSoft">${l.note}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Rail Card: Limited Express Hokuto (Hakodate -> Sapporo) -->
        <div id="transport-train" class="scroll-mt-32 rounded-2xl bg-white border border-stoneLine p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[11px] uppercase tracking-wider font-semibold text-plum">Day 11 Rail Transfer · Mon Oct 25</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${isBooked(train.Status) ? 'bg-pine text-white' : 'bg-plum-light text-plum border border-plum-border'} tabular-nums">
                ${isBooked(train.Status) ? '✓ Booked' : `Opens ${C.escHtml(rl.earliest_open_sgt || '2027-09-25 09:00 SGT')} (1 mo prior)`}
              </span>
              ${(C.parseSharedPotConfig && C.parseSharedPotConfig(app.state.settings, app.state.itinerary).includeJrHokutoInPot)
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pine-light text-pine border border-pine-border">✓ Folded into Shared Pot</span>`
                : ''}
            </div>
            <h3 class="font-serif text-xl font-medium text-ink">${C.escHtml(train.CarrierOrVendor || 'JR Hokkaido · Limited Express Hokuto')}</h3>
            <p class="text-xs text-inkSoft">${C.escHtml(train.Route)} · ${C.escHtml(train.FlightOrModel)} · Fixed JR Tariff: <strong>${C.formatJpy(train.CostAmount || 48850)}</strong> (${C.formatSgd(trnLiveSGD)} for 5 adults)</p>
            <p class="text-xs text-inkMuted">${C.escHtml(train.Notes)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <a href="https://www.eki-net.com/en/jreast-train-reservation/Top/Index" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-plum text-white hover:opacity-90">
              <span class="px-1 py-0.2 rounded text-[9px] uppercase bg-white/20">Official</span>JR-EAST Eki-net ↗
            </a>
            <button type="button" data-action="edit-transport" data-id="${C.escHtml(train.LegID || 'TRN_1')}" class="px-3 py-2 rounded-xl text-xs font-medium bg-white border border-stoneLine hover:bg-sand cursor-pointer">Edit Train</button>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODULE 4: WANDERLOG-SYNCED 17-DAY ITINERARY + ZERO-COST REAL GOOGLE MAPS
  // =========================================================================
  function buildGoogleMapsEmbedUrl(query) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(query || 'Hokkaido Japan')}&hl=en&z=13&output=embed`;
  }

  function buildDayRouteUrl(dayRow) {
    let stops = [];
    try { stops = JSON.parse(dayRow.StopsJSON || '[]'); } catch (_) {}
    const queries = stops.map((s) => s.mapsQuery || s.name).filter(Boolean);
    if (queries.length >= 2) {
      return 'https://www.google.com/maps/dir/' + queries.map((q) => encodeURIComponent(q)).join('/');
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queries[0] || dayRow.Location || 'Hokkaido')}`;
  }

  function renderItineraryModule(container, app) {
    const C = global.TripDashboardCore;
    const days = (app.state.itinerary || []).slice().sort((a, b) => Number(a.Day) - Number(b.Day));
    const openDayNum = app.ui.activeItineraryDay === null ? null : Number(app.ui.activeItineraryDay || 1);
    const mapDayNum = openDayNum !== null ? openDayNum : Number(app.ui.lastFocusedItineraryDay || 1);
    const activeDay = days.find((d) => Number(d.Day) === mapDayNum) || days[0] || {};
    const focusedQuery = app.ui.focusedMapQuery || (activeDay.Location ? `${activeDay.Location} Japan` : 'Hokkaido Japan');
    const wanderlogUrl = app.state.settings.wanderlogShareUrl || '';
    const activeIframeSrc = buildGoogleMapsEmbedUrl(focusedQuery);

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Header & Wanderlog Bridge Toolbar -->
        <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 3 · 17-Day Schedule · Mid/Late-Oct Sunsets (~16:30–16:50 JST)</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Itinerary, Timings &amp; Map</h2>
            <p class="text-sm text-inkSoft mt-1">Click any day or place on the left to focus Google Maps on the right. Use <strong>Sync Parents</strong> in the top bar to pull Wanderlog and publish everything to the Parents View.</p>
          </div>
          ${wanderlogUrl ? `
            <div class="flex flex-wrap items-center gap-2">
              <a href="${C.escHtml(wanderlogUrl)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-stoneLine hover:bg-sand text-ink">Open Wanderlog ↗</a>
            </div>
          ` : ''}
        </div>

        <!-- Split Screen: Left Day Accordion / Right Sticky Google Map -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <!-- LEFT PANE (7 cols): Collapsible 17 Days -->
          <div class="lg:col-span-7 space-y-2.5">
            ${days.map((d) => {
              const dNum = Number(d.Day);
              const isOpen = openDayNum !== null && dNum === openDayNum;
              let stops = [];
              try { stops = JSON.parse(d.StopsJSON || '[]'); } catch (_) {}

              return `
                <article class="rounded-2xl bg-white border ${isOpen ? 'border-pine shadow-sm' : 'border-stoneLine'} overflow-hidden transition-all">
                  <button type="button" data-action="select-itinerary-day" data-day="${dNum}" aria-expanded="${isOpen ? 'true' : 'false'}" class="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-paper cursor-pointer">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2 text-[11px]">
                        <span class="px-2 py-0.5 rounded-md font-semibold ${isOpen ? 'bg-pine text-white' : 'bg-sand text-ink'}">Day ${dNum}</span>
                        <span class="font-semibold text-maple tabular-nums">${C.escHtml(d.Date)}</span>
                        <span class="px-2 py-0.5 rounded-full bg-amberWarm-light text-amberWarm font-medium tabular-nums">☀ Sunset ${C.escHtml(d.SunsetJST || '16:40 JST')}</span>
                        ${d.ResStatus && d.ResStatus !== 'Not Needed' ? `<span class="px-2 py-0.5 rounded-full ${d.ResStatus === 'Booked' ? 'bg-pine-light text-pine' : 'bg-plum-light text-plum'} font-medium">${C.escHtml(d.ResStatus === 'Booked' ? '🍽 Reserved' : '🍽 Res Needed')}</span>` : ''}
                      </div>
                      <h3 class="font-serif text-lg font-medium text-ink mt-1 truncate">${C.escHtml(d.Location)}</h3>
                    </div>
                    <span class="text-xs text-inkMuted shrink-0">${isOpen ? '▲' : '▼'}</span>
                  </button>

                  ${isOpen ? `
                    <div class="px-4 pb-4 pt-2 border-t border-stoneLine/70 space-y-3 bg-paper/40">
                      ${d.Activities ? `<p class="text-xs sm:text-sm text-ink leading-relaxed">${C.escHtml(d.Activities)}</p>` : ''}

                      ${(d.CheckInOut || d.MealTimings || d.DriveLegMapCode) ? `
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px]">
                          ${d.CheckInOut ? `<div class="rounded-xl bg-white border border-stoneLine/80 p-2.5"><span class="text-[10px] uppercase tracking-wider text-inkMuted block">Check-In / Out</span><span class="font-medium text-ink">${C.escHtml(d.CheckInOut)}</span></div>` : ''}
                          ${d.MealTimings ? `<div class="rounded-xl bg-white border border-stoneLine/80 p-2.5"><span class="text-[10px] uppercase tracking-wider text-inkMuted block">Meal Timings</span><span class="font-medium text-ink">${C.escHtml(d.MealTimings)}</span></div>` : ''}
                          ${d.DriveLegMapCode ? `<div class="rounded-xl bg-white border border-stoneLine/80 p-2.5"><span class="text-[10px] uppercase tracking-wider text-inkMuted block">Transit / MapCode</span><span class="font-medium text-ink">${C.escHtml(d.DriveLegMapCode)}</span></div>` : ''}
                        </div>
                      ` : ''}

                      <!-- Clickable Day Stops List (Focuses Google Map on Right) -->
                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between">
                          <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkMuted">Stops on Day ${dNum} (click any pin to focus Google Map)</span>
                          <button type="button" data-action="add-itinerary-stop" data-day="${dNum}" class="text-xs font-semibold text-pine hover:underline cursor-pointer">+ Add Stop</button>
                        </div>
                        ${stops.length === 0 ? `<div class="text-xs text-inkMuted italic">No stops pinned yet. Click "+ Add Stop" or "Sync Parents" in the top bar.</div>` : stops.map((st, idx) => `
                          <div class="flex items-center justify-between gap-2 rounded-xl bg-white border border-stoneLine px-3 py-2 hover:border-pine/60">
                            <button type="button" data-action="focus-map-stop" data-query="${C.escHtml(st.mapsQuery || st.name)}" class="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer">
                              <span class="w-5 h-5 rounded-full bg-maple text-white text-[11px] font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                              <div class="min-w-0">
                                <div class="text-xs font-semibold text-ink truncate">${st.time ? `<span class="text-pine tabular-nums mr-1.5">${C.escHtml(st.time)}</span>` : ''}${C.escHtml(st.name)}</div>
                                ${st.note ? `<div class="text-[11px] text-inkMuted truncate">${C.escHtml(st.note)}</div>` : ''}
                              </div>
                            </button>
                            <button type="button" data-action="remove-itinerary-stop" data-day="${dNum}" data-idx="${idx}" class="text-xs text-inkMuted hover:text-maple px-1 cursor-pointer" title="Remove stop">✕</button>
                          </div>
                        `).join('')}
                      </div>

                      <!-- Dining / Attraction Reservation Tracker -->
                      ${d.ReservationTarget ? `
                        <div class="rounded-xl bg-plum-light/70 border border-plum-border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div class="font-semibold text-plum">🍽 Reservation Target (Tabelog / TableCheck / Official)</div>
                            <div class="text-ink mt-0.5">${C.escHtml(d.ReservationTarget)} ${d.ResWindowDate ? `<span class="text-inkMuted">· Window ~${C.escHtml(d.ResWindowDate)}</span>` : ''} ${d.ResRef ? `<span class="font-mono text-pine ml-1">Ref: ${C.escHtml(d.ResRef)}</span>` : ''}</div>
                          </div>
                          <button type="button" data-action="edit-itinerary-day" data-day="${dNum}" class="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-plum-border text-plum font-semibold cursor-pointer">Update Day / Res</button>
                        </div>
                      ` : ''}

                      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <a href="${C.escHtml(buildDayRouteUrl(d))}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark">
                          🧭 Open Day ${dNum} Route in Google Maps ↗
                        </a>
                        <button type="button" data-action="edit-itinerary-day" data-day="${dNum}" class="text-xs font-medium text-inkSoft hover:text-ink cursor-pointer">Edit Day Notes &amp; Timings</button>
                      </div>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('')}
          </div>

          <!-- RIGHT PANE (5 cols): Sticky Focused Pin Google Map -->
          <div class="lg:col-span-5 lg:sticky lg:top-[7.25rem] self-start">
            <div class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-sm flex flex-col lg:max-h-[calc(100vh-8.25rem)]">
              <div class="px-4 py-3 bg-sand/70 border-b border-stoneLine shrink-0">
                <div class="text-[10.5px] uppercase tracking-wider font-semibold text-maple">Google Maps</div>
                <div class="text-xs font-semibold text-ink truncate">${C.escHtml(focusedQuery)}</div>
              </div>

              <div class="relative w-full h-[380px] lg:h-[min(500px,calc(100vh-14.5rem))] bg-sand">
                <iframe
                  src="${C.escHtml(activeIframeSrc)}"
                  class="w-full h-full border-0"
                  loading="lazy"
                  referrerpolicy="no-referrer-when-downgrade"
                  allowfullscreen
                  title="Hokkaido + Tokyo 2027 Google Map"
                ></iframe>
              </div>

              <div class="px-4 py-2.5 bg-paper border-t border-stoneLine flex items-center justify-between text-[11px] text-inkSoft shrink-0">
                <span>Day ${mapDayNum} · Sunset ${C.escHtml(activeDay.SunsetJST || '16:40 JST')}</span>
                <a href="${C.escHtml(buildDayRouteUrl(activeDay))}" target="_blank" rel="noopener" class="font-semibold text-pine hover:underline">Open Full Route in Google Maps ↗</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  global.DashboardModules34 = {
    DRIVE_LEGS,
    renderTransportModule,
    renderItineraryModule,
    buildGoogleMapsEmbedUrl,
    buildDayRouteUrl,
  };
})(window);
