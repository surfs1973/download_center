/**
 * Hokkaido + Tokyo 2027 - Rental Car Tab (Clean EN vs JP Tracker)
 * Exposes window.TabCar. Zero pills, zero em dashes, EN Tax terminology.
 */
(function (root) {
  'use strict';

  function getSelectedProviderId(settings) {
    try {
      const p = settings && settings.carRentalPickJSON ? JSON.parse(settings.carRentalPickJSON) : null;
      if (p && p.providerId) return String(p.providerId);
    } catch (_) {}
    return 'toyota';
  }

  function render(container, app) {
    const C = root.TripDashboardCore;
    const K = root.DashboardCards;
    if (!container || !C || !K) return;

    const st = app.state;
    const ui = app.ui;
    const fx = C.toNum(st.settings && st.settings.fxRate, 124.25) || 124.25;
    const carWin = st.carRentalWindows;
    const providersMap = (carWin && carWin.providers) || {};
    const selectedId = getSelectedProviderId(st.settings);

    const providerDefs = [
      { id: 'toyota', name: 'Toyota Rent a Car' },
      { id: 'orix', name: 'ORIX Rent-A-Car' },
      { id: 'jr', name: 'JR Ekiren Hokkaido' },
      { id: 'nissan', name: 'Nissan Rent a Car' },
      { id: 'nippon', name: 'Nippon Rent-A-Car' },
    ];

    const rows = providerDefs.map((def) => {
      const raw = providersMap[def.id] || {};
      const jp = raw.jp || {};
      const en = raw.en || {};
      const jpVars = Array.isArray(jp.variants) ? jp.variants : [];
      const enVars = Array.isArray(en.variants) ? en.variants : [];
      const bestJp = C.toNum(jp.cheapestTotalJpy, 0) || (jpVars.length ? Math.min(...jpVars.map((v) => C.toNum(v.totalJpy, Infinity))) : 0);
      const bestEn = C.toNum(en.cheapestTotalJpy, 0) || (enVars.length ? Math.min(...enVars.map((v) => C.toNum(v.totalJpy, Infinity))) : 0);
      const isLive = jp.status === 'live' || en.status === 'live';
      const openSgt = jp.earliestOpenSgt || en.earliestOpenSgt || 'TBD';
      const statusText = isLive
        ? 'OPEN NOW'
        : (!jpVars.length && !enVars.length ? 'No Variants' : 'Estimate');
      return {
        id: def.id,
        name: raw.name || def.name,
        jp,
        en,
        jpVars,
        enVars,
        bestJp: Number.isFinite(bestJp) && bestJp > 0 ? bestJp : null,
        bestEn: Number.isFinite(bestEn) && bestEn > 0 ? bestEn : null,
        isLive,
        statusText,
        openSgt,
        jpUrl: jp.url || '',
        enUrl: en.url || '',
      };
    }).sort((a, b) => {
      if (a.bestJp == null && b.bestJp == null) return 0;
      if (a.bestJp == null) return 1;
      if (b.bestJp == null) return -1;
      return a.bestJp - b.bestJp;
    });

    const cheapest = rows.find((r) => r.bestJp != null) || null;
    const toyota = rows.find((r) => r.id === 'toyota');
    const toyotaGap = (toyota && toyota.bestEn && toyota.bestJp) ? (toyota.bestEn - toyota.bestJp) : 0;
    const pendingCharts = [];

    const cardsHtml = rows.map((r) => {
      const selected = r.id === selectedId;
      const expanded = ui.expandedCarId === r.id;
      const enTax = (r.bestJp && r.bestEn) ? (r.bestEn - r.bestJp) : null;
      const badgeCls = r.isLive
        ? 'bg-pine-light text-pine border border-pine-border'
        : 'bg-sand text-inkSoft border border-stoneLine';
      const canvasId = 'car-chart-' + r.id;

      let hist = null;
      if (expanded && st.priceHistory) {
        hist = C.getCarVariantHistory(st.priceHistory, r.id, '', 'jp');
        if (hist && hist.points && hist.points.length >= 2) {
          pendingCharts.push({ canvasId, points: hist.points, fx, labelText: r.name + ' Best JP' });
        }
      }

      const renderVarList = (vars, emptyMsg) => {
        if (!vars.length) return `<div class="text-xs text-inkMuted">${C.escHtml(emptyMsg)}</div>`;
        return vars.map((v) => `
          <div class="bg-white border border-stoneLine rounded-md p-3 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-sm font-medium text-ink truncate" title="${C.escHtml(v.name || '')}">${C.escHtml(v.name || v.carClass || 'MPV Variant')}</div>
              <div class="text-xs text-inkMuted tabular-nums">Base ${C.formatJpy(v.baseJpy)} · 1-way ${C.formatJpy(v.oneWayFeeJpy)} · CDW ${C.formatJpy(v.coverageJpy)} · ETC ${C.formatJpy(v.etcCardJpy)}</div>
            </div>
            <div class="text-right shrink-0 tabular-nums">
              <div class="text-sm font-semibold text-ink">${C.formatJpy(v.totalJpy)}</div>
              <div class="text-xs text-inkSoft">${C.formatSgd(v.totalJpy / fx)}</div>
            </div>
          </div>
        `).join('');
      };

      return `
        <div class="card-surface overflow-hidden ${selected ? 'border-pine' : ''}">
          <div class="p-4 sm:px-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:items-center">
            <div class="md:col-span-4 flex items-center gap-3 min-w-0">
              <input type="radio" name="car-provider-pick" value="${C.escHtml(r.id)}" ${selected ? 'checked' : ''} ${r.bestJp == null ? 'disabled' : ''} data-action="select-car-provider" class="w-4 h-4 accent-[#2E5A47] shrink-0 cursor-pointer" />
              <div class="min-w-0">
                <div class="text-base font-semibold text-ink truncate">${C.escHtml(r.name)}</div>
                <div class="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                  <span class="px-2 py-0.5 rounded-sm font-medium ${badgeCls}">${C.escHtml(r.statusText)}</span>
                  <span class="text-inkMuted">${C.escHtml(r.openSgt)}</span>
                </div>
              </div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-xs text-inkMuted">Best JP</div>
              <div class="text-base font-semibold text-ink">${r.bestJp ? C.formatJpy(r.bestJp) : '-'}</div>
              <div class="text-xs text-inkSoft">${r.bestJp ? C.formatSgd(r.bestJp / fx) : '-'}</div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-xs text-inkMuted">Best EN</div>
              <div class="text-base font-medium text-inkSoft">${r.bestEn ? C.formatJpy(r.bestEn) : '-'}</div>
              <div class="text-xs text-inkMuted">${r.bestEn ? C.formatSgd(r.bestEn / fx) : '-'}</div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-xs text-inkMuted">EN Tax</div>
              <div class="text-sm font-semibold ${enTax > 0 ? 'text-maple' : 'text-inkMuted'}">${enTax == null ? '-' : (enTax > 0 ? '+' + C.formatJpy(enTax) : 'None')}</div>
            </div>

            <div class="md:col-span-2 flex md:justify-end">
              <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer" data-action="toggle-car-expand" data-id="${C.escHtml(r.id)}">${expanded ? 'Hide Details' : 'Variants & Chart'}</button>
            </div>
          </div>

          ${expanded ? `
            <div class="border-t border-stoneLine bg-paper p-4 sm:px-5 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-2">
                  <div class="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-pine">
                    <span>JP Portal Variants (${r.jpVars.length})</span>
                    ${C.isSafeHttpUrl(r.jpUrl) ? `<a href="${C.escHtml(r.jpUrl)}" target="_blank" rel="noopener noreferrer" class="hover:underline">JP Site ↗</a>` : ''}
                  </div>
                  ${renderVarList(r.jpVars, 'No JP variants returned on latest scrape.')}
                </div>
                <div class="space-y-2">
                  <div class="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-inkSoft">
                    <span>EN Portal Variants (${r.enVars.length})</span>
                    ${C.isSafeHttpUrl(r.enUrl) ? `<a href="${C.escHtml(r.enUrl)}" target="_blank" rel="noopener noreferrer" class="hover:underline">EN Site ↗</a>` : ''}
                  </div>
                  ${renderVarList(r.enVars, 'No EN variants returned on latest scrape.')}
                </div>
              </div>
              ${hist && hist.points && hist.points.length >= 2 ? `
                <div class="bg-white border border-stoneLine rounded-md p-4 space-y-2">
                  <div class="text-xs font-semibold text-ink">Best JP Price Trend</div>
                  <div class="h-44 w-full"><canvas id="${canvasId}"></canvas></div>
                </div>
              ` : ''}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    const probedAt = (carWin && carWin.generated_at_jst) ? carWin.generated_at_jst : 'Not loaded';

    container.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="card-surface p-5">
          <div class="text-xs font-semibold uppercase tracking-wider text-inkMuted">Cheapest JP Quote</div>
          <div class="mt-1 font-serif text-3xl text-ink tabular-nums">${cheapest ? C.formatJpy(cheapest.bestJp) : '-'}</div>
          <div class="mt-1 text-xs text-inkSoft">${cheapest ? `${C.escHtml(cheapest.name)} · ${C.formatSgd(cheapest.bestJp / fx)} (${cheapest.isLive ? 'live' : 'proxy'})` : 'Waiting for car probe data'}</div>
        </div>
        <div class="card-surface p-5 bg-pine-light border-pine-border">
          <div class="text-xs font-semibold uppercase tracking-wider text-pine">Toyota EN Tax Saved</div>
          <div class="mt-1 font-serif text-3xl text-pine tabular-nums">${toyotaGap > 0 ? C.formatJpy(toyotaGap) : '-'}</div>
          <div class="mt-1 text-xs text-pine-dark">${toyotaGap > 0 ? `Book JP site (${C.formatSgd(toyotaGap / fx)} cheaper than EN)` : 'No EN vs JP gap recorded'}</div>
        </div>
        <div class="card-surface p-5">
          <div class="text-xs font-semibold uppercase tracking-wider text-inkMuted">Key Window</div>
          <div class="mt-1 font-serif text-3xl text-ink">${toyota && toyota.openSgt ? C.escHtml(toyota.openSgt.split(' ')[0]) : 'Apr 2027'}</div>
          <div class="mt-1 text-xs text-inkSoft">Toyota 6-month drop · ORIX open now · ${C.escHtml(probedAt)}</div>
        </div>
      </div>

      <div class="space-y-3">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-serif text-2xl font-medium text-ink">7-Day One-Way MPV (CTS to Hakodate)</h2>
          <span class="text-xs text-inkSoft">Oct 16 to Oct 22, 2027 · 100% covered by ZY</span>
        </div>
        ${cardsHtml}
      </div>
    `;

    pendingCharts.forEach((cfg) => {
      K.mountLineChart(cfg.canvasId, cfg.points, cfg.fx, null, cfg.labelText);
    });
  }

  root.TabCar = { render, getSelectedProviderId };
})(typeof window !== 'undefined' ? window : globalThis);
