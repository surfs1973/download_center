/**
 * Hokkaido + Tokyo 2027 — Dedicated Read-Only Parents Dashboard Renderer
 * STRICT PRIVACY GUARANTEE: Renders ZERO prices, ZERO costs, ZERO currency symbols,
 * ZERO payment modes, and ZERO edit/budget controls.
 */
(function (global) {
  'use strict';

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

  function isConfirmedStatus(status) {
    return String(status || '').trim().toLowerCase() === 'confirmed';
  }

  function renderStatusPill(confirmed, tentativeText) {
    if (confirmed) {
      return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pine text-white shrink-0">✓ Confirmed</span>';
    }
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border shrink-0">${tentativeText || 'Tentative'}</span>`;
  }

  function renderOverview(container, data) {
    const C = global.TripDashboardCore;
    const s = data.settings;
    const daysToGo = C.daysUntil('2027-10-15');

    // Group hotel rooms by StopID to determine per-stop confirmation status
    const stopGroups = {};
    (data.hotels || []).forEach((h) => {
      const sid = Number(h.StopID);
      if (!stopGroups[sid]) stopGroups[sid] = [];
      stopGroups[sid].push(h);
    });
    const uniqueHotels = Object.keys(stopGroups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((sid) => {
        const pair = stopGroups[sid];
        const confirmedRooms = pair.filter((r) => isConfirmedStatus(r.Status)).length;
        return Object.assign({}, pair[0], {
          _allConfirmed: pair.length > 0 && confirmedRooms === pair.length,
          _confirmedRooms: confirmedRooms,
          _totalRooms: pair.length,
        });
      });

    const transportRows = data.transport || [];
    const flights = transportRows.filter((r) => r.Type === 'IntlFlight' || r.Type === 'DomFlight');
    const ground = transportRows.filter((r) => r.Type === 'RentalCar' || r.Type === 'Train');

    const flightsConfirmedCount = flights.filter((f) => isConfirmedStatus(f.Status)).length;
    const allFlightsConfirmed = flights.length > 0 && flightsConfirmedCount === flights.length;
    const hotelsConfirmedCount = uniqueHotels.filter((h) => h._allConfirmed).length;
    const allHotelsConfirmed = uniqueHotels.length > 0 && hotelsConfirmedCount === uniqueHotels.length;
    const groundConfirmedCount = ground.filter((g) => isConfirmedStatus(g.Status)).length;
    const allGroundConfirmed = ground.length > 0 && groundConfirmedCount === ground.length;
    const hasTentativeItems = !(allFlightsConfirmed && allHotelsConfirmed && allGroundConfirmed);

    const progressBannerHtml = hasTentativeItems
      ? `
        <div class="rounded-2xl bg-amberWarm-light/70 border border-amberWarm-border p-4 sm:p-5 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs uppercase tracking-[0.14em] font-semibold text-amberWarm">Planning Progress</div>
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span class="px-2.5 py-0.5 rounded-full ${allFlightsConfirmed ? 'bg-pine text-white' : 'bg-white text-amberWarm border border-amberWarm-border'}">
                ${allFlightsConfirmed ? '✓ Flights Confirmed' : (flightsConfirmedCount > 0 ? `Flights: ${flightsConfirmedCount}/${flights.length} Confirmed` : 'Flights: Tentative')}
              </span>
              <span class="px-2.5 py-0.5 rounded-full ${allHotelsConfirmed ? 'bg-pine text-white' : 'bg-white text-amberWarm border border-amberWarm-border'}">
                ${allHotelsConfirmed ? '✓ All 7 Hotels Confirmed' : (hotelsConfirmedCount > 0 ? `Hotels: ${hotelsConfirmedCount} of ${uniqueHotels.length} Confirmed` : 'Hotels: Tentative')}
              </span>
              <span class="px-2.5 py-0.5 rounded-full ${allGroundConfirmed ? 'bg-pine text-white' : 'bg-white text-amberWarm border border-amberWarm-border'}">
                ${allGroundConfirmed ? '✓ Car & Train Confirmed' : 'Car & Train: Tentative'}
              </span>
            </div>
          </div>
          <p class="text-sm text-inkSoft leading-relaxed">
            Items marked <strong class="text-amberWarm">Tentative</strong> are our preferred picks and remain subject to availability. Japanese hotels and car rentals typically open bookings 3 to 12 months ahead, so we will confirm each stay as its booking window opens.
          </p>
        </div>
      `
      : '';

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Warm Hero Card -->
        <div class="rounded-3xl bg-white border border-stoneLine p-6 sm:p-8 shadow-xs space-y-4">
          <div class="text-xs uppercase tracking-[0.16em] font-semibold text-maple">Family Autumn Trip · Oct 15 – 31, 2027</div>
          <h2 class="font-serif text-3xl sm:text-4xl font-medium text-ink leading-tight">
            Welcome ${C.escHtml(s.parent1Name)} &amp; ${C.escHtml(s.parent2Name)} to our Hokkaido &amp; Tokyo journey
          </h2>
          <p class="text-base text-inkSoft leading-relaxed max-w-3xl">
            Sixteen relaxed autumn nights across golden Hokkaido foliage, steaming milky sulfur onsens, Lake Toya fireworks, Hakodate morning seafood, Sapporo’s golden ginkgo trees, and three sunny days in Tokyo Ginza.
          </p>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div class="rounded-2xl bg-paper border border-stoneLine p-4">
              <div class="text-[11px] uppercase tracking-wider text-maple font-semibold">Countdown</div>
              <div class="font-serif text-2xl sm:text-3xl font-semibold text-ink tabular-nums mt-1">${daysToGo !== null ? daysToGo : '-'} days</div>
              <div class="text-xs text-inkSoft mt-0.5">Depart Fri Oct 15</div>
            </div>
            <div class="rounded-2xl bg-paper border border-stoneLine p-4">
              <div class="text-[11px] uppercase tracking-wider text-pine font-semibold">Duration</div>
              <div class="font-serif text-2xl sm:text-3xl font-semibold text-ink mt-1">17 Days</div>
              <div class="text-xs text-inkSoft mt-0.5">16 nights · 7 stops</div>
            </div>
            <div class="rounded-2xl bg-paper border border-stoneLine p-4">
              <div class="text-[11px] uppercase tracking-wider text-plum font-semibold">Travellers</div>
              <div class="font-serif text-2xl sm:text-3xl font-semibold text-ink mt-1">5 Family</div>
              <div class="text-xs text-inkSoft mt-0.5 truncate">${C.escHtml(s.parent1Name)}, ${C.escHtml(s.parent2Name)}, ${C.escHtml(s.sisterName)}, ${C.escHtml(s.meName)}, ${C.escHtml(s.bro2Name)}</div>
            </div>
            <div class="rounded-2xl bg-paper border border-stoneLine p-4">
              <div class="text-[11px] uppercase tracking-wider text-amberWarm font-semibold">Season</div>
              <div class="font-serif text-2xl sm:text-3xl font-semibold text-ink mt-1">Autumn</div>
              <div class="text-xs text-inkSoft mt-0.5">Hokkaido 6–15°C · Tokyo 14–21°C</div>
            </div>
          </div>
        </div>

        ${progressBannerHtml}

        <!-- Route At A Glance -->
        <div class="rounded-3xl bg-white border border-stoneLine p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-serif text-2xl font-medium text-ink">Our 7-Stop Route</h3>
            ${!allHotelsConfirmed ? '<span class="text-xs text-inkSoft">Dashed cards are preferred picks awaiting booking windows</span>' : ''}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${uniqueHotels.map((h) => `
              <div class="rounded-2xl bg-paper border ${h._allConfirmed ? 'border-stoneLine' : 'border-dashed border-amberWarm/60'} p-4 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="text-xs font-semibold text-maple">Stop ${h.StopID} · ${C.escHtml(h.CheckIn)} → ${C.escHtml(h.CheckOut)}</div>
                  ${renderStatusPill(h._allConfirmed, h._confirmedRooms > 0 ? `${h._confirmedRooms}/${h._totalRooms} Confirmed` : 'Tentative')}
                </div>
                <div class="font-serif text-lg font-medium text-ink">${C.escHtml(h.City)}</div>
                <div class="text-sm font-medium text-pine">${C.escHtml(h.HotelName)}</div>
                <div class="text-xs text-inkSoft">${C.escHtml(h.MealPlan)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Gentle Weather & Packing Tips -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="rounded-2xl bg-pine-light/60 border border-pine-border p-5 space-y-2">
            <h4 class="font-serif text-xl font-medium text-pine">Autumn Weather &amp; Clothing Tips</h4>
            <ul class="text-sm text-ink space-y-1.5 list-disc pl-5">
              <li><strong>Furano, Noboribetsu &amp; Lake Toya (Oct 16–22):</strong> Crisp autumn days (8–14°C), chilly evenings (3–7°C). Bring a warm packable down jacket, scarf, and comfortable walking shoes.</li>
              <li><strong>Hakodate &amp; Sapporo (Oct 22–28):</strong> Cool breezy harbor &amp; golden ginkgo avenues (7–15°C).</li>
              <li><strong>Tokyo Ginza (Oct 28–31):</strong> Pleasant mild autumn (14–21°C), so light layers work great.</li>
              <li><strong>Mid-trip Laundry:</strong> Our Hakodate hotel (Days 8–10) has an <strong>in-room washer-dryer</strong>, so we can pack light!</li>
            </ul>
          </div>
          <div class="rounded-2xl bg-amberWarm-light/60 border border-amberWarm-border p-5 space-y-2">
            <h4 class="font-serif text-xl font-medium text-amberWarm">Comfort &amp; Pacing Highlights</h4>
            <ul class="text-sm text-ink space-y-1.5 list-disc pl-5">
              <li><strong>Easy Airport Overnight:</strong> Night 1 hotel is right inside Haneda Terminal 2, letting us step straight out to our morning Sapporo flight.</li>
              <li><strong>Spacious 8-Seater MPV:</strong> Roomy seating + trunk space for all 5 suitcases from Chitose through Hakodate.</li>
              <li><strong>Scenic Coastal Train:</strong> No long highway drive back. Relax on the Limited Express Hokuto from Hakodate to Sapporo.</li>
              <li><strong>Relaxed Rest Days:</strong> Built-in slower onsen day in Noboribetsu (Day 5) and lakeside day in Toya (Day 7).</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function renderHotels(container, data) {
    const C = global.TripDashboardCore;
    const s = data.settings;
    const groups = {};
    (data.hotels || []).forEach((h) => {
      const sid = Number(h.StopID);
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(h);
    });

    const sortedSids = Object.keys(groups).map(Number).sort((a, b) => a - b);
    const anyTentativeHotel = sortedSids.some((sid) => !groups[sid].every((r) => isConfirmedStatus(r.Status)));

    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <p class="text-xs uppercase tracking-[0.14em] font-semibold text-maple">7 Carefully Chosen Stays</p>
          <h2 class="font-serif text-3xl font-medium text-ink mt-1">Where We’re Staying</h2>
          <p class="text-sm sm:text-base text-inkSoft mt-1">
            Every hotel, room setup, meal highlight, check-in time, and Japanese address for taxis.${anyTentativeHotel ? ' Stays marked <strong class="text-amberWarm">Tentative</strong> are our preferred picks and remain subject to availability when booking opens.' : ''}
          </p>
        </div>

        <div class="space-y-4">
          ${sortedSids.map((sid) => {
            const pair = groups[sid];
            const main = pair[0] || {};
            const pRoom = pair.find((r) => String(r.RoomGroup).toLowerCase().includes('parent'));
            const bRoom = pair.find((r) => !String(r.RoomGroup).toLowerCase().includes('parent'));
            const confirmedCount = pair.filter((r) => isConfirmedStatus(r.Status)).length;
            const allConfirmed = pair.length > 0 && confirmedCount === pair.length;
            const partialConfirmed = confirmedCount > 0 && confirmedCount < pair.length;
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(main.HotelNameJP + ' ' + main.AddressJP)}`;

            return `
              <article class="rounded-3xl bg-white border ${allConfirmed ? 'border-stoneLine' : 'border-dashed border-amberWarm/60'} p-5 sm:p-6 space-y-4 shadow-xs">
                <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-stoneLine">
                  <div>
                    <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-maple">
                      <span>Stop ${sid} · ${C.escHtml(main.City)}</span>
                      <span class="text-stoneLine">·</span>
                      <span>${C.escHtml(main.CheckIn)} → ${C.escHtml(main.CheckOut)}</span>
                      <span class="px-2.5 py-0.5 rounded-full bg-pine-light text-pine border border-pine-border">${C.escHtml(main.MealPlan)}</span>
                      ${renderStatusPill(allConfirmed, partialConfirmed ? `${confirmedCount} of ${pair.length} Rooms Confirmed` : 'Tentative')}
                    </div>
                    <h3 class="font-serif text-2xl font-medium text-ink mt-1">${C.escHtml(main.HotelName)}</h3>
                    <div class="text-sm text-inkSoft mt-0.5">${C.escHtml(main.HotelNameJP)}</div>
                    ${!allConfirmed ? '<div class="text-xs text-amberWarm mt-1">Preferred stay (subject to availability when booking opens)</div>' : ''}
                  </div>
                  <div class="flex flex-wrap gap-2 shrink-0">
                    ${main.OfficialURL ? `<a href="${C.escHtml(main.OfficialURL)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-sand hover:bg-stoneLine/70 text-ink">Hotel Website ↗</a>` : ''}
                    <a href="${mapsUrl}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark">Google Maps ↗</a>
                  </div>
                </div>

                ${main.Notes ? `<p class="text-sm sm:text-base text-ink leading-relaxed">${C.escHtml(main.Notes)}</p>` : ''}

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  ${pRoom ? `
                    <div class="rounded-2xl bg-plum-light/50 border border-plum-border p-4">
                      <div class="flex items-center justify-between gap-2">
                        <div class="text-xs uppercase tracking-wider font-semibold text-plum">${C.escHtml(s.parent1Name)}, ${C.escHtml(s.parent2Name)} &amp; ${C.escHtml(s.sisterName)}’s Room</div>
                        ${partialConfirmed ? renderStatusPill(isConfirmedStatus(pRoom.Status), 'Tentative') : ''}
                      </div>
                      <div class="font-semibold text-ink mt-1">${C.escHtml(pRoom.RoomType)}</div>
                    </div>
                  ` : ''}
                  ${bRoom ? `
                    <div class="rounded-2xl bg-pine-light/50 border border-pine-border p-4">
                      <div class="flex items-center justify-between gap-2">
                        <div class="text-xs uppercase tracking-wider font-semibold text-pine">${C.escHtml(s.meName)} &amp; ${C.escHtml(s.bro2Name)}’s Room</div>
                        ${partialConfirmed ? renderStatusPill(isConfirmedStatus(bRoom.Status), 'Tentative') : ''}
                      </div>
                      <div class="font-semibold text-ink mt-1">${C.escHtml(bRoom.RoomType)}</div>
                    </div>
                  ` : ''}
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-paper rounded-2xl p-3.5 border border-stoneLine">
                  <div><span class="text-inkMuted block uppercase text-[10px]">Check-In / Check-Out</span><strong class="text-ink">In ${C.escHtml(main.CheckInTime || '15:00')} · Out ${C.escHtml(main.CheckOutTime || '11:00')}</strong></div>
                  <div class="sm:col-span-2"><span class="text-inkMuted block uppercase text-[10px]">Japanese Address (Show Taxi)</span><strong class="text-ink select-all">${C.escHtml(main.AddressJP)}</strong> · ☎ ${C.escHtml(main.PhoneJP)}</div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderTransport(container, data) {
    const C = global.TripDashboardCore;
    const rows = data.transport || [];
    const flights = rows.filter((r) => r.Type === 'IntlFlight' || r.Type === 'DomFlight');
    const ground = rows.filter((r) => r.Type === 'RentalCar' || r.Type === 'Train');
    const anyTentative = rows.some((r) => !isConfirmedStatus(r.Status));

    container.innerHTML = `
      <div class="space-y-6">
        <div>
          <p class="text-xs uppercase tracking-[0.14em] font-semibold text-maple">Smooth Non-Stop Flights, Spacious MPV &amp; Scenic Train</p>
          <h2 class="font-serif text-3xl font-medium text-ink mt-1">Flights &amp; Getting Around</h2>
          ${anyTentative ? '<p class="text-sm text-inkSoft mt-1">Items marked <strong class="text-amberWarm">Tentative</strong> are our preferred options and will switch to Confirmed once booked.</p>' : ''}
        </div>

        <!-- 4 Flights -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${flights.map((f, idx) => {
            const conf = isConfirmedStatus(f.Status);
            return `
            <div class="rounded-3xl bg-white border ${conf ? 'border-stoneLine' : 'border-dashed border-amberWarm/60'} p-5 space-y-3 shadow-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-ink text-paper">Flight ${idx + 1} · ${C.escHtml(f.Date)}</span>
                <div class="flex items-center gap-2">
                  <span class="text-xs font-semibold text-pine">${C.escHtml(f.CarrierOrVendor)}</span>
                  ${renderStatusPill(conf, 'Tentative')}
                </div>
              </div>
              <h3 class="font-serif text-2xl font-medium text-ink">${C.escHtml(f.Route)}</h3>
              <div class="text-sm font-semibold text-maple">${C.escHtml(f.FlightOrModel)}</div>
              <div class="grid grid-cols-2 gap-3 text-sm bg-paper rounded-2xl p-3.5 border border-stoneLine">
                <div>
                  <div class="text-[10.5px] uppercase text-inkMuted">Departure</div>
                  <div class="font-semibold text-ink">${C.escHtml(f.DepTime)}</div>
                  <div class="text-xs text-inkSoft mt-0.5">${C.escHtml(f.TerminalOrPickup)}</div>
                </div>
                <div>
                  <div class="text-[10.5px] uppercase text-inkMuted">Arrival</div>
                  <div class="font-semibold text-ink">${C.escHtml(f.ArrTime)}</div>
                  <div class="text-xs text-inkSoft mt-0.5">${C.escHtml(f.Dropoff)}</div>
                </div>
              </div>
              <div class="text-xs text-inkSoft"><strong>Baggage Allowance:</strong> ${C.escHtml(f.BaggageOrLuggage)}</div>
              ${f.Notes ? `<p class="text-sm text-ink leading-relaxed">${C.escHtml(f.Notes)}</p>` : ''}
            </div>
          `;
          }).join('')}
        </div>

        <!-- Ground Transport (Car & Train) -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${ground.map((g) => {
            const conf = isConfirmedStatus(g.Status);
            return `
            <div class="rounded-3xl bg-white border ${conf ? 'border-stoneLine' : 'border-dashed border-amberWarm/60'} p-5 space-y-2.5 shadow-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="px-2.5 py-1 rounded-full text-xs font-semibold ${g.Type === 'RentalCar' ? 'bg-amberWarm-light text-amberWarm border border-amberWarm-border' : 'bg-plum-light text-plum border border-plum-border'}">
                  ${g.Type === 'RentalCar' ? '🚐 Hokkaido Scenic Road Trip' : '🚆 Scenic Express Train'}
                </span>
                ${renderStatusPill(conf, 'Tentative')}
              </div>
              <h3 class="font-serif text-2xl font-medium text-ink">${C.escHtml(g.Route)}</h3>
              <div class="text-sm font-semibold text-pine">${C.escHtml(g.FlightOrModel)}</div>
              ${!conf ? '<div class="text-xs text-amberWarm">Preferred option (subject to availability when booking opens)</div>' : ''}
              <div class="text-xs text-inkSoft"><strong>Start:</strong> ${C.escHtml(g.DepTime)} (${C.escHtml(g.TerminalOrPickup)})</div>
              <div class="text-xs text-inkSoft"><strong>Finish:</strong> ${C.escHtml(g.ArrTime)} (${C.escHtml(g.Dropoff)})</div>
              ${g.Notes ? `<p class="text-sm text-ink pt-1 leading-relaxed">${C.escHtml(g.Notes)}</p>` : ''}
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderItinerary(container, data, ui) {
    const C = global.TripDashboardCore;
    const days = (data.itinerary || []).slice().sort((a, b) => Number(a.Day) - Number(b.Day));
    const activeDayNum = Number(ui.activeDay || 1);
    const activeDay = days.find((d) => Number(d.Day) === activeDayNum) || days[0] || {};
    const focusedQuery = ui.focusedQuery || `${activeDay.Location || 'Hokkaido'} Japan`;
    const iframeSrc = buildGoogleMapsEmbedUrl(focusedQuery);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p class="text-xs uppercase tracking-[0.14em] font-semibold text-maple">Day-by-Day Plan · Updated Live</p>
            <h2 class="font-serif text-3xl font-medium text-ink mt-1">17-Day Itinerary &amp; Map</h2>
            <p class="text-sm sm:text-base text-inkSoft mt-1">Tap any day or sightseeing spot on the left to see where it is on Google Maps. Daily plans are a work in progress as we add ideas on Wanderlog.</p>
          </div>
          ${data.settings && data.settings.wanderlogShareUrl ? `
            <a href="${C.escHtml(data.settings.wanderlogShareUrl)}" target="_blank" rel="noopener" class="self-start sm:self-auto px-4 py-2 rounded-full text-xs font-semibold bg-white border border-stoneLine hover:bg-sand text-ink">
              Open Live Wanderlog Plan ↗
            </a>
          ` : ''}
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 space-y-2.5">
            ${days.map((d) => {
              const dn = Number(d.Day);
              const isOpen = dn === activeDayNum;
              let stops = [];
              try { stops = JSON.parse(d.StopsJSON || '[]'); } catch (_) {}
              return `
                <article class="rounded-2xl bg-white border ${isOpen ? 'border-pine shadow-sm' : 'border-stoneLine'} overflow-hidden">
                  <button type="button" data-action="select-day" data-day="${dn}" class="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-paper cursor-pointer">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2 text-xs">
                        <span class="px-2.5 py-0.5 rounded-md font-semibold ${isOpen ? 'bg-pine text-white' : 'bg-sand text-ink'}">Day ${dn}</span>
                        <span class="font-semibold text-maple">${C.escHtml(d.Date)}</span>
                        <span class="px-2 py-0.5 rounded-full bg-amberWarm-light text-amberWarm font-medium">☀ Sunset ${C.escHtml(d.SunsetJST)}</span>
                      </div>
                      <h3 class="font-serif text-xl font-medium text-ink mt-1">${C.escHtml(d.Location)}</h3>
                    </div>
                    <span class="text-sm text-inkMuted">${isOpen ? '▲' : '▼'}</span>
                  </button>
                  ${isOpen ? `
                    <div class="px-4 pb-4 pt-2 border-t border-stoneLine/70 space-y-3 bg-paper/50">
                      ${d.Activities ? `<p class="text-sm sm:text-base text-ink leading-relaxed">${C.escHtml(d.Activities)}</p>` : ''}
                      ${(d.CheckInOut || d.MealTimings) ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          ${d.CheckInOut ? `<div class="rounded-xl bg-white border border-stoneLine p-3"><span class="text-inkMuted block uppercase text-[10px]">Hotel Check-In / Out</span><strong class="text-ink">${C.escHtml(d.CheckInOut)}</strong></div>` : ''}
                          ${d.MealTimings ? `<div class="rounded-xl bg-white border border-stoneLine p-3"><span class="text-inkMuted block uppercase text-[10px]">Meals</span><strong class="text-ink">${C.escHtml(d.MealTimings)}</strong></div>` : ''}
                        </div>
                      ` : ''}
                      ${stops.length ? `
                        <div class="space-y-1.5">
                          ${stops.map((st, idx) => `
                            <button type="button" data-action="focus-stop" data-query="${C.escHtml(st.mapsQuery || st.name)}" class="w-full text-left flex items-center gap-3 rounded-xl bg-white border border-stoneLine px-3.5 py-2.5 hover:border-pine cursor-pointer">
                              <span class="w-6 h-6 rounded-full bg-maple text-white text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                              <div class="min-w-0">
                                <div class="text-sm font-semibold text-ink">${st.time ? `<span class="text-pine mr-1.5">${C.escHtml(st.time)}</span>` : ''}${C.escHtml(st.name)}</div>
                                ${st.note ? `<div class="text-xs text-inkSoft">${C.escHtml(st.note)}</div>` : ''}
                              </div>
                            </button>
                          `).join('')}
                        </div>
                      ` : (!d.Activities ? `<p class="text-sm text-inkSoft italic">Daily sightseeing spots coming soon. We are planning this day on Wanderlog!</p>` : '')}
                      <a href="${C.escHtml(buildDayRouteUrl(d))}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark">
                        🧭 View Day ${dn} Route in Google Maps ↗
                      </a>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('')}
          </div>

          <div class="lg:col-span-5 lg:sticky lg:top-[8.75rem] self-start">
            <div class="rounded-3xl bg-white border border-stoneLine overflow-hidden shadow-xs flex flex-col lg:max-h-[calc(100vh-9.75rem)]">
              <div class="px-4 py-3 bg-sand/70 border-b border-stoneLine shrink-0">
                <div class="text-[10.5px] uppercase tracking-wider font-semibold text-maple">Google Maps</div>
                <div class="text-sm font-semibold text-ink truncate">${C.escHtml(focusedQuery)}</div>
              </div>
              <div class="w-full h-[380px] lg:h-[min(500px,calc(100vh-14.5rem))] bg-sand">
                <iframe src="${C.escHtml(iframeSrc)}" class="w-full h-full border-0" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Trip Google Map"></iframe>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  global.ParentsView = { renderOverview, renderHotels, renderTransport, renderItinerary };
})(window);
