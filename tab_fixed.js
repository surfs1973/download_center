/**
 * Hokkaido + Tokyo 2027 - Fixed Costs & Split Tab (3-Way Room-Based Split)
 * Tracks ONLY booked hotels, rental car (3-way ZY/CY/QY), and fixed fees/tickets/taxes.
 * Parents pay airfare only (S$0 hotels, car, fees & meals). Exposes window.TabFixed.
 */
(function (root) {
  'use strict';

  const DEFAULT_FIXED_ITEMS = [
    { id: 'fx_jr_hokuto', name: 'JR Hokuto Reserved (Hakodate to Sapporo, 5 pax)', category: 'Train', currency: 'JPY', amount: 48850, fxPct: 0, postedSgd: null, split: 'equal3', paid: false },
    { id: 'fx_hotel_taxes', name: 'Onsite Hotel & Bathing Taxes (7 stops, 5 pax)', category: 'Tax', currency: 'JPY', amount: 35139, fxPct: 0, postedSgd: null, split: 'equal3', paid: false },
    { id: 'fx_disneysea', name: 'Tokyo DisneySea 1-Day Passports (5 pax)', category: 'Attraction', currency: 'JPY', amount: 54500, fxPct: 3.25, postedSgd: null, split: 'equal3', paid: false },
    { id: 'fx_teamlab', name: 'teamLab Planets / Borderless (5 pax)', category: 'Attraction', currency: 'JPY', amount: 24000, fxPct: 3.25, postedSgd: null, split: 'equal3', paid: false },
  ];

  function parseFixedItems(settings) {
    try {
      const raw = settings && settings.fixedCostsJSON ? JSON.parse(settings.fixedCostsJSON) : null;
      if (Array.isArray(raw)) return raw;
    } catch (_) {}
    return DEFAULT_FIXED_ITEMS.map((x) => Object.assign({}, x));
  }

  function render(container, app) {
    const C = root.TripDashboardCore;
    const K = root.DashboardCards;
    if (!container || !C || !K) return;

    const st = app.state;
    const fx = C.toNum(st.settings && st.settings.fxRate, 124.25) || 124.25;
    const plan = K.parsePlan(st.settings);
    const hotels = Array.isArray(st.hotelBookings) ? st.hotelBookings : [];
    const metricsList = hotels.map((rm) => K.getRoomMetrics(rm, st.bookingWindows, st.settings, plan, fx));

    // Group hotel stops for 3-Way Room-Based split:
    // Parents pay S$0; each sibling pays own occupied bed + 1/3 of Parents' 2/3 of Room A (3p)
    // Standard 3+2: ZY/CY = 1/2 2p + 2/9 3p, QY = 5/9 3p (exact cent conservation per stop)
    const byStop = {};
    metricsList.forEach((m) => {
      if (!byStop[m.stopId]) byStop[m.stopId] = { stopId: m.stopId, name: m.rm.HotelName, s3: 0, s2: 0 };
      if (m.is3p) byStop[m.stopId].s3 = C.round2(byStop[m.stopId].s3 + m.postedSgd);
      else byStop[m.stopId].s2 = C.round2(byStop[m.stopId].s2 + m.postedSgd);
    });

    const hotelRows = Object.values(byStop)
      .sort((a, b) => a.stopId - b.stopId)
      .map((s) => {
        const qyOwn = C.round2(s.s3 / 3);
        const parRoom = C.round2(s.s3 - qyOwn);
        const parEach = C.round2(parRoom / 3);
        const parZy = C.round2(parRoom - parEach * 2);
        const cyOwn = C.round2(s.s2 / 2);
        const zyOwn = C.round2(s.s2 - cyOwn);
        const zy = C.round2(zyOwn + parZy);
        const cy = C.round2(cyOwn + parEach);
        const qy = C.round2(qyOwn + parEach);
        return Object.assign({}, s, { qy, cy, zy });
      });

    const hZy = C.round2(hotelRows.reduce((s, r) => s + r.zy, 0));
    const hCy = C.round2(hotelRows.reduce((s, r) => s + r.cy, 0));
    const hQy = C.round2(hotelRows.reduce((s, r) => s + r.qy, 0));
    const h3Total = C.round2(hotelRows.reduce((s, r) => s + r.s3, 0));
    const h2Total = C.round2(hotelRows.reduce((s, r) => s + r.s2, 0));

    // Addable Fixed Fees / Tickets / JR / Taxes (Settings.fixedCostsJSON)
    // Shared items ('equal3' and legacy 'equal5') split 3 ways equally across ZY, CY, QY (Parents S$0)
    const fixedItems = parseFixedItems(st.settings);
    let fZy = 0;
    let fEachSib = 0;
    const itemPostedSgd = (it) => {
      const manual = C.toNum(it.postedSgd, 0);
      if (manual > 0) return C.round2(manual);
      if (it.currency === 'SGD') return C.round2(C.toNum(it.amount, 0));
      return C.round2((C.toNum(it.amount, 0) / fx) * (1 + C.toNum(it.fxPct, 0) / 100));
    };

    const fixedRowsHtml = fixedItems.map((it) => {
      const posted = itemPostedSgd(it);
      const isZyOnly = it.split === 'zy';
      const perSib = isZyOnly ? 0 : C.round2(posted / 3);
      if (isZyOnly) {
        fZy = C.round2(fZy + posted);
      } else {
        const zyPart = C.round2(posted - perSib * 2);
        fZy = C.round2(fZy + zyPart);
        fEachSib = C.round2(fEachSib + perSib);
      }
      const origStr = it.currency === 'SGD'
        ? C.formatSgd(it.amount)
        : C.formatJpy(it.amount) + (C.toNum(it.fxPct, 0) > 0 ? ` (+${it.fxPct}%)` : '');
      const hasManual = C.toNum(it.postedSgd, 0) > 0;

      return `
        <tr class="border-t border-stoneLine ${it.paid ? 'opacity-65' : ''}">
          <td class="py-3 px-4">
            <label class="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" data-action="toggle-fixed-paid" data-id="${C.escHtml(it.id)}" ${it.paid ? 'checked' : ''} class="w-4 h-4 accent-[#2E5A47]" />
              <div>
                <div class="text-sm sm:text-base font-medium text-ink ${it.paid ? 'line-through' : ''}">${C.escHtml(it.name)}</div>
                <div class="text-sm text-inkMuted">${C.escHtml(it.category)} · ${C.escHtml(origStr)}</div>
              </div>
            </label>
          </td>
          <td class="py-3 px-3 text-right whitespace-nowrap">
            <input type="number" step="0.01" min="0" data-action="edit-fixed-sgd" data-id="${C.escHtml(it.id)}" value="${hasManual ? C.toNum(it.postedSgd, 0).toFixed(2) : ''}" placeholder="${posted.toFixed(2)}" title="Optional actual posted S$ override" class="w-24 px-2 py-1 rounded-md border border-stoneLine bg-white text-right text-sm font-semibold text-ink tabular-nums outline-none focus:border-pine" />
          </td>
          <td class="py-3 px-3 text-right text-sm tabular-nums whitespace-nowrap ${isZyOnly ? 'text-inkMuted' : 'text-pine font-semibold'}">${isZyOnly ? 'ZY Only' : C.formatSgd(perSib) + ' / sib'}</td>
          <td class="py-3 px-3 text-right whitespace-nowrap">
            <button type="button" data-action="delete-fixed-item" data-id="${C.escHtml(it.id)}" class="px-2.5 py-1 rounded-md text-sm text-inkMuted hover:text-maple hover:bg-[#FAF0ED] cursor-pointer">Remove</button>
          </td>
        </tr>
      `;
    }).join('');

    // Selected Rental Car (3-way equal split across ZY, CY, QY; Parents S$0; shared SSOT with Rental Car tab)
    const selCar = root.TabCar && typeof root.TabCar.resolveSelectedCar === 'function'
      ? root.TabCar.resolveSelectedCar(st, fx)
      : { providerName: 'Rental Car', variantName: '', portal: 'jp', status: 'Waiting', isBooked: false, isPaid: false, ref: '', costJpy: 0, costSgd: 0, costSourceLabel: 'No quote' };
    const carSgd = selCar.costSgd;
    const carJpy = selCar.costJpy;
    const carEach = C.round2(carSgd / 3);
    const carZy = C.round2(carSgd - carEach * 2);

    // Confirmed PNR read dynamically from private Google Sheet (never hardcoded in public git)
    const flights = Array.isArray(st.flightsTransport) ? st.flightsTransport : [];
    const flt1 = flights.find((f) => f && f.LegID === 'FLT_1');
    const pnr = (flt1 && flt1.PNR) ? String(flt1.PNR).trim() : '';

    container.innerHTML = `
      <!-- Top 3 Reimbursement Cards -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="card-surface p-5 border-pine-border bg-pine-light">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-pine">CY Reimburses ZY</div>
          <div class="mt-1 font-serif text-3xl md:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${C.formatSgd(hCy + carEach + fEachSib)}</div>
          <div class="mt-2 text-sm text-pine-dark space-y-0.5 tabular-nums">
            <div>Hotels (1/2 2p + 2/9 3p): ${C.formatSgd(hCy)}</div>
            <div>Car (1/3): ${C.formatSgd(carEach)} · Fees (1/3): ${C.formatSgd(fEachSib)}</div>
          </div>
        </div>
        <div class="card-surface p-5 border-pine-border bg-pine-light">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-pine">QY Reimburses ZY</div>
          <div class="mt-1 font-serif text-3xl md:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${C.formatSgd(hQy + carEach + fEachSib)}</div>
          <div class="mt-2 text-sm text-pine-dark space-y-0.5 tabular-nums">
            <div>Hotels (5/9 of 3p): ${C.formatSgd(hQy)}</div>
            <div>Car (1/3): ${C.formatSgd(carEach)} · Fees (1/3): ${C.formatSgd(fEachSib)}</div>
          </div>
        </div>
        <div class="card-surface p-5">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">ZY Own Share</div>
          <div class="mt-1 font-serif text-3xl md:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${C.formatSgd(hZy + carZy + fZy)}</div>
          <div class="mt-2 text-sm text-inkSoft space-y-0.5 tabular-nums">
            <div>Hotels (1/2 2p + 2/9 3p): ${C.formatSgd(hZy)}</div>
            <div>Car (1/3): ${C.formatSgd(carZy)} · Fees (1/3): ${C.formatSgd(fZy)}</div>
          </div>
        </div>
      </div>

      <div class="text-sm text-inkSoft bg-sand border border-stoneLine rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span><strong>Flights:</strong> S$1,399.30/pax${pnr ? ' · PNR ' + C.escHtml(pnr) : ''}. <strong>Parents:</strong> airfare only (S$0 hotels, car, fees &amp; meals).</span>
        <span>Meals split 3 ways in Tricount.</span>
      </div>

      <!-- Section A: Addable Fixed Fees / Tickets / JR / Taxes -->
      <div class="card-surface overflow-hidden">
        <div class="p-4 sm:px-5 bg-paper space-y-3">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="font-serif text-xl font-medium text-ink">Fixed Fees, Tickets &amp; Taxes</h2>
            <span class="text-sm text-inkSoft">Enter Posted S$ when billed</span>
          </div>

          <form id="add-fixed-form" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            <input name="name" type="text" required placeholder="Item name" class="field-input sm:col-span-2 lg:col-span-4" />
            <select name="category" class="field-input lg:col-span-2">
              <option value="Attraction">Attraction</option>
              <option value="Train">Train</option>
              <option value="Tax">Tax</option>
              <option value="Other">Other</option>
            </select>
            <div class="lg:col-span-2 flex gap-1.5">
              <select name="currency" class="field-input w-20 px-2">
                <option value="JPY">JPY</option>
                <option value="SGD">SGD</option>
              </select>
              <input name="amount" type="number" step="any" min="0" required placeholder="Amt" class="field-input flex-1 min-w-0 tabular-nums" />
            </div>
            <select name="fxPct" class="field-input lg:col-span-1 px-2" title="Card FX Fee">
              <option value="0">0% FX</option>
              <option value="3.25">3.25%</option>
            </select>
            <select name="split" class="field-input lg:col-span-2">
              <option value="equal3">Split 3-Way (Siblings)</option>
              <option value="zy">ZY Only</option>
            </select>
            <button type="submit" class="btn-primary px-3 py-2 rounded-md text-sm font-semibold sm:col-span-2 lg:col-span-1 whitespace-nowrap cursor-pointer">+ Add</button>
          </form>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="text-[13px] uppercase tracking-wider text-inkMuted border-t border-stoneLine bg-white">
                <th class="py-2.5 px-4 font-semibold">Item</th>
                <th class="py-2.5 px-3 font-semibold text-right">Posted S$</th>
                <th class="py-2.5 px-3 font-semibold text-right">Split</th>
                <th class="py-2.5 px-3 font-semibold text-right"></th>
              </tr>
            </thead>
            <tbody>
              ${fixedRowsHtml || '<tr><td colspan="4" class="py-6 text-center text-sm text-inkMuted">No items yet. Add one above.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Section B: Hotel Occupancy Split (Auto-synced from Hotels tab) -->
      <div class="card-surface overflow-hidden">
        <div class="p-4 sm:px-5 bg-paper flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-serif text-xl font-medium text-ink">Hotels Split (Auto-Synced)</h2>
          <span class="text-sm text-inkSoft">Parents pay S$0 · Own bed + 1/3 of Parents' 2/3</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse tabular-nums">
            <thead>
              <tr class="text-[13px] uppercase tracking-wider text-inkMuted border-t border-stoneLine">
                <th class="py-2.5 px-4 font-semibold">Stop</th>
                <th class="py-2.5 px-3 font-semibold text-right">Room A (3p)</th>
                <th class="py-2.5 px-3 font-semibold text-right">Room B (2p)</th>
                <th class="py-2.5 px-3 font-semibold text-right">ZY</th>
                <th class="py-2.5 px-3 font-semibold text-right">CY</th>
                <th class="py-2.5 px-4 font-semibold text-right">QY</th>
              </tr>
            </thead>
            <tbody>
              ${hotelRows.map((r) => `
                <tr class="border-t border-stoneLine text-sm">
                  <td class="py-2.5 px-4 font-medium text-ink whitespace-nowrap">S${r.stopId} ${C.escHtml(r.name)}</td>
                  <td class="py-2.5 px-3 text-right text-inkSoft">${C.formatSgd(r.s3)}</td>
                  <td class="py-2.5 px-3 text-right text-inkSoft">${C.formatSgd(r.s2)}</td>
                  <td class="py-2.5 px-3 text-right font-medium text-ink">${C.formatSgd(r.zy)}</td>
                  <td class="py-2.5 px-3 text-right font-medium text-pine">${C.formatSgd(r.cy)}</td>
                  <td class="py-2.5 px-4 text-right font-medium text-pine">${C.formatSgd(r.qy)}</td>
                </tr>
              `).join('')}
              <tr class="border-t-2 border-stoneLine bg-paper text-sm font-semibold">
                <td class="py-3 px-4 text-ink">Total (16N)</td>
                <td class="py-3 px-3 text-right">${C.formatSgd(h3Total)}</td>
                <td class="py-3 px-3 text-right">${C.formatSgd(h2Total)}</td>
                <td class="py-3 px-3 text-right text-ink">${C.formatSgd(hZy)}</td>
                <td class="py-3 px-3 text-right text-pine">${C.formatSgd(hCy)}</td>
                <td class="py-3 px-4 text-right text-pine">${C.formatSgd(hQy)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Section C: Selected Rental Car (3-Way Split) -->
      <div class="card-surface p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div class="flex-1 min-w-0 space-y-0.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Rental Car (Oct 16-22, 3-Way Split)</span>
            ${selCar.isBooked ? `<span class="px-2 py-0.5 rounded-sm text-sm font-medium ${selCar.isPaid ? 'bg-pine text-white border border-pine' : 'bg-pine-light text-pine border border-pine-border'}">${selCar.isPaid ? 'Paid' : 'Booked'}</span>` : ''}
            ${selCar.ref ? `<span class="text-sm text-inkSoft tabular-nums">Ref ${C.escHtml(selCar.ref)}</span>` : ''}
          </div>
          <div class="text-base font-semibold text-ink leading-snug break-words">${C.escHtml(selCar.providerName)} <span class="text-sm font-medium text-inkSoft">(${selCar.portal.toUpperCase()})</span></div>
          ${selCar.variantName ? `<div class="text-sm text-inkSoft leading-snug break-words">${C.escHtml(selCar.variantName)}</div>` : ''}
          <div class="text-sm text-inkSoft">Split 3 ways equally across ZY, CY &amp; QY (${C.formatSgd(carEach)} each; Parents pay S$0; fuel, tolls &amp; parking also 1/3 each).</div>
        </div>
        <div class="sm:text-right tabular-nums shrink-0">
          <div class="font-serif text-2xl sm:text-3xl text-ink">${carSgd > 0 ? C.formatSgd(carSgd) : '-'}</div>
          <div class="text-sm text-inkMuted">${C.escHtml(selCar.costSourceLabel)}${carJpy > 0 ? ' · ' + C.formatJpy(carJpy) : ''}</div>
        </div>
      </div>
    `;
  }

  root.TabFixed = { DEFAULT_FIXED_ITEMS, parseFixedItems, render };
})(typeof window !== 'undefined' ? window : globalThis);
