/**
 * Hokkaido + Tokyo 2027 - Verified 2026 SG 4-Card Math & Price History Chart Helper
 * Exposes window.DashboardCards (and module.exports for Node.js testing).
 */
(function (root) {
  'use strict';

  const CARDS = {
    uob_vs: {
      id: 'uob_vs',
      name: 'UOB Visa Sig',
      fullName: 'UOB Visa Signature',
      cycleLabel: 'Stmt Period',
      mpd: 4.0,
      baseMpd: 0.4,
      bonusMpd: 3.6,
      fcyPct: 3.25,
      minSpendSgd: 1000,
      capSgd: 1200,
      ppvMode: false,
      formulaNote: '1X per-tx S$5 + 9X summed first then S$5',
    },
    uob_ladys: {
      id: 'uob_ladys',
      name: "UOB Lady's",
      fullName: "UOB Lady's (Travel)",
      cycleLabel: 'Calendar Mo',
      mpd: 4.0,
      baseMpd: 0.4,
      bonusMpd: 3.6,
      fcyPct: 3.25,
      minSpendSgd: 0,
      capSgd: 1000,
      ppvMode: false,
      formulaNote: '1X per-tx S$5 + 9X summed first then S$5',
    },
    uob_ppv: {
      id: 'uob_ppv',
      name: 'UOB PPV',
      fullName: 'UOB Preferred Visa (PPV)',
      cycleLabel: 'Calendar Mo',
      mpd: 4.0,
      baseMpd: 0.4,
      bonusMpd: 3.6,
      fcyPct: 3.25,
      minSpendSgd: 0,
      capSgd: 600,
      ppvMode: true,
      formulaNote: 'Per-tx S$5 block: 1X + 9X both rounded per tx',
    },
    trust_freedom: {
      id: 'trust_freedom',
      name: 'Trust Freedom',
      fullName: 'Trust Freedom (Miles Mode)',
      cycleLabel: 'Uncapped',
      mpd: 1.3,
      baseMpd: 1.3,
      bonusMpd: 0.0,
      fcyPct: 0.0,
      minSpendSgd: 0,
      capSgd: 0,
      ppvMode: false,
      formulaNote: 'Per-tx S$5 block x 6.5 mi (1.3 mpd)',
    },
  };

  const CARD_ORDER = ['uob_vs', 'uob_ladys', 'uob_ppv', 'trust_freedom'];

  const MONTHS = [
    { id: '2026-12', label: 'Dec 2026' },
    { id: '2027-01', label: 'Jan 2027' },
    { id: '2027-02', label: 'Feb 2027' },
    { id: '2027-03', label: 'Mar 2027' },
    { id: '2027-04', label: 'Apr 2027' },
    { id: '2027-05', label: 'May 2027' },
    { id: '2027-06', label: 'Jun 2027' },
    { id: '2027-07', label: 'Jul 2027' },
    { id: '2027-08', label: 'Aug 2027' },
    { id: '2027-09', label: 'Sep 2027' },
    { id: '2027-10', label: 'Oct 2027 (Check-in)' },
  ];

  const DEFAULT_STOP_ASSIGNMENTS = {
    S1_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S1_BROTHERS: { month: '2027-10', card: 'uob_ladys' },
    S2_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S2_BROTHERS: { month: '2027-10', card: 'uob_ladys' },
    S3_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S3_BROTHERS: { month: '2027-10', card: 'trust_freedom' },
    S4_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S4_BROTHERS: { month: '2027-10', card: 'trust_freedom' },
    S5_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S5_BROTHERS: { month: '2027-10', card: 'uob_vs' },
    S6_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S6_BROTHERS: { month: '2027-10', card: 'uob_vs' },
    S7_PARENTS: { month: '2027-10', card: 'trust_freedom' },
    S7_BROTHERS: { month: '2027-10', card: 'trust_freedom' },
  };

  const DEFAULT_STOP_META = {
    1: { dates: 'Oct 15-16 (1N)', meal: 'Room Only', windowNote: 'Open & Locked', rateKey: '1A' },
    2: { dates: 'Oct 16-18 (2N)', meal: 'Breakfast Incl.', windowNote: 'Open & Locked', rateKey: '2A_BF' },
    3: { dates: 'Oct 18-20 (2N)', meal: 'Half Board', windowNote: 'Opens May 1, 2027 JST', rateKey: '3B_STD' },
    4: { dates: 'Oct 20-22 (2N)', meal: 'Half Board', windowNote: 'Opens Feb 1, 2027 JST', rateKey: '4A' },
    5: { dates: 'Oct 22-25 (3N)', meal: 'Room Only', windowNote: 'Open & Locked', rateKey: '5A' },
    6: { dates: 'Oct 25-28 (3N)', meal: 'Room Only', windowNote: 'Open & Locked', rateKey: '6A' },
    7: { dates: 'Oct 28-31 (3N)', meal: 'Room Only', windowNote: 'Open & Locked', rateKey: '7A_twin_ro' },
  };

  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const toNum = (v, fb) => {
    if (v === '' || v === null || v === undefined) return fb !== undefined ? fb : 0;
    const cleaned = String(v).replace(/[^0-9.-]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : (fb !== undefined ? fb : 0);
  };

  function isLockedStatus(status) {
    return ['BookedFreeCancel', 'BookedNonRefund', 'Rechecked', 'PaidLocked'].includes(String(status || ''));
  }

  function isPaidStatus(status) {
    return ['BookedNonRefund', 'PaidLocked'].includes(String(status || ''));
  }

  function parsePlan(settings) {
    let raw = null;
    try {
      raw = settings && settings.prepayPlanJSON ? JSON.parse(settings.prepayPlanJSON) : null;
    } catch (_) {
      raw = null;
    }
    const base = {
      version: 2,
      preUsed: {
        '2026-12:uob_ladys': { amountSgd: 1000, note: 'Flights (Dec maxed)' },
      },
      assignments: Object.assign({}, DEFAULT_STOP_ASSIGNMENTS),
    };
    if (!raw || typeof raw !== 'object') return base;
    if (raw.preUsed && typeof raw.preUsed === 'object') {
      base.preUsed = Object.assign({}, raw.preUsed);
    }
    if (raw.assignments && typeof raw.assignments === 'object') {
      Object.keys(raw.assignments).forEach((bk) => {
        const a = raw.assignments[bk];
        if (a && a.month && CARDS[a.card]) {
          base.assignments[bk] = { month: String(a.month), card: String(a.card) };
        }
      });
    }
    return Object.assign({}, raw, base);
  }

  function getRoomOverrides(settings) {
    try {
      const o = settings && settings.hotelRoomOverridesJSON ? JSON.parse(settings.hotelRoomOverridesJSON) : {};
      return (o && typeof o === 'object') ? o : {};
    } catch (_) {
      return {};
    }
  }

  function computeRebookSafety(info) {
    if (!info || !info.locked || info.paid) return null;
    const { liveMode, liveDiffJpy, dropJpy, cardId, month } = info;
    if (liveMode === 'sold_out') {
      return { code: 'sold_out', label: 'Do Not Cancel', tone: 'maple', hint: 'Booked room sold out live' };
    }
    if (dropJpy > 0) {
      return { code: 'drop', label: 'Safe · Drop -¥' + Math.round(dropJpy).toLocaleString('en-US'), tone: 'pine-solid', hint: 'Lower live rate; safe to rebook or prepay' };
    }
    if (cardId === 'trust_freedom' || month === '2027-10') {
      return {
        code: 'pay_at_hotel',
        label: 'Pay at Hotel',
        tone: 'sand',
        hint: cardId === 'trust_freedom'
          ? '0% FX uncapped; no need to prepay early'
          : (cardId === 'uob_ppv'
              ? 'Tap at check-in for 4 mpd'
              : 'Pay at check-in in Oct 2027 for 4 mpd; no need to prepay early'),
      };
    }
    if (liveMode === 'live' && liveDiffJpy === 0) {
      return { code: 'safe_prepay', label: 'Safe to Prepay', tone: 'pine', hint: 'Same live rate; book prepaid first then cancel old' };
    }
    if (liveMode === 'live' && liveDiffJpy > 0) {
      return { code: 'higher', label: 'Hold (+¥' + Math.round(liveDiffJpy).toLocaleString('en-US') + ')', tone: 'amber', hint: 'Live rate is higher than your locked booking' };
    }
    return { code: 'check_site', label: 'Check Site', tone: 'amber', hint: 'Verify live price and stock before cancelling' };
  }

  function getRoomMetrics(rm, bwJson, settings, plan, fx) {
    const sid = Number(rm.StopID || String(rm.BookingKey || '').slice(1, 2));
    const is3p = String(rm.RoomGroup || '').toLowerCase().includes('parent') || String(rm.BookingKey || '').includes('PARENTS');
    const paxKey = is3p ? '3p' : '2p';
    const meta = DEFAULT_STOP_META[sid] || { dates: '', meal: '', windowNote: '', rateKey: '' };
    const rateKey = rm.RateKey || meta.rateKey;
    const rateEntry = bwJson && bwJson.rates && bwJson.rates[rateKey];
    const roomProbe = rateEntry && rateEntry.rooms && rateEntry.rooms[paxKey];
    const options = (roomProbe && Array.isArray(roomProbe.options)) ? roomProbe.options : [];

    const overrides = getRoomOverrides(settings);
    const ov = overrides[rm.BookingKey];
    const selectedOptionName = (ov && ov.mode === 'option' && ov.optionName) ? String(ov.optionName) : '';
    const matchedOpt = selectedOptionName
      ? options.find((o) => String(o.name || '').trim().toLowerCase() === selectedOptionName.trim().toLowerCase())
      : null;

    const actualJpy = toNum(rm.ActualJPY, 0);
    const defaultProbeJpy = roomProbe ? toNum(roomProbe.defaultJpy, 0) : 0;
    const benchmarkJpy = roomProbe ? toNum(roomProbe.benchmarkJpy, 0) : 0;
    const plannedJpy = toNum(rm.PlannedJPY, 0);
    const effectiveJpy = actualJpy > 0
      ? actualJpy
      : (matchedOpt
          ? toNum(matchedOpt.total_jpy, 0)
          : (defaultProbeJpy > 0 ? defaultProbeJpy : (benchmarkJpy > 0 ? benchmarkJpy : plannedJpy)));

    // Strict live-only check for Price Drop Watch + sold_out protection
    const roomStatus = String((roomProbe && roomProbe.status) || '').toLowerCase();
    const isLiveRoom = roomStatus === 'live';
    const isSoldOutRoom = roomStatus === 'sold_out';
    let liveJpy = 0;
    let liveMode = 'none';
    let planTag = '';
    let regularJpy = 0;

    if (isSoldOutRoom) {
      if (selectedOptionName && matchedOpt && toNum(matchedOpt.total_jpy, 0) > 0) {
        liveJpy = toNum(matchedOpt.total_jpy, 0);
        liveMode = 'live';
        planTag = String(matchedOpt.plan_note || '');
        regularJpy = toNum(matchedOpt.regular_jpy, 0);
      } else {
        liveJpy = 0;
        liveMode = 'sold_out';
        planTag = '';
        regularJpy = 0;
      }
    } else if (isLiveRoom) {
      if (selectedOptionName) {
        if (matchedOpt && toNum(matchedOpt.total_jpy, 0) > 0) {
          liveJpy = toNum(matchedOpt.total_jpy, 0);
          liveMode = 'live';
          planTag = String(matchedOpt.plan_note || (roomProbe && roomProbe.planTag) || '');
          regularJpy = toNum(matchedOpt.regular_jpy, 0);
        } else if (options.length > 0) {
          // Pinned room disappeared from live open list: never fall back to another room's price
          liveJpy = 0;
          liveMode = 'sold_out';
          planTag = '';
          regularJpy = 0;
        } else if (defaultProbeJpy > 0) {
          liveJpy = defaultProbeJpy;
          liveMode = 'live';
          planTag = String((roomProbe && roomProbe.planTag) || '');
          regularJpy = toNum(roomProbe && roomProbe.regularJpy, 0);
        }
      } else if (defaultProbeJpy > 0) {
        liveJpy = defaultProbeJpy;
        liveMode = 'live';
        planTag = String((roomProbe && roomProbe.planTag) || '');
        regularJpy = toNum(roomProbe && roomProbe.regularJpy, 0);
      } else {
        liveJpy = 0;
        liveMode = 'sold_out';
      }
    } else {
      if (matchedOpt && toNum(matchedOpt.total_jpy, 0) > 0) {
        liveJpy = toNum(matchedOpt.total_jpy, 0);
        liveMode = (rateEntry && rateEntry.status === 'partial') ? 'partial' : 'proxy';
      } else if (defaultProbeJpy > 0) {
        liveJpy = defaultProbeJpy;
        liveMode = (rateEntry && rateEntry.status === 'partial') ? 'partial' : 'proxy';
      } else {
        liveJpy = 0;
        liveMode = (rateEntry && rateEntry.status === 'partial') ? 'partial' : 'none';
      }
    }

    const locked = isLockedStatus(rm.Status);
    const paid = isPaidStatus(rm.Status);
    const dropJpy = (locked && !paid && liveMode === 'live' && liveJpy > 0 && actualJpy > 0 && liveJpy < actualJpy)
      ? Math.round(actualJpy - liveJpy)
      : 0;
    const liveDiffJpy = (locked && !paid && liveMode === 'live' && liveJpy > 0 && actualJpy > 0)
      ? Math.round(liveJpy - actualJpy)
      : null;

    const assign = (plan && plan.assignments && plan.assignments[rm.BookingKey])
      || DEFAULT_STOP_ASSIGNMENTS[rm.BookingKey]
      || { month: '2027-10', card: 'trust_freedom' };
    const card = CARDS[assign.card] || CARDS.trust_freedom;
    const rebookSafety = computeRebookSafety({
      locked,
      paid,
      liveMode,
      liveDiffJpy,
      dropJpy,
      cardId: card.id,
      month: assign.month,
    });

    const safeFx = fx > 0 ? fx : 124.25;
    const baseSgd = r2(effectiveJpy / safeFx);
    const manualSgd = toNum(rm.ActualSGD, 0);
    const isManualSgd = manualSgd > 0;
    const postedSgd = isManualSgd ? r2(manualSgd) : r2(baseSgd * (1 + card.fcyPct / 100));
    const fxFeeSgd = isManualSgd ? r2(Math.max(0, manualSgd - baseSgd)) : r2(baseSgd * (card.fcyPct / 100));

    return {
      rm,
      bookingKey: rm.BookingKey,
      stopId: sid,
      is3p,
      paxKey,
      groupLabel: is3p ? 'Parents + QY (3p)' : 'ZY + CY (2p)',
      rateKey,
      options,
      selectedOptionName,
      roomTypeLabel: selectedOptionName || rm.RoomType || (roomProbe && roomProbe.defaultLabel) || 'Standard Room',
      locked,
      paid,
      effectiveJpy: Math.round(effectiveJpy),
      actualJpy: Math.round(actualJpy),
      liveJpy: Math.round(liveJpy),
      liveMode,
      liveDiffJpy,
      planTag,
      regularJpy: Math.round(regularJpy),
      dropJpy,
      rebookSafety,
      month: assign.month,
      cardId: card.id,
      card,
      baseSgd,
      postedSgd,
      fxFeeSgd,
      isManualSgd,
      manualSgd: isManualSgd ? r2(manualSgd) : null,
      status: rm.Status || 'Waiting',
      ref: rm.BookingRef || '',
      cutoff: rm.FreeCancelCutoff || '',
      attachmentUrl: rm.AttachmentURL || '',
      notes: rm.Notes || '',
    };
  }

  function computeBuckets(metricsList, plan) {
    const map = {};
    const ensure = (month, cardId) => {
      const id = month + ':' + cardId;
      if (!map[id]) {
        const pre = (plan && plan.preUsed && plan.preUsed[id]) || { amountSgd: 0, note: '' };
        map[id] = {
          id,
          month,
          cardId,
          items: [],
          preUsedSgd: Math.max(0, toNum(pre.amountSgd, 0)),
          preNote: pre.note || '',
        };
      }
      return map[id];
    };

    if (plan && plan.preUsed) {
      Object.keys(plan.preUsed).forEach((id) => {
        const parts = id.split(':');
        if (parts.length === 2 && CARDS[parts[1]] && toNum(plan.preUsed[id].amountSgd, 0) > 0) {
          ensure(parts[0], parts[1]);
        }
      });
    }

    metricsList.forEach((m) => {
      ensure(m.month, m.cardId).items.push(m);
    });

    const list = Object.values(map).map((b) => {
      const card = CARDS[b.cardId];
      const roomSgd = r2(b.items.reduce((s, m) => s + m.postedSgd, 0));
      const fxFeeSgd = r2(b.items.reduce((s, m) => s + m.fxFeeSgd, 0));
      const totalSgd = r2(roomSgd + b.preUsedSgd);

      let miles = 0;
      let status = 'ok';
      let statusLabel = 'Fits Cap';
      let warnText = '';

      if (b.cardId === 'trust_freedom') {
        const rawMiles = b.items.reduce((s, m) => s + Math.floor(m.postedSgd / 5) * 6.5, 0);
        miles = Math.floor(rawMiles * 10) / 10;
        status = 'ok';
        statusLabel = '0% FX | Uncapped';
      } else if (b.cardId === 'uob_ppv') {
        if (b.month !== '2027-10') {
          miles = b.items.reduce((s, m) => s + Math.floor(m.postedSgd / 5) * 2, 0);
          status = 'warn';
          statusLabel = 'Online = 0.4 mpd';
          warnText = 'PPV online whitelist excludes hotels. Move to Oct (tap) or another card.';
        } else {
          let remCap = Math.max(0, card.capSgd - b.preUsedSgd);
          let baseMiles = 0;
          let bonusMiles = 0;
          b.items.forEach((m) => {
            const tx = m.postedSgd;
            baseMiles += Math.floor(tx / 5) * 2;
            const capBlocks = Math.floor(Math.min(tx, remCap) / 5);
            bonusMiles += Math.max(0, capBlocks) * 18;
            remCap = Math.max(0, remCap - tx);
          });
          miles = baseMiles + bonusMiles;
          if (totalSgd > card.capSgd) {
            status = 'over';
            statusLabel = 'Over +S$' + (totalSgd - card.capSgd).toFixed(2);
          } else {
            status = 'ok';
            statusLabel = 'Fits S$600 Tap Cap';
          }
        }
      } else {
        // UOB Visa Sig & UOB Lady's: 1X per-tx S$5 + 9X summed first (incl. cents) then floored to S$5
        const baseMiles = b.items.reduce((s, m) => s + Math.floor(m.postedSgd / 5) * 2, 0);
        const meetsMin = totalSgd >= card.minSpendSgd;
        if (!meetsMin && b.items.length > 0) {
          miles = baseMiles;
          status = 'warn';
          statusLabel = 'Need S$' + (card.minSpendSgd - totalSgd).toFixed(2) + ' min';
          warnText = 'Below S$1,000 min spend (earns 0.4 mpd only).';
        } else {
          const remCapForHotels = Math.max(0, card.capSgd - b.preUsedSgd);
          const eligible = Math.min(roomSgd, remCapForHotels);
          const bonusMiles = Math.floor((eligible + 1e-9) / 5) * 18;
          miles = baseMiles + bonusMiles;
          if (totalSgd > card.capSgd) {
            status = 'over';
            statusLabel = 'Over +S$' + (totalSgd - card.capSgd).toFixed(2);
          } else if (totalSgd === 0) {
            status = 'muted';
            statusLabel = 'Empty';
          } else {
            status = 'ok';
            statusLabel = 'Fits S$' + card.capSgd.toLocaleString('en-US') + ' Cap';
          }
        }
      }

      return Object.assign({}, b, {
        card,
        roomSgd,
        fxFeeSgd,
        totalSgd,
        miles,
        status,
        statusLabel,
        warnText,
        formulaNote: card.formulaNote,
      });
    });

    list.sort((a, b) => a.month.localeCompare(b.month) || CARD_ORDER.indexOf(a.cardId) - CARD_ORDER.indexOf(b.cardId));
    return list;
  }

  function getMonthLabel(monthId) {
    const m = MONTHS.find((x) => x.id === monthId);
    return m ? m.label : monthId;
  }

  // Inline Chart.js 4 registry so re-renders cleanly destroy previous canvas instances
  const chartInstances = {};

  function mountLineChart(canvasId, points, fx, lockedValue, labelText) {
    if (typeof document === 'undefined') return;
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    if (chartInstances[canvasId]) {
      try { chartInstances[canvasId].destroy(); } catch (_) {}
      delete chartInstances[canvasId];
    }
    const cleanPts = (Array.isArray(points) ? points : []).filter((p) => p && Number(p.v) > 0);
    if (cleanPts.length < 2) return;

    const labels = cleanPts.map((p) => String(p.d || '').slice(5) || String(p.d || ''));
    const data = cleanPts.map((p) => Math.round(Number(p.v)));
    const safeFx = fx > 0 ? fx : 124.25;

    const datasets = [
      {
        label: labelText || 'Probed JPY',
        data,
        borderColor: '#2E5A47',
        backgroundColor: 'rgba(46, 90, 71, 0.08)',
        borderWidth: 2,
        fill: true,
        tension: 0.2,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: '#2E5A47',
      },
    ];

    if (lockedValue && lockedValue > 0) {
      datasets.push({
        label: 'Locked ¥' + Math.round(lockedValue).toLocaleString('en-US'),
        data: labels.map(() => Math.round(lockedValue)),
        borderColor: '#9E4A35',
        borderWidth: 1.5,
        borderDash: [5, 4],
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
      });
    }

    const allVals = data.slice();
    if (lockedValue && lockedValue > 0) allVals.push(Math.round(lockedValue));
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const pad = maxV === minV ? Math.max(1000, Math.round(maxV * 0.06)) : Math.round((maxV - minV) * 0.2);

    chartInstances[canvasId] = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: datasets.length > 1,
            labels: { color: '#575B57', font: { size: 13 }, boxWidth: 12 },
          },
          tooltip: {
            backgroundColor: '#1E211F',
            titleColor: '#FAF8F4',
            bodyColor: '#FAF8F4',
            padding: 10,
            cornerRadius: 4,
            callbacks: {
              label(ctx) {
                const v = Number(ctx.parsed.y) || 0;
                const sgd = (v / safeFx).toFixed(2);
                const pt = cleanPts[ctx.dataIndex];
                const tag = (ctx.datasetIndex === 0 && pt && pt.s) ? ' [' + pt.s + ']' : '';
                return ctx.dataset.label + ': ¥' + Math.round(v).toLocaleString('en-US') + ' (S$' + sgd + ')' + tag;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#838781', font: { size: 13 }, maxTicksLimit: 8 },
          },
          y: {
            min: Math.max(0, minV - pad),
            max: maxV + pad,
            grid: { color: '#E4DFD5' },
            ticks: {
              color: '#838781',
              font: { size: 13 },
              callback: (val) => '¥' + Math.round(Number(val)).toLocaleString('en-US'),
            },
          },
        },
      },
    });
  }

  function destroyAllCharts() {
    Object.keys(chartInstances).forEach((k) => {
      try { chartInstances[k].destroy(); } catch (_) {}
      delete chartInstances[k];
    });
  }

  const API = {
    CARDS,
    CARD_ORDER,
    MONTHS,
    DEFAULT_STOP_ASSIGNMENTS,
    DEFAULT_STOP_META,
    isLockedStatus,
    isPaidStatus,
    parsePlan,
    getRoomOverrides,
    computeRebookSafety,
    getRoomMetrics,
    computeBuckets,
    getMonthLabel,
    mountLineChart,
    destroyAllCharts,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  } else {
    root.DashboardCards = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
