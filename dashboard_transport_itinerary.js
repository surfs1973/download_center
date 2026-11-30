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
    const car = rows.find((r) => r.Type === 'RentalCar') || {};
    const train = rows.find((r) => r.Type === 'Train') || {};

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 3 · Air, Road &amp; Rail Logistics</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Flights, Self-Drive &amp; Train Hub</h2>
            <p class="text-sm text-inkSoft mt-1">Pre-seeded with your exact SQ + ANA multi-city schedule, 7-day Hokkaido MPV road-trip plan (CTS → Hakodate), and Limited Express Hokuto train.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <span class="px-3 py-1.5 rounded-full text-xs font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border tabular-nums">
              Multi-City Fare: S$1,399.50 / adult · S$6,997.50 (5 pax)
            </span>
          </div>
        </div>

        <!-- Multi-City Flight Itinerary Summary Banner -->
        <div class="rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[11px] uppercase tracking-wider font-semibold text-pine">Singapore Airlines + ANA · Multi-City Economy Value (4 Non-Stop Legs)</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Singapore ⇄ Tokyo (Haneda) ⇄ Sapporo (CTS)</h3>
            </div>
            <div class="flex flex-wrap gap-1.5 text-[11px]">
              <span class="px-2.5 py-1 rounded-lg bg-sand text-inkSoft">KrisFlyer: 1,647 mi × 2 SQ legs (0 ANA)</span>
              <span class="px-2.5 py-1 rounded-lg bg-sand text-inkSoft">Change S$70 + diff · Cancel S$200</span>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${flights.map((f, idx) => `
              <div class="rounded-xl bg-paper border border-stoneLine p-4 space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-1.5">
                      <span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-ink text-paper">Leg ${idx + 1}</span>
                      <span class="text-xs font-semibold text-maple">${C.escHtml(f.Date)}</span>
                    </div>
                    <h4 class="font-serif text-lg font-medium text-ink mt-1">${C.escHtml(f.Route)}</h4>
                    <div class="text-xs font-semibold text-pine">${C.escHtml(f.FlightOrModel)}</div>
                  </div>
                  <button type="button" data-action="edit-transport" data-id="${C.escHtml(f.LegID)}" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-stoneLine hover:bg-sand cursor-pointer">Edit</button>
                </div>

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
                  <div><strong class="text-ink">PNR / Booking Ref:</strong> <span class="font-mono text-ink">${C.escHtml(f.PNR || 'Pending booking')}</span></div>
                  <div><strong class="text-ink">Baggage:</strong> ${C.escHtml(f.BaggageOrLuggage)}</div>
                  <div><strong class="text-ink">Seats &amp; Miles:</strong> ${C.escHtml(f.SeatOrOptions)}</div>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-stoneLine/60">
                  <label class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white hover:bg-sand border border-stoneLine cursor-pointer">
                    📎 Upload E-Ticket to Drive
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml" data-action="upload-transport-file" data-id="${C.escHtml(f.LegID)}" class="hidden" />
                  </label>
                  ${f.AttachmentURL ? `<a href="${C.escHtml(f.AttachmentURL)}" target="_blank" rel="noopener" class="text-[11px] font-semibold text-pine hover:underline">📄 View Ticket ↗</a>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Hokkaido Self-Drive Hub (CTS -> Hakodate) -->
        <div class="rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[11px] uppercase tracking-wider font-semibold text-maple">Hokkaido Self-Drive · 7 Days / 6 Nights (Oct 16 – 22)</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">${C.escHtml(car.CarrierOrVendor || 'Toyota Rent a Car (JP Website · 20% Off)')}</h3>
              <p class="text-xs text-inkSoft mt-0.5">${C.escHtml(car.Route)}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <a href="https://rent.toyota.co.jp/" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark">Toyota JP Site (20% Off) ↗</a>
              <button type="button" data-action="edit-transport" data-id="${C.escHtml(car.LegID || 'CAR_1')}" class="px-3 py-1.5 rounded-xl text-xs font-medium bg-white border border-stoneLine hover:bg-sand cursor-pointer">Edit Car Booking</button>
            </div>
          </div>

          <!-- 4 Critical Self-Drive Readiness Checks -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🚐 5 Adults + 5 Suitcases</div>
              <p class="text-inkSoft mt-1">Book <strong>W3/W4 8-seater MPV</strong> (Noah / Voxy / Alphard) with folded 3rd row. Never book a 5-seat SUV!</p>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🛣️ ETC Card + 7-Day HEP</div>
              <p class="text-inkSoft mt-1">Reserve physical ETC card + <strong>Hokkaido Expressway Pass (7 days)</strong> — covers CTS → Furano → Noboribetsu → Toya → Hakodate tolls.</p>
            </div>
            <div class="rounded-xl bg-amberWarm-light/70 border border-amberWarm-border p-3">
              <div class="font-semibold text-amberWarm">❄️ Mid/Late-Oct Winter Tires</div>
              <p class="text-ink mt-1">Confirm <strong>studless snow tires</strong> at CTS pickup — early frost/snow is common on Furano/Biei &amp; Orofure Pass in mid-Oct!</p>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3">
              <div class="font-semibold text-ink">🪪 1949 Geneva IDP</div>
              <p class="text-inkSoft mt-1">Mandatory for every driver alongside physical SG licence. Rental window opens <strong>Apr 16, 2027 (6 mo prior)</strong>.</p>
            </div>
          </div>

          <!-- Car Booking Summary Row -->
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-sand/50 rounded-xl p-3.5 border border-stoneLine">
            <div><span class="text-inkMuted block text-[10px] uppercase">Pickup</span><strong>${C.escHtml(car.DepTime)}</strong><br/>${C.escHtml(car.TerminalOrPickup)}</div>
            <div><span class="text-inkMuted block text-[10px] uppercase">Drop-off (One-Way)</span><strong>${C.escHtml(car.ArrTime)}</strong><br/>${C.escHtml(car.Dropoff)}</div>
            <div><span class="text-inkMuted block text-[10px] uppercase">Confirmation #</span><strong class="font-mono">${C.escHtml(car.PNR || 'Opens Apr 16, 2027')}</strong></div>
            <div><span class="text-inkMuted block text-[10px] uppercase">Est. Cost (Covered by Me)</span><strong>${C.formatJpy(car.CostAmount || 115000)}</strong> (${C.formatSgd(car.CostSGD || 930.65)})</div>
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
        <div class="rounded-2xl bg-white border border-stoneLine p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1">
            <span class="text-[11px] uppercase tracking-wider font-semibold text-plum">Day 11 Rail Transfer · Mon Oct 25</span>
            <h3 class="font-serif text-xl font-medium text-ink">${C.escHtml(train.CarrierOrVendor || 'JR Hokkaido · Limited Express Hokuto')}</h3>
            <p class="text-xs text-inkSoft">${C.escHtml(train.Route)} · ${C.escHtml(train.FlightOrModel)} · ${C.escHtml(train.SeatOrOptions)}</p>
            <p class="text-xs text-inkMuted">${C.escHtml(train.Notes)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <a href="https://www.eki-net.com/en/jreast-train-reservation/Top/Index" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-plum text-white hover:opacity-90">JR-EAST Eki-net ↗</a>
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
    const activeDayNum = Number(app.ui.activeItineraryDay || 1);
    const activeDay = days.find((d) => Number(d.Day) === activeDayNum) || days[0] || {};
    const mapMode = app.ui.itineraryMapMode || (app.state.settings.googleMyMapsEmbedUrl ? 'mymaps' : 'gmaps');
    const focusedQuery = app.ui.focusedMapQuery || (activeDay.Location ? `${activeDay.Location} Japan` : 'Hokkaido Japan');
    const myMapsUrl = app.state.settings.googleMyMapsEmbedUrl || '';
    const wanderlogUrl = app.state.settings.wanderlogShareUrl || '';

    const activeIframeSrc = (mapMode === 'mymaps' && myMapsUrl)
      ? myMapsUrl
      : buildGoogleMapsEmbedUrl(focusedQuery);

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Header & Wanderlog Free Bridge Toolbar -->
        <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 4 · 17-Day Schedule · Mid/Late-Oct Sunsets (~16:30–16:50 JST)</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Itinerary, Timings &amp; Real Google Map</h2>
            <p class="text-sm text-inkSoft mt-1">Click any day or place on the left to focus the real Google Map on the right ($0 API cost). Sync seamlessly with Brother’s free Wanderlog plan.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${wanderlogUrl ? `<a href="${C.escHtml(wanderlogUrl)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-stoneLine hover:bg-sand text-ink">Open Wanderlog ↗</a>` : ''}
            <button type="button" data-action="open-wanderlog-import" class="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
              ↓ Import from Wanderlog
            </button>
            <button type="button" data-action="export-kml" class="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white border border-stoneLine hover:bg-sand text-ink cursor-pointer" title="Bypass Wanderlog Pro paywall — import straight into free Google My Maps">
              🗺 Export .KML (My Maps)
            </button>
            <button type="button" data-action="copy-wanderlog-email" class="px-3 py-1.5 rounded-full text-xs font-medium bg-sand hover:bg-stoneLine/60 text-inkSoft cursor-pointer" title="Copy bookings formatted for plans@wanderlog.com">
              ✉ Copy for plans@wanderlog.com
            </button>
          </div>
        </div>

        <!-- Split Screen: Left Day Accordion / Right Sticky Real Google Map -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <!-- LEFT PANE (7 cols): Collapsible 17 Days -->
          <div class="lg:col-span-7 space-y-2.5">
            ${days.map((d) => {
              const dNum = Number(d.Day);
              const isOpen = dNum === activeDayNum;
              let stops = [];
              try { stops = JSON.parse(d.StopsJSON || '[]'); } catch (_) {}

              return `
                <article class="rounded-2xl bg-white border ${isOpen ? 'border-pine shadow-sm' : 'border-stoneLine'} overflow-hidden transition-all">
                  <button type="button" data-action="select-itinerary-day" data-day="${dNum}" class="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-paper cursor-pointer">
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
                    <div class="px-4 pb-4 pt-1 border-t border-stoneLine/70 space-y-3 bg-paper/40">
                      <p class="text-xs sm:text-sm text-ink leading-relaxed">${C.escHtml(d.Activities)}</p>

                      <!-- Check-in / Meal / Drive Strip -->
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px]">
                        <div class="rounded-xl bg-white border border-stoneLine/80 p-2.5">
                          <span class="text-[10px] uppercase tracking-wider text-inkMuted block">Check-In / Out</span>
                          <span class="font-medium text-ink">${C.escHtml(d.CheckInOut || '—')}</span>
                        </div>
                        <div class="rounded-xl bg-white border border-stoneLine/80 p-2.5">
                          <span class="text-[10px] uppercase tracking-wider text-inkMuted block">Meal Timings</span>
                          <span class="font-medium text-ink">${C.escHtml(d.MealTimings || '—')}</span>
                        </div>
                        <div class="rounded-xl bg-white border border-stoneLine/80 p-2.5">
                          <span class="text-[10px] uppercase tracking-wider text-inkMuted block">Transit / MapCode</span>
                          <span class="font-medium text-ink">${C.escHtml(d.DriveLegMapCode || '—')}</span>
                        </div>
                      </div>

                      <!-- Clickable Day Stops List (Focuses Real Google Map on Right!) -->
                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between">
                          <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkMuted">Stops on Day ${dNum} (click any pin to focus Google Map)</span>
                          <button type="button" data-action="add-itinerary-stop" data-day="${dNum}" class="text-xs font-semibold text-pine hover:underline cursor-pointer">+ Add Stop</button>
                        </div>
                        ${stops.length === 0 ? `<div class="text-xs text-inkMuted italic">No stops pinned yet — click "+ Add Stop" or Import from Wanderlog.</div>` : stops.map((st, idx) => `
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

          <!-- RIGHT PANE (5 cols): Sticky Real Google Map (Zero API Key, $0 Forever) -->
          <div class="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
            <div class="rounded-2xl bg-white border border-stoneLine overflow-hidden shadow-sm">
              <div class="px-4 py-3 bg-sand/70 border-b border-stoneLine flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-[10.5px] uppercase tracking-wider font-semibold text-maple">Real Google Maps · $0 Free Embed</div>
                  <div class="text-xs font-semibold text-ink truncate">${mapMode === 'mymaps' && myMapsUrl ? 'Full Trip Multi-Pin Google My Maps' : C.escHtml(focusedQuery)}</div>
                </div>
                <div class="inline-flex p-0.5 rounded-lg bg-white border border-stoneLine text-[11px]">
                  <button type="button" data-action="set-map-mode" data-mode="gmaps" class="px-2 py-1 rounded-md font-semibold cursor-pointer ${mapMode !== 'mymaps' ? 'bg-ink text-paper' : 'text-inkSoft'}">Focused Pin</button>
                  <button type="button" data-action="set-map-mode" data-mode="mymaps" class="px-2 py-1 rounded-md font-semibold cursor-pointer ${mapMode === 'mymaps' ? 'bg-ink text-paper' : 'text-inkSoft'}">My Maps</button>
                </div>
              </div>

              ${mapMode === 'mymaps' && !myMapsUrl ? `
                <div class="p-6 text-center space-y-3 bg-paper">
                  <div class="font-serif text-lg text-ink">Free Multi-Pin Google My Maps</div>
                  <p class="text-xs text-inkSoft leading-relaxed">
                    Zero Google Places API fees &amp; zero Wanderlog Pro subscription needed:<br/>
                    1. Click <strong>Export .KML (My Maps)</strong> above.<br/>
                    2. Import the KML at <a href="https://www.google.com/mymaps" target="_blank" rel="noopener" class="text-pine underline font-semibold">mymaps.google.com ↗</a> (takes 10 seconds!).<br/>
                    3. Click <em>Share → Embed on my site</em> and paste the embed URL in <strong>Settings</strong> to view all 17 days of pins right here!
                  </p>
                  <button type="button" data-action="open-settings" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-pine text-white cursor-pointer">Paste My Maps Embed URL in Settings</button>
                </div>
              ` : `
                <div class="relative w-full h-[460px] lg:h-[580px] bg-sand">
                  <iframe
                    src="${C.escHtml(activeIframeSrc)}"
                    class="w-full h-full border-0"
                    loading="lazy"
                    referrerpolicy="no-referrer-when-downgrade"
                    allowfullscreen
                    title="Hokkaido + Tokyo 2027 Google Map"
                  ></iframe>
                </div>
              `}

              <div class="px-4 py-2.5 bg-paper border-t border-stoneLine flex items-center justify-between text-[11px] text-inkSoft">
                <span>Day ${activeDayNum} · Sunset ${C.escHtml(activeDay.SunsetJST || '16:40 JST')}</span>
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
