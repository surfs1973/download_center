(function (global) {
  'use strict';

  const activeMiniCharts = new Map();
  let activeModalChart = null;
  let miniChartSeq = 0;

  const COMPARE_PALETTE = [
    '#2E5A47', // pine
    '#9E4A35', // maple
    '#6B4E71', // plum
    '#9A6324', // amberWarm
    '#2B6CB0', // slate blue
    '#0F766E', // teal
  ];

  function destroyMiniCharts() {
    activeMiniCharts.forEach((ch) => {
      try { ch.destroy(); } catch (_) {}
    });
    activeMiniCharts.clear();
  }

  function destroyModalChart() {
    if (activeModalChart) {
      try { activeModalChart.destroy(); } catch (_) {}
      activeModalChart = null;
    }
  }

  function fmtSignedJpy(val) {
    const n = Math.round(Number(val) || 0);
    if (n === 0) return '±¥0';
    return `${n > 0 ? '+' : '−'}¥${Math.abs(n).toLocaleString('en-US')}`;
  }

  function fmtSignedPct(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || Math.abs(n) < 0.05) return '0%';
    return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`;
  }

  function shortDateLabel(iso) {
    const s = String(iso || '');
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1] || m[2]}`;
  }

  function filterPointsByRange(points, rangeKey) {
    if (!Array.isArray(points) || !points.length || rangeKey === 'all') return points || [];
    const days = rangeKey === '7d' ? 7 : rangeKey === '30d' ? 30 : rangeKey === '90d' ? 90 : 0;
    if (!days) return points;
    const lastDate = points[points.length - 1].d;
    const refTs = new Date(`${lastDate}T00:00:00Z`).getTime();
    if (!Number.isFinite(refTs)) return points;
    const cutoff = refTs - (days - 1) * 86400000;
    const filtered = points.filter((pt) => new Date(`${pt.d}T00:00:00Z`).getTime() >= cutoff);
    return filtered.length ? filtered : points;
  }

  /**
   * Renders the compact inline Price Relativity & Hover Mini-Chart strip
   * inside a Hotel room card or Car Rental vendor card.
   */
  function renderInlineRelativityStrip(opts) {
    const C = global.TripDashboardCore;
    if (!C) return '';
    const series = opts.series;
    const fx = C.toNum(opts.fx, 123.57);
    const bookedPrice = C.toNum(opts.bookedPrice, 0);
    const kind = opts.kind || 'hotel'; // 'hotel' | 'car'

    if (!series || !Array.isArray(series.points) || series.points.length === 0) {
      return '';
    }

    const stats = C.computePriceSeriesStats(series.points, { bookedPrice });
    if (!stats || stats.count === 0) return '';

    const scopeTag = stats.scope === 'live' ? 'LIVE' : 'Est.';
    let statusBadgeHtml = '';
    if (stats.isATL) {
      statusBadgeHtml = `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-pine text-white">★ ${scopeTag} ATL</span>`;
    } else if (stats.isATH) {
      statusBadgeHtml = `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-maple text-white">▲ ${scopeTag} ATH</span>`;
    } else if (stats.isFlat) {
      statusBadgeHtml = `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-sand text-inkSoft border border-stoneLine">· ${scopeTag} Flat (${stats.count}d)</span>`;
    } else if (stats.count === 1) {
      statusBadgeHtml = `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold ${stats.scope === 'live' ? 'bg-pine-light text-pine border border-pine-border' : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'}">● ${scopeTag} Baseline (1d)</span>`;
    } else {
      statusBadgeHtml = `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">+${stats.pctAboveAtl.toFixed(1)}% vs ${scopeTag} ATL</span>`;
    }

    let deltaHtml = '';
    if (stats.deltaPrev !== null) {
      if (Math.abs(stats.deltaPrev) < 1) {
        deltaHtml = `<span class="text-[10.5px] text-inkMuted tabular-nums">±¥0 vs ${C.escHtml(shortDateLabel(stats.prevDate))}</span>`;
      } else if (stats.deltaPrev < 0) {
        deltaHtml = `<span class="text-[10.5px] font-semibold text-pine tabular-nums">▼ ${fmtSignedJpy(stats.deltaPrev)} (${fmtSignedPct(stats.deltaPrevPct)})</span>`;
      } else {
        deltaHtml = `<span class="text-[10.5px] font-semibold text-maple tabular-nums">▲ ${fmtSignedJpy(stats.deltaPrev)} (${fmtSignedPct(stats.deltaPrevPct)})</span>`;
      }
    } else if (stats.hasLive && stats.hasEstimate) {
      deltaHtml = `<span class="text-[10px] text-inkMuted tabular-nums">${stats.allPoints.length} total pts (incl. prior est.)</span>`;
    }

    const rangeBarHtml = (stats.rangePct !== null && stats.ath > stats.atl)
      ? `
        <div class="flex items-center gap-2 text-[10px] text-inkSoft tabular-nums">
          <span class="shrink-0 text-pine font-medium">ATL ${C.formatJpy(stats.atl)}</span>
          <div class="relative flex-1 h-1.5 rounded-full bg-sand overflow-visible border border-stoneLine/70">
            <div class="h-full rounded-full bg-gradient-to-r from-pine via-amberWarm to-maple opacity-40" style="width:100%"></div>
            <span class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-ink border-2 border-white shadow-xs" style="left:${stats.rangePct}%"></span>
          </div>
          <span class="shrink-0 text-maple font-medium">ATH ${C.formatJpy(stats.ath)}</span>
        </div>
      `
      : '';

    const rebookHtml = stats.rebookSave > 0
      ? `
        <div class="rounded-lg bg-pine-light border border-pine-border px-2.5 py-1.5 text-[10.5px] font-semibold text-pine flex items-center justify-between gap-2 tabular-nums">
          <span>💸 Live dropped ${C.formatJpy(stats.rebookSave)} (${C.formatSgd(stats.rebookSave / fx)}) below your booked ${C.formatJpy(bookedPrice)}!</span>
          <span class="shrink-0 uppercase text-[9.5px] tracking-wider">Rebook &amp; Save</span>
        </div>
      `
      : '';

    // Prepare hoverable mini-chart payload (show allPoints so single-day LIVE rooms still show prior est. trajectory on hover!)
    const chartPoints = stats.allPoints.slice(-30);
    const canvasId = `mini-price-chart-${++miniChartSeq}`;
    const chartPayload = encodeURIComponent(JSON.stringify({
      points: chartPoints,
      fx,
      bookedPrice,
      scope: stats.scope,
      label: opts.seriesTitle || series.label || '',
    }));

    const dataAttrs = kind === 'hotel'
      ? `data-action="open-price-trend" data-trend-kind="hotel" data-rate-key="${C.escHtml(opts.rateKey || '')}" data-pax-key="${C.escHtml(opts.paxKey || '3p')}" data-room-key="${C.escHtml(series.key || '__default__')}" data-booking-key="${C.escHtml(opts.bookingKey || '')}"`
      : `data-action="open-price-trend" data-trend-kind="car" data-provider="${C.escHtml(opts.providerId || '')}" data-variant-key="${C.escHtml(series.key || '')}"`;

    return `
      <div class="rounded-xl bg-white border border-stoneLine/80 p-2.5 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <div class="flex flex-wrap items-center gap-1.5 min-w-0">
            ${statusBadgeHtml}
            ${deltaHtml}
          </div>
          <button type="button" ${dataAttrs} class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold bg-sand hover:bg-pine-light text-ink hover:text-pine border border-stoneLine transition-colors cursor-pointer" title="Open interactive price history chart &amp; room/variant comparison">
            <span>📈</span><span>Trend</span>
          </button>
        </div>

        ${rebookHtml}
        ${rangeBarHtml}

        ${chartPoints.length >= 2 ? `
          <div class="relative w-full h-[56px]">
            <canvas id="${canvasId}" data-price-mini-chart="${chartPayload}"></canvas>
          </div>
        ` : `
          <div class="flex items-center justify-between text-[10px] text-inkMuted px-1">
            <span>Tracking: <strong class="text-inkSoft font-medium">${C.escHtml((opts.seriesTitle || series.label || '').slice(0, 42))}</strong></span>
            <span class="tabular-nums">Since ${C.escHtml(shortDateLabel(stats.latestDate))} · hover chart unlocks at 2d+</span>
          </div>
        `}
      </div>
    `;
  }

  /**
   * Initializes Chart.js 4 hoverable mini-charts inside a freshly rendered tab container.
   */
  function mountInlineMiniCharts(rootEl) {
    destroyMiniCharts();
    if (!rootEl || typeof global.Chart === 'undefined') return;
    const C = global.TripDashboardCore;
    const canvases = rootEl.querySelectorAll('canvas[data-price-mini-chart]');

    canvases.forEach((canvas) => {
      let payload = null;
      try {
        payload = JSON.parse(decodeURIComponent(canvas.getAttribute('data-price-mini-chart') || ''));
      } catch (_) {
        return;
      }
      const pts = (payload && payload.points) || [];
      if (pts.length < 2) return;
      const fx = C ? C.toNum(payload.fx, 123.57) : 123.57;
      const values = pts.map((p) => p.v);
      const minV = Math.min(...values);
      const maxV = Math.max(...values);
      const pad = maxV === minV ? Math.max(1000, Math.round(maxV * 0.05)) : Math.round((maxV - minV) * 0.18);

      const isAllLive = pts.every((p) => p.s === 'live');
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const trendColor = last.v < prev.v ? '#2E5A47' : (last.v > prev.v ? '#9E4A35' : (isAllLive ? '#2E5A47' : '#9A6324'));

      const ch = new global.Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: pts.map((p) => shortDateLabel(p.d)),
          datasets: [{
            data: values,
            borderColor: trendColor,
            backgroundColor: 'rgba(46, 90, 71, 0.08)',
            borderWidth: 2,
            fill: true,
            tension: 0.25,
            pointRadius: pts.length <= 12 ? 3 : 2,
            pointHoverRadius: 5,
            pointBackgroundColor: pts.map((p) => (p.s === 'live' ? '#2E5A47' : '#9A6324')),
            pointBorderColor: '#ffffff',
            pointBorderWidth: 1.5,
            segment: {
              borderDash: (ctx) => {
                const p0 = pts[ctx.p0DataIndex];
                const p1 = pts[ctx.p1DataIndex];
                return (p0 && p0.s === 'live' && p1 && p1.s === 'live') ? undefined : [4, 3];
              },
            },
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#1E211F',
              titleColor: '#FAF8F4',
              bodyColor: '#FAF8F4',
              padding: 8,
              displayColors: false,
              callbacks: {
                title: (items) => {
                  const idx = items[0] ? items[0].dataIndex : 0;
                  const pt = pts[idx];
                  if (!pt) return '';
                  const tag = pt.s === 'live' ? 'LIVE Oct 2027' : `Est.${pt.p ? ` (${pt.p})` : ''}`;
                  return `${pt.d} · ${tag}`;
                },
                label: (item) => {
                  const v = Number(item.raw) || 0;
                  const sgd = (v / fx).toFixed(2);
                  return `¥${Math.round(v).toLocaleString('en-US')} (S$${sgd})`;
                },
              },
            },
          },
          scales: {
            x: {
              display: true,
              grid: { display: false },
              border: { display: false },
              ticks: {
                color: '#838781',
                font: { size: 9 },
                maxTicksLimit: 4,
                maxRotation: 0,
              },
            },
            y: {
              display: false,
              min: Math.max(0, minV - pad),
              max: maxV + pad,
            },
          },
        },
      });
      activeMiniCharts.set(canvas.id, ch);
    });
  }

  /**
   * Builds dashed horizontal reference line datasets for ATL / ATH / Booked Price.
   */
  function buildRefLineDatasets(labels, stats, bookedPrice) {
    const extra = [];
    if (!labels.length || !stats || !stats.count) return extra;
    if (stats.ath > stats.atl) {
      extra.push({
        label: `ATL (¥${Math.round(stats.atl).toLocaleString('en-US')})`,
        data: labels.map(() => stats.atl),
        borderColor: 'rgba(46, 90, 71, 0.55)',
        borderDash: [5, 5],
        borderWidth: 1.25,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
        order: 10,
      });
      extra.push({
        label: `ATH (¥${Math.round(stats.ath).toLocaleString('en-US')})`,
        data: labels.map(() => stats.ath),
        borderColor: 'rgba(158, 74, 53, 0.5)',
        borderDash: [5, 5],
        borderWidth: 1.25,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
        order: 10,
      });
    }
    if (bookedPrice > 0) {
      extra.push({
        label: `Your Booked (¥${Math.round(bookedPrice).toLocaleString('en-US')})`,
        data: labels.map(() => bookedPrice),
        borderColor: '#6B4E71',
        borderDash: [3, 3],
        borderWidth: 1.75,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
        order: 9,
      });
    }
    return extra;
  }

  function renderInteractiveTrendModal(app, modalCfg) {
    const C = global.TripDashboardCore;
    if (!C || !app.openModal) return;

    const fx = C.toNum(app.state.settings.fxRate, 123.57);
    const ph = app.state.priceHistory || null;
    if (!ph) {
      app.showToast && app.showToast('Price history is still loading, please try again in a moment.');
      return;
    }

    const state = Object.assign({
      kind: 'hotel',
      rateKey: '',
      paxKey: '3p',
      selectedKey: '__default__',
      providerId: '',
      range: 'all',
      includeEstimates: true,
      compareMode: false,
      title: 'Price History & Trend',
      subtitle: '',
      bookedPrice: 0,
    }, modalCfg || {});

    const getAvailableSeriesList = () => {
      if (state.kind === 'hotel') {
        return C.getHotelAllRoomSeries(ph, state.rateKey, state.paxKey);
      }
      const c = ph.cars && ph.cars[state.providerId];
      if (!c) return [];
      const list = [];
      if (c.best_jp && c.best_jp.points && c.best_jp.points.length) {
        list.push({ key: 'best_jp', label: c.best_jp.label || 'Best JP Official', shortLabel: 'Best JP Official', portal: 'jp', points: c.best_jp.points });
      }
      if (c.best_en && c.best_en.points && c.best_en.points.length) {
        list.push({ key: 'best_en', label: c.best_en.label || 'Best EN Official', shortLabel: 'Best EN Official', portal: 'en', points: c.best_en.points });
      }
      Object.keys(c.variants || {}).forEach((vk) => {
        const s = c.variants[vk];
        if (!s || !Array.isArray(s.points) || !s.points.length) return;
        const ptag = s.portal === 'en' ? '[EN]' : '[JP]';
        list.push({ key: vk, label: `${ptag} ${s.label || vk}`, shortLabel: `${ptag} ${s.label || vk}`, portal: s.portal || 'jp', points: s.points });
      });
      return list;
    };

    const renderBody = () => {
      const seriesList = getAvailableSeriesList();
      if (!seriesList.length) {
        return '<div class="p-6 text-center text-sm text-inkSoft">No historical price snapshots recorded for this item yet.</div>';
      }
      let activeSeries = seriesList.find((s) => s.key === state.selectedKey) || seriesList[0];
      state.selectedKey = activeSeries.key;

      // Primary stats (strict LIVE-only ATL/ATH when live data exists, unless includeEstimates is toggled for display)
      const strictStats = C.computePriceSeriesStats(activeSeries.points, { bookedPrice: state.bookedPrice });
      const displayPtsRaw = (state.includeEstimates || !strictStats.hasLive)
        ? strictStats.allPoints
        : strictStats.points;
      const displayPts = filterPointsByRange(displayPtsRaw, state.range);

      const scopeLabel = strictStats.scope === 'live' ? 'LIVE Oct 2027' : 'Proxy Estimate';
      const canToggleEst = strictStats.hasLive && strictStats.hasEstimate;

      return `
        <div class="space-y-4 text-xs" id="price-trend-modal-root">
          <!-- Controls Bar: Room / Variant Selector + Range + Compare Toggle -->
          <div class="rounded-xl bg-sand/60 border border-stoneLine p-3 space-y-2.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-[10px] uppercase tracking-wider font-semibold text-maple">${C.escHtml(state.subtitle || (state.kind === 'hotel' ? 'Hotel Room Price History' : 'Car Rental Price History'))}</div>
                <div class="text-sm font-semibold text-ink truncate mt-0.5">${C.escHtml(activeSeries.label)}</div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                ${['7d', '30d', '90d', 'all'].map((rk) => `
                  <button type="button" data-trend-range="${rk}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${state.range === rk ? 'bg-ink text-paper border-ink' : 'bg-white text-inkSoft border-stoneLine hover:bg-sand'}">${rk.toUpperCase()}</button>
                `).join('')}
              </div>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center gap-2">
              <label class="flex-1 min-w-0 flex items-center gap-2">
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkSoft shrink-0">${state.kind === 'hotel' ? 'Room:' : 'Variant:'}</span>
                <select id="trend-series-select" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine text-xs font-medium text-ink cursor-pointer">
                  ${seriesList.map((s) => `<option value="${C.escHtml(s.key)}" ${s.key === state.selectedKey ? 'selected' : ''}>${C.escHtml(s.label)} (${s.points.length}d)</option>`).join('')}
                </select>
              </label>

              ${seriesList.length >= 2 ? `
                <label class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine text-[11px] font-medium text-ink cursor-pointer shrink-0">
                  <input type="checkbox" id="trend-compare-toggle" ${state.compareMode ? 'checked' : ''} class="accent-[#2E5A47]" />
                  <span>${state.kind === 'hotel' ? 'Compare Rooms' : 'Compare JP vs EN'}</span>
                </label>
              ` : ''}

              ${canToggleEst ? `
                <label class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine text-[11px] font-medium text-ink cursor-pointer shrink-0">
                  <input type="checkbox" id="trend-est-toggle" ${state.includeEstimates ? 'checked' : ''} class="accent-[#9A6324]" />
                  <span>Show Prior Est.</span>
                </label>
              ` : ''}
            </div>
          </div>

          <!-- KPI Strip (Strictly Live-Scoped ATL / ATH when LIVE exists) -->
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-nums">
            <div class="rounded-xl bg-paper border border-stoneLine p-2.5">
              <div class="text-[9.5px] uppercase tracking-wider text-inkMuted">Latest (${scopeLabel})</div>
              <div class="text-sm font-bold text-ink mt-0.5">${C.formatJpy(strictStats.latest)}</div>
              <div class="text-[10px] text-inkSoft">${C.formatSgd(strictStats.latest / fx)} · ${C.escHtml(shortDateLabel(strictStats.latestDate))}</div>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-2.5">
              <div class="text-[9.5px] uppercase tracking-wider text-inkMuted">Δ vs Prev</div>
              <div class="text-sm font-bold mt-0.5 ${strictStats.deltaPrev === null ? 'text-inkMuted' : (strictStats.deltaPrev < 0 ? 'text-pine' : (strictStats.deltaPrev > 0 ? 'text-maple' : 'text-inkSoft'))}">
                ${strictStats.deltaPrev === null ? '-' : fmtSignedJpy(strictStats.deltaPrev)}
              </div>
              <div class="text-[10px] text-inkSoft">${strictStats.deltaPrevPct !== null ? fmtSignedPct(strictStats.deltaPrevPct) : '1st snapshot'}</div>
            </div>
            <div class="rounded-xl bg-pine-light/60 border border-pine-border p-2.5">
              <div class="text-[9.5px] uppercase tracking-wider text-pine font-semibold">★ ${strictStats.scope === 'live' ? 'LIVE' : 'Est.'} ATL</div>
              <div class="text-sm font-bold text-pine mt-0.5">${C.formatJpy(strictStats.atl)}</div>
              <div class="text-[10px] text-inkSoft">${C.escHtml(shortDateLabel(strictStats.atlDate))}</div>
            </div>
            <div class="rounded-xl bg-maple/5 border border-maple/25 p-2.5">
              <div class="text-[9.5px] uppercase tracking-wider text-maple font-semibold">▲ ${strictStats.scope === 'live' ? 'LIVE' : 'Est.'} ATH</div>
              <div class="text-sm font-bold text-maple mt-0.5">${C.formatJpy(strictStats.ath)}</div>
              <div class="text-[10px] text-inkSoft">${C.escHtml(shortDateLabel(strictStats.athDate))}</div>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-2.5 col-span-2 sm:col-span-1">
              <div class="text-[9.5px] uppercase tracking-wider text-inkMuted">${state.bookedPrice > 0 && strictStats.scope === 'live' ? 'vs Booked' : 'vs ATL'}</div>
              ${state.bookedPrice > 0 && strictStats.scope === 'live' ? `
                <div class="text-sm font-bold mt-0.5 ${strictStats.vsBookedDelta < 0 ? 'text-pine' : 'text-maple'}">${fmtSignedJpy(strictStats.vsBookedDelta)}</div>
                <div class="text-[10px] text-inkSoft">Booked ${C.formatJpy(state.bookedPrice)}</div>
              ` : `
                <div class="text-sm font-bold mt-0.5 ${strictStats.pctAboveAtl <= 0.05 ? 'text-pine' : 'text-amberWarm'}">${strictStats.pctAboveAtl <= 0.05 ? 'At ATL' : `+${strictStats.pctAboveAtl.toFixed(1)}%`}</div>
                <div class="text-[10px] text-inkSoft">${strictStats.count} ${strictStats.scope} day(s)</div>
              `}
            </div>
          </div>

          <!-- Interactive Hoverable Chart.js 4 Canvas -->
          <div class="rounded-xl bg-white border border-stoneLine p-3">
            <div class="flex items-center justify-between text-[10.5px] text-inkMuted mb-2">
              <span>Hover or tap any point for exact JPY / SGD cost &amp; status</span>
              <span class="flex items-center gap-3">
                <span class="inline-flex items-center gap-1"><span class="w-2.5 h-0.5 bg-pine inline-block"></span>LIVE Oct 2027</span>
                <span class="inline-flex items-center gap-1"><span class="w-2.5 h-0.5 border-t border-dashed border-amberWarm inline-block"></span>Proxy Estimate</span>
              </span>
            </div>
            <div class="relative w-full h-[260px]">
              <canvas id="price-trend-modal-canvas"></canvas>
            </div>
          </div>

          <!-- Dated Snapshot Table -->
          <div class="rounded-xl border border-stoneLine overflow-hidden">
            <div class="max-h-[190px] overflow-y-auto">
              <table class="w-full text-left border-collapse text-[11px]">
                <thead class="bg-sand sticky top-0 text-[10px] uppercase tracking-wider text-inkSoft border-b border-stoneLine">
                  <tr>
                    <th class="px-3 py-2">Date (JST)</th>
                    <th class="px-3 py-2">Status / Window</th>
                    <th class="px-3 py-2 text-right">Price (JPY)</th>
                    <th class="px-3 py-2 text-right">Est. SGD</th>
                    <th class="px-3 py-2 text-right">Δ Prev</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stoneLine/60 tabular-nums">
                  ${displayPts.slice().reverse().map((pt, revIdx, arr) => {
                    const prevPt = arr[revIdx + 1] || null;
                    const diff = prevPt ? (pt.v - prevPt.v) : null;
                    const diffCls = diff === null ? 'text-inkMuted' : (diff < 0 ? 'text-pine font-semibold' : (diff > 0 ? 'text-maple font-semibold' : 'text-inkMuted'));
                    return `
                      <tr class="hover:bg-sand/40">
                        <td class="px-3 py-1.5 font-medium text-ink">${C.escHtml(pt.d)}</td>
                        <td class="px-3 py-1.5">
                          ${pt.s === 'live'
                            ? '<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-pine-light text-pine border border-pine-border">● LIVE Oct 2027</span>'
                            : `<span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">Est.${pt.p ? ` · ${C.escHtml(pt.p)}` : ''}</span>`
                          }
                        </td>
                        <td class="px-3 py-1.5 text-right font-semibold text-ink">${C.formatJpy(pt.v)}</td>
                        <td class="px-3 py-1.5 text-right text-inkSoft">${C.formatSgd(pt.v / fx)}</td>
                        <td class="px-3 py-1.5 text-right ${diffCls}">${diff === null ? '-' : fmtSignedJpy(diff)}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    };

    const mountModalChart = () => {
      destroyModalChart();
      const canvas = document.getElementById('price-trend-modal-canvas');
      if (!canvas || typeof global.Chart === 'undefined') return;

      const seriesList = getAvailableSeriesList();
      const activeSeries = seriesList.find((s) => s.key === state.selectedKey) || seriesList[0];
      if (!activeSeries) return;

      const strictStats = C.computePriceSeriesStats(activeSeries.points, { bookedPrice: state.bookedPrice });

      let datasets = [];
      let allDates = [];

      if (state.compareMode && seriesList.length >= 2) {
        const pickedList = state.kind === 'car'
          ? seriesList.filter((s) => s.key === 'best_jp' || s.key === 'best_en' || s.key === state.selectedKey).slice(0, 5)
          : seriesList.filter((s) => s.key !== '__default__').slice(0, 6);
        const compareList = pickedList.length >= 2 ? pickedList : seriesList.slice(0, 6);

        const dateSet = new Set();
        compareList.forEach((s) => {
          const st = C.computePriceSeriesStats(s.points);
          const pts = filterPointsByRange((state.includeEstimates || !st.hasLive) ? st.allPoints : st.points, state.range);
          pts.forEach((pt) => dateSet.add(pt.d));
        });
        allDates = Array.from(dateSet).sort();

        datasets = compareList.map((s, idx) => {
          const mapByDate = {};
          s.points.forEach((pt) => { mapByDate[pt.d] = pt; });
          const color = COMPARE_PALETTE[idx % COMPARE_PALETTE.length];
          const isSelected = s.key === state.selectedKey;
          return {
            label: (s.shortLabel || s.label).slice(0, 36),
            data: allDates.map((d) => (mapByDate[d] ? mapByDate[d].v : null)),
            borderColor: color,
            backgroundColor: color,
            borderWidth: isSelected ? 3 : 1.8,
            spanGaps: true,
            tension: 0.2,
            pointRadius: isSelected ? 4 : 3,
            pointHoverRadius: 6,
            _pointMap: mapByDate,
          };
        });
      } else {
        const displayPts = filterPointsByRange(
          (state.includeEstimates || !strictStats.hasLive) ? strictStats.allPoints : strictStats.points,
          state.range
        );
        allDates = displayPts.map((pt) => pt.d);
        const mapByDate = {};
        displayPts.forEach((pt) => { mapByDate[pt.d] = pt; });

        datasets = [{
          label: (activeSeries.shortLabel || activeSeries.label).slice(0, 42),
          data: displayPts.map((pt) => pt.v),
          borderColor: '#2E5A47',
          backgroundColor: 'rgba(46, 90, 71, 0.10)',
          borderWidth: 2.5,
          fill: true,
          tension: 0.22,
          pointRadius: 4.5,
          pointHoverRadius: 7,
          pointBackgroundColor: displayPts.map((pt) => (pt.s === 'live' ? '#2E5A47' : '#9A6324')),
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          segment: {
            borderColor: (ctx) => {
              const p0 = displayPts[ctx.p0DataIndex];
              const p1 = displayPts[ctx.p1DataIndex];
              return (p0 && p0.s === 'live' && p1 && p1.s === 'live') ? '#2E5A47' : '#9A6324';
            },
            borderDash: (ctx) => {
              const p0 = displayPts[ctx.p0DataIndex];
              const p1 = displayPts[ctx.p1DataIndex];
              return (p0 && p0.s === 'live' && p1 && p1.s === 'live') ? undefined : [6, 4];
            },
          },
          _pointMap: mapByDate,
        }].concat(buildRefLineDatasets(allDates, strictStats, state.bookedPrice));
      }

      activeModalChart = new global.Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: allDates.map(shortDateLabel),
          datasets,
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: state.compareMode || datasets.length > 1,
              position: 'bottom',
              labels: { boxWidth: 12, font: { size: 10.5 }, color: '#575B57', padding: 10 },
            },
            tooltip: {
              backgroundColor: '#1E211F',
              titleColor: '#FAF8F4',
              bodyColor: '#FAF8F4',
              padding: 10,
              callbacks: {
                title: (items) => {
                  const idx = items[0] ? items[0].dataIndex : 0;
                  return allDates[idx] || '';
                },
                label: (item) => {
                  if (item.raw == null) return '';
                  const v = Number(item.raw);
                  const ds = item.dataset;
                  const iso = allDates[item.dataIndex];
                  const pt = ds._pointMap && ds._pointMap[iso];
                  const tag = pt ? (pt.s === 'live' ? ' · LIVE' : ` · Est.${pt.p ? ` (${pt.p})` : ''}`) : '';
                  const sgd = (v / fx).toFixed(2);
                  return `${ds.label}: ¥${Math.round(v).toLocaleString('en-US')} (S$${sgd})${tag}`;
                },
              },
            },
          },
          scales: {
            x: {
              grid: { color: 'rgba(228, 223, 213, 0.45)' },
              ticks: { color: '#575B57', font: { size: 10.5 } },
            },
            y: {
              grid: { color: 'rgba(228, 223, 213, 0.55)' },
              ticks: {
                color: '#575B57',
                font: { size: 10.5 },
                callback: (val) => `¥${Math.round(Number(val)).toLocaleString('en-US')}`,
              },
            },
          },
        },
      });
    };

    const bindModalEvents = () => {
      const root = document.getElementById('price-trend-modal-root');
      if (!root) return;
      const sel = root.querySelector('#trend-series-select');
      if (sel) {
        sel.addEventListener('change', (ev) => {
          state.selectedKey = ev.target.value;
          refreshModal();
        });
      }
      const cmp = root.querySelector('#trend-compare-toggle');
      if (cmp) {
        cmp.addEventListener('change', (ev) => {
          state.compareMode = Boolean(ev.target.checked);
          refreshModal();
        });
      }
      const est = root.querySelector('#trend-est-toggle');
      if (est) {
        est.addEventListener('change', (ev) => {
          state.includeEstimates = Boolean(ev.target.checked);
          refreshModal();
        });
      }
      root.querySelectorAll('[data-trend-range]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.range = btn.getAttribute('data-trend-range') || 'all';
          refreshModal();
        });
      });
    };

    const refreshModal = () => {
      app.openModal(state.title, renderBody());
      bindModalEvents();
      mountModalChart();
    };

    refreshModal();
  }

  global.DashboardPriceCharts = {
    renderInlineRelativityStrip,
    mountInlineMiniCharts,
    destroyMiniCharts,
    destroyModalChart,
    renderInteractiveTrendModal,
  };
})(window);
