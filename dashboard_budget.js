/**
 * Hokkaido + Tokyo 2027 — Module 5 UI Renderer
 * Planned vs. Actual Budget, Dual Trackers (My Total Spend + Siblings Owe Me),
 * 7 Payment Modes + Monthly Card Cap Tracker, FX Lock-Ins, and Expense / Repayment Ledgers.
 */
(function (global) {
  'use strict';

  const SPLIT_RULE_LABELS = {
    Hotel_ParentsAndSister_3p: 'Hotel: Parents+Sister 3p (2/3 Parents→Me, 1/3 ÷ 3 Sibs)',
    Hotel_Brothers_2p: 'Hotel: Brothers 2p (÷ 3 Siblings)',
    Hotel_Brothers_TokyoTwin: 'Hotel: Stop 7 Tokyo Twin (Bros absorb Twin upgrade)',
    Equal_3_Siblings: 'Equal ÷ 3 Siblings (Me / Bro 2 / Sister)',
    Equal_5_Adults: 'Equal ÷ 5 Adults (Parents 2/5→Me, 1/5 each Sib)',
    Parents_Only: 'Parents Only (100% Covered by Me)',
    Me_Only: 'Personal Spend (100% Me)',
    Brothers_Only: 'Brothers Only (50/50 Me & Bro 2)',
    Bro2_Only: 'Brother 2 Only (100% Bro 2)',
    Sister_Only: 'Sister Only (100% Sister)',
    Custom: 'Custom SGD Split',
  };

  function buildSiblingCopyText(sibId, ledger, app) {
    const C = global.TripDashboardCore;
    const s = app.state.settings;
    const sib = ledger.siblings[sibId];
    const lines = [
      `Hokkaido + Tokyo 2027 — Settlement Summary for ${sib.name}`,
      `FX Baseline: S$1 = ¥${ledger.fx}`,
      `-----------------------------------------`,
      `Planned Hotel Share (16 nts, M2): ${C.formatSgd(sib.plannedHotelSGD)}${sibId === 'sister' ? ' (Tokyo Twin upgrade absorbed by Brothers)' : ''}`,
      `Planned Full Share (Hotels + Flight S$1,399.50 + Train): ${C.formatSgd(sib.plannedTotalSGD)}`,
      ``,
      `LOGGED ACTUALS TO DATE:`,
      `• Your Fair Share of Logged Expenses: ${C.formatSgd(sib.actualFairShareSGD)}`,
      `• Less Paid Directly by You: −${C.formatSgd(sib.paidDirectlySGD)}`,
      `• Less Repayments Received: −${C.formatSgd(sib.repaidToMeSGD)}`,
      `-----------------------------------------`,
      sib.netOwedToMeSGD >= 0
        ? `NET AMOUNT OWED TO ${s.meName.toUpperCase()}: ${C.formatSgd(sib.netOwedToMeSGD)}`
        : `NET OVERPAID (${s.meName} owes ${sib.name}): ${C.formatSgd(Math.abs(sib.netOwedToMeSGD))}`,
    ];
    return lines.join('\n');
  }

  function renderBudgetModule(container, app) {
    const C = global.TripDashboardCore;
    const ledger = C.evaluateDualLedger(app.state);
    const s = app.state.settings;
    const ms = ledger.mySpend;
    const b2 = ledger.siblings.bro2;
    const sis = ledger.siblings.sister;
    const hs = ledger.hotelSummary;
    const pb = ledger.projectedBill || {};
    const breakdown = ledger.projectedBreakdown || [];
    const showHotelDetails = Boolean(app.ui && app.ui.showHotelBreakdown);
    const delta = C.toNum(ms.projectedDeltaVsBaselineSGD, 0);
    const deltaBadge = Math.abs(delta) < 0.01
      ? `<span class="text-inkMuted">On baseline (${C.formatSgd(ms.plannedTrueTotalSGD)})</span>`
      : delta < 0
        ? `<span class="font-semibold text-pine">−${C.formatSgd(Math.abs(delta))} vs baseline</span>`
        : `<span class="font-semibold text-maple">+${C.formatSgd(delta)} vs baseline</span>`;
    const expList = (app.state.expenses || []).slice().reverse();
    const payFilter = app.ui.expensePayFilter || 'ALL';
    const filteredExp = payFilter === 'ALL' ? expList : expList.filter((e) => e.PaymentMode === payFilter);
    const modes = app.state.paymentModes || C.DEFAULT_PAYMENT_MODES;

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Quick Actions -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 4 · Canonical Mode 2 Split · Parents’ Flights Self-Paid · Car 100% by ${C.escHtml(s.meName)}</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Budget, Live Projected Bill &amp; Sibling Split</h2>
            <p class="text-sm text-inkSoft mt-1">Your live bill estimate shifts automatically as you book hotels (Tab 1), update flights/car/train (Tab 2), or log attractions, local trains &amp; dining below.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="open-add-expense" class="px-4 py-2 rounded-full text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
              + Log Expense (w/ Card/Cash)
            </button>
            <button type="button" data-action="open-add-settlement" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-plum hover:opacity-90 text-white cursor-pointer">
              + Log Sibling Repayment
            </button>
            <button type="button" data-action="open-add-fx" class="px-3.5 py-2 rounded-full text-xs font-medium bg-white border border-stoneLine hover:bg-sand text-ink cursor-pointer">
              + Log FX / Cash JPY
            </button>
          </div>
        </div>

        <!-- DUAL HERO PANELS: PANEL A (MY TOTAL SPEND) + PANEL B (SIBLINGS OWE ME) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <!-- PANEL A: MY TOTAL SPEND (LIVE PROJECTED BILL + ACTUAL LOGGED) -->
          <section class="lg:col-span-6 rounded-2xl bg-white border border-stoneLine p-5 space-y-4 shadow-xs">
            <div class="flex items-start justify-between gap-2 pb-3 border-b border-stoneLine">
              <div>
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Tracker A · Personal &amp; Parents Coverage</span>
                <h3 class="font-serif text-xl font-medium text-ink mt-0.5">${C.escHtml(s.meName)}’s Total Spend</h3>
              </div>
              <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-pine-light text-pine border border-pine-border tabular-nums">@ ¥${ledger.fx} / S$1</span>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="rounded-xl bg-paper border border-stoneLine p-3.5">
                <div class="text-[10.5px] uppercase tracking-wider text-inkMuted">Projected Total Bill</div>
                <div class="font-serif text-2xl font-semibold text-ink tabular-nums mt-1">${C.formatSgd(ms.projectedTrueTotalSGD)}</div>
                <div class="text-[10.5px] mt-0.5 tabular-nums">${deltaBadge}</div>
                <div class="text-[11px] text-inkSoft mt-1.5 space-y-0.5 tabular-nums">
                  <div>My Share (incl. Car): <strong class="text-ink">${C.formatSgd(ms.projectedMyOwnSGD)}</strong></div>
                  <div>Parents (${C.escHtml(s.parent1Name)}/${C.escHtml(s.parent2Name)}): <strong class="text-ink">${C.formatSgd(ms.projectedParentsCovSGD)}</strong></div>
                </div>
              </div>

              <div class="rounded-xl bg-pine-light/60 border border-pine-border p-3.5">
                <div class="text-[10.5px] uppercase tracking-wider text-pine">Actual Logged (Card/Cash)</div>
                <div class="font-serif text-2xl font-semibold text-pine tabular-nums mt-1">${C.formatSgd(ms.actualTrueTotalSGD)}</div>
                <div class="text-[10.5px] text-inkMuted mt-0.5 tabular-nums">Extras added to bill: <strong class="text-ink">${C.formatSgd(ms.projectedExtrasSGD)}</strong></div>
                <div class="text-[11px] text-inkSoft mt-1.5 space-y-0.5 tabular-nums">
                  <div>My Share: <strong class="text-ink">${C.formatSgd(ms.actualMyOwnSGD)}</strong></div>
                  <div>Parents Coverage: <strong class="text-ink">${C.formatSgd(ms.actualParentsCovSGD)}</strong></div>
                </div>
              </div>
            </div>

            <!-- Cash Flow Strip -->
            <div class="grid grid-cols-3 gap-2 text-xs bg-sand/60 rounded-xl p-3 border border-stoneLine tabular-nums">
              <div>
                <div class="text-[10px] uppercase text-inkMuted">Paid on My Cards/Cash</div>
                <div class="font-semibold text-ink mt-0.5">${C.formatSgd(ms.totalPaidByMeSGD)}</div>
              </div>
              <div>
                <div class="text-[10px] uppercase text-inkMuted">Repayments In</div>
                <div class="font-semibold text-pine mt-0.5">−${C.formatSgd(ms.repaymentsReceivedSGD)}</div>
              </div>
              <div>
                <div class="text-[10px] uppercase text-inkMuted">Net Out-of-Pocket</div>
                <div class="font-semibold text-maple mt-0.5">${C.formatSgd(ms.myNetOutOfPocketSGD)}</div>
              </div>
            </div>
          </section>

          <!-- PANEL B: WHAT SIBLINGS OWE ME -->
          <section class="lg:col-span-6 rounded-2xl bg-white border border-stoneLine p-5 space-y-4 shadow-xs">
            <div class="flex items-start justify-between gap-2 pb-3 border-b border-stoneLine">
              <div>
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-plum">Tracker B · Sibling Settlement Ledger</span>
                <h3 class="font-serif text-xl font-medium text-ink mt-0.5">What Siblings Owe ${C.escHtml(s.meName)}</h3>
              </div>
              <div class="text-right">
                <div class="text-[10px] uppercase text-inkMuted">Total Owed Now</div>
                <div class="font-serif text-xl font-semibold text-plum tabular-nums">${C.formatSgd(ledger.siblings.totalOwedToMeSGD)}</div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${[b2, sis].map((sib) => `
                <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-sm text-ink">${C.escHtml(sib.name)}</span>
                    <button type="button" data-action="copy-sibling-summary" data-sib="${sib.id}" class="text-[11px] font-semibold text-pine hover:underline cursor-pointer">Copy PayNow Msg</button>
                  </div>
                  <div class="font-serif text-2xl font-semibold ${sib.netOwedToMeSGD > 0 ? 'text-maple' : 'text-pine'} tabular-nums">
                    ${C.formatSgd(sib.netOwedToMeSGD)}
                  </div>
                  <div class="text-[11px] text-inkSoft space-y-0.5 tabular-nums">
                    <div>Projected Full Trip: <strong class="text-ink">${C.formatSgd(sib.projectedTotalSGD)}</strong> <span class="text-inkMuted">(Hotels ${C.formatSgd(sib.projectedHotelSGD)})</span></div>
                    <div>Logged Fair Share: <strong class="text-ink">${C.formatSgd(sib.actualFairShareSGD)}</strong></div>
                    <div>Paid Directly / Repaid: <strong class="text-pine">−${C.formatSgd(sib.paidDirectlySGD + sib.repaidToMeSGD)}</strong></div>
                  </div>
                </div>
              `).join('')}
            </div>

            <div class="text-[11px] text-inkMuted bg-plum-light/50 border border-plum-border/60 rounded-xl px-3 py-2">
              <strong>Active Rules:</strong> Parents buy their own plane tickets (excluded from ${C.escHtml(s.meName)}’s bill). Car is 100% ${C.escHtml(s.meName)}. Parents’ 2/3 room &amp; tax share + JR Hokuto tickets roll into ${C.escHtml(s.meName)}. Stop 7 Tokyo Twin premium is split 50/50 by <strong>${C.escHtml(s.meName)}</strong> &amp; <strong>${C.escHtml(s.bro2Name)}</strong> (${String(s.brothersAbsorbTokyoTwin) !== 'false' ? 'ON' : 'OFF'}).
            </div>
          </section>
        </div>

        <!-- LIVE PROJECTED BILL BREAKDOWN (FULL TRANSPARENCY TABLE) -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-3 shadow-xs">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="font-serif text-lg font-medium text-ink">Live Projected Bill Breakdown</h3>
              <p class="text-xs text-inkMuted">Every dollar behind <strong>${C.formatSgd(ms.projectedTrueTotalSGD)}</strong> — hotels &amp; transport swap from estimate to actual as you book in Modules 2 &amp; 3; attractions, local trains &amp; dining add live from the Expense Ledger below without double-counting.</p>
            </div>
            <button type="button" data-action="toggle-hotel-breakdown" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-sand hover:bg-stoneLine/70 text-ink cursor-pointer">
              ${showHotelDetails ? 'Hide 7-Stop Hotel Math ▲' : 'Show 7-Stop Hotel Math ▾'}
            </button>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                  <th class="py-2 pr-3">Cost Component</th>
                  <th class="py-2 pr-3">Status</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.meName)} Own</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.parent1Name)} + ${C.escHtml(s.parent2Name)}</th>
                  <th class="py-2 pr-3 text-right text-pine">${C.escHtml(s.meName)}’s Bill</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.bro2Name)}</th>
                  <th class="py-2 text-right">${C.escHtml(s.sisterName)}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/70">
                ${breakdown.map((row) => {
                  const statusCls = row.isBooked
                    ? 'bg-pine-light text-pine border border-pine-border'
                    : row.id === 'train'
                      ? 'bg-plum-light text-plum border border-plum-border'
                      : 'bg-sand text-inkSoft border border-stoneLine';
                  const rowDelta = Math.abs(row.deltaMyTotalSGD) >= 0.01
                    ? `<div class="text-[10px] ${row.deltaMyTotalSGD < 0 ? 'text-pine' : 'text-maple'}">${row.deltaMyTotalSGD < 0 ? '−' : '+'}${C.formatSgd(Math.abs(row.deltaMyTotalSGD))} vs plan</div>`
                    : '';
                  return `
                    <tr class="hover:bg-paper/60">
                      <td class="py-2.5 pr-3">
                        <div class="font-semibold text-ink flex items-center gap-2">
                          <span>${C.escHtml(row.label)}</span>
                          ${row.expandable ? `<button type="button" data-action="toggle-hotel-breakdown" class="text-[10.5px] font-semibold text-pine hover:underline cursor-pointer">${showHotelDetails ? 'Hide stops ▲' : '7 stops ▾'}</button>` : ''}
                        </div>
                        <div class="text-[10.5px] text-inkMuted">${C.escHtml(row.detail)} · <span class="text-inkSoft">${C.escHtml(row.splitRule)}</span></div>
                      </td>
                      <td class="py-2.5 pr-3 whitespace-nowrap">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusCls}">${C.escHtml(row.status)}</span>
                      </td>
                      <td class="py-2.5 pr-3 text-right whitespace-nowrap text-ink">${C.formatSgd(row.meOwnSGD)}</td>
                      <td class="py-2.5 pr-3 text-right whitespace-nowrap ${row.id === 'flights' ? 'text-inkMuted italic' : 'text-ink'}">${row.id === 'flights' ? 'Self-paid' : C.formatSgd(row.parentsCovSGD)}</td>
                      <td class="py-2.5 pr-3 text-right whitespace-nowrap">
                        <div class="font-semibold text-pine">${C.formatSgd(row.myTotalSGD)}</div>
                        ${rowDelta}
                      </td>
                      <td class="py-2.5 pr-3 text-right whitespace-nowrap text-inkSoft">${C.formatSgd(row.bro2SGD)}</td>
                      <td class="py-2.5 text-right whitespace-nowrap text-inkSoft">${C.formatSgd(row.sisterSGD)}</td>
                    </tr>
                    ${row.expandable && showHotelDetails ? `
                      <tr class="bg-paper/80">
                        <td colspan="7" class="p-3">
                          <div class="rounded-xl bg-white border border-stoneLine overflow-x-auto">
                            <table class="w-full text-left border-collapse text-[11px] tabular-nums">
                              <thead>
                                <tr class="border-b border-stoneLine bg-sand/50 text-[10px] uppercase tracking-wider text-inkMuted">
                                  <th class="py-1.5 px-2.5">Stop &amp; Hotel</th>
                                  <th class="py-1.5 px-2 text-right">Planned JPY</th>
                                  <th class="py-1.5 px-2 text-right">Actual / Proj JPY</th>
                                  <th class="py-1.5 px-2 text-right">${C.escHtml(s.meName)} Own</th>
                                  <th class="py-1.5 px-2 text-right">Parents</th>
                                  <th class="py-1.5 px-2 text-right text-pine">${C.escHtml(s.meName)} Bill</th>
                                  <th class="py-1.5 px-2 text-right">${C.escHtml(s.bro2Name)}</th>
                                  <th class="py-1.5 px-2.5 text-right">${C.escHtml(s.sisterName)}</th>
                                </tr>
                              </thead>
                              <tbody class="divide-y divide-stoneLine/60">
                                ${hs.stops.map((st) => {
                                  const stMy = C.round2(st.actualMeSGD + st.actualParentsSGD);
                                  const stPlanMy = C.round2(st.plannedMeSGD + st.plannedParentsSGD);
                                  const stDiff = C.round2(stMy - stPlanMy);
                                  const srcMeta = st.priceSource === 'booked'
                                    ? { label: 'Booked', cls: 'bg-pine text-white', sub: '' }
                                    : st.priceSource === 'partial_booked'
                                      ? { label: '1/2 Booked', cls: 'bg-pine-light text-pine border border-pine-border', sub: '' }
                                      : st.priceSource === 'manual'
                                        ? { label: 'Custom Est.', cls: 'bg-plum-light text-plum border border-plum-border', sub: st.livePriceLabel || 'Custom locked estimate' }
                                        : st.priceSource === 'live_official'
                                          ? { label: '● Live Official', cls: 'bg-pine-light text-pine border border-pine-border', sub: st.liveProbedAt ? `Probed ${st.liveProbedAt}` : '' }
                                          : { label: 'Est. (Closed)', cls: 'bg-sand text-inkSoft border border-stoneLine', sub: st.estimateSource ? `Source: ${st.estimateSource}` : '' };
                                  return `
                                    <tr>
                                      <td class="py-1.5 px-2.5">
                                        <div>
                                          <span class="font-semibold text-ink">Stop ${st.stopId}: ${C.escHtml(st.city)}</span>
                                          <span class="text-inkMuted"> · ${C.escHtml(st.hotelName)}</span>
                                          <span class="ml-1.5 inline-block px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${srcMeta.cls}" title="${C.escHtml(st.livePriceLabel || st.estimateSource || '')}">${srcMeta.label}</span>
                                        </div>
                                        ${srcMeta.sub ? `<div class="text-[10px] text-inkMuted mt-0.5">${C.escHtml(srcMeta.sub)}</div>` : ''}
                                      </td>
                                      <td class="py-1.5 px-2 text-right text-inkMuted">${C.formatJpy(st.plannedTotalJPY)}</td>
                                      <td class="py-1.5 px-2 text-right font-medium ${st.hasActual ? 'text-pine' : 'text-ink'}">${C.formatJpy(st.actualOrProjJPY)}</td>
                                      <td class="py-1.5 px-2 text-right">${C.formatSgd(st.actualMeSGD)}</td>
                                      <td class="py-1.5 px-2 text-right">${C.formatSgd(st.actualParentsSGD)}</td>
                                      <td class="py-1.5 px-2 text-right font-semibold text-pine">
                                        ${C.formatSgd(stMy)}${Math.abs(stDiff) >= 0.01 ? ` <span class="text-[9.5px] ${stDiff < 0 ? 'text-pine' : 'text-maple'}">(${stDiff < 0 ? '−' : '+'}${C.formatSgd(Math.abs(stDiff))})</span>` : ''}
                                      </td>
                                      <td class="py-1.5 px-2 text-right text-inkSoft">${C.formatSgd(st.actualBro2SGD)}</td>
                                      <td class="py-1.5 px-2.5 text-right text-inkSoft">${C.formatSgd(st.actualSisterSGD)}</td>
                                    </tr>
                                  `;
                                }).join('')}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    ` : ''}
                  `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="border-t-2 border-stoneLine bg-sand/40 font-semibold text-ink">
                  <td class="py-2.5 pr-3" colspan="2">Total Live Projected Bill (excl. Parents’ Self-Paid Flights)</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(pb.meOwnSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(pb.parentsCoverageSGD)}</td>
                  <td class="py-2.5 pr-3 text-right text-pine text-sm">${C.formatSgd(pb.myTrueTotalSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(pb.bro2SGD)}</td>
                  <td class="py-2.5 text-right">${C.formatSgd(pb.sisterSGD)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <!-- PAYMENT MODES & CARD MONTHLY CAP TRACKER + FX LOCK-INS -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section class="lg:col-span-8 rounded-2xl bg-white border border-stoneLine p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-serif text-lg font-medium text-ink">Spend by Mode of Payment &amp; Card Cap Monitor</h3>
                <p class="text-xs text-inkMuted">Every expense records its exact card or cash mode. Watch 4 MPD monthly caps below.</p>
              </div>
              <button type="button" data-action="open-settings" class="text-xs font-medium text-pine hover:underline cursor-pointer">Manage Cards</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              ${modes.map((m) => {
                const stat = ledger.paymentBreakdown.find((p) => p.mode === m.Label) || { count: 0, totalSGD: 0, totalJPY: 0 };
                const cap = C.toNum(m.MonthlyCapSGD, 0);
                const latestMonthCap = ledger.cardCapStatus.filter((c) => c.mode === m.Label).sort((a, b) => b.month.localeCompare(a.month))[0];
                const capPct = latestMonthCap && cap > 0 ? Math.min(100, latestMonthCap.pctOfCap) : 0;
                return `
                  <div class="rounded-xl bg-paper border ${latestMonthCap && latestMonthCap.overCap ? 'border-maple' : 'border-stoneLine'} p-3 space-y-1.5">
                    <div class="flex items-center justify-between gap-1">
                      <span class="font-semibold text-ink truncate">${C.escHtml(m.Label)}</span>
                      <span class="text-[10px] px-1.5 py-0.5 rounded bg-sand text-inkMuted">${m.MPD > 0 ? m.MPD + ' MPD' : m.Type}</span>
                    </div>
                    <div class="font-serif text-lg font-semibold text-ink tabular-nums">${C.formatSgd(stat.totalSGD)}</div>
                    <div class="text-[10.5px] text-inkMuted tabular-nums">${stat.count} txns · ${m.FXFeePct > 0 ? m.FXFeePct + '% FX fee' : '0% FX fee'}</div>
                    ${cap > 0 ? `
                      <div class="pt-1">
                        <div class="flex justify-between text-[10px] ${latestMonthCap && latestMonthCap.overCap ? 'text-maple font-semibold' : 'text-inkSoft'}">
                          <span>${latestMonthCap ? latestMonthCap.month : 'Monthly cap'}</span>
                          <span>${latestMonthCap ? C.formatSgd(latestMonthCap.spentSGD) : 'S$0'} / S$${cap}</span>
                        </div>
                        <div class="w-full h-1.5 rounded-full bg-stoneLine mt-0.5 overflow-hidden">
                          <div class="h-full ${latestMonthCap && latestMonthCap.overCap ? 'bg-maple' : 'bg-pine'}" style="width:${capPct}%"></div>
                        </div>
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </section>

          <section class="lg:col-span-4 rounded-2xl bg-white border border-stoneLine p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-serif text-lg font-medium text-ink">FX Lock-Ins &amp; Cash JPY</h3>
              <button type="button" data-action="open-add-fx" class="text-xs font-semibold text-pine hover:underline cursor-pointer">+ Add</button>
            </div>
            <div class="rounded-xl bg-sand/60 border border-stoneLine p-3.5 text-xs space-y-1 tabular-nums">
              <div class="flex justify-between"><span class="text-inkSoft">Total JPY Locked:</span><strong class="text-ink">${C.formatJpy(ledger.fxLockinsSummary.totalJPY)}</strong></div>
              <div class="flex justify-between"><span class="text-inkSoft">Total SGD Converted:</span><strong class="text-ink">${C.formatSgd(ledger.fxLockinsSummary.totalSGD)}</strong></div>
              <div class="flex justify-between"><span class="text-inkSoft">Weighted Locked FX:</span><strong class="text-pine">${ledger.fxLockinsSummary.weightedRate ? '¥' + ledger.fxLockinsSummary.weightedRate + '/S$' : 'None yet'}</strong></div>
              <div class="flex justify-between"><span class="text-inkSoft">Current Dashboard FX:</span><strong class="text-ink">¥${ledger.fx}/S$</strong></div>
            </div>
            <div class="space-y-1.5 max-h-44 overflow-y-auto rail-scroll text-xs">
              ${(app.state.fxLockins || []).length === 0 ? `<p class="text-inkMuted italic">No FX tranches logged yet (e.g. Cash JPY exchange or multi-currency lock-in).</p>` : (app.state.fxLockins || []).map((b) => `
                <div class="flex items-center justify-between rounded-lg bg-paper border border-stoneLine px-2.5 py-2 tabular-nums">
                  <div>
                    <div class="font-semibold text-ink">${C.escHtml(b.Channel)} · ${C.formatJpy(b.JPYAmount)}</div>
                    <div class="text-[10.5px] text-inkMuted">${C.escHtml(b.Date)} · ${C.formatSgd(b.SGDAmount)} (@ ¥${C.round2(b.JPYAmount / (b.SGDAmount || 1))})</div>
                  </div>
                  <button type="button" data-action="delete-fx" data-id="${C.escHtml(b.FXBatchID)}" class="text-inkMuted hover:text-maple px-1 cursor-pointer">✕</button>
                </div>
              `).join('')}
            </div>
          </section>
        </div>

        <!-- PLANNED VS ACTUAL HOTEL MATRIX (7 STOPS) -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-serif text-lg font-medium text-ink">Planned vs. Booked Hotel Breakdown (Mode 2 · 3+2)</h3>
            <span class="text-xs text-inkMuted tabular-nums">Sibling Hotel Pool: ${C.formatSgd(hs.planned.siblingPoolSGD)} · Parents Coverage: ${C.formatSgd(hs.planned.parentsCoverageSGD)}</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                  <th class="py-2 pr-3">Stop &amp; Hotel</th>
                  <th class="py-2 pr-3 text-right">Planned (Both Rms)</th>
                  <th class="py-2 pr-3 text-right">Parents (→ ${C.escHtml(s.meName)})</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.meName)}</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.bro2Name)}</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.sisterName)}</th>
                  <th class="py-2 text-right">Est. Tax</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/60">
                ${hs.stops.map((st) => `
                  <tr class="hover:bg-paper">
                    <td class="py-2 pr-3 font-medium text-ink">Stop ${st.stopId} · ${C.escHtml(st.hotelName)} ${st.isTokyoTwinSplit ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-plum-light text-plum text-[10px]">Twin Split</span>' : ''}</td>
                    <td class="py-2 pr-3 text-right">${C.formatJpy(st.actualOrProjJPY)} <span class="text-inkMuted">(${C.formatSgd(st.actualOrProjJPY / ledger.fx)})</span></td>
                    <td class="py-2 pr-3 text-right text-pine font-medium">${C.formatSgd(st.actualParentsSGD)}</td>
                    <td class="py-2 pr-3 text-right">${C.formatSgd(st.actualMeSGD)}</td>
                    <td class="py-2 pr-3 text-right">${C.formatSgd(st.actualBro2SGD)}</td>
                    <td class="py-2 pr-3 text-right">${C.formatSgd(st.actualSisterSGD)}</td>
                    <td class="py-2 text-right text-inkMuted">${C.formatJpy(st.onsiteTaxJPY)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr class="border-t-2 border-stoneLine font-semibold text-ink bg-sand/40">
                  <td class="py-2.5 pr-3">16-Night Hotels Total</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.grandTotalSGD)}</td>
                  <td class="py-2.5 pr-3 text-right text-pine">${C.formatSgd(hs.projected.parentsCoverageSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.meShareSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.bro2ShareSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.sisterShareSGD)}</td>
                  <td class="py-2.5 text-right">${C.formatJpy(hs.onsiteTaxTotalJPY)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <!-- EXPENSE LEDGER (WITH PAYMENT MODE FILTER) + SETTLEMENT LOG -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 class="font-serif text-lg font-medium text-ink">Expense Ledger (${filteredExp.length})</h3>
              <p class="text-xs text-inkMuted">Filter by Payment Mode to reconcile credit card statements &amp; Cash JPY.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select data-action="filter-expense-paymode" class="px-3 py-1.5 rounded-xl bg-paper border border-stoneLine text-xs font-medium text-ink">
                <option value="ALL" ${payFilter === 'ALL' ? 'selected' : ''}>All Payment Modes</option>
                ${modes.map((m) => `<option value="${C.escHtml(m.Label)}" ${payFilter === m.Label ? 'selected' : ''}>${C.escHtml(m.Label)}</option>`).join('')}
              </select>
              <button type="button" data-action="open-add-expense" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white cursor-pointer">+ Add Expense</button>
            </div>
          </div>

          ${filteredExp.length === 0 ? `
            <div class="rounded-xl bg-paper border border-dashed border-stoneLine p-6 text-center text-xs text-inkMuted">
              No expenses logged yet. Click <strong>+ Log Expense (w/ Card/Cash)</strong> when you book flights, hotels, car, or trip spend — every entry captures its exact <strong>Payment Mode</strong> and automatically updates both <strong>My Spend</strong> and <strong>Siblings Owe Me</strong>.
            </div>
          ` : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                    <th class="py-2 pr-3">Date</th>
                    <th class="py-2 pr-3">Item &amp; Split</th>
                    <th class="py-2 pr-3">Payment Mode</th>
                    <th class="py-2 pr-3">Paid By</th>
                    <th class="py-2 pr-3 text-right">Amount</th>
                    <th class="py-2 pr-3 text-right">Me+Par / ${C.escHtml(s.bro2Name)} / ${C.escHtml(s.sisterName)}</th>
                    <th class="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stoneLine/60">
                  ${filteredExp.map((e) => {
                    const al = C.allocateExpense(e, ledger.fx);
                    return `
                      <tr class="hover:bg-paper">
                        <td class="py-2.5 pr-3 whitespace-nowrap text-inkSoft">${C.escHtml(e.Date)}</td>
                        <td class="py-2.5 pr-3">
                          <div class="font-semibold text-ink">${C.escHtml(e.Description)}</div>
                          <div class="text-[10.5px] text-inkMuted">${C.escHtml(e.Category)} · ${C.escHtml(SPLIT_RULE_LABELS[e.SplitRule] || e.SplitRule)}</div>
                        </td>
                        <td class="py-2.5 pr-3 whitespace-nowrap"><span class="px-2 py-0.5 rounded-md bg-sand border border-stoneLine font-medium text-ink">${C.escHtml(e.PaymentMode)}</span></td>
                        <td class="py-2.5 pr-3 whitespace-nowrap text-inkSoft">${C.escHtml(C.getPersonLabel(e.PaidBy, s))}</td>
                        <td class="py-2.5 pr-3 text-right whitespace-nowrap">
                          <div class="font-semibold text-ink">${C.formatSgd(al.amountSGD)}</div>
                          ${String(e.Currency).toUpperCase() === 'JPY' ? `<div class="text-[10.5px] text-inkMuted">${C.formatJpy(e.OriginalAmount)}</div>` : ''}
                        </td>
                        <td class="py-2.5 pr-3 text-right whitespace-nowrap text-[11px]">
                          <span class="text-pine font-medium">${C.formatSgd(al.myTotalLiabilitySGD)}</span> /
                          <span>${C.formatSgd(al.bro2ShareSGD)}</span> /
                          <span>${C.formatSgd(al.sisterShareSGD)}</span>
                        </td>
                        <td class="py-2.5 text-right whitespace-nowrap">
                          <button type="button" data-action="delete-expense" data-id="${C.escHtml(e.ExpenseID)}" class="text-inkMuted hover:text-maple cursor-pointer">Delete</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}

          ${(app.state.settlements || []).length > 0 ? `
            <div class="pt-4 border-t border-stoneLine space-y-2">
              <h4 class="text-xs uppercase tracking-wider font-semibold text-plum">Logged Sibling Repayments (${app.state.settlements.length})</h4>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                ${app.state.settlements.map((st) => `
                  <div class="flex items-center justify-between rounded-xl bg-plum-light/50 border border-plum-border px-3 py-2 tabular-nums">
                    <div>
                      <div class="font-semibold text-ink">${C.escHtml(C.getPersonLabel(st.FromPerson, s))} → ${C.escHtml(C.getPersonLabel(st.ToPerson, s))}: <span class="text-pine">${C.formatSgd(st.AmountSGD)}</span></div>
                      <div class="text-[10.5px] text-inkSoft">${C.escHtml(st.Date)} · ${C.escHtml(st.Method || 'PayNow')} ${st.Note ? '· ' + C.escHtml(st.Note) : ''}</div>
                    </div>
                    <button type="button" data-action="delete-settlement" data-id="${C.escHtml(st.SettlementID)}" class="text-inkMuted hover:text-maple px-1 cursor-pointer">✕</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      </div>
    `;
  }

  global.DashboardModule5 = {
    SPLIT_RULE_LABELS,
    buildSiblingCopyText,
    renderBudgetModule,
  };
})(window);
