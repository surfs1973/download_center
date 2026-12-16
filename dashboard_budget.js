/**
 * Hokkaido + Tokyo 2027 - Module 4 UI Renderer (Clean Operational Ledger)
 * 1. Hard Line Items Tracker (Hotels 3+2, Flights, Car + Who Paid & Mark Paid)
 * 2. Shared Trip Pot (Train, Food, Attractions, Taxes & Small Stuff + Parents Optional Box)
 * 3. Line-Item Transaction List (+ Add Transaction & Repayments)
 * 4. Final Bill & Refund Summary (Per-Person Hard Balance + Pot Refund)
 * (Pre-trip food/attraction/day-type simulation tools live in hokkaido_tokyo_2027_pot_simulator.html)
 */
(function (global) {
  'use strict';

  const SPLIT_RULE_LABELS = {
    Shared_Pot: 'Shared Trip Pot (5-Way Flat · Drawn from Pot)',
    ZY_Car_Expense: 'ZY Car Expense (100% ZY · Excluded from Pot)',
    Hotel_ParentsAndSister_3p: 'Hotel: Parents+Sister 3p (2/3 Parents -> Me, 1/3 Sister)',
    Hotel_Brothers_2p: 'Hotel: Brothers 2p (50/50 Me & Bro 2)',
    Equal_3_Siblings: 'Equal / 3 Siblings (Me / Bro 2 / Sister)',
    Equal_5_Adults: 'Equal / 5 Adults (Parents 2/5 -> Me, 1/5 each Sib)',
    Parents_Only: 'Parents Only (100% Covered by Me)',
    Me_Only: 'Personal Spend (100% Me)',
    Brothers_Only: 'Brothers Only (50/50 Me & Bro 2)',
    Bro2_Only: 'Brother 2 Only (100% Bro 2)',
    Sister_Only: 'Sister Only (100% Sister)',
    Custom: 'Custom SGD Split',
  };

  function buildSiblingFormulaText(sibId, ledger, app) {
    const C = global.TripDashboardCore;
    const sib = ledger.siblings[sibId];
    const sf = ledger.siblingFormula;
    const isBro = sibId === 'bro2';
    const hotelShare = sib.projectedHotelSGD;
    const standaloneTax = isBro ? sf.standaloneTaxBro2SGD : sf.standaloneTaxSisterSGD;
    const fullTotal = isBro ? sf.bro2FullTripSGD : sf.sisterFullTripSGD;

    const lines = [
      `Hokkaido + Tokyo 2027 | Full Trip Formula for ${sib.name}`,
      `FX Reference: S$1 = ¥${ledger.fx}`,
      `-----------------------------------------`,
      `1. Hotels (16 nights, 3+2 room-based): ${C.formatSgd(hotelShare)}`,
      `2. Flights (SIN <-> HND <-> CTS, 1 ticket): ${C.formatSgd(sf.flightPerAdultSGD)}`,
      `3. Shared Trip Pot (1 share · JPY-Primary): ${C.formatJpy(sf.potPerPersonJPY)} (≈ ${C.formatSgd(sf.potPerPersonSGD)})`,
      `   Includes: ${sf.potIncludedItems.join(', ')}`,
    ];
    if (!sf.includeHotelTaxesInPot) lines.push(`4. Hotel On-Site Taxes: ${C.formatSgd(standaloneTax)}`);
    if (!sf.includeJrHokutoInPot) lines.push(`4. JR Limited Express Hokuto (1/5 share): ${C.formatSgd(sf.standaloneJrPerPaxSGD)}`);
    lines.push(
      `Rental Car + Driving Costs (fuel, HEP, tolls, parking): S$0`,
      `-----------------------------------------`,
      `ESTIMATED FULL TRIP TOTAL (${sib.name.toUpperCase()}): ${C.formatSgd(fullTotal)}`,
      `Pot Rule: ${sf.potBoundaryRule}`
    );
    return lines.join('\n');
  }

  function buildSiblingCopyText(sibId, ledger, app) {
    const C = global.TripDashboardCore;
    const s = app.state.settings;
    const bill = ledger.settlementBill && ledger.settlementBill[sibId];
    if (!bill) return '';
    const lines = [
      `Hokkaido + Tokyo 2027 | Bill & Pot Refund Summary for ${bill.name}`,
      `FX Reference: S$1 = ¥${ledger.fx}`,
      `-----------------------------------------`,
      `1. HARD ITEMS (Hotels 3+2 + Flights):`,
      `   - Share of Paid Hard Items: ${C.formatSgd(bill.hardPaidShareSGD)} (Full Trip Proj: ${C.formatSgd(bill.hardProjShareSGD)})`,
      `   - Paid Directly / Repaid: ${C.formatSgd(bill.hardPaidDirectSGD + bill.repaidToMeSGD)}`,
    ];
    if (bill.potFrontedSGD > 0) {
      lines.push(`   - Shared Pot Bills Fronted (1:1 credit): ${C.formatSgd(bill.potFrontedSGD)}`);
    }
    lines.push(
      `   - Hard Items Balance: ${bill.hardBalanceSGD >= 0 ? '+' : '-'}${C.formatSgd(Math.abs(bill.hardBalanceSGD))}`,
      ``,
      `2. SHARED TRIP POT (${bill.potFunded ? 'Funded' : 'Target'}):`,
      `   - Pot Share: ${C.formatJpy(bill.potTargetJPY)} (≈ ${C.formatSgd(bill.potTargetSGD)})`,
      `   - Less Deducted Pot Spend: -${C.formatJpy(bill.potSpentShareJPY)} (≈ -${C.formatSgd(bill.potSpentShareSGD)})`,
      `   - Pot Remaining (Refundable): ${bill.potRefundIfFundedJPY >= 0 ? '' : '-'}${C.formatJpy(Math.abs(bill.potRefundIfFundedJPY))} (≈ ${bill.potRefundIfFundedSGD >= 0 ? '' : '-'}${C.formatSgd(Math.abs(bill.potRefundIfFundedSGD))})`,
      `-----------------------------------------`,
      bill.combinedRefundSGD >= 0
        ? `NET REFUND DUE TO ${bill.name.toUpperCase()}: ${C.formatSgd(bill.combinedRefundSGD)}`
        : `NET BALANCE TO PAY ${s.meName.toUpperCase()}: ${C.formatSgd(Math.abs(bill.combinedRefundSGD))}`
    );
    return lines.join('\n');
  }

  function renderPaidBySelect(action, key, currentVal, s, includeSelf) {
    const C = global.TripDashboardCore;
    const val = String(currentVal || (includeSelf ? 'self' : 'me')).toLowerCase();
    const opts = [];
    if (includeSelf) opts.push(['self', 'Each Self-Paid']);
    opts.push(
      ['me', s.meName || 'ZY'],
      ['bro2', s.bro2Name || 'CY'],
      ['sister', s.sisterName || 'QY'],
      ['parents', `${s.parent1Name || 'Dad'} & ${s.parent2Name || 'Mum'}`]
    );
    return `
      <select data-action="${C.escHtml(action)}" data-key="${C.escHtml(key)}" aria-label="Paid by for ${C.escHtml(key)}"
        class="px-2 py-1 rounded-lg bg-paper border border-stoneLine text-[11px] font-medium text-ink cursor-pointer">
        ${opts.map(([v, lbl]) => `<option value="${v}" ${val === v ? 'selected' : ''}>${C.escHtml(lbl)}</option>`).join('')}
      </select>
    `;
  }

  function renderBudgetModule(container, app) {
    const C = global.TripDashboardCore;
    const ledger = C.evaluateDualLedger(app.state);
    const s = app.state.settings;
    const sp = ledger.sharedPot;
    const hi = ledger.hardItemsSummary;
    const sb = ledger.settlementBill;
    const modes = app.state.paymentModes || C.DEFAULT_PAYMENT_MODES;
    const showHotelRooms = Boolean(app.ui && app.ui.showHotelBreakdown);

    const expList = (app.state.expenses || []).slice().reverse();
    const payFilter = app.ui.expensePayFilter || 'ALL';
    const allocFilter = app.ui.expenseAllocFilter || 'ALL';
    const filteredExp = expList.filter((e) => {
      if (payFilter !== 'ALL' && e.PaymentMode !== payFilter) return false;
      if (allocFilter !== 'ALL' && C.getExpenseAllocationType(e) !== allocFilter) return false;
      return true;
    });

    const fxLocked = String(s.fxRateLocked || '').toUpperCase() === 'TRUE';
    const fxBadgeTxt = fxLocked
      ? `S$1 = ¥${ledger.fx} (Locked)`
      : `S$1 = ¥${ledger.fx}${app.state.liveFxSource && app.state.liveFxSource !== 'Baseline' ? ' · Live' : ''}`;

    const potBarPct = Math.max(0, Math.min(100, sp.actuals.pctUsed));
    const potRemTone = sp.actuals.isOverrun
      ? 'text-maple'
      : (sp.actuals.pctUsed >= 80 ? 'text-amberWarm' : 'text-pine');

    const simHref = 'hokkaido_tokyo_2027_pot_simulator.html';

    // Total Hard Items (Hotels + Flights 3 sibs + Car)
    const hardPaidGrandSGD = C.round2(
      hi.hotels.paidTotalSGD +
      (hi.flights.isPaid ? hi.flights.siblings3TotalSGD : 0) +
      (hi.car.isPaid ? hi.car.estSGD : 0) +
      hi.car.carOpsSGD
    );
    const hardProjGrandSGD = C.round2(
      hi.hotels.projectedTotalSGD +
      hi.flights.siblings3TotalSGD +
      hi.car.estSGD +
      hi.car.carOpsSGD
    );

    const billOrder = [sb.bro2, sb.sister, sb.parents, sb.me];

    container.innerHTML = `
      <div class="space-y-6">
        <!-- HEADER & QUICK ACTIONS -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 4 · Hard Items Top · Shared Trip Pot Middle · Refund Bill Bottom</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Budget, Trip Pot &amp; Settlement</h2>
            <p class="text-sm text-inkSoft mt-1">Track who paid for Hotels (3+2), Flights, and Car at the top, deduct Trains &amp; Small Stuff from the Shared Pot below, and see each person's exact Refund / Balance at the bottom.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" class="px-4 py-2 rounded-full text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
              + Add Transaction
            </button>
            <button type="button" data-action="open-add-settlement" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-plum hover:opacity-90 text-white cursor-pointer">
              + Log Repayment
            </button>
            <a href="${simHref}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-white border border-stoneLine hover:bg-sand text-ink whitespace-nowrap">
              Pot &amp; Cost Simulator ↗
            </a>
          </div>
        </div>

        <!-- ================================================================ -->
        <!-- SECTION 1: HARD LINE ITEMS (HOTELS 3+2, FLIGHTS, CAR)            -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs">
          <div class="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkMuted">Step 1 · Big Fixed Costs (Tracked Outside Pot)</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Hard Line Items &amp; Paid-By Tracker</h3>
              <p class="text-xs text-inkSoft mt-0.5">Hotels use 3+2 split (Bros ÷ 2, ${C.escHtml(s.sisterName)} ÷ 3, Parents 2/3 -> ${C.escHtml(s.meName)}). Flights = 1 ticket each (Parents self-paid). Car = 100% ${C.escHtml(s.meName)}.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span class="px-2.5 py-1 rounded-full bg-sand text-inkSoft border border-stoneLine font-medium">${C.escHtml(fxBadgeTxt)}</span>
              <span class="px-2.5 py-1 rounded-full bg-pine-light text-pine border border-pine-border font-semibold">Paid: ${C.formatSgd(hardPaidGrandSGD)} / ${C.formatSgd(hardProjGrandSGD)}</span>
            </div>
          </div>

          <!-- 3-Card Summary Strip -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs tabular-nums">
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-ink">Hotels (7 Stops · 14 Rooms)</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${hi.hotels.paidCount === hi.hotels.totalCount ? 'bg-pine text-white' : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'}">
                  ${hi.hotels.paidCount}/${hi.hotels.totalCount} Paid · ${hi.hotels.bookedCount} Locked
                </span>
              </div>
              <div class="font-serif text-xl font-semibold text-ink">${C.formatSgd(hi.hotels.projectedTotalSGD)} <span class="font-sans text-[11px] font-normal text-inkMuted">(${C.formatSgd(hi.hotels.paidTotalSGD)} paid)</span></div>
              <div class="text-[11px] text-inkSoft">${C.escHtml(s.meName)}+Par: <strong>${C.formatSgd(hi.hotels.projectedShares.meOwnSGD + hi.hotels.projectedShares.parentsSGD)}</strong> · ${C.escHtml(s.bro2Name)}: <strong>${C.formatSgd(hi.hotels.projectedShares.bro2SGD)}</strong> · ${C.escHtml(s.sisterName)}: <strong>${C.formatSgd(hi.hotels.projectedShares.sisterSGD)}</strong></div>
            </div>

            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-ink">Flights (SQ / ANA Multi-City)</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${hi.flights.isPaid ? 'bg-pine text-white' : 'bg-sand text-inkSoft border border-stoneLine'}">
                  ${hi.flights.isPaid ? 'Confirmed / Paid ✓' : 'Unpaid'}
                </span>
              </div>
              <div class="font-serif text-xl font-semibold text-ink">${C.formatSgd(hi.flights.perAdultSGD)}<span class="font-sans text-[11px] font-normal text-inkMuted"> / adult</span></div>
              <div class="text-[11px] text-inkSoft">${hi.flights.isSelfPaid ? 'Everyone paid own ticket (S$0 owed between siblings)' : `3 Siblings: ${C.formatSgd(hi.flights.siblings3TotalSGD)} · Parents self-paid (S$0)`}</div>
            </div>

            <div class="rounded-xl bg-amberWarm-light/40 border border-amberWarm-border p-3.5 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-ink">Rental Car (7-Day MPV)</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${hi.car.isPaid ? 'bg-pine text-white' : 'bg-white text-amberWarm border border-amberWarm-border'}">
                  ${hi.car.isPaid ? 'Booked / Paid ✓' : 'Opens Apr 2027'}
                </span>
              </div>
              <div class="font-serif text-xl font-semibold text-ink">${C.formatSgd(hi.car.estSGD + hi.car.carOpsSGD)}</div>
              <div class="text-[11px] text-inkSoft">100% ${C.escHtml(s.meName)} (S$0 siblings/parents)${hi.car.carOpsCount > 0 ? ` · incl. ${C.formatSgd(hi.car.carOpsSGD)} fuel/tolls` : ''}</div>
            </div>
          </div>

          <!-- Hard Items Action Table -->
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                  <th class="py-2 pr-3">Hard Line Item</th>
                  <th class="py-2 pr-3">Paid By</th>
                  <th class="py-2 pr-3">Status</th>
                  <th class="py-2 pr-3 text-right">Total</th>
                  <th class="py-2 pr-3 text-right text-pine">${C.escHtml(s.meName)} + Par</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.bro2Name)}</th>
                  <th class="py-2 text-right">${C.escHtml(s.sisterName)}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/70">
                <!-- Hotels Row -->
                <tr class="hover:bg-paper/60">
                  <td class="py-2.5 pr-3 min-w-[200px]">
                    <div class="font-semibold text-ink flex flex-wrap items-center gap-2">
                      <span>Hotels (16 Nights · 14 Rooms)</span>
                      <button type="button" data-action="toggle-hotel-breakdown" class="px-2 py-0.5 rounded-md bg-sand hover:bg-stoneLine/70 text-[10.5px] font-semibold text-pine cursor-pointer">
                        ${showHotelRooms ? 'Hide 14-Room Tracker ▲' : 'Show 14-Room Paid-By Tracker ▾'}
                      </button>
                    </div>
                    <div class="text-[10.5px] text-inkMuted">3+2 room split · Mark each room Prepaid/Paid inside tracker or Module 1 Timeline</div>
                  </td>
                  <td class="py-2.5 pr-3 text-inkSoft">Per-room below</td>
                  <td class="py-2.5 pr-3 whitespace-nowrap">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${hi.hotels.paidCount === hi.hotels.totalCount ? 'bg-pine-light text-pine border border-pine-border' : 'bg-sand text-inkSoft border border-stoneLine'}">
                      ${hi.hotels.paidCount}/${hi.hotels.totalCount} Paid
                    </span>
                  </td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-ink whitespace-nowrap">${C.formatSgd(hi.hotels.projectedTotalSGD)}</td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-pine whitespace-nowrap">${C.formatSgd(hi.hotels.projectedShares.meOwnSGD + hi.hotels.projectedShares.parentsSGD)}</td>
                  <td class="py-2.5 pr-3 text-right whitespace-nowrap">${C.formatSgd(hi.hotels.projectedShares.bro2SGD)}</td>
                  <td class="py-2.5 text-right whitespace-nowrap">${C.formatSgd(hi.hotels.projectedShares.sisterSGD)}</td>
                </tr>

                ${showHotelRooms ? `
                  <tr class="bg-paper/70">
                    <td colspan="7" class="p-3">
                      <div class="rounded-xl bg-white border border-stoneLine overflow-x-auto">
                        <table class="w-full text-left border-collapse text-[11px] tabular-nums">
                          <thead>
                            <tr class="bg-sand/50 border-b border-stoneLine text-[10px] uppercase tracking-wider text-inkMuted">
                              <th class="py-1.5 px-2.5">Stop &amp; Room</th>
                              <th class="py-1.5 px-2">Paid By</th>
                              <th class="py-1.5 px-2">Payment Status</th>
                              <th class="py-1.5 px-2 text-right">Room Total</th>
                              <th class="py-1.5 px-2 text-right text-pine">${C.escHtml(s.meName)}+Par</th>
                              <th class="py-1.5 px-2 text-right">${C.escHtml(s.bro2Name)}</th>
                              <th class="py-1.5 px-2.5 text-right">${C.escHtml(s.sisterName)}</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-stoneLine/60">
                            ${hi.hotels.rooms.map((rm) => `
                              <tr class="${rm.isPaid ? 'bg-pine-light/20' : ''}">
                                <td class="py-1.5 px-2.5">
                                  <div class="font-semibold text-ink">Stop ${rm.stopId} · ${C.escHtml(rm.hotelName)} <span class="font-normal text-inkSoft">(${rm.is3p ? '3p' : '2p'})</span></div>
                                  ${rm.bookingRef ? `<div class="text-[10px] font-mono text-inkMuted">Ref: ${C.escHtml(rm.bookingRef)}</div>` : ''}
                                </td>
                                <td class="py-1.5 px-2 whitespace-nowrap">
                                  ${renderPaidBySelect('budget-hotel-paidby', rm.bookingKey, rm.paidBy, s)}
                                </td>
                                <td class="py-1.5 px-2 whitespace-nowrap">
                                  <button type="button" data-action="budget-toggle-hotel-paid" data-key="${C.escHtml(rm.bookingKey)}"
                                    class="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer ${rm.isPaid ? 'bg-pine text-white' : 'bg-white hover:bg-pine-light text-ink border border-stoneLine'}">
                                    ${rm.isPaid ? '✓ Paid' : (rm.isBooked ? 'Locked · Mark Paid' : 'Mark Paid')}
                                  </button>
                                </td>
                                <td class="py-1.5 px-2 text-right whitespace-nowrap">
                                  <div class="font-medium text-ink">${C.formatJpy(rm.jpy)}</div>
                                  <div class="text-[10px] text-inkMuted">${C.formatSgd(rm.sgd)}</div>
                                </td>
                                <td class="py-1.5 px-2 text-right font-semibold text-pine whitespace-nowrap">${C.formatSgd(rm.meOwnSGD + rm.parentsSGD)}</td>
                                <td class="py-1.5 px-2 text-right whitespace-nowrap">${C.formatSgd(rm.bro2SGD)}</td>
                                <td class="py-1.5 px-2.5 text-right whitespace-nowrap">${C.formatSgd(rm.sisterSGD)}</td>
                              </tr>
                            `).join('')}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                ` : ''}

                <!-- Flights Row -->
                <tr class="hover:bg-paper/60">
                  <td class="py-2.5 pr-3">
                    <div class="font-semibold text-ink">Flights (SQ 634 / NH 55 / NH 54 / SQ 633)</div>
                    <div class="text-[10.5px] text-inkMuted">${hi.flights.pnr ? `PNR ${C.escHtml(hi.flights.pnr)} · ` : ''}${C.formatSgd(hi.flights.perAdultSGD)}/adult · ${hi.flights.isSelfPaid ? 'Everyone paid their own ticket (S$0 settlement)' : 'Parents self-paid (S$0 here)'}</div>
                  </td>
                  <td class="py-2.5 pr-3 whitespace-nowrap">${renderPaidBySelect('budget-transport-paidby', 'FLT_1', hi.flights.paidBy, s, true)}</td>
                  <td class="py-2.5 pr-3 whitespace-nowrap">
                    <button type="button" data-action="budget-toggle-transport-paid" data-key="FLT_1"
                      class="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer ${hi.flights.isPaid ? 'bg-pine text-white' : 'bg-white hover:bg-pine-light text-ink border border-stoneLine'}">
                      ${hi.flights.isPaid ? '✓ Paid' : 'Mark Paid'}
                    </button>
                  </td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-ink whitespace-nowrap">${C.formatSgd(hi.flights.siblings3TotalSGD)}</td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-pine whitespace-nowrap">${C.formatSgd(hi.flights.perAdultSGD)}</td>
                  <td class="py-2.5 pr-3 text-right whitespace-nowrap">${C.formatSgd(hi.flights.perAdultSGD)}</td>
                  <td class="py-2.5 text-right whitespace-nowrap">${C.formatSgd(hi.flights.perAdultSGD)}</td>
                </tr>

                <!-- Rental Car Row -->
                <tr class="hover:bg-paper/60">
                  <td class="py-2.5 pr-3">
                    <div class="font-semibold text-ink">Rental Car (7-Day Hokkaido MPV)</div>
                    <div class="text-[10.5px] text-inkMuted">100% covered by ${C.escHtml(s.meName)} (S$0 to siblings &amp; parents)${hi.car.carOpsCount > 0 ? ` · + ${C.formatSgd(hi.car.carOpsSGD)} fuel/tolls` : ''}</div>
                  </td>
                  <td class="py-2.5 pr-3 whitespace-nowrap">${renderPaidBySelect('budget-transport-paidby', 'CAR_1', hi.car.paidBy, s)}</td>
                  <td class="py-2.5 pr-3 whitespace-nowrap">
                    <button type="button" data-action="budget-toggle-transport-paid" data-key="CAR_1"
                      class="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer ${hi.car.isPaid ? 'bg-pine text-white' : 'bg-white hover:bg-pine-light text-ink border border-stoneLine'}">
                      ${hi.car.isPaid ? '✓ Paid' : 'Mark Paid'}
                    </button>
                  </td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-ink whitespace-nowrap">${C.formatSgd(hi.car.estSGD + hi.car.carOpsSGD)}</td>
                  <td class="py-2.5 pr-3 text-right font-semibold text-pine whitespace-nowrap">${C.formatSgd(hi.car.estSGD + hi.car.carOpsSGD)}</td>
                  <td class="py-2.5 pr-3 text-right text-inkMuted whitespace-nowrap">S$0.00</td>
                  <td class="py-2.5 text-right text-inkMuted whitespace-nowrap">S$0.00</td>
                </tr>

                <!-- JR Hokuto & Hotel Taxes Folded Note -->
                <tr class="bg-pine-light/25">
                  <td class="py-2 pr-3" colspan="3">
                    <span class="font-semibold text-pine">JR Hokuto Train (${C.formatJpy(hi.train.totalJPY)}) &amp; Hotel On-Site Taxes (${C.formatJpy(sp.fixedItems.taxesTotalJPY)})</span>
                    <span class="text-[11px] text-inkSoft ml-1.5">-> Folded into Shared Trip Pot below (S$0 here, zero double-counting)</span>
                  </td>
                  <td class="py-2 pr-3 text-right text-inkMuted" colspan="4">Deducted from Pot when logged</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- SECTION 2: SHARED TRIP POT (TRAIN + FOOD + ATTRACTIONS + SMALL)  -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Step 2 · Everything Else (Train, Food, Attractions, Hotel Taxes &amp; Small Stuff)</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Shared Trip Pot</h3>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <label class="inline-flex items-center gap-1.5 bg-paper border border-stoneLine rounded-xl px-2.5 py-1.5">
                <span class="text-inkSoft font-medium">Pot / Pax (¥):</span>
                <input type="number" step="5000" min="0" data-pot-input="perPersonContributionJPY" value="${sp.funding.perPaxJPY}"
                  class="w-24 bg-white border border-stoneLine rounded-lg px-2 py-0.5 text-right font-semibold text-ink tabular-nums" />
                <span class="text-inkMuted text-[11px]">≈ ${C.formatSgd(sp.funding.perPaxSGD)}</span>
              </label>
              <a href="${simHref}" target="_blank" rel="noopener" class="text-xs font-semibold text-pine hover:underline whitespace-nowrap">Size in Simulator ↗</a>
            </div>
          </div>

          <!-- 4 Contributor Boxes (ZY, CY, QY, and Optional Parents Box!) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
            <!-- ZY Box -->
            <div class="rounded-xl bg-pine-light/45 border border-pine-border p-3.5 space-y-1.5">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[10.5px] uppercase font-semibold text-pine">${C.escHtml(s.meName)} (Pot Holder)</span>
                <span class="text-[10px] font-semibold text-pine">${sp.funding.parentsContribute ? 'Own + Top-Up' : '3 Shares'}</span>
              </div>
              <div class="font-serif text-xl font-semibold text-pine">${C.formatJpy(sp.funding.shares.zyEffectiveJPY)}</div>
              <div class="text-[11px] text-inkSoft">≈ ${C.formatSgd(sp.funding.shares.zyEffectiveSGD)}</div>
              <div class="text-[10.5px] text-inkMuted">${sp.funding.parentsContribute ? 'Own 1 share + any Parents gap' : 'Own 1 share + Parents 2 shares'}</div>
            </div>

            <!-- CY Box -->
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-1.5">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[10.5px] uppercase font-semibold text-ink">${C.escHtml(s.bro2Name)} · 1 Share</span>
                <span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${sp.funding.cyFunded ? 'bg-pine-light text-pine border border-pine-border' : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'}">${sp.funding.cyFunded ? 'Funded ✓' : 'Pending'}</span>
              </div>
              <div class="font-serif text-xl font-semibold text-ink">${C.formatJpy(sp.funding.shares.cyJPY)}</div>
              <div class="text-[11px] text-inkSoft">≈ ${C.formatSgd(sp.funding.shares.cySGD)}</div>
              <label class="inline-flex items-center gap-1.5 text-[11px] text-inkSoft cursor-pointer pt-0.5">
                <input type="checkbox" data-pot-toggle="cyFunded" ${sp.funding.cyFunded ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#2E5A47] cursor-pointer" />
                <span>Mark pot received</span>
              </label>
            </div>

            <!-- QY Box -->
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-1.5">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[10.5px] uppercase font-semibold text-plum">${C.escHtml(s.sisterName)} · 1 Share</span>
                <span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${sp.funding.qyFunded ? 'bg-pine-light text-pine border border-pine-border' : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'}">${sp.funding.qyFunded ? 'Funded ✓' : 'Pending'}</span>
              </div>
              <div class="font-serif text-xl font-semibold text-ink">${C.formatJpy(sp.funding.shares.qyJPY)}</div>
              <div class="text-[11px] text-inkSoft">≈ ${C.formatSgd(sp.funding.shares.qySGD)}</div>
              <label class="inline-flex items-center gap-1.5 text-[11px] text-inkSoft cursor-pointer pt-0.5">
                <input type="checkbox" data-pot-toggle="qyFunded" ${sp.funding.qyFunded ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#2E5A47] cursor-pointer" />
                <span>Mark pot received</span>
              </label>
            </div>

            <!-- Parents Optional Contribution Box -->
            <div class="rounded-xl ${sp.funding.parentsContribute ? 'bg-amberWarm-light/45 border-amberWarm-border' : 'bg-paper border-stoneLine'} border p-3.5 space-y-1.5">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[10.5px] uppercase font-semibold text-amberWarm">${C.escHtml(s.parent1Name)} &amp; ${C.escHtml(s.parent2Name)}</span>
                <label class="inline-flex items-center gap-1 text-[10px] font-semibold text-inkSoft cursor-pointer">
                  <input type="checkbox" data-pot-toggle="parentsContribute" ${sp.funding.parentsContribute ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#9A6324] cursor-pointer" />
                  <span>Contribute</span>
                </label>
              </div>
              ${sp.funding.parentsContribute ? `
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-semibold text-inkMuted">¥</span>
                  <input type="number" step="10000" min="0" data-pot-input="parentsContributionJPY" value="${sp.funding.shares.parentsContribJPY}"
                    aria-label="Parents pot contribution in JPY"
                    class="w-full px-2 py-1 rounded-lg bg-white border border-stoneLine font-serif text-lg font-semibold text-ink text-right tabular-nums" />
                </div>
                <div class="flex items-center justify-between text-[11px] text-inkSoft">
                  <span>≈ ${C.formatSgd(sp.funding.shares.parentsContribSGD)}</span>
                  <label class="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" data-pot-toggle="parentsFunded" ${sp.funding.parentsFunded ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#2E5A47] cursor-pointer" />
                    <span>${sp.funding.parentsFunded ? 'Funded ✓' : 'Received'}</span>
                  </label>
                </div>
              ` : `
                <div class="font-serif text-xl font-semibold text-inkMuted">¥0 <span class="font-sans text-[11px] font-normal">(Covered by ${C.escHtml(s.meName)})</span></div>
                <div class="text-[10.5px] text-inkMuted">2 shares (${C.formatJpy(sp.funding.shares.parentsJPY)}) included in ${C.escHtml(s.meName)}'s box. Tick Contribute if parents chip in.</div>
              `}
            </div>
          </div>

          <!-- Live Pot Balance Bar & Cash Pouch Quick Update -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch tabular-nums">
            <div class="lg:col-span-8 rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2.5">
              <div class="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div class="text-[10px] uppercase text-inkMuted">Total 5-Pax Pot</div>
                  <div class="font-serif text-lg font-semibold text-ink">${C.formatJpy(sp.funding.totalPotJPY)}</div>
                  <div class="text-[10.5px] text-inkSoft">≈ ${C.formatSgd(sp.funding.totalPotSGD)}</div>
                </div>
                <div>
                  <div class="text-[10px] uppercase text-inkMuted">Deducted / Spent</div>
                  <div class="font-serif text-lg font-semibold text-ink">${C.formatJpy(sp.actuals.spentJPY)}</div>
                  <div class="text-[10.5px] text-inkSoft">${sp.actuals.cardCount} card + cash · ${sp.actuals.pctUsed}%</div>
                </div>
                <div>
                  <div class="text-[10px] uppercase ${potRemTone}">${sp.actuals.isOverrun ? 'Overrun (Negative)' : 'Pot Remaining'}</div>
                  <div class="font-serif text-lg font-semibold ${potRemTone}">${sp.actuals.remainingJPY < 0 ? '-' : ''}${C.formatJpy(Math.abs(sp.actuals.remainingJPY))}</div>
                  <div class="text-[10.5px] text-inkSoft">≈ ${sp.actuals.remainingSGD < 0 ? '-' : ''}${C.formatSgd(Math.abs(sp.actuals.remainingSGD))}</div>
                </div>
              </div>
              <div class="w-full h-2 rounded-full bg-sand overflow-hidden border border-stoneLine">
                <div class="h-full transition-all ${sp.actuals.isOverrun ? 'bg-maple' : sp.actuals.pctUsed >= 80 ? 'bg-amberWarm' : 'bg-pine'}" style="width:${potBarPct}%"></div>
              </div>
            </div>

            <div class="lg:col-span-4 rounded-xl bg-paper border border-stoneLine p-3.5 flex flex-col justify-between gap-2 text-xs">
              <div class="flex items-center justify-between gap-1">
                <span class="font-semibold text-ink">Cash Pouch Notes Left</span>
                <span class="text-[10.5px] text-inkMuted">Target ${C.formatJpy(sp.pools.cashPouchTargetJPY)}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="text-inkMuted font-semibold">¥</span>
                <input type="number" step="1000" min="0" data-pot-input="cashPouchActualCountJPY" value="${sp.actuals.cashPouchRemainingJPY}"
                  aria-label="Physical yen notes left in cash pouch"
                  class="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine font-semibold text-ink text-right tabular-nums" />
                ${sp.actuals.hasManualCashCount ? `<button type="button" data-action="pot-reset-cash-count" class="px-2 py-1.5 rounded-lg bg-sand hover:bg-stoneLine/70 text-[10.5px] font-semibold text-inkSoft cursor-pointer">Reset</button>` : ''}
              </div>
              <div class="text-[10.5px] text-inkMuted">Implied cash spent: ${C.formatJpy(sp.actuals.cashPouchSpentJPY)} · Card swipes: ${C.formatJpy(sp.actuals.cardPoolSpentJPY)}</div>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- SECTION 3: LINE-ITEM TRANSACTION LIST (+ ADD TRANSACTION)        -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-inkMuted">Step 3 · Line-by-Line Log</span>
              <h3 class="font-serif text-xl font-medium text-ink">Transactions (${filteredExp.length})</h3>
              <p class="text-xs text-inkMuted">Log Shared Pot items (JR Hokuto train, meals, attractions, hotel taxes), ZY Car fuel/tolls, or custom splits.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select data-action="filter-expense-alloc" class="px-2.5 py-1.5 rounded-xl bg-paper border border-stoneLine text-xs font-medium text-ink">
                <option value="ALL" ${allocFilter === 'ALL' ? 'selected' : ''}>All Buckets</option>
                <option value="shared_pot" ${allocFilter === 'shared_pot' ? 'selected' : ''}>Shared Pot</option>
                <option value="zy_car" ${allocFilter === 'zy_car' ? 'selected' : ''}>ZY Car Only</option>
                <option value="custom" ${allocFilter === 'custom' ? 'selected' : ''}>Custom / Hard</option>
              </select>
              <select data-action="filter-expense-paymode" class="px-2.5 py-1.5 rounded-xl bg-paper border border-stoneLine text-xs font-medium text-ink">
                <option value="ALL" ${payFilter === 'ALL' ? 'selected' : ''}>All Payment Modes</option>
                ${modes.map((m) => `<option value="${C.escHtml(m.Label)}" ${payFilter === m.Label ? 'selected' : ''}>${C.escHtml(m.Label)}</option>`).join('')}
              </select>
              <button type="button" data-action="open-add-expense" data-alloc="shared_pot" class="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">+ Add Transaction</button>
            </div>
          </div>

          <!-- Quick Add Category Shortcuts -->
          <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span class="text-inkMuted font-medium mr-1">Quick log:</span>
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" data-cat="Food" class="px-2.5 py-1 rounded-full bg-pine-light/70 hover:bg-pine-light text-pine border border-pine-border font-semibold cursor-pointer">+ Meal / Food</button>
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" data-cat="Train" class="px-2.5 py-1 rounded-full bg-pine-light/70 hover:bg-pine-light text-pine border border-pine-border font-semibold cursor-pointer">+ JR Train</button>
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" data-cat="Attraction" class="px-2.5 py-1 rounded-full bg-pine-light/70 hover:bg-pine-light text-pine border border-pine-border font-semibold cursor-pointer">+ Attraction</button>
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" data-cat="Tax" class="px-2.5 py-1 rounded-full bg-pine-light/70 hover:bg-pine-light text-pine border border-pine-border font-semibold cursor-pointer">+ Hotel Tax</button>
            <button type="button" data-action="open-add-expense" data-alloc="zy_car" data-cat="Fuel / Tolls" class="px-2.5 py-1 rounded-full bg-amberWarm-light/70 hover:bg-amberWarm-light text-amberWarm border border-amberWarm-border font-semibold cursor-pointer">+ Car Fuel / Tolls</button>
          </div>

          ${filteredExp.length === 0 ? `
            <div class="rounded-xl bg-paper border border-dashed border-stoneLine p-6 text-center text-xs text-inkMuted">
              No transactions logged yet. Use <strong>+ Add Transaction</strong> or a Quick Log pill above to deduct from the Shared Pot or record Car / Custom expenses.
            </div>
          ` : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                    <th class="py-2 pr-3">Date</th>
                    <th class="py-2 pr-3">Item &amp; Bucket</th>
                    <th class="py-2 pr-3">Payment Mode</th>
                    <th class="py-2 pr-3">Paid By</th>
                    <th class="py-2 pr-3 text-right">Amount</th>
                    <th class="py-2 pr-3 text-right">${C.escHtml(s.meName)}+Par / ${C.escHtml(s.bro2Name)} / ${C.escHtml(s.sisterName)}</th>
                    <th class="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stoneLine/60">
                  ${filteredExp.map((e) => {
                    const al = C.allocateExpense(e, ledger.fx);
                    const isCashJpy = String(e.PaymentMode || '').trim() === 'Cash (JPY)';
                    const allocBadge = al.allocationType === 'shared_pot'
                      ? `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-pine-light text-pine border border-pine-border">Pot · ${isCashJpy ? 'Cash' : 'Card'}</span>`
                      : al.allocationType === 'zy_car'
                        ? `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">ZY Car (100% ${C.escHtml(s.meName)})</span>`
                        : `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-plum-light text-plum border border-plum-border">Custom / Hard</span>`;
                    return `
                      <tr class="hover:bg-paper">
                        <td class="py-2.5 pr-3 whitespace-nowrap text-inkSoft">${C.escHtml(e.Date)}</td>
                        <td class="py-2.5 pr-3">
                          <div class="font-semibold text-ink flex flex-wrap items-center gap-1.5">
                            <span>${C.escHtml(e.Description)}</span>
                            ${allocBadge}
                          </div>
                          <div class="text-[10.5px] text-inkMuted mt-0.5">${C.escHtml(e.Category)} · ${C.escHtml(SPLIT_RULE_LABELS[e.SplitRule] || e.SplitRule)}</div>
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

          <!-- Logged Repayments Strip -->
          <div class="pt-3 border-t border-stoneLine flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <h4 class="text-xs uppercase tracking-wider font-semibold text-plum">Logged Repayments / Transfers (${(app.state.settlements || []).length})</h4>
              <button type="button" data-action="open-add-settlement" class="text-xs font-semibold text-plum hover:underline cursor-pointer">+ Log Repayment</button>
            </div>
            ${(app.state.settlements || []).length === 0 ? `
              <div class="text-xs text-inkMuted italic">No repayments logged yet (use + Log Repayment when ${C.escHtml(s.bro2Name)}, ${C.escHtml(s.sisterName)}, or Parents PayNow for flights or hotels).</div>
            ` : `
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                ${app.state.settlements.map((st) => `
                  <div class="flex items-center justify-between rounded-xl bg-plum-light/50 border border-plum-border px-3 py-2 tabular-nums">
                    <div>
                      <div class="font-semibold text-ink">${C.escHtml(C.getPersonLabel(st.FromPerson, s))} -> ${C.escHtml(C.getPersonLabel(st.ToPerson, s))}: <span class="text-pine">${C.formatSgd(st.AmountSGD)}</span></div>
                      <div class="text-[10.5px] text-inkSoft">${C.escHtml(st.Date)} · ${C.escHtml(st.Method || 'PayNow')}${st.Note ? ' · ' + C.escHtml(st.Note) : ''}</div>
                    </div>
                    <button type="button" data-action="delete-settlement" data-id="${C.escHtml(st.SettlementID)}" class="text-inkMuted hover:text-maple px-1 cursor-pointer">✕</button>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- SECTION 4 (BOTTOM): FINAL BILL & REFUND SUMMARY                  -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs">
          <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Step 4 · Final Settlement &amp; Pot Refund</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Final Bill &amp; Refund Summary</h3>
              <p class="text-xs text-inkSoft mt-0.5">Shows each person's Hard Items balance (Paid so far vs Projected) plus Shared Pot refund remaining after deducting logged spend.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 text-xs tabular-nums">
            ${billOrder.map((p) => {
              const isMe = p.id === 'me';
              const isParents = p.id === 'parents';
              const isRefund = p.combinedRefundSGD >= 0;
              const potLeftPos = p.potRefundIfFundedJPY >= 0;
              return `
                <div class="rounded-xl ${isMe ? 'bg-pine-light/35 border-pine-border' : 'bg-paper border-stoneLine'} border p-4 flex flex-col justify-between gap-3">
                  <div class="space-y-2.5">
                    <div class="flex items-start justify-between gap-2 pb-2 border-b border-stoneLine/70">
                      <div class="min-w-0">
                        <div class="font-serif text-lg font-semibold text-ink">${C.escHtml(p.name)}</div>
                        <div class="text-[10.5px] text-inkMuted leading-snug">${C.escHtml(p.roleNote)}</div>
                      </div>
                      ${(!isMe && !isParents) ? `
                        <button type="button" data-action="copy-sibling-summary" data-sib="${C.escHtml(p.id)}" class="text-[11px] font-semibold text-pine hover:underline cursor-pointer shrink-0">Copy</button>
                      ` : ''}
                    </div>

                    <!-- Hard Items Block -->
                    <div class="space-y-1">
                      <div class="text-[10px] uppercase tracking-wider font-semibold text-inkMuted">Hard Items (Hotels + Flights${isMe ? ' + Car' : ''})</div>
                      <div class="flex justify-between"><span class="text-inkSoft">Paid Hard Share:</span><strong class="text-ink">${C.formatSgd(p.hardPaidShareSGD)}</strong></div>
                      <div class="flex justify-between"><span class="text-inkMuted">Full Trip Proj:</span><span class="text-inkMuted">${C.formatSgd(p.hardProjShareSGD)}</span></div>
                      <div class="flex justify-between"><span class="text-inkSoft">Paid / Repaid${p.potFrontedSGD > 0 ? ' + Fronted' : ''}:</span><strong class="text-pine">${C.formatSgd(p.hardPaidDirectSGD + p.repaidToMeSGD + p.potFrontedSGD)}</strong></div>
                      ${!isMe && !isParents ? `
                        <div class="flex justify-between pt-0.5"><span class="font-medium text-ink">Hard Balance:</span>
                          <strong class="${p.hardBalanceSGD >= 0 ? 'text-pine' : 'text-maple'}">
                            ${p.hardBalanceSGD >= 0 ? `Credit +${C.formatSgd(p.hardBalanceSGD)}` : `Due ${C.formatSgd(Math.abs(p.hardBalanceSGD))}`}
                          </strong>
                        </div>
                      ` : ''}
                    </div>

                    <!-- Shared Pot Block -->
                    <div class="pt-2 border-t border-stoneLine/70 space-y-1">
                      <div class="flex items-center justify-between">
                        <span class="text-[10px] uppercase tracking-wider font-semibold text-inkMuted">Shared Trip Pot</span>
                        <span class="text-[10px] font-semibold ${p.potFunded ? 'text-pine' : 'text-amberWarm'}">${isParents && !sp.funding.parentsContribute ? `Covered by ${C.escHtml(s.meName)}` : (p.potFunded ? 'Funded ✓' : 'Not Funded Yet')}</span>
                      </div>
                      <div class="flex justify-between"><span class="text-inkSoft">Pot Share:</span><strong class="text-ink">${C.formatJpy(p.potTargetJPY)} <span class="font-normal text-inkMuted">(${C.formatSgd(p.potTargetSGD)})</span></strong></div>
                      <div class="flex justify-between"><span class="text-inkSoft">Deducted Spend:</span><strong class="text-ink">-${C.formatJpy(p.potSpentShareJPY)}</strong></div>
                      <div class="flex justify-between"><span class="font-medium text-ink">Pot Left (Refund):</span>
                        <strong class="${potLeftPos ? 'text-pine' : 'text-maple'}">
                          ${potLeftPos ? '' : '-'}${C.formatJpy(Math.abs(p.potRefundIfFundedJPY))} <span class="font-normal">(${potLeftPos ? '' : '-'}${C.formatSgd(Math.abs(p.potRefundIfFundedSGD))})</span>
                        </strong>
                      </div>
                    </div>
                  </div>

                  <!-- Bottom-Line Refund / Settlement Box -->
                  <div class="rounded-xl p-3 border ${isMe ? 'bg-white border-pine-border' : (isRefund ? 'bg-pine-light/60 border-pine-border' : 'bg-maple-light border-maple-border')}">
                    ${isMe ? `
                      <div class="text-[10px] uppercase tracking-wider font-semibold text-pine">${C.escHtml(s.meName)}'s Total Projected Bill</div>
                      <div class="font-serif text-xl font-semibold text-pine mt-0.5">${C.formatSgd(ledger.mySpend.projectedTrueTotalSGD)}</div>
                      <div class="text-[10.5px] text-inkSoft mt-0.5">Paid Out-of-Pocket: ${C.formatSgd(p.hardPaidDirectSGD)} · Pot Left: ${C.formatJpy(sp.actuals.remainingJPY)}</div>
                    ` : isParents && !sp.funding.parentsContribute ? `
                      <div class="text-[10px] uppercase tracking-wider font-semibold text-pine">Covered by ${C.escHtml(s.meName)}</div>
                      <div class="font-serif text-lg font-semibold text-ink mt-0.5">S$0.00 Due</div>
                      <div class="text-[10.5px] text-inkSoft mt-0.5">Flights self-paid · Hotels &amp; Pot covered by ${C.escHtml(s.meName)}</div>
                    ` : `
                      <div class="text-[10px] uppercase tracking-wider font-semibold ${isRefund ? 'text-pine' : 'text-maple'}">
                        ${isRefund ? `Refund Due to ${C.escHtml(p.name)}` : `Net Balance to Pay ${C.escHtml(s.meName)}`}
                      </div>
                      <div class="font-serif text-xl font-semibold ${isRefund ? 'text-pine' : 'text-maple'} mt-0.5">
                        ${C.formatSgd(Math.abs(p.combinedRefundSGD))}
                      </div>
                      <div class="text-[10.5px] text-inkSoft mt-0.5">
                        ${p.potFunded
                          ? (isRefund ? 'Net refundable after hard items + pot deductions' : 'Remaining after applying funded pot')
                          : `If pot funded (${C.formatSgd(p.potTargetSGD)}), net = ${C.formatSgd(Math.abs(C.round2(p.hardBalanceSGD + p.potRefundIfFundedSGD)))} ${p.hardBalanceSGD + p.potRefundIfFundedSGD >= 0 ? 'refund' : 'due'}`}
                      </div>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="text-[11px] text-inkMuted bg-sand/50 border border-stoneLine rounded-xl px-3.5 py-2">
            <strong>Pot Note:</strong> Leftover pot balances above show exact refundable share per person. For Burn-to-Zero Day 14/16 Wagyu sizing, food/attraction what-if simulation, or card cap monitoring, open the <a href="${simHref}" target="_blank" rel="noopener" class="text-pine font-semibold hover:underline">Pot &amp; Cost Simulator ↗</a>.
          </div>
        </section>
      </div>
    `;
  }

  global.DashboardModule5 = {
    SPLIT_RULE_LABELS,
    buildSiblingFormulaText,
    buildSiblingCopyText,
    renderBudgetModule,
  };
})(window);
