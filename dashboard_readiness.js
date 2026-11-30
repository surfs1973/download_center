/**
 * Hokkaido + Tokyo 2027 — Module 6 UI Renderer
 * Pre-Trip Readiness Checklist (Owner-Assigned w/ Dynamic Traveler Names)
 * + Compact Mobile Travel-Day Quick View (Japanese Kanji Addresses, MapCodes, Confirmations & Emergency Card)
 */
(function (global) {
  'use strict';

  const PHASES = ['All', 'Pre-Booking Accounts', '6–12 Months', '1–3 Months', 'Pre-Departure'];

  function renderReadinessModule(container, app) {
    const C = global.TripDashboardCore;
    const s = app.state.settings;
    const tasks = app.state.checklist || [];
    const phaseFilter = app.ui.checklistPhase || 'All';
    const ownerFilter = app.ui.checklistOwner || 'all_filter';

    const doneCount = tasks.filter((t) => t.Status === 'Done').length;
    const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

    const filtered = tasks.filter((t) => {
      if (phaseFilter !== 'All' && t.Phase !== phaseFilter) return false;
      if (ownerFilter !== 'all_filter' && String(t.Owner).toLowerCase() !== ownerFilter) return false;
      return true;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 6 · Countdown Prep &amp; Pocket Reference</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Pre-Trip Readiness &amp; Travel-Day Card</h2>
            <p class="text-sm text-inkSoft mt-1">Free loyalty accounts to set up before windows open, 1949 Geneva IDP, travel insurance, Visit Japan Web, eSIMs, and one-tap Travel-Day Quick View.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="open-travel-day" class="px-4 py-2 rounded-full text-xs font-semibold bg-maple text-white hover:opacity-90 cursor-pointer">
              📱 Open Travel-Day Quick View
            </button>
            <button type="button" data-action="open-add-task" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-pine text-white hover:bg-pine-dark cursor-pointer">
              + Add Task
            </button>
          </div>
        </div>

        <!-- Progress Strip -->
        <div class="rounded-2xl bg-white border border-stoneLine p-4 space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-ink">Overall Pre-Trip Readiness</span>
            <span class="font-semibold text-pine tabular-nums">${doneCount} / ${tasks.length} Done (${pct}%)</span>
          </div>
          <div class="w-full h-2 rounded-full bg-sand overflow-hidden">
            <div class="h-full bg-pine transition-all" style="width:${pct}%"></div>
          </div>
        </div>

        <!-- Phase & Owner Filters -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap gap-1.5">
            ${PHASES.map((ph) => `
              <button type="button" data-action="filter-checklist-phase" data-val="${C.escHtml(ph)}" class="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${phaseFilter === ph ? 'bg-ink text-paper' : 'bg-white border border-stoneLine text-inkSoft hover:bg-sand'}">
                ${C.escHtml(ph)}
              </button>
            `).join('')}
          </div>
          <select data-action="filter-checklist-owner" class="px-3 py-1.5 rounded-xl bg-white border border-stoneLine text-xs font-medium text-ink">
            <option value="all_filter" ${ownerFilter === 'all_filter' ? 'selected' : ''}>All Owners</option>
            <option value="me" ${ownerFilter === 'me' ? 'selected' : ''}>${C.escHtml(s.meName)}</option>
            <option value="bro2" ${ownerFilter === 'bro2' ? 'selected' : ''}>${C.escHtml(s.bro2Name)}</option>
            <option value="sister" ${ownerFilter === 'sister' ? 'selected' : ''}>${C.escHtml(s.sisterName)}</option>
            <option value="drivers" ${ownerFilter === 'drivers' ? 'selected' : ''}>Drivers</option>
            <option value="all" ${ownerFilter === 'all' ? 'selected' : ''}>All 5 Travelers</option>
          </select>
        </div>

        <!-- Checklist Items -->
        <div class="space-y-2.5">
          ${filtered.map((t) => {
            const done = t.Status === 'Done';
            return `
              <div class="rounded-2xl bg-white border ${done ? 'border-pine-border bg-pine-light/20' : 'border-stoneLine'} p-4 flex items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0">
                  <input type="checkbox" data-action="toggle-task-done" data-id="${C.escHtml(t.TaskID)}" ${done ? 'checked' : ''} class="mt-1 w-4 h-4 accent-[#2E5A47] cursor-pointer shrink-0" />
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span class="px-2 py-0.5 rounded-md bg-sand text-inkSoft font-semibold">${C.escHtml(t.Phase)}</span>
                      <span class="px-2 py-0.5 rounded-md bg-plum-light text-plum font-medium">${C.escHtml(C.getPersonLabel(t.Owner, s))}</span>
                      ${t.DueDate ? `<span class="text-maple font-semibold tabular-nums">Due ${C.escHtml(t.DueDate)}</span>` : ''}
                    </div>
                    <div class="text-sm font-semibold mt-1 ${done ? 'line-through text-inkMuted' : 'text-ink'}">${C.escHtml(t.Title)}</div>
                    ${t.Notes ? `<p class="text-xs text-inkSoft mt-0.5">${C.escHtml(t.Notes)}</p>` : ''}
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  ${t.LinkOrRef ? `<a href="${C.escHtml(t.LinkOrRef)}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg text-xs font-semibold text-pine bg-pine-light border border-pine-border">Open ↗</a>` : ''}
                  <button type="button" data-action="delete-task" data-id="${C.escHtml(t.TaskID)}" class="text-xs text-inkMuted hover:text-maple px-1 cursor-pointer">✕</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // COMPACT MOBILE TRAVEL-DAY QUICK VIEW MODAL
  // =========================================================================
  function renderTravelDayModalHtml(app) {
    const C = global.TripDashboardCore;
    const bookings = app.state.hotelBookings || [];
    const flights = (app.state.flightsTransport || []).filter((t) => t.Type === 'IntlFlight' || t.Type === 'DomFlight');
    const car = (app.state.flightsTransport || []).find((t) => t.Type === 'RentalCar') || {};

    // Group unique stops
    const stopMap = {};
    bookings.forEach((b) => {
      if (!stopMap[b.StopID]) stopMap[b.StopID] = { main: b, rooms: [] };
      stopMap[b.StopID].rooms.push(b);
    });

    return `
      <div class="space-y-5">
        <div class="rounded-2xl bg-maple text-white p-4 space-y-1">
          <div class="text-[11px] uppercase tracking-widest opacity-85 font-semibold">Japan Emergency &amp; Quick Numbers</div>
          <div class="grid grid-cols-2 gap-2 text-xs pt-1">
            <div><strong>Police:</strong> 110</div>
            <div><strong>Ambulance / Fire:</strong> 119</div>
            <div><strong>SG Embassy Tokyo:</strong> +81 3-3586-9111</div>
            <div><strong>JNTO 24h Hotline:</strong> 050-3816-2787</div>
          </div>
        </div>

        <!-- Flights Quick Strip -->
        <div class="space-y-2">
          <h4 class="text-xs uppercase tracking-wider font-semibold text-inkMuted">Flights (SQ 634 / NH 53 / NH 54 / SQ 633)</h4>
          ${flights.map((f) => `
            <div class="rounded-xl bg-paper border border-stoneLine p-3 text-xs flex items-center justify-between gap-2">
              <div>
                <div class="font-semibold text-ink">${C.escHtml(f.Date)} · ${C.escHtml(f.FlightOrModel.split('·')[0])}</div>
                <div class="text-inkSoft">${C.escHtml(f.Route)} (${C.escHtml(f.DepTime)} → ${C.escHtml(f.ArrTime)})</div>
                <div class="text-[11px] text-inkMuted">${C.escHtml(f.TerminalOrPickup)}</div>
              </div>
              <button type="button" data-action="copy-text" data-text="${C.escHtml(f.PNR || f.FlightOrModel)}" class="px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine font-mono text-[11px] font-semibold cursor-pointer">
                ${C.escHtml(f.PNR || 'PNR TBD')}
              </button>
            </div>
          `).join('')}
        </div>

        <!-- Rental Car Quick Strip -->
        <div class="rounded-xl bg-amberWarm-light/70 border border-amberWarm-border p-3 text-xs space-y-1">
          <div class="font-semibold text-amberWarm">🚐 Hokkaido Rental Car (CTS Oct 16 → Hakodate Oct 22)</div>
          <div class="text-ink">${C.escHtml(car.CarrierOrVendor)} · Ref: <strong class="font-mono">${C.escHtml(car.PNR || 'TBD')}</strong></div>
          <div class="text-inkSoft">ETC + 7-Day HEP + Studless Winter Tires · Bring 1949 Geneva IDP + Physical SG Licence</div>
        </div>

        <!-- Show-to-Taxi Japanese Hotel Cards (7 Stops) -->
        <div class="space-y-3">
          <h4 class="text-xs uppercase tracking-wider font-semibold text-inkMuted">Show Taxi Driver / Car GPS (Japanese Addresses &amp; MapCodes)</h4>
          ${Object.keys(stopMap).map(Number).sort((a, b) => a - b).map((sid) => {
            const st = stopMap[sid];
            const h = st.main;
            return `
              <div class="rounded-2xl bg-white border border-stoneLine p-4 space-y-2">
                <div class="flex items-center justify-between text-[11px] text-maple font-semibold">
                  <span>Stop ${sid} · ${C.escHtml(h.CheckIn)} → ${C.escHtml(h.CheckOut)}</span>
                  <span>In ${C.escHtml(h.CheckInTime)} / Out ${C.escHtml(h.CheckOutTime)}</span>
                </div>
                <div class="text-lg font-bold text-ink leading-snug">${C.escHtml(h.HotelNameJP)}</div>
                <div class="text-xs font-medium text-inkSoft">${C.escHtml(h.HotelName)}</div>
                <div class="text-sm font-medium text-ink bg-sand/70 rounded-xl p-2.5 select-all">${C.escHtml(h.AddressJP)}</div>
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button" data-action="copy-text" data-text="${C.escHtml(h.MapCode)}" class="px-2.5 py-1 rounded-lg bg-paper border border-stoneLine font-mono font-semibold cursor-pointer">MapCode: ${C.escHtml(h.MapCode)}</button>
                  <a href="tel:${C.escHtml(h.PhoneJP)}" class="px-2.5 py-1 rounded-lg bg-paper border border-stoneLine font-mono text-pine">☎ ${C.escHtml(h.PhoneJP)}</a>
                  <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.HotelNameJP + ' ' + h.AddressJP)}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg bg-pine text-white font-semibold">Google Maps ↗</a>
                </div>
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-stoneLine/70 text-[11px]">
                  ${st.rooms.map((rm) => `
                    <button type="button" data-action="copy-text" data-text="${C.escHtml(rm.BookingRef || 'Not booked')}" class="text-left rounded-lg bg-paper border border-stoneLine p-2 cursor-pointer">
                      <div class="text-[10px] uppercase text-inkMuted">${C.escHtml(rm.RoomGroup)}</div>
                      <div class="font-mono font-semibold text-ink truncate">${C.escHtml(rm.BookingRef || 'Ref TBD')}</div>
                    </button>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  global.DashboardModule6 = {
    renderReadinessModule,
    renderTravelDayModalHtml,
  };
})(window);
