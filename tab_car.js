/**
 * Hokkaido + Tokyo 2027 - Rental Car Tab (Clean EN vs JP Tracker, CDW Required, Booked Car Capture)
 * Exposes window.TabCar. Zero pills, zero em dashes, EN Tax terminology.
 */
(function (root) {
  'use strict';

  const PROVIDER_DEFS = [
    { id: 'toyota', name: 'Toyota Rent a Car' },
    { id: 'orix', name: 'ORIX Rent-A-Car' },
    { id: 'jr', name: 'JR Ekiren Hokkaido' },
    { id: 'nissan', name: 'Nissan Rent a Car' },
    { id: 'nippon', name: 'Nippon Rent-A-Car' },
  ];

  function hasCdw(v) {
    if (!v || typeof v !== 'object') return false;
    if (Number(v.coverageJpy) > 0) return true;
    const text = String(v.name || '') + ' ' + String(v.note || '');
    return /\b(cdw|noc|double protection|full cover|rap|nas|anshin)\b/i.test(text);
  }

  function formatCdwLabel(v, C) {
    const cov = Number(v && v.coverageJpy) || 0;
    if (cov > 0) return 'CDW ' + C.formatJpy(cov);
    const text = String((v && v.name) || '') + ' ' + String((v && v.note) || '');
    return /noc/i.test(text) ? 'CDW+NOC Incl.' : 'CDW Incl.';
  }

  function isCarBookedStatus(status) {
    return ['Booked', 'Confirmed', 'BookedFreeCancel', 'PaidLocked'].includes(String(status || ''));
  }

  function isCarPaidStatus(status) {
    return ['Confirmed', 'PaidLocked'].includes(String(status || ''));
  }

  function parseCarPick(settings) {
    const base = {
      mode: 'variant',
      providerId: 'toyota',
      variantKey: '',
      portal: 'jp',
      lockedJpy: 0,
      actualSgd: undefined,
    };
    try {
      const p = settings && settings.carRentalPickJSON ? JSON.parse(settings.carRentalPickJSON) : null;
      if (!p || typeof p !== 'object') return base;
      if (p.mode) base.mode = String(p.mode);
      if (p.providerId) base.providerId = String(p.providerId);
      if (p.variantKey) base.variantKey = String(p.variantKey);
      if (p.portal === 'en' || p.portal === 'jp') base.portal = p.portal;
      const lj = Number(String(p.lockedJpy ?? '').replace(/[^0-9.-]/g, ''));
      base.lockedJpy = Number.isFinite(lj) && lj > 0 ? Math.round(lj) : 0;
      if (Object.prototype.hasOwnProperty.call(p, 'actualSgd')) {
        if (p.actualSgd === null || p.actualSgd === '') {
          base.actualSgd = null;
        } else {
          const asgd = Number(String(p.actualSgd).replace(/[^0-9.-]/g, ''));
          base.actualSgd = Number.isFinite(asgd) && asgd > 0 ? Math.round(asgd * 100) / 100 : null;
        }
      }
      return base;
    } catch (_) {
      return base;
    }
  }

  function getSelectedProviderId(settings) {
    return parseCarPick(settings).providerId;
  }

  function resolveSelectedCar(st, fx) {
    const C = root.TripDashboardCore;
    const safeFx = (fx && fx > 0) ? fx : 124.25;
    const carRow = (st && Array.isArray(st.flightsTransport)
      ? st.flightsTransport.find((r) => r && r.LegID === 'CAR_1')
      : null) || {};
    const pick = parseCarPick(st && st.settings);
    const providersMap = (st && st.carRentalWindows && st.carRentalWindows.providers) || {};
    const def = PROVIDER_DEFS.find((d) => d.id === pick.providerId);
    const provRaw = providersMap[pick.providerId] || {};
    const providerName = provRaw.name || (def && def.name) || 'Rental Car';

    const jpVars = (provRaw.jp && Array.isArray(provRaw.jp.variants) ? provRaw.jp.variants : []).filter(hasCdw);
    const enVars = (provRaw.en && Array.isArray(provRaw.en.variants) ? provRaw.en.variants : []).filter(hasCdw);

    const pickCheapest = (vars) => {
      if (!vars.length) return null;
      return vars.reduce((best, cur) => {
        const curJpy = C.toNum(cur.totalJpy, Infinity);
        const bestJpy = best ? C.toNum(best.totalJpy, Infinity) : Infinity;
        return curJpy < bestJpy ? cur : best;
      }, null);
    };

    let chosenVariant = null;
    let chosenPortal = pick.portal === 'en' ? 'en' : 'jp';

    if (pick.variantKey) {
      if (pick.portal === 'en') {
        const foundEn = enVars.find((v) => v.key === pick.variantKey);
        if (foundEn) {
          chosenVariant = foundEn;
          chosenPortal = 'en';
        } else {
          const foundJp = jpVars.find((v) => v.key === pick.variantKey);
          if (foundJp) {
            chosenVariant = foundJp;
            chosenPortal = 'jp';
          }
        }
      } else {
        const foundJp = jpVars.find((v) => v.key === pick.variantKey);
        if (foundJp) {
          chosenVariant = foundJp;
          chosenPortal = 'jp';
        } else {
          const foundEn = enVars.find((v) => v.key === pick.variantKey);
          if (foundEn) {
            chosenVariant = foundEn;
            chosenPortal = 'en';
          }
        }
      }
    }

    if (!chosenVariant) {
      const cheapJp = pickCheapest(jpVars);
      if (cheapJp) {
        chosenVariant = cheapJp;
        chosenPortal = 'jp';
      } else {
        const cheapEn = pickCheapest(enVars);
        if (cheapEn) {
          chosenVariant = cheapEn;
          chosenPortal = 'en';
        }
      }
    }

    const status = carRow.Status || 'Waiting';
    const isBooked = isCarBookedStatus(status);
    const isPaid = isCarPaidStatus(status);
    const lockedJpy = Math.max(0, Math.round(C.toNum(pick.lockedJpy, 0)));
    const hasExplicitActualSgd = pick.actualSgd !== undefined && pick.actualSgd !== null && C.toNum(pick.actualSgd, 0) > 0;
    const actualSgd = hasExplicitActualSgd ? C.round2(C.toNum(pick.actualSgd, 0)) : null;

    let costJpy = 0;
    let costSgd = 0;
    let costSource = 'none';
    let costSourceLabel = 'No CDW quote';

    if (isBooked && actualSgd) {
      costSgd = actualSgd;
      costJpy = lockedJpy || (chosenVariant ? Math.round(C.toNum(chosenVariant.totalJpy, 0)) : 0);
      costSource = 'billed';
      costSourceLabel = 'Billed S$';
    } else if (isBooked && lockedJpy > 0) {
      costJpy = lockedJpy;
      costSgd = C.round2(lockedJpy / safeFx);
      costSource = 'locked_jpy';
      costSourceLabel = 'Locked JPY';
    } else if (isBooked && pick.actualSgd === undefined && C.toNum(carRow.CostSGD, 0) > 0) {
      costSgd = C.round2(C.toNum(carRow.CostSGD, 0));
      costJpy = 0;
      costSource = 'billed';
      costSourceLabel = 'Sheet S$';
    } else if (chosenVariant && C.toNum(chosenVariant.totalJpy, 0) > 0) {
      costJpy = Math.round(C.toNum(chosenVariant.totalJpy, 0));
      costSgd = C.round2(costJpy / safeFx);
      costSource = 'estimate';
      costSourceLabel = chosenPortal === 'en' ? 'EN Quote' : 'JP Quote';
    }

    return {
      providerId: pick.providerId,
      providerName,
      variant: chosenVariant,
      variantKey: chosenVariant ? (chosenVariant.key || '') : '',
      variantName: chosenVariant ? (chosenVariant.name || chosenVariant.carClass || 'MPV Variant') : '',
      portal: chosenPortal,
      status,
      isBooked,
      isPaid,
      ref: carRow.PNR || '',
      attachmentUrl: carRow.AttachmentURL || '',
      lockedJpy,
      actualSgd,
      costJpy,
      costSgd,
      costSource,
      costSourceLabel,
    };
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
    const selCar = resolveSelectedCar(st, fx);

    let excludedCount = 0;

    const rows = PROVIDER_DEFS.map((def) => {
      const raw = providersMap[def.id] || {};
      const jp = raw.jp || {};
      const en = raw.en || {};
      const rawJpVars = Array.isArray(jp.variants) ? jp.variants : [];
      const rawEnVars = Array.isArray(en.variants) ? en.variants : [];
      const jpVars = rawJpVars.filter(hasCdw);
      const enVars = rawEnVars.filter(hasCdw);
      excludedCount += (rawJpVars.length - jpVars.length) + (rawEnVars.length - enVars.length);

      const bestJpRaw = jpVars.length ? Math.min(...jpVars.map((v) => C.toNum(v.totalJpy, Infinity))) : null;
      const bestEnRaw = enVars.length ? Math.min(...enVars.map((v) => C.toNum(v.totalJpy, Infinity))) : null;
      const bestJp = (bestJpRaw !== null && Number.isFinite(bestJpRaw) && bestJpRaw > 0) ? bestJpRaw : null;
      const bestEn = (bestEnRaw !== null && Number.isFinite(bestEnRaw) && bestEnRaw > 0) ? bestEnRaw : null;
      const isLive = jp.status === 'live' || en.status === 'live';
      const openSgt = jp.earliestOpenSgt || en.earliestOpenSgt || 'TBD';
      const statusText = isLive
        ? 'OPEN NOW'
        : (!jpVars.length && !enVars.length ? 'No CDW Variants' : 'Estimate');
      return {
        id: def.id,
        name: raw.name || def.name,
        jp,
        en,
        jpVars,
        enVars,
        bestJp,
        bestEn,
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

    const statusBadgeText = selCar.isPaid ? 'Paid' : selCar.isBooked ? 'Booked' : 'Waiting';
    const statusBadgeCls = selCar.isPaid
      ? 'bg-pine text-white border border-pine'
      : selCar.isBooked
        ? 'bg-pine-light text-pine border border-pine-border'
        : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border';
    const statusSelectVal = (selCar.status === 'Confirmed' || selCar.status === 'PaidLocked')
      ? 'Confirmed'
      : (selCar.status === 'Booked' || selCar.status === 'BookedFreeCancel')
        ? 'Booked'
        : 'Waiting';
    const safeCarPdfUrl = C.isSafeHttpUrl(selCar.attachmentUrl) ? selCar.attachmentUrl : '';
    const carPdfStatus = ui.carPdfStatus || '';

    const bookedCardHtml = `
      <div class="card-surface overflow-hidden">
        <div class="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div class="flex-1 min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Selected Car (CAR_1)</span>
              <span class="px-2 py-0.5 rounded-sm text-sm font-medium ${statusBadgeCls}">${statusBadgeText}</span>
              ${selCar.ref ? `<span class="text-sm font-medium text-inkSoft tabular-nums">Ref ${C.escHtml(selCar.ref)}</span>` : ''}
              ${safeCarPdfUrl ? `<a href="${C.escHtml(safeCarPdfUrl)}" target="_blank" rel="noopener noreferrer" class="text-sm font-semibold text-pine hover:underline">PDF ↗</a>` : ''}
            </div>
            <div class="text-base font-semibold text-ink leading-snug break-words">
              ${C.escHtml(selCar.providerName)} <span class="text-sm font-medium text-inkSoft">(${selCar.portal.toUpperCase()})</span>
            </div>
            ${selCar.variantName ? `<div class="text-sm text-inkSoft leading-snug break-words">${C.escHtml(selCar.variantName)}</div>` : ''}
          </div>
          <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div class="sm:text-right tabular-nums">
              <div class="text-lg font-semibold text-ink">${selCar.costSgd > 0 ? C.formatSgd(selCar.costSgd) : '-'}</div>
              <div class="text-sm text-inkMuted">${C.escHtml(selCar.costSourceLabel)}${selCar.costJpy > 0 ? ' · ' + C.formatJpy(selCar.costJpy) : ''}</div>
            </div>
            <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold whitespace-nowrap cursor-pointer ${ui.carEditOpen ? 'bg-sand border-ink' : ''}" data-action="toggle-car-edit">${ui.carEditOpen ? 'Close' : 'Edit Booking'}</button>
          </div>
        </div>
        ${ui.carEditOpen ? `
          <div class="border-t border-stoneLine bg-sand p-4 sm:px-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[13px] font-semibold uppercase tracking-wider text-inkSoft">Booked Rental Car (Auto-Saves)</span>
              <div class="flex flex-wrap items-center gap-2">
                ${safeCarPdfUrl ? `<a href="${C.escHtml(safeCarPdfUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold text-pine">Open PDF ↗</a>` : ''}
                <label class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <span>Upload PDF</span>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.eml,.txt" data-action="upload-car-pdf" class="hidden" />
                </label>
              </div>
            </div>
            ${carPdfStatus ? `<div class="text-sm font-medium text-pine bg-pine-light border border-pine-border rounded-md px-3 py-2">${C.escHtml(carPdfStatus)}</div>` : ''}
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label class="block space-y-1">
                <span class="text-sm text-inkSoft">Status</span>
                <select class="field-input w-full" data-action="edit-car-status">
                  <option value="Waiting" ${statusSelectVal === 'Waiting' ? 'selected' : ''}>Waiting</option>
                  <option value="Booked" ${statusSelectVal === 'Booked' ? 'selected' : ''}>Booked (Free Cancel)</option>
                  <option value="Confirmed" ${statusSelectVal === 'Confirmed' ? 'selected' : ''}>Paid (Prepaid)</option>
                </select>
              </label>
              <label class="block space-y-1">
                <span class="text-sm text-inkSoft">Booking Ref</span>
                <input type="text" class="field-input w-full tabular-nums" value="${C.escHtml(selCar.ref)}" placeholder="e.g. CAR123456" data-action="edit-car-ref" />
              </label>
              <label class="block space-y-1">
                <span class="text-sm text-inkSoft">Locked JPY</span>
                <input type="number" min="0" step="1" class="field-input w-full tabular-nums" value="${selCar.lockedJpy > 0 ? selCar.lockedJpy : ''}" placeholder="${selCar.variant ? Math.round(C.toNum(selCar.variant.totalJpy, 0)) : ''}" data-action="edit-car-jpy" />
              </label>
              <label class="block space-y-1">
                <span class="text-sm text-inkSoft">Posted S$</span>
                <input type="number" min="0" step="0.01" class="field-input w-full tabular-nums" value="${selCar.actualSgd ? selCar.actualSgd.toFixed(2) : ''}" placeholder="${selCar.costSgd > 0 ? selCar.costSgd.toFixed(2) : ''}" data-action="edit-car-sgd" />
              </label>
            </div>
            <div class="text-sm text-inkMuted">Live CDW drop alerts run while Booked (Free Cancel).</div>
          </div>
        ` : ''}
      </div>
    `;

    const cardsHtml = rows.map((r) => {
      const selected = r.id === selCar.providerId;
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

      const renderVarList = (providerId, portal, vars, emptyMsg) => {
        if (!vars.length) return `<div class="text-sm text-inkMuted">${C.escHtml(emptyMsg)}</div>`;
        return vars.map((v) => {
          const isActive = selected && selCar.variantKey === v.key && selCar.portal === portal;
          return `
            <button type="button" data-action="select-car-variant" data-provider="${C.escHtml(providerId)}" data-key="${C.escHtml(v.key || '')}" data-portal="${portal}" class="w-full text-left border rounded-md p-3 flex items-start justify-between gap-3 cursor-pointer transition-colors ${isActive ? 'bg-pine-light border-pine' : 'bg-white border-stoneLine hover:bg-sand'}">
              <div class="flex-1 min-w-0 space-y-0.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-sm font-medium text-ink leading-snug break-words" title="${C.escHtml(v.name || '')}">${C.escHtml(v.name || v.carClass || 'MPV Variant')}</span>
                  ${isActive ? '<span class="px-2 py-0.5 rounded-sm text-sm font-semibold bg-pine text-white shrink-0">Selected</span>' : ''}
                </div>
                <div class="text-sm text-inkMuted tabular-nums">Base ${C.formatJpy(v.baseJpy)} · 1-way ${C.formatJpy(v.oneWayFeeJpy)} · ${C.escHtml(formatCdwLabel(v, C))} · ETC ${C.formatJpy(v.etcCardJpy)}</div>
              </div>
              <div class="text-right shrink-0 tabular-nums">
                <div class="text-base font-semibold text-ink">${C.formatJpy(v.totalJpy)}</div>
                <div class="text-sm text-inkSoft">${C.formatSgd(v.totalJpy / fx)}</div>
              </div>
            </button>
          `;
        }).join('');
      };

      return `
        <div class="card-surface overflow-hidden ${selected ? 'border-pine' : ''}">
          <div class="p-4 sm:px-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:items-center">
            <div class="md:col-span-4 flex items-start gap-3 min-w-0">
              <input type="radio" name="car-provider-pick" value="${C.escHtml(r.id)}" ${selected ? 'checked' : ''} ${r.bestJp == null && r.bestEn == null ? 'disabled' : ''} data-action="select-car-provider" class="w-4 h-4 mt-1 accent-[#2E5A47] shrink-0 cursor-pointer" />
              <div class="flex-1 min-w-0">
                <div class="text-base font-semibold text-ink leading-snug break-words">${C.escHtml(r.name)}</div>
                <div class="mt-0.5 flex flex-wrap items-center gap-2 text-sm">
                  <span class="px-2 py-0.5 rounded-sm font-medium ${badgeCls}">${C.escHtml(r.statusText)}</span>
                  <span class="text-inkMuted">${C.escHtml(r.openSgt)}</span>
                </div>
                ${selected && selCar.variantName ? `<div class="mt-1 text-sm font-medium text-pine leading-snug break-words" title="${C.escHtml(selCar.variantName)}">${selCar.portal.toUpperCase()}: ${C.escHtml(selCar.variantName)}</div>` : ''}
              </div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-[13px] text-inkMuted">Best JP</div>
              <div class="text-lg font-semibold text-ink">${r.bestJp ? C.formatJpy(r.bestJp) : '-'}</div>
              <div class="text-sm text-inkSoft">${r.bestJp ? C.formatSgd(r.bestJp / fx) : '-'}</div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-[13px] text-inkMuted">Best EN</div>
              <div class="text-lg font-medium text-inkSoft">${r.bestEn ? C.formatJpy(r.bestEn) : '-'}</div>
              <div class="text-sm text-inkMuted">${r.bestEn ? C.formatSgd(r.bestEn / fx) : '-'}</div>
            </div>

            <div class="md:col-span-2 tabular-nums">
              <div class="text-[13px] text-inkMuted">EN Tax</div>
              <div class="text-base font-semibold ${enTax > 0 ? 'text-maple' : 'text-inkMuted'}">${enTax == null ? '-' : (enTax > 0 ? '+' + C.formatJpy(enTax) : 'None')}</div>
            </div>

            <div class="md:col-span-2 flex md:justify-end">
              <button type="button" class="btn-ghost px-3 py-1.5 rounded-md text-sm font-semibold whitespace-nowrap cursor-pointer" data-action="toggle-car-expand" data-id="${C.escHtml(r.id)}">${expanded ? 'Hide Details' : 'Variants & Chart'}</button>
            </div>
          </div>

          ${expanded ? `
            <div class="border-t border-stoneLine bg-paper p-4 sm:px-5 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-2">
                  <div class="flex items-center justify-between text-[13px] font-semibold uppercase tracking-wider text-pine">
                    <span>JP Variants (${r.jpVars.length})</span>
                    ${C.isSafeHttpUrl(r.jpUrl) ? `<a href="${C.escHtml(r.jpUrl)}" target="_blank" rel="noopener noreferrer" class="hover:underline">JP Site ↗</a>` : ''}
                  </div>
                  ${renderVarList(r.id, 'jp', r.jpVars, 'No CDW JP variants on latest scrape.')}
                </div>
                <div class="space-y-2">
                  <div class="flex items-center justify-between text-[13px] font-semibold uppercase tracking-wider text-inkSoft">
                    <span>EN Variants (${r.enVars.length})</span>
                    ${C.isSafeHttpUrl(r.enUrl) ? `<a href="${C.escHtml(r.enUrl)}" target="_blank" rel="noopener noreferrer" class="hover:underline">EN Site ↗</a>` : ''}
                  </div>
                  ${renderVarList(r.id, 'en', r.enVars, 'No CDW EN variants on latest scrape.')}
                </div>
              </div>
              ${hist && hist.points && hist.points.length >= 2 ? `
                <div class="bg-white border border-stoneLine rounded-md p-4 space-y-2">
                  <div class="text-sm font-semibold text-ink">Best JP Price Trend</div>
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
          <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Cheapest JP Quote</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${cheapest ? C.formatJpy(cheapest.bestJp) : '-'}</div>
          <div class="mt-1.5 text-sm text-inkSoft">${cheapest ? `${C.escHtml(cheapest.name)} · ${C.formatSgd(cheapest.bestJp / fx)}` : 'Waiting for car probe'}</div>
        </div>
        <div class="card-surface p-5 bg-pine-light border-pine-border">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-pine">Toyota EN Tax Saved</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl text-pine tabular-nums whitespace-nowrap">${toyotaGap > 0 ? C.formatJpy(toyotaGap) : '-'}</div>
          <div class="mt-1.5 text-sm text-pine-dark">${toyotaGap > 0 ? `Book JP (${C.formatSgd(toyotaGap / fx)} saved)` : 'No EN vs JP gap'}</div>
        </div>
        <div class="card-surface p-5">
          <div class="text-[13px] font-semibold uppercase tracking-wider text-inkMuted">Key Window</div>
          <div class="mt-1 font-serif text-3xl sm:text-2xl lg:text-4xl text-ink tabular-nums whitespace-nowrap">${toyota && toyota.openSgt ? C.escHtml(toyota.openSgt.split(' ')[0]) : 'Apr 2027'}</div>
          <div class="mt-1.5 text-sm text-inkSoft">ORIX open · ${C.escHtml(probedAt)}</div>
        </div>
      </div>

      ${bookedCardHtml}

      <div class="space-y-3">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-serif text-2xl font-medium text-ink">7-Day MPV (CTS to Hakodate)</h2>
          <span class="text-sm text-inkSoft">Oct 16-22, 2027 · CDW req. · 3-Way Split (ZY/CY/QY)${excludedCount > 0 ? ` · ${excludedCount} non-CDW excluded` : ''}</span>
        </div>
        ${cardsHtml}
      </div>
    `;

    pendingCharts.forEach((cfg) => {
      K.mountLineChart(cfg.canvasId, cfg.points, cfg.fx, null, cfg.labelText);
    });
  }

  root.TabCar = {
    PROVIDER_DEFS,
    hasCdw,
    formatCdwLabel,
    isCarBookedStatus,
    isCarPaidStatus,
    parseCarPick,
    getSelectedProviderId,
    resolveSelectedCar,
    render,
  };
})(typeof window !== 'undefined' ? window : globalThis);
