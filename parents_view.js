/**
 * Hokkaido + Tokyo 2027 | Dedicated Read-Only Parents Dashboard Renderer
 * STRICT PRIVACY GUARANTEE: Renders ZERO prices, ZERO costs, ZERO currency symbols,
 * ZERO payment modes, and ZERO edit/budget controls.
 */
(function (global) {
  'use strict';

  // Verified geographic coordinates for the inline 7-Stop Route & Tokyo Area SVG Maps
  const STOP_COORDS = {
    1: [35.5512, 139.7888], // Haneda Terminal 2
    2: [43.3458, 142.3910], // Furano
    3: [42.4956, 141.1429], // Noboribetsu
    4: [42.5653, 140.8222], // Lake Toya
    5: [41.7717, 140.7254], // Hakodate
    6: [43.0663, 141.3516], // Sapporo
    7: [35.6690, 139.7635], // Hotel Gracery Ginza
  };

  const STOP_NIGHTS = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3 };

  const TOKYO_HOTEL_COORDS = [
    { pattern: /gracery\s*ginza/i, coords: [35.6690, 139.7635], shortName: 'Hotel Gracery Ginza', transitSummary: '3 min to Ginza Stn · 5 min to Higashi-Ginza (direct Haneda) · 7 min to JR Shimbashi' },
    { pattern: /sotetsu.*(sanchome|3[\s-]*chome|ginza[\s-]*san)/i, coords: [35.6722, 139.7667], shortName: 'Sotetsu Fresa Ginza 3-chome', transitSummary: '2 min to Ginza Stn · 3 min to Higashi-Ginza (direct Haneda)' },
    { pattern: /sotetsu.*(nanachome|7[\s-]*chome|ginza[\s-]*nana)/i, coords: [35.6682, 139.7646], shortName: 'Sotetsu Fresa Ginza 7-chome', transitSummary: '5 min to Ginza Stn · 6 min to JR Shimbashi' },
    { pattern: /remm.*kyobashi/i, coords: [35.6769, 139.7699], shortName: 'remm Tokyo Kyobashi', transitSummary: '1 min to Kyobashi Stn · 7 min to JR Tokyo Stn' },
    { pattern: /remm.*hibiya/i, coords: [35.6731, 139.7595], shortName: 'remm Hibiya', transitSummary: '2 min to Hibiya Stn · 4 min to JR Yurakucho' },
  ];

  const GINZA_SVG_CONTEXT = {
    anchors: [
      { name: 'JR Tokyo Stn', lat: 35.6812, lng: 139.7671, major: true },
      { name: 'JR Yurakucho', lat: 35.6750, lng: 139.7633, major: true },
      { name: 'Ginza Crossing', lat: 35.6712, lng: 139.7650, major: true },
      { name: 'Hibiya Stn', lat: 35.6745, lng: 139.7595, major: false },
      { name: 'Kyobashi Stn', lat: 35.6768, lng: 139.7704, major: false },
      { name: 'Higashi-Ginza', lat: 35.6695, lng: 139.7674, major: false },
      { name: 'JR Shimbashi', lat: 35.6664, lng: 139.7583, major: true },
    ],
    lines: [
      {
        name: 'JR Yamanote',
        color: '#6CA140',
        dash: '',
        pts: [[35.6832, 139.7681], [35.6812, 139.7671], [35.6750, 139.7633], [35.6664, 139.7583], [35.6645, 139.7573]],
      },
      {
        name: 'Ginza Line',
        color: '#E08A1E',
        dash: '',
        pts: [[35.6805, 139.7726], [35.6768, 139.7704], [35.6712, 139.7650], [35.6664, 139.7583]],
      },
      {
        name: 'Asakusa Line (Direct Haneda)',
        color: '#B84B5B',
        dash: '5 4',
        pts: [[35.6762, 139.7728], [35.6695, 139.7674], [35.6664, 139.7583]],
      },
      {
        name: 'Hibiya Line',
        color: '#8493A1',
        dash: '2 3',
        pts: [[35.6755, 139.7572], [35.6745, 139.7595], [35.6712, 139.7650], [35.6695, 139.7674], [35.6677, 139.7724]],
      },
    ],
  };

  // Curated, parent-friendly hotel profiles (zero prices, zero booking jargon, zero em dashes)
  const PARENTS_HOTEL_PROFILES = {
    1: {
      videoId: 'aucxO_9CTWw',
      videoCaption: 'Haneda Excel Hotel Tokyu Walkthrough',
      shortUrl: 'https://www.youtube.com/shorts/9t3FONodaEA',
      tagline: 'Directly inside Haneda Terminal 2 so we can walk straight out to our morning Sapporo flight.',
      quickTags: ['Inside Terminal 2', 'Soundproof Rooms', 'Easy Morning Check-In'],
      highlights: [
        { label: 'Location', text: 'Connected directly to the Haneda Terminal 2 departure lobby, steps from check-in counters and the observation deck.' },
        { label: 'Rooms & Baths', text: 'Warm, calm rooms with soundproof glass and private en-suite bathrooms.' },
        { label: 'Dining', text: 'On-site Flyers Table restaurant and bar, plus Terminal 2 cafes and convenience stores right downstairs.' },
      ],
    },
    2: {
      videoId: 'jrWyW_w_UAE',
      videoCaption: 'La Vista Furano Hills Walkthrough',
      shortUrl: 'https://www.youtube.com/shorts/_1zYApFknFw',
      tagline: 'Modern hot-spring resort in Furano with rooftop panoramic baths, 3 complimentary private onsens, and nightly ramen.',
      quickTags: ['9F Rooftop Onsen', '3 Free Private Baths', 'Free Nightly Ramen'],
      highlights: [
        { label: 'Location', text: '3-minute walk from JR Furano Station in town centre, with restaurants nearby and guest parking on site.' },
        { label: 'Hot Springs', text: '9th-floor natural hot-spring baths (indoor, open-air, and sauna) plus 3 complimentary private family baths.' },
        { label: 'Dining & Perks', text: 'Hokkaido seafood breakfast buffet, free late-night Yonaki Soba ramen after 10 pm, post-bath ice cream, massage chairs, and lobby coffee bar.' },
      ],
    },
    3: {
      videoId: 'foWTWpmYGQ4',
      videoCaption: 'Takinoya Bekkan Tamanoyu Walkthrough',
      shortUrl: 'https://www.youtube.com/shorts/OGpepv7husg',
      tagline: 'Intimate 24-room traditional ryokan with milky sulfur hot springs and charcoal-grilled robata kaiseki dinners.',
      quickTags: ['Milky Sulfur Onsen', 'Private Family Bath', 'Robata Kaiseki'],
      highlights: [
        { label: 'Location', text: 'Quiet traditional inn just off Noboribetsu Onsen main street, about an 8-minute walk to Hell Valley (Jigokudani).' },
        { label: 'Hot Springs', text: 'Free-flowing milky-white sulfur spring baths plus a reservable private open-air family bath.' },
        { label: 'Dining & Vibe', text: 'Half-board stay featuring Hokkaido kaiseki dinner with charcoal-grilled robatayaki and traditional Japanese breakfast, plus a cozy sunken irori hearth lobby.' },
      ],
    },
    4: {
      videoId: 'fzbjpYJU1h8',
      videoCaption: 'Nonokaze Club Building & Lounge Review',
      shortUrl: 'https://www.youtube.com/shorts/0CSW4v2aXYQ',
      tagline: 'Lakefront resort on Lake Toya with Club Building lounge perks, a 9F infinity onsen, and fireworks views from the room.',
      quickTags: ['Club Lounge Access', '9F Infinity Onsen', 'Lake Fireworks View'],
      highlights: [
        { label: 'Club Building Perks', text: 'Staying in the renovated Club Building unlocks complimentary access to the private Club Lounge (NONO-KA) for drinks, Hokkaido cheeses, desserts, afternoon draft beer, and evening gelato.' },
        { label: 'Hot Springs', text: '9th-floor panoramic infinity open-air bath overlooking Lake Toya, sauna, and a nostalgic Showa-style public bath.' },
        { label: 'Dining & Views', text: 'Daily lake-view buffet breakfast and dinner with live seafood and steak stations, right across from the Lake Toya cruise pier.' },
      ],
    },
    5: {
      videoId: 'mGqT8WPITdo',
      videoCaption: 'Tokyu Stay Hakodate Walkthrough',
      shortUrl: 'https://www.youtube.com/shorts/CIKvhgQTHw0',
      tagline: 'Right beside Hakodate Morning Market with top-floor bay-view open-air baths, a 17F lounge, and in-room washer-dryers.',
      quickTags: ['1 Min to Morning Market', 'Top-Floor Bay Onsen', 'In-Room Washer-Dryer'],
      highlights: [
        { label: 'Location', text: '1-minute walk to Hakodate Morning Market, 4 minutes to JR Hakodate Station, and an easy walk to Kanemori Red Brick Warehouses.' },
        { label: 'Hot Springs & Lounge', text: 'Top-floor open-air hot spring overlooking Hakodate Bay and a 17th-floor panoramic lounge with complimentary drinks facing Mt. Hakodate.' },
        { label: 'Room Comfort', text: 'Every room includes its own washer-dryer and kitchenette, making mid-trip laundry effortless.' },
      ],
    },
    6: {
      videoId: 'ehAoUX1rkmY',
      videoCaption: 'THE GATE HOTEL Sapporo Walkthrough',
      shortUrl: 'https://www.youtube.com/shorts/TV71_jjGn7M',
      tagline: 'Brand-new boutique hotel (opened Dec 2025) linked directly to Sapporo Station via the underground walkway.',
      quickTags: ['Opened Dec 2025', 'Underground Walkway', '11F Guests-Only Bath'],
      highlights: [
        { label: 'Location', text: '4-minute walk from JR Sapporo Station South Exit with direct Chika-Ho underground walkway access, and a ~15-minute stroll to Hokkaido University Ginkgo Avenue.' },
        { label: 'Baths & Rooms', text: '11th-floor guests-only public bath, plus Japanese-style in-room bathrooms with a separate soaking tub and washing area.' },
        { label: 'Facilities', text: 'On-site Anchor Grill Sapporo restaurant and bar, guests-only fitness room, and countless station eateries steps away.' },
      ],
    },
    7: {
      videoId: 'I4ZbPWQM6UI',
      videoCaption: 'Hotel Gracery Ginza Walkthrough',
      shortUrl: '',
      tagline: 'Central Tokyo base right behind GINZA SIX with fast subway access across the city and a direct line to Haneda Airport.',
      quickTags: ['3 Min to Ginza Stn', 'Direct Haneda Line', '3F Guest Lounge'],
      highlights: [
        { label: 'Getting Around Tokyo', text: '3 minutes to Ginza Station (Ginza, Marunouchi, and Hibiya lines), 5 minutes to Higashi-Ginza (Asakusa Line direct to Haneda), and 7 minutes to JR Shimbashi.' },
        { label: 'Rooms & Baths', text: 'Comfortable rooms with private en-suite bathtubs and quiet central streets just behind GINZA SIX.' },
        { label: 'Facilities', text: '3rd-floor guests-only lounge with complimentary coffee and tea, plus optional Japanese and Western breakfast buffet.' },
      ],
    },
  };

  function buildGoogleMapsEmbedUrl(query, zoom) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(query || 'Hokkaido Japan')}&hl=en&z=${zoom || 13}&output=embed`;
  }

  function buildGoogleMapsSearchUrl(query) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || 'Hokkaido Japan')}`;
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

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  function getTokyoHotelMeta(stop7Main) {
    const nm = String((stop7Main && stop7Main.HotelName) || 'Hotel Gracery Ginza');
    const matched = TOKYO_HOTEL_COORDS.find((p) => p.pattern.test(nm));
    if (matched) return matched;
    return {
      coords: STOP_COORDS[7],
      shortName: nm,
      transitSummary: 'Central Tokyo rail and subway hub',
    };
  }

  function groupHotelsByStop(hotels) {
    const groups = {};
    (hotels || []).forEach((h) => {
      const sid = Number(h.StopID);
      if (!sid) return;
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(h);
    });
    return groups;
  }

  function renderRouteSvgMapHtml(groups, focusedStopId, C) {
    const W = 760;
    const H = 370;
    const minLat = 41.55;
    const maxLat = 43.55;
    const minLng = 140.45;
    const maxLng = 142.85;
    const cosLat = Math.cos((42.6 * Math.PI) / 180);

    const padL = 235;
    const padR = 56;
    const padT = 38;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const spanX = (maxLng - minLng) * cosLat;
    const spanY = maxLat - minLat;
    const scale = Math.min(plotW / spanX, plotH / spanY);
    const offX = padL + (plotW - spanX * scale) / 2;
    const offY = padT + (plotH - spanY * scale) / 2;

    const projHok = ([lat, lng]) => [
      offX + (lng - minLng) * cosLat * scale,
      offY + (maxLat - lat) * scale,
    ];

    const stopPos = { 1: [98, 255], 7: [98, 128] };
    [2, 3, 4, 5, 6].forEach((sid) => { stopPos[sid] = projHok(STOP_COORDS[sid]); });
    const ctsPos = projHok([42.7752, 141.6923]);

    const drivePts = [ctsPos, stopPos[2], stopPos[3], stopPos[4], stopPos[5]].map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
    const trainPts = [stopPos[5], stopPos[6]].map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');

    const shortCities = { 1: 'Haneda', 2: 'Furano', 3: 'Noboribetsu', 4: 'Lake Toya', 5: 'Hakodate', 6: 'Sapporo', 7: 'Tokyo' };

    const pinsSvg = [1, 2, 3, 4, 5, 6, 7].map((sid) => {
      const pair = groups[sid] || [];
      const allConf = pair.length > 0 && pair.every((r) => isConfirmedStatus(r.Status));
      const [x, y] = stopPos[sid];
      const isFocused = sid === focusedStopId;
      const fill = isFocused ? '#2E5A47' : (allConf ? '#1E211F' : '#9E4A35');
      const label = `${sid}. ${shortCities[sid]} (${STOP_NIGHTS[sid]}N)`;
      const pillW = Math.max(98, label.length * 6.2 + 18);
      const lx = sid === 4 ? x - 62 : sid === 3 ? x + 64 : sid === 2 ? x - 18 : x;
      const ly = sid === 3 ? y + 18 : sid === 4 ? y - 16 : y - 22;
      return `
        <g data-action="focus-parents-map-stop" data-stop-id="${sid}" class="cursor-pointer" role="button" tabindex="0" aria-label="Focus Stop ${sid} ${C.escHtml(shortCities[sid])}">
          <line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${fill}" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.65" />
          ${isFocused ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="#2E5A47" opacity="0.18" />` : ''}
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isFocused ? 6.5 : 5}" fill="${fill}" stroke="#FFFFFF" stroke-width="2" />
          <rect x="${(lx - pillW / 2).toFixed(1)}" y="${(ly - 11.5).toFixed(1)}" width="${pillW.toFixed(1)}" height="23" rx="11.5" fill="${fill}" stroke="#FFFFFF" stroke-width="1.5" />
          <text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="Inter, sans-serif" font-size="10.5" font-weight="600">${C.escHtml(label)}</text>
        </g>
      `;
    }).join('');

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" role="img" aria-label="7-stop Hokkaido and Tokyo route map">
        <rect x="0" y="0" width="${W}" height="${H}" fill="#FAF8F4" />
        <rect x="18" y="24" width="166" height="${H - 48}" rx="16" fill="#F2EFE9" fill-opacity="0.7" stroke="#E4DFD5" stroke-width="1.2" />
        <text x="101" y="48" text-anchor="middle" fill="#838781" font-family="Inter, sans-serif" font-size="10" font-weight="700" letter-spacing="1.2">TOKYO REGION</text>
        <rect x="200" y="24" width="${W - 218}" height="${H - 48}" rx="16" fill="#FFFFFF" fill-opacity="0.65" stroke="#E4DFD5" stroke-width="1.2" />
        <text x="220" y="48" fill="#838781" font-family="Inter, sans-serif" font-size="10" font-weight="700" letter-spacing="1.2">HOKKAIDO ROAD TRIP &amp; RAIL LOOP</text>
        <path d="M ${stopPos[1][0]} ${stopPos[1][1]} Q 220 315 ${ctsPos[0].toFixed(1)} ${ctsPos[1].toFixed(1)}" fill="none" stroke="#838781" stroke-width="1.6" stroke-dasharray="4 4" />
        <path d="M ${stopPos[6][0].toFixed(1)} ${stopPos[6][1].toFixed(1)} Q 250 75 ${stopPos[7][0]} ${stopPos[7][1]}" fill="none" stroke="#838781" stroke-width="1.6" stroke-dasharray="4 4" />
        <polyline points="${drivePts}" fill="none" stroke="#2E5A47" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />
        <polyline points="${trainPts}" fill="none" stroke="#E08A1E" stroke-width="2.6" stroke-dasharray="6 4" stroke-linecap="round" opacity="0.85" />
        <circle cx="${ctsPos[0].toFixed(1)}" cy="${ctsPos[1].toFixed(1)}" r="4" fill="#FAF8F4" stroke="#575B57" stroke-width="1.6" />
        <text x="${(ctsPos[0] + 10).toFixed(1)}" y="${(ctsPos[1] + 4).toFixed(1)}" fill="#575B57" font-family="Inter, sans-serif" font-size="10" font-weight="600">✈ CTS Airport</text>
        ${pinsSvg}
      </svg>
    `;
  }

  function renderTokyoSvgMapHtml(stop7Main, C) {
    const meta = getTokyoHotelMeta(stop7Main);
    const [hLat, hLng] = meta.coords;
    const ctx = GINZA_SVG_CONTEXT;
    const allPts = [[hLat, hLng], ...ctx.anchors.map((a) => [a.lat, a.lng])];
    const lats = allPts.map((p) => p[0]);
    const lngs = allPts.map((p) => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const midLat = (minLat + maxLat) / 2;
    const cosLat = Math.cos((midLat * Math.PI) / 180);

    const W = 760;
    const H = 370;
    const padL = 96;
    const padR = 96;
    const padT = 46;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const spanX = Math.max((maxLng - minLng) * cosLat, 0.004);
    const spanY = Math.max(maxLat - minLat, 0.004);
    const scale = Math.min(plotW / spanX, plotH / spanY);
    const offsetX = padL + (plotW - spanX * scale) / 2;
    const offsetY = padT + (plotH - spanY * scale) / 2;

    const project = (lat, lng) => [
      offsetX + (lng - minLng) * cosLat * scale,
      offsetY + (maxLat - lat) * scale,
    ];

    let scaleMeters = 500;
    let scalePx = (scaleMeters / 111132) * scale;
    if (scalePx > 190) { scaleMeters = 250; scalePx = (scaleMeters / 111132) * scale; }
    else if (scalePx < 55) { scaleMeters = 1000; scalePx = (scaleMeters / 111132) * scale; }
    const walkMins = Math.round(scaleMeters / 80);

    const gridLines = [];
    for (let gx = 95; gx < W; gx += 95) {
      gridLines.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="#E8E3D9" stroke-width="1" />`);
    }
    for (let gy = 74; gy < H; gy += 74) {
      gridLines.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="#E8E3D9" stroke-width="1" />`);
    }

    const railSvg = ctx.lines.map((line) => {
      const ptsStr = line.pts.map(([la, ln]) => project(la, ln).map((n) => n.toFixed(1)).join(',')).join(' ');
      return `<polyline points="${ptsStr}" fill="none" stroke="${line.color}" stroke-width="${line.dash ? 2.4 : 3.4}" stroke-linecap="round" stroke-linejoin="round" opacity="0.72" ${line.dash ? `stroke-dasharray="${line.dash}"` : ''} />`;
    }).join('');

    const anchorSvg = ctx.anchors.map((a) => {
      const [ax, ay] = project(a.lat, a.lng);
      const lblY = a.lat === maxLat ? ay - 11 : ay + 15;
      return `
        <g>
          <circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="${a.major ? 4.2 : 3.2}" fill="#FAF8F4" stroke="#575B57" stroke-width="1.6" />
          <text x="${ax.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" fill="${a.major ? '#3D413E' : '#747873'}" font-family="Inter, sans-serif" font-size="${a.major ? '10.5' : '9.5'}" font-weight="${a.major ? '600' : '500'}" style="paint-order:stroke;stroke:#FAF8F4;stroke-width:3.5px;stroke-linejoin:round;">${C.escHtml(a.name)}</text>
        </g>
      `;
    }).join('');

    const [hx, hy] = project(hLat, hLng);
    const hotelLabel = `Stop 7 · ${meta.shortName}`;
    const pillW = Math.max(150, Math.min(250, hotelLabel.length * 6.4 + 22));
    const lx = Math.max(pillW / 2 + 10, Math.min(W - pillW / 2 - 10, hx - 12));
    const ly = hy + 30;
    const distToTokyo = haversineMeters(hLat, hLng, 35.6812, 139.7671);

    const svg = `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" role="img" aria-label="Tokyo station access map for Stop 7 hotel">
        <rect x="0" y="0" width="${W}" height="${H}" fill="#FAF8F4" />
        ${gridLines.join('')}
        ${railSvg}
        ${anchorSvg}
        <g>
          <line x1="${hx.toFixed(1)}" y1="${hy.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#2E5A47" stroke-width="1.4" stroke-dasharray="2.5 2.5" opacity="0.75" />
          <circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="13" fill="#2E5A47" opacity="0.18" />
          <circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="6.5" fill="#2E5A47" stroke="#FFFFFF" stroke-width="2" />
          <rect x="${(lx - pillW / 2).toFixed(1)}" y="${(ly - 12).toFixed(1)}" width="${pillW.toFixed(1)}" height="24" rx="12" fill="#2E5A47" stroke="#FFFFFF" stroke-width="1.6" />
          <text x="${lx.toFixed(1)}" y="${(ly + 3.6).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="Inter, sans-serif" font-size="10.5" font-weight="600">${C.escHtml(hotelLabel)}</text>
        </g>
        <g transform="translate(${W - 34}, 28)">
          <circle cx="0" cy="0" r="14" fill="#FFFFFF" fill-opacity="0.9" stroke="#E4DFD5" stroke-width="1" />
          <path d="M0 -8 L3.2 2 L0 0 L-3.2 2 Z" fill="#9E4A35" />
          <text x="0" y="10" text-anchor="middle" fill="#575B57" font-family="Inter, sans-serif" font-size="7.5" font-weight="700">N</text>
        </g>
        <g transform="translate(18, ${H - 22})">
          <rect x="-6" y="-12" width="${Math.max(scalePx + 96, 150).toFixed(0)}" height="22" rx="8" fill="#FFFFFF" fill-opacity="0.92" stroke="#E4DFD5" stroke-width="1" />
          <line x1="2" y1="0" x2="${(2 + scalePx).toFixed(1)}" y2="0" stroke="#1E211F" stroke-width="2" />
          <line x1="2" y1="-4" x2="2" y2="4" stroke="#1E211F" stroke-width="1.5" />
          <line x1="${(2 + scalePx).toFixed(1)}" y1="-4" x2="${(2 + scalePx).toFixed(1)}" y2="4" stroke="#1E211F" stroke-width="1.5" />
          <text x="${(10 + scalePx).toFixed(1)}" y="3.5" fill="#575B57" font-family="Inter, sans-serif" font-size="9.5" font-weight="600">${scaleMeters >= 1000 ? '1 km' : `${scaleMeters} m`} (~${walkMins} min walk)</text>
        </g>
      </svg>
    `;

    return { svg, meta, distToTokyo };
  }

  function renderOverview(container, data) {
    const C = global.TripDashboardCore;
    const s = data.settings;
    const daysToGo = C.daysUntil('2027-10-15');

    const stopGroups = groupHotelsByStop(data.hotels);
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
            Sixteen relaxed autumn nights across Hokkaido's autumn foliage, milky sulfur onsens, Lake Toya fireworks, Hakodate morning seafood, Sapporo's ginkgo avenues, and three final days exploring Tokyo from our Ginza base.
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
              <div class="text-xs text-inkSoft mt-0.5">Mid to late October</div>
            </div>
          </div>
        </div>

        ${progressBannerHtml}

        <!-- Route At A Glance -->
        <div class="rounded-3xl bg-white border border-stoneLine p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-serif text-2xl font-medium text-ink">Our 7-Stop Route</h3>
            <span class="text-xs text-inkSoft">Tap any stop to view photos, video tour &amp; map</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${uniqueHotels.map((h) => `
              <button type="button" data-action="jump-to-hotel-card" data-stop-id="${h.StopID}" class="text-left rounded-2xl bg-paper border ${h._allConfirmed ? 'border-stoneLine hover:border-pine' : 'border-dashed border-amberWarm/60 hover:border-amberWarm'} p-4 space-y-1.5 transition-colors cursor-pointer">
                <div class="flex items-center justify-between gap-2">
                  <div class="text-xs font-semibold text-maple">Stop ${h.StopID} · ${C.escHtml(h.CheckIn)} → ${C.escHtml(h.CheckOut)}</div>
                  ${renderStatusPill(h._allConfirmed, h._confirmedRooms > 0 ? `${h._confirmedRooms}/${h._totalRooms} Confirmed` : 'Tentative')}
                </div>
                <div class="font-serif text-lg font-medium text-ink">${C.escHtml(h.City)}</div>
                <div class="text-sm font-medium text-pine">${C.escHtml(h.HotelName)}</div>
                <div class="text-xs text-inkSoft">${C.escHtml(h.MealPlan)}</div>
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Comfort & Pacing Highlights (Clean Full-Width Grid) -->
        <div class="rounded-3xl bg-amberWarm-light/55 border border-amberWarm-border p-5 sm:p-6 space-y-3">
          <h4 class="font-serif text-xl font-medium text-amberWarm">Comfort &amp; Pacing Highlights</h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-ink">
            <div class="rounded-2xl bg-white/80 border border-amberWarm-border/60 p-3.5">
              <strong class="block text-ink">Easy Airport Overnight</strong>
              <span class="text-inkSoft">Night 1 hotel is right inside Haneda Terminal 2, letting us step straight out to our morning Sapporo flight.</span>
            </div>
            <div class="rounded-2xl bg-white/80 border border-amberWarm-border/60 p-3.5">
              <strong class="block text-ink">Spacious 8-Seater MPV</strong>
              <span class="text-inkSoft">Roomy seating and trunk space for all 5 suitcases from New Chitose through Hakodate.</span>
            </div>
            <div class="rounded-2xl bg-white/80 border border-amberWarm-border/60 p-3.5">
              <strong class="block text-ink">Scenic Coastal Train</strong>
              <span class="text-inkSoft">No long highway drive back. Relax on the Limited Express Hokuto from Hakodate to Sapporo.</span>
            </div>
            <div class="rounded-2xl bg-white/80 border border-amberWarm-border/60 p-3.5">
              <strong class="block text-ink">Relaxed Rest Days</strong>
              <span class="text-inkSoft">Built-in slower onsen day in Noboribetsu (Day 5) and lakeside day in Lake Toya (Day 7).</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function resolveActiveVideoStopId(ui) {
    if (!ui || typeof ui !== 'object') return null;
    if (ui.activeVideoStopId !== undefined && ui.activeVideoStopId !== null && Number(ui.activeVideoStopId) >= 1) {
      return Number(ui.activeVideoStopId);
    }
    if (ui.playingVideos && typeof ui.playingVideos === 'object') {
      const activeKeys = Object.keys(ui.playingVideos)
        .filter((k) => Boolean(ui.playingVideos[k]))
        .map(Number)
        .filter((n) => Number.isFinite(n) && n >= 1);
      if (activeKeys.length > 0) return activeKeys[activeKeys.length - 1];
    }
    return null;
  }

  function renderHotelVideoInnerHtml(sid, profile, isPlaying, C) {
    if (!profile || !profile.videoId) return '';
    if (isPlaying) {
      const videoEmbedUrl = `https://www.youtube-nocookie.com/embed/${profile.videoId}?rel=0&autoplay=1`;
      return `<iframe src="${C.escHtml(videoEmbedUrl)}" class="w-full h-full border-0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen title="${C.escHtml(profile.videoCaption)}"></iframe>`;
    }
    const thumbUrl = `https://i.ytimg.com/vi/${profile.videoId}/hqdefault.jpg`;
    return `
      <button type="button" data-action="play-hotel-video" data-stop-id="${sid}" class="group w-full h-full relative block cursor-pointer text-left" aria-label="Play ${C.escHtml(profile.videoCaption)}">
        <img src="${C.escHtml(thumbUrl)}" alt="${C.escHtml(profile.videoCaption)}" loading="lazy" class="w-full h-full object-cover opacity-90 group-hover:opacity-100 group-hover:scale-[1.02] transition-all duration-300" />
        <div class="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/20 to-transparent flex flex-col justify-between p-3">
          <span class="self-start px-2 py-0.5 rounded-full text-[10px] font-semibold bg-ink/75 text-paper backdrop-blur-xs">YouTube Tour</span>
          <div class="flex items-center gap-2.5">
            <span class="w-10 h-10 rounded-full bg-maple text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform shrink-0">
              <svg class="w-4 h-4 ml-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            </span>
            <span class="text-xs font-semibold text-white leading-snug line-clamp-2">${C.escHtml(profile.videoCaption)}</span>
          </div>
        </div>
      </button>
    `;
  }

  function renderHotelGuideInnerHtml(sid, profile, isOpen, C) {
    if (!profile || !profile.highlights || !profile.highlights.length) return '';
    return `
      <button type="button" data-action="toggle-hotel-guide" data-stop-id="${sid}" class="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-ink hover:bg-sand/60 transition-colors cursor-pointer">
        <span>More about this stay</span>
        <span class="text-inkMuted">${isOpen ? 'Hide ▲' : 'Read highlights ▼'}</span>
      </button>
      ${isOpen ? `
        <div class="px-4 pb-3.5 pt-2 border-t border-stoneLine/70 space-y-2 text-xs sm:text-[13px] text-inkSoft leading-relaxed">
          ${profile.highlights.map((item) => `
            <div><strong class="text-ink">${C.escHtml(item.label)}:</strong> ${C.escHtml(item.text)}</div>
          `).join('')}
        </div>
      ` : ''}
    `;
  }

  function renderHotelsMapExplorerInnerHtml(groups, sortedSids, ui, C) {
    const isTokyoTab = ui.hotelMapTab === 'tokyo';
    const focusedSid = isTokyoTab ? 7 : (groups[ui.focusedHotelStopId] ? Number(ui.focusedHotelStopId) : (sortedSids[0] || 1));
    const focusedPair = groups[focusedSid] || [];
    const focusedMain = focusedPair[0] || {};
    const focusedQuery = `${focusedMain.HotelName || ''} ${focusedMain.City || 'Japan'}`.trim();
    const mapIframeSrc = buildGoogleMapsEmbedUrl(focusedQuery, isTokyoTab ? 15 : 13);

    const stop7Main = (groups[7] && groups[7][0]) || {};
    const tokyoMap = isTokyoTab ? renderTokyoSvgMapHtml(stop7Main, C) : null;
    const routeSvgHtml = !isTokyoTab ? renderRouteSvgMapHtml(groups, focusedSid, C) : '';

    const tokyoLineLegend = GINZA_SVG_CONTEXT.lines.map((l) => `
      <span class="inline-flex items-center gap-1 whitespace-nowrap">
        <span class="w-3 h-0.5 rounded-full inline-block" style="background:${l.color}"></span>${C.escHtml(l.name)}
      </span>
    `).join('');

    return `
      <div class="px-4 sm:px-5 py-3.5 bg-sand/60 border-b border-stoneLine flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div class="text-[10.5px] uppercase tracking-[0.14em] font-semibold text-maple">Interactive Map Explorer</div>
          <div class="text-sm font-semibold text-ink">${isTokyoTab ? 'Tokyo Base &amp; Nearby Train Lines' : 'Our 7-Stop Hokkaido &amp; Tokyo Route'}</div>
        </div>
        <div class="inline-flex p-0.5 rounded-xl bg-white border border-stoneLine text-xs">
          <button type="button" data-action="switch-parents-map-tab" data-map-tab="route" class="px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${!isTokyoTab ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">
            7-Stop Route
          </button>
          <button type="button" data-action="switch-parents-map-tab" data-map-tab="tokyo" class="px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${isTokyoTab ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">
            Tokyo Area Map
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12">
        <!-- Left: Editorial SVG Map -->
        <div class="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-stoneLine bg-paper">
          <div class="w-full aspect-[760/370] bg-paper">
            ${isTokyoTab ? tokyoMap.svg : routeSvgHtml}
          </div>
          <div class="px-4 py-2.5 bg-white border-t border-stoneLine/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-inkSoft">
            ${isTokyoTab ? `
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="inline-flex items-center gap-1 font-semibold text-pine"><span class="w-2 h-2 rounded-full bg-pine"></span>Our Hotel</span>
                ${tokyoLineLegend}
              </div>
              <span class="text-inkMuted">${C.escHtml(tokyoMap.meta.shortName)} (~${(tokyoMap.distToTokyo / 1000).toFixed(1)} km to Tokyo Stn)</span>
            ` : `
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="inline-flex items-center gap-1 font-semibold text-pine"><span class="w-2 h-2 rounded-full bg-pine"></span>Selected Stop</span>
                <span class="inline-flex items-center gap-1"><span class="w-3 h-0.5 bg-pine inline-block"></span>Rental Car</span>
                <span class="inline-flex items-center gap-1"><span class="w-3 h-0.5 bg-[#E08A1E] inline-block"></span>JR Hokuto Train</span>
                <span class="inline-flex items-center gap-1"><span class="w-3 border-t border-dashed border-inkMuted inline-block"></span>Flights</span>
              </div>
              <span class="text-inkMuted">Tap any stop pin to zoom Google Maps</span>
            `}
          </div>
        </div>

        <!-- Right: Paired Live Google Maps Embed -->
        <div class="lg:col-span-5 flex flex-col bg-sand/30">
          <div class="px-4 py-2.5 bg-white border-b border-stoneLine/80 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[10px] uppercase tracking-wider font-semibold text-maple">Stop ${focusedSid} · ${C.escHtml(focusedMain.City || '')}</div>
              <div class="text-xs sm:text-sm font-semibold text-ink truncate">${C.escHtml(focusedMain.HotelName || '')}</div>
            </div>
            <button type="button" data-action="jump-to-hotel-card" data-stop-id="${focusedSid}" class="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sand hover:bg-stoneLine/70 text-ink cursor-pointer">
              Details ↓
            </button>
          </div>
          <div class="w-full h-[250px] lg:flex-1 lg:min-h-[260px] bg-sand">
            <iframe src="${C.escHtml(mapIframeSrc)}" class="w-full h-full border-0" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Hotel Google Map"></iframe>
          </div>
          <div class="px-4 py-2 bg-white border-t border-stoneLine/80 flex items-center justify-between gap-2 text-[11px]">
            <span class="text-inkMuted truncate">${isTokyoTab && tokyoMap ? C.escHtml(tokyoMap.meta.transitSummary) : `${C.escHtml(focusedMain.CheckIn || '')} → ${C.escHtml(focusedMain.CheckOut || '')}`}</span>
            <a href="${C.escHtml(buildGoogleMapsSearchUrl(focusedQuery))}" target="_blank" rel="noopener" class="shrink-0 font-semibold text-pine hover:underline">Open in Google Maps ↗</a>
          </div>
        </div>
      </div>
    `;
  }

  function setPlayingHotelVideo(container, targetStopId) {
    if (!container || typeof container.querySelectorAll !== 'function') return false;
    const C = global.TripDashboardCore;
    const sid = Number(targetStopId);
    const slots = container.querySelectorAll('[data-video-slot]');
    if (!slots || !slots.length) return false;
    let foundTarget = false;
    slots.forEach((slot) => {
      const slotSid = Number(slot.dataset.videoSlot);
      const profile = PARENTS_HOTEL_PROFILES[slotSid] || null;
      if (!profile || !profile.videoId) return;
      if (slotSid === sid) {
        foundTarget = true;
        slot.dataset.videoPlaying = '1';
        slot.innerHTML = renderHotelVideoInnerHtml(slotSid, profile, true, C);
      } else if (slot.dataset.videoPlaying === '1' || (typeof slot.querySelector === 'function' && slot.querySelector('iframe'))) {
        slot.dataset.videoPlaying = '0';
        slot.innerHTML = renderHotelVideoInnerHtml(slotSid, profile, false, C);
      }
    });
    return foundTarget;
  }

  function updateHotelGuide(container, targetStopId, isOpen) {
    if (!container || typeof container.querySelector !== 'function') return false;
    const C = global.TripDashboardCore;
    const sid = Number(targetStopId);
    const profile = PARENTS_HOTEL_PROFILES[sid] || null;
    const slot = container.querySelector(`[data-hotel-guide-slot="${sid}"]`);
    if (!slot || !profile || !profile.highlights || !profile.highlights.length) return false;
    slot.innerHTML = renderHotelGuideInnerHtml(sid, profile, Boolean(isOpen), C);
    return true;
  }

  function updateHotelsMapExplorer(container, data, uiState) {
    if (!container || typeof container.querySelector !== 'function') return false;
    const C = global.TripDashboardCore;
    const section = container.querySelector('#parents-hotels-map-explorer');
    if (!section) return false;
    const ui = uiState || { hotelMapTab: 'route', focusedHotelStopId: 1 };
    const groups = groupHotelsByStop(data && data.hotels);
    const sortedSids = Object.keys(groups).map(Number).sort((a, b) => a - b);
    section.innerHTML = renderHotelsMapExplorerInnerHtml(groups, sortedSids, ui, C);
    return true;
  }

  function renderHotels(container, data, uiState) {
    const C = global.TripDashboardCore;
    const s = data.settings;
    const ui = uiState || { hotelMapTab: 'route', focusedHotelStopId: 1, expandedHotelGuides: {}, playingVideos: {} };
    const groups = groupHotelsByStop(data.hotels);
    const sortedSids = Object.keys(groups).map(Number).sort((a, b) => a - b);
    const anyTentativeHotel = sortedSids.some((sid) => !groups[sid].every((r) => isConfirmedStatus(r.Status)));
    const activeVideoSid = resolveActiveVideoStopId(ui);

    container.innerHTML = `
      <div class="space-y-6">
        <div>
          <p class="text-xs uppercase tracking-[0.14em] font-semibold text-maple">7 Carefully Chosen Stays</p>
          <h2 class="font-serif text-3xl font-medium text-ink mt-1">Where We’re Staying</h2>
          <p class="text-sm sm:text-base text-inkSoft mt-1">
            Explore our route map below, watch short hotel walkthrough videos, and expand any stay for highlights.${anyTentativeHotel ? ' Stays marked <strong class="text-amberWarm">Tentative</strong> are our preferred picks and remain subject to availability when booking opens.' : ''}
          </p>
        </div>

        <!-- INLINE ROUTE & TOKYO MAP EXPLORER (FINALIZED 7 HOTELS ONLY) -->
        <section id="parents-hotels-map-explorer" class="rounded-3xl bg-white border border-stoneLine overflow-hidden shadow-xs">
          ${renderHotelsMapExplorerInnerHtml(groups, sortedSids, ui, C)}
        </section>

        <!-- 7 VISUAL HOTEL CARDS -->
        <div class="space-y-5">
          ${sortedSids.map((sid) => {
            const pair = groups[sid];
            const main = pair[0] || {};
            const pRoom = pair.find((r) => String(r.RoomGroup).toLowerCase().includes('parent'));
            const bRoom = pair.find((r) => !String(r.RoomGroup).toLowerCase().includes('parent'));
            const confirmedCount = pair.filter((r) => isConfirmedStatus(r.Status)).length;
            const allConfirmed = pair.length > 0 && confirmedCount === pair.length;
            const partialConfirmed = confirmedCount > 0 && confirmedCount < pair.length;
            const profile = PARENTS_HOTEL_PROFILES[sid] || null;
            const isGuideOpen = Boolean(ui.expandedHotelGuides && ui.expandedHotelGuides[sid]);
            const isVideoPlaying = activeVideoSid === sid;
            const mapsUrl = buildGoogleMapsSearchUrl(`${main.HotelNameJP || main.HotelName} ${main.City || 'Japan'}`);
            const videoWatchUrl = profile && profile.videoId ? `https://www.youtube.com/watch?v=${profile.videoId}` : '';

            return `
              <article id="parents-hotel-stop-${sid}" class="scroll-mt-36 rounded-3xl bg-white border ${allConfirmed ? 'border-stoneLine' : 'border-dashed border-amberWarm/60'} p-5 sm:p-6 space-y-4 shadow-xs">
                <!-- Header Row -->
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
                    <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-inkMuted mt-0.5">
                      ${main.HotelNameJP ? `<span>${C.escHtml(main.HotelNameJP)}</span><span class="text-stoneLine">·</span>` : ''}
                      <span>Check-in ${C.escHtml(main.CheckInTime || '15:00')} · Check-out ${C.escHtml(main.CheckOutTime || '11:00')}</span>
                    </div>
                    ${!allConfirmed ? '<div class="text-xs text-amberWarm mt-1">Preferred stay (subject to availability when booking opens)</div>' : ''}
                  </div>
                  <div class="flex flex-wrap gap-2 shrink-0">
                    ${main.OfficialURL ? `<a href="${C.escHtml(main.OfficialURL)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-sand hover:bg-stoneLine/70 text-ink">Hotel Website ↗</a>` : ''}
                    <a href="${C.escHtml(mapsUrl)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark">Google Maps ↗</a>
                  </div>
                </div>

                <!-- 2-Column Visual Body -->
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <!-- Left Column: Tagline, Perks Chips, Rooms, Expandable Guide -->
                  <div class="${profile && profile.videoId ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3.5">
                    ${profile && profile.tagline ? `<p class="text-sm sm:text-[15px] text-ink leading-relaxed">${C.escHtml(profile.tagline)}</p>` : (main.Notes ? `<p class="text-sm sm:text-base text-ink leading-relaxed">${C.escHtml(main.Notes)}</p>` : '')}

                    ${profile && profile.quickTags && profile.quickTags.length ? `
                      <div class="flex flex-wrap gap-1.5">
                        ${profile.quickTags.map((tag) => `<span class="px-2.5 py-1 rounded-full text-[11px] font-medium bg-paper text-inkSoft border border-stoneLine">${C.escHtml(tag)}</span>`).join('')}
                      </div>
                    ` : ''}

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                      ${pRoom ? `
                        <div class="rounded-2xl bg-plum-light/50 border border-plum-border p-3.5">
                          <div class="flex items-center justify-between gap-2">
                            <div class="text-[11px] uppercase tracking-wider font-semibold text-plum">${C.escHtml(s.parent1Name)}, ${C.escHtml(s.parent2Name)} &amp; ${C.escHtml(s.sisterName)}’s Room</div>
                            ${partialConfirmed ? renderStatusPill(isConfirmedStatus(pRoom.Status), 'Tentative') : ''}
                          </div>
                          <div class="font-semibold text-ink mt-1">${C.escHtml(pRoom.RoomType)}</div>
                        </div>
                      ` : ''}
                      ${bRoom ? `
                        <div class="rounded-2xl bg-pine-light/50 border border-pine-border p-3.5">
                          <div class="flex items-center justify-between gap-2">
                            <div class="text-[11px] uppercase tracking-wider font-semibold text-pine">${C.escHtml(s.meName)} &amp; ${C.escHtml(s.bro2Name)}’s Room</div>
                            ${partialConfirmed ? renderStatusPill(isConfirmedStatus(bRoom.Status), 'Tentative') : ''}
                          </div>
                          <div class="font-semibold text-ink mt-1">${C.escHtml(bRoom.RoomType)}</div>
                        </div>
                      ` : ''}
                    </div>

                    ${profile && profile.highlights && profile.highlights.length ? `
                      <div data-hotel-guide-slot="${sid}" class="rounded-2xl bg-paper border border-stoneLine overflow-hidden">
                        ${renderHotelGuideInnerHtml(sid, profile, isGuideOpen, C)}
                      </div>
                    ` : ''}
                  </div>

                  <!-- Right Column: Lazy-Loaded YouTube Walkthrough + Quick Short -->
                  ${profile && profile.videoId ? `
                    <div class="lg:col-span-5 space-y-2">
                      <div data-video-slot="${sid}" data-video-playing="${isVideoPlaying ? '1' : '0'}" class="rounded-2xl overflow-hidden border border-stoneLine bg-ink aspect-video relative">
                        ${renderHotelVideoInnerHtml(sid, profile, isVideoPlaying, C)}
                      </div>
                      <div class="flex flex-wrap items-center gap-2 text-xs">
                        <a href="${C.escHtml(videoWatchUrl)}" target="_blank" rel="noopener" class="flex-1 text-center px-3 py-1.5 rounded-xl font-semibold bg-paper border border-stoneLine hover:bg-sand text-ink">
                          Full Video ↗
                        </a>
                        ${profile.shortUrl ? `
                          <a href="${C.escHtml(profile.shortUrl)}" target="_blank" rel="noopener" class="flex-1 text-center px-3 py-1.5 rounded-xl font-semibold bg-amberWarm-light border border-amberWarm-border hover:opacity-90 text-amberWarm">
                            Quick Short ↗
                          </a>
                        ` : ''}
                      </div>
                    </div>
                  ` : ''}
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
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p class="text-xs uppercase tracking-[0.14em] font-semibold text-maple">Smooth Non-Stop Flights, Spacious MPV &amp; Scenic Train</p>
            <h2 class="font-serif text-3xl font-medium text-ink mt-1">Flights &amp; Getting Around</h2>
            ${anyTentative ? '<p class="text-sm text-inkSoft mt-1">Items marked <strong class="text-amberWarm">Tentative</strong> are our preferred options and will switch to Confirmed once booked.</p>' : ''}
          </div>
          <a href="hokkaido_tokyo_2027_parents_flights.html" target="_blank" rel="noopener" class="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold bg-pine text-white hover:bg-pine-dark shadow-xs transition-colors shrink-0">
            ✈ Compare Flight Timings &amp; Fares ↗
          </a>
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
    const openDayNum = (ui && ui.activeDay === null) ? null : Number((ui && ui.activeDay) || 1);
    const activeDay = (openDayNum !== null ? days.find((d) => Number(d.Day) === openDayNum) : null) || days[0] || {};
    const focusedQuery = (ui && ui.focusedQuery) || `${activeDay.Location || 'Hokkaido'} Japan`;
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
              const isOpen = openDayNum !== null && dn === openDayNum;
              let stops = [];
              try { stops = JSON.parse(d.StopsJSON || '[]'); } catch (_) {}
              return `
                <article class="rounded-2xl bg-white border ${isOpen ? 'border-pine shadow-sm' : 'border-stoneLine'} overflow-hidden">
                  <button type="button" data-action="select-day" data-day="${dn}" aria-expanded="${isOpen ? 'true' : 'false'}" class="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-paper cursor-pointer">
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

  global.ParentsView = {
    renderOverview,
    renderHotels,
    renderTransport,
    renderItinerary,
    setPlayingHotelVideo,
    updateHotelGuide,
    updateHotelsMapExplorer,
  };
})(window);
