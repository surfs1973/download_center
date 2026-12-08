/**
 * Hokkaido + Tokyo 2027 - Module 4 UI Renderer
 * Shared Trip Pot Estimator & Funding Summary, On-Trip Live Pot Status Bar,
 * Planned vs. Actual Budget, Dual Trackers (My Total Spend + Siblings Owe Me),
 * 7 Payment Modes + Monthly Card Cap Tracker, FX Lock-Ins, and Expense / Repayment Ledgers.
 */
(function (global) {
  'use strict';

  const SPLIT_RULE_LABELS = {
    Shared_Pot: 'Shared Trip Pot (5-Way Flat · Drawn from Pot)',
    ZY_Car_Expense: 'ZY Car Expense (100% ZY · Excluded from Pot)',
    Hotel_ParentsAndSister_3p: 'Hotel: Parents+Sister 3p (2/3 Parents→Me, 1/3 Sister)',
    Hotel_Brothers_2p: 'Hotel: Brothers 2p (50/50 Me & Bro 2)',
    Equal_3_Siblings: 'Equal ÷ 3 Siblings (Me / Bro 2 / Sister)',
    Equal_5_Adults: 'Equal ÷ 5 Adults (Parents 2/5→Me, 1/5 each Sib)',
    Parents_Only: 'Parents Only (100% Covered by Me)',
    Me_Only: 'Personal Spend (100% Me)',
    Brothers_Only: 'Brothers Only (50/50 Me & Bro 2)',
    Bro2_Only: 'Brother 2 Only (100% Bro 2)',
    Sister_Only: 'Sister Only (100% Sister)',
    Custom: 'Custom SGD Split',
  };

  function buildSiblingFormulaText(sibId, ledger, app) {
    const C = global.TripDashboardCore;
    const s = app.state.settings;
    const sib = ledger.siblings[sibId];
    const sf = ledger.siblingFormula;
    const isBro = sibId === 'bro2';
    const hotelShare = sib.projectedHotelSGD;
    const standaloneTax = isBro ? sf.standaloneTaxBro2SGD : sf.standaloneTaxSisterSGD;
    const fullTotal = isBro ? sf.bro2FullTripSGD : sf.sisterFullTripSGD;
    const potItemsText = sf.potIncludedItems.join(', ');

    const lines = [
      `Hokkaido + Tokyo 2027 | Full Trip Formula for ${sib.name}`,
      `FX Reference: S$1 = ¥${ledger.fx}`,
      `-----------------------------------------`,
      `1. Hotels (16 nights, 3+2 room-based): ${C.formatSgd(hotelShare)}`,
      `2. Flights (SIN <-> HND <-> CTS, 1 ticket): ${C.formatSgd(sf.flightPerAdultSGD)}`,
      `3. Shared Trip Pot (1 share · JPY-Primary): ${C.formatJpy(sf.potPerPersonJPY)} (≈ ${C.formatSgd(sf.potPerPersonSGD)})`,
      `   Collection: Aug/Sep 2027 (1-2 mo pre-trip; optional early FX lock-in)`,
      `   Includes: ${potItemsText}`,
    ];
    if (!sf.includeHotelTaxesInPot) {
      lines.push(`4. Hotel On-Site Taxes (room-based est.): ${C.formatSgd(standaloneTax)}`);
    }
    if (!sf.includeJrHokutoInPot) {
      lines.push(`4. JR Limited Express Hokuto (1/5 share): ${C.formatSgd(sf.standaloneJrPerPaxSGD)}`);
    }
    lines.push(
      `Rental Car + Driving Costs (fuel, HEP, tolls, parking): S$0`,
      `-----------------------------------------`,
      `ESTIMATED FULL TRIP TOTAL (${sib.name.toUpperCase()}): ${C.formatSgd(fullTotal)}`,
      `Pot Rule: ${sf.potBoundaryRule}`,
      `(Wear, Keep & Move: personal shopping, Apple Pay Suica/IC taps, travel insurance & eSIM are own pocket)`
    );
    return lines.join('\n');
  }

  function buildSiblingCopyText(sibId, ledger, app) {
    const C = global.TripDashboardCore;
    const s = app.state.settings;
    const sib = ledger.siblings[sibId];
    const sf = ledger.siblingFormula;
    const lines = [
      `Hokkaido + Tokyo 2027 | Settlement Summary for ${sib.name}`,
      `FX Reference: S$1 = ¥${ledger.fx}`,
      `-----------------------------------------`,
      `Projected Hotels (16 nts, 3+2 room-based): ${C.formatSgd(sib.projectedHotelSGD)}`,
      `Shared Trip Pot (1 share · ${sib.potFunded ? 'Funded' : 'Collect Aug/Sep 2027'}): ${C.formatJpy(sib.potContributionJPY)} (≈ ${C.formatSgd(sib.potContributionSGD)})`,
      `   Pot covers: ${sf.potIncludedItems.join(', ')}`,
      `   Rule: ${sf.potBoundaryRule}`,
      `Rental Car + Driving Costs: S$0`,
      `Projected Full Trip Total: ${C.formatSgd(sib.projectedTotalSGD)}`,
      ``,
      `CORE & NON-POT SETTLEMENT TO DATE:`,
      `• Your Fair Share of Logged Core/Custom Expenses: ${C.formatSgd(sib.actualFairShareSGD)}`,
      `• Less Paid Directly by You (Core/Custom): -${C.formatSgd(sib.paidDirectlySGD)}`,
    ];
    if (sib.potFrontedSGD > 0) {
      lines.push(`• Less Shared Pot Bills You Fronted (1:1 reimbursement): -${C.formatSgd(sib.potFrontedSGD)}`);
    }
    lines.push(`• Less Repayments Received: -${C.formatSgd(sib.repaidToMeSGD)}`);
    lines.push(
      `-----------------------------------------`,
      sib.netOwedToMeSGD >= 0
        ? `NET AMOUNT OWED TO ${s.meName.toUpperCase()}: ${C.formatSgd(sib.netOwedToMeSGD)}`
        : `NET REIMBURSEMENT (${s.meName} owes ${sib.name}): ${C.formatSgd(Math.abs(sib.netOwedToMeSGD))}`
    );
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
    const sp = ledger.sharedPot;
    const sf = ledger.siblingFormula;
    const pb = ledger.projectedBill || {};
    const breakdown = ledger.projectedBreakdown || [];
    const showHotelDetails = Boolean(app.ui && app.ui.showHotelBreakdown);
    const delta = C.toNum(ms.projectedDeltaVsBaselineSGD, 0);
    const deltaBadge = Math.abs(delta) < 0.01
      ? `<span class="text-inkMuted">On baseline (${C.formatSgd(ms.plannedTrueTotalSGD)})</span>`
      : delta < 0
        ? `<span class="font-semibold text-pine">-${C.formatSgd(Math.abs(delta))} vs baseline</span>`
        : `<span class="font-semibold text-maple">+${C.formatSgd(delta)} vs baseline</span>`;

    const expList = (app.state.expenses || []).slice().reverse();
    const payFilter = app.ui.expensePayFilter || 'ALL';
    const allocFilter = app.ui.expenseAllocFilter || 'ALL';
    const filteredExp = expList.filter((e) => {
      if (payFilter !== 'ALL' && e.PaymentMode !== payFilter) return false;
      if (allocFilter !== 'ALL' && C.getExpenseAllocationType(e) !== allocFilter) return false;
      return true;
    });
    const modes = app.state.paymentModes || C.DEFAULT_PAYMENT_MODES;
    const fxLocked = String(s.fxRateLocked || '').toUpperCase() === 'TRUE';
    const fxBadgeTxt = fxLocked
      ? `@ ¥${ledger.fx} / S$1 (Locked)`
      : `@ ¥${ledger.fx} / S$1${app.state.liveFxSource && app.state.liveFxSource !== 'Baseline' ? ' · Live' : ''}`;

    const potCfg = sp.config;
    const dt = potCfg.dayTypes;
    const cashBarPct = Math.max(0, Math.min(100, sp.actuals.cashPouchPctUsed));
    const cardBarPct = Math.max(0, Math.min(100, sp.actuals.cardPoolPctUsed));
    const potBarPct = Math.max(0, Math.min(100, sp.actuals.pctUsed));
    const potRemTone = sp.actuals.isOverrun
      ? 'text-maple'
      : (sp.actuals.pctUsed >= 80 ? 'text-amberWarm' : 'text-pine');

    const dayCheckInOptions = [
      `<option value="" ${potCfg.activeTripDayOverride === null ? 'selected' : ''}>Auto (${C.escHtml(sp.pace.isSimulated ? 'Live Date' : sp.pace.label)})</option>`,
    ];
    for (let d = 1; d <= 17; d++) {
      const rem = 17 - d + 1;
      const special = d === 14 ? ' · Tokyo Check-In' : d === 16 ? ' · Farewell Dinner' : d === 17 ? ' · Fly Home' : '';
      dayCheckInOptions.push(
        `<option value="${d}" ${potCfg.activeTripDayOverride === d ? 'selected' : ''}>Day ${d} (Oct ${14 + d}${special} · ${rem}d left)</option>`
      );
    }

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Quick Actions -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 4 · Room-Based 3+2 Split · Shared Trip Pot · Parents' Flights Self-Paid · Car 100% by ${C.escHtml(s.meName)}</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Budget, Shared Trip Pot &amp; Sibling Split</h2>
            <p class="text-sm text-inkSoft mt-1">Size your 5-person Shared Trip Pot pre-trip, track Cash Pouch vs. Card Pool live on-trip, and keep core Hotel, Flight, and Car splits 100% intact with zero double-counting.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="open-add-expense" data-alloc="shared_pot" class="px-4 py-2 rounded-full text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
              + Log Expense (Pot / Car / Split)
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
          <!-- PANEL A: MY TOTAL SPEND -->
          <section class="lg:col-span-6 rounded-2xl bg-white border border-stoneLine p-5 space-y-4 shadow-xs">
            <div class="flex items-start justify-between gap-2 pb-3 border-b border-stoneLine">
              <div>
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Tracker A · Personal &amp; Parents Coverage</span>
                <h3 class="font-serif text-xl font-medium text-ink mt-0.5">${C.escHtml(s.meName)}'s Total Spend</h3>
              </div>
              <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-pine-light text-pine border border-pine-border tabular-nums">${C.escHtml(fxBadgeTxt)}</span>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="rounded-xl bg-paper border border-stoneLine p-3.5">
                <div class="text-[10.5px] uppercase tracking-wider text-inkMuted">Projected Total Bill</div>
                <div class="font-serif text-2xl font-semibold text-ink tabular-nums mt-1">${C.formatSgd(ms.projectedTrueTotalSGD)}</div>
                <div class="text-[10.5px] mt-0.5 tabular-nums">${deltaBadge}</div>
                <div class="text-[11px] text-inkSoft mt-1.5 space-y-0.5 tabular-nums">
                  <div>My Share (incl. Car + 1 Pot): <strong class="text-ink">${C.formatSgd(ms.projectedMyOwnSGD)}</strong></div>
                  <div>Parents (${C.escHtml(s.parent1Name)}/${C.escHtml(s.parent2Name)} · incl. 2 Pot): <strong class="text-ink">${C.formatSgd(ms.projectedParentsCovSGD)}</strong></div>
                </div>
              </div>

              <div class="rounded-xl bg-pine-light/60 border border-pine-border p-3.5">
                <div class="text-[10.5px] uppercase tracking-wider text-pine">Actual Logged (Card/Cash)</div>
                <div class="font-serif text-2xl font-semibold text-pine tabular-nums mt-1">${C.formatSgd(ms.actualTrueTotalSGD)}</div>
                <div class="text-[10.5px] text-inkMuted mt-0.5 tabular-nums">Pot spent (5 pax): <strong class="text-ink">${C.formatSgd(sp.actuals.spentSGD)}</strong></div>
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
                <div class="font-semibold text-pine mt-0.5">-${C.formatSgd(ms.repaymentsReceivedSGD)}</div>
              </div>
              <div>
                <div class="text-[10px] uppercase text-inkMuted">Net Out-of-Pocket</div>
                <div class="font-semibold text-maple mt-0.5">${C.formatSgd(ms.myNetOutOfPocketSGD)}</div>
              </div>
            </div>
          </section>

          <!-- PANEL B: WHAT SIBLINGS OWE ME (MUSHED-POT CLEAN SETTLEMENT) -->
          <section class="lg:col-span-6 rounded-2xl bg-white border border-stoneLine p-5 space-y-4 shadow-xs">
            <div class="flex items-start justify-between gap-2 pb-3 border-b border-stoneLine">
              <div>
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-plum">Tracker B · Core &amp; Non-Pot Settlement</span>
                <h3 class="font-serif text-xl font-medium text-ink mt-0.5">What Siblings Owe ${C.escHtml(s.meName)}</h3>
              </div>
              <div class="text-right">
                <div class="text-[10px] uppercase text-inkMuted">Core Net Owed Now</div>
                <div class="font-serif text-xl font-semibold text-plum tabular-nums">${C.formatSgd(ledger.siblings.totalOwedToMeSGD)}</div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${[b2, sis].map((sib) => `
                <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5">
                      <span class="font-semibold text-sm text-ink">${C.escHtml(sib.name)}</span>
                      <span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${sib.potFunded ? 'bg-pine-light text-pine border border-pine-border' : 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'}">
                        ${sib.potFunded ? 'Pot Funded ✓' : `Pot ${C.formatJpy(sib.potContributionJPY)}`}
                      </span>
                    </div>
                    <button type="button" data-action="copy-sibling-summary" data-sib="${sib.id}" class="text-[11px] font-semibold text-pine hover:underline cursor-pointer">Copy PayNow</button>
                  </div>
                  <div class="font-serif text-2xl font-semibold ${sib.netOwedToMeSGD > 0 ? 'text-maple' : 'text-pine'} tabular-nums">
                    ${C.formatSgd(sib.netOwedToMeSGD)}
                  </div>
                  <div class="text-[11px] text-inkSoft space-y-0.5 tabular-nums">
                    <div>Projected Full Trip: <strong class="text-ink">${C.formatSgd(sib.projectedTotalSGD)}</strong> <span class="text-inkMuted">(Hotels ${C.formatSgd(sib.projectedHotelSGD)} + Pot ${C.formatJpy(sib.potContributionJPY)})</span></div>
                    <div>Logged Core/Custom Share: <strong class="text-ink">${C.formatSgd(sib.actualFairShareSGD)}</strong></div>
                    ${sib.potFrontedSGD > 0 ? `<div>Fronted Shared Pot Bills (1:1 reimbursement): <strong class="text-pine">-${C.formatSgd(sib.potFrontedSGD)}</strong></div>` : ''}
                    <div>Paid Directly / Repaid: <strong class="text-pine">-${C.formatSgd(sib.paidDirectlySGD + sib.repaidToMeSGD)}</strong></div>
                  </div>
                </div>
              `).join('')}
            </div>

            <div class="text-[11px] text-inkMuted bg-plum-light/50 border border-plum-border/60 rounded-xl px-3 py-2">
              <strong>Burn-to-Zero &amp; Hard Stop Accounting:</strong> No refunds for normal leftovers (1/5 refund only if a major ticket is cancelled and excess &gt; ~S$500 / ¥62,000). Card Pool swipes deduct in raw JPY below; if ${C.escHtml(s.bro2Name)} or ${C.escHtml(s.sisterName)} taps their own card for a Shared Pot bill, they receive a direct 1:1 reimbursement here. Once the pot hits ¥0, it goes negative and switches to pay-as-we-go or a simple end-of-trip split.
            </div>
          </section>
        </div>

        <!-- ================================================================ -->
        <!-- CRYSTAL-CLEAR POT BOUNDARY: "EAT & EXPERIENCE vs. WEAR, KEEP & MOVE" -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 shadow-xs space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-maple">Shared Trip Pot Boundary · JPY-Primary · Hard Stop at ¥0</span>
              <h3 class="font-serif text-lg sm:text-xl font-medium text-ink mt-0.5">"Eat &amp; Experience" vs. "Wear, Keep &amp; Move"</h3>
            </div>
            <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">Burn-to-Zero · Day 16 Finale Strictly Optional · Hard Stop at ¥0</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div class="rounded-xl bg-pine-light/55 border border-pine-border p-3.5 space-y-1">
              <div class="font-semibold text-pine uppercase tracking-wider text-[10.5px]">✓ In the Pot ("Eat &amp; Experience")</div>
              <p class="text-inkSoft leading-relaxed">
                All group meals, cafes, izakayas, street food, konbini runs, bottled drinks, and shared take-home food/snack boxes (Shiroi Koibito, LeTAO, Rokkatei, etc.); all group attractions &amp; entry tickets (incl. Tokyo DisneySea &amp; Hakodate Tram 1-Day Pass); plus Hotel on-site bath &amp; city taxes (est. ¥34,264) &amp; JR Hokuto Day 11 (¥9,770 × 5 = ¥48,850).
              </p>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-1">
              <div class="font-semibold text-ink uppercase tracking-wider text-[10.5px]">✕ Outside the Pot ("Wear, Keep &amp; Move")</div>
              <p class="text-inkSoft leading-relaxed">
                Personal shopping (clothes, streetwear, luxury/jewelry, bags, sneakers, electronics, skincare, anime merch, non-food souvenirs), personal local transit (Apple Pay Suica / IC card taps), travel insurance, eSIMs, plus 16-night Hotels and Flights (SIN-HND-CTS-HND-SIN).
              </p>
            </div>
            <div class="rounded-xl bg-amberWarm-light/50 border border-amberWarm-border p-3.5 space-y-1">
              <div class="font-semibold text-amberWarm uppercase tracking-wider text-[10.5px]">7-Day Hokkaido MPV &amp; Driving Costs (S$0 to Siblings)</div>
              <p class="text-inkSoft leading-relaxed">
                7-day Hokkaido MPV rental, fuel, HEP expressway pass, tolls, and parking are covered separately by ${C.escHtml(s.meName)} (S$0 line item for siblings &amp; parents; excluded from the Shared Trip Pot).
              </p>
            </div>
          </div>
          <div class="rounded-xl bg-sand/50 border border-stoneLine px-3.5 py-2 text-[11px] text-inkSoft leading-relaxed">
            <strong class="text-ink">Pot TnCs:</strong> Collect <strong>¥175,000/pax</strong> (¥875,000 total) 1 to 2 months before departure (Aug/Sep 2027; optional early transfer to lock FX). <strong>Hard Stop at ¥0:</strong> once the pot hits ¥0, balance goes negative and remaining meals switch to pay-as-we-go or simple split at trip end. <strong>Burn-to-Zero:</strong> no refunds for normal leftovers; Day 16 Ginza A5 Wagyu is strictly optional (only if excess remains at Day 14 Tokyo checkpoint). <strong>Cancellation Refund Floor:</strong> only if a major ticket (e.g. DisneySea) is cancelled and unspent excess exceeds ~S$500 (~¥62,000), refund a flat 1/5th split.
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- SHARED TRIP POT CONTROL CENTER (ESTIMATOR + CONTRIBUTION SETTER) -->
        <!-- ================================================================ -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <!-- LEFT CARD: PRE-TRIP SHARED POT ESTIMATOR -->
          <section class="lg:col-span-7 rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs min-w-0">
            <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 pb-3 border-b border-stoneLine">
              <div class="min-w-0">
                <span class="text-[10.5px] uppercase tracking-wider font-semibold text-maple">Shared Trip Pot · Step 1 (Pre-Trip Sizing)</span>
                <div class="flex flex-wrap items-center gap-2 mt-0.5">
                  <h3 class="font-serif text-xl font-medium text-ink">Pre-Trip Pot Cost Estimator</h3>
                  <button type="button" data-action="pot-reset-defaults" class="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-sand hover:bg-stoneLine/70 text-inkSoft cursor-pointer whitespace-nowrap" title="Reset pot estimator to finalized defaults (S$860/pax day-type food, 17 attractions = ¥38,200/pax, ¥175,000/pax pot, ¥120,000 cash pouch)">Reset Defaults</button>
                </div>
              </div>
              <div class="text-left sm:text-right tabular-nums shrink-0">
                <div class="text-[10px] uppercase text-inkMuted">Estimated Need / Pax</div>
                <div class="font-serif text-xl font-semibold text-ink">${C.formatJpy(sp.estimate.perPaxJPY)} <span class="text-xs font-sans font-normal text-inkMuted">(≈ ${C.formatSgd(sp.estimate.perPaxSGD)})</span></div>
              </div>
            </div>

            <!-- 1A. Food, Drinks & Snacks Base -->
            <div class="rounded-xl bg-paper border border-stoneLine p-3 sm:p-3.5 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-xs font-semibold text-ink">1. Food, Drinks, Konbini &amp; Shared Snack Boxes (17 Days)</div>
                  <div class="text-[11px] text-inkMuted">Finalized Day-Type base = S$860/pax (S$4,300 all 5), or toggle Flat Target.</div>
                </div>
                <div class="inline-flex rounded-lg bg-sand p-0.5 border border-stoneLine text-[11px] font-semibold shrink-0">
                  <button type="button" data-action="pot-food-mode" data-mode="flat" class="px-2.5 py-1 rounded-md cursor-pointer transition-colors ${sp.food.mode === 'flat' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">Flat Target</button>
                  <button type="button" data-action="pot-food-mode" data-mode="day_types" class="px-2.5 py-1 rounded-md cursor-pointer transition-colors ${sp.food.mode === 'day_types' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">Day-Type Breakdown</button>
                </div>
              </div>

              ${sp.food.mode === 'flat' ? `
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-white rounded-xl border border-stoneLine p-3">
                  <label class="flex flex-wrap items-center justify-between sm:justify-start gap-2 text-xs">
                    <span class="font-medium text-inkSoft">Flat Food, Drinks &amp; Snacks / Pax (SGD):</span>
                    <input type="number" step="10" min="0" data-pot-input="flatFoodPerPaxSGD" value="${sp.food.flatPerPaxSGD}" class="w-24 px-2.5 py-1.5 rounded-lg bg-paper border border-stoneLine font-semibold text-ink tabular-nums text-right" />
                  </label>
                  <div class="text-xs text-inkSoft tabular-nums">
                    5 Adults: <strong class="text-ink">${C.formatSgd(sp.food.activeTotalSGD)}</strong> <span class="text-inkMuted">(${C.formatJpy(sp.food.activeTotalJPY)})</span>
                  </div>
                </div>
              ` : `
                <!-- Mobile Stacked Day-Type Breakdown (< sm) - Zero horizontal overflow or narrow wrapping -->
                <div class="sm:hidden rounded-xl bg-white border border-stoneLine divide-y divide-stoneLine/60 text-xs tabular-nums overflow-hidden">
                  <div class="p-2.5 space-y-1.5">
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="font-medium text-ink">Full eating days</span>
                      <strong class="text-ink shrink-0">${C.formatSgd(dt.fullDays.count * dt.fullDays.rateSGD)}</strong>
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] text-inkMuted">
                      <input type="number" min="0" max="17" data-pot-input="dt_fullDays_count" value="${dt.fullDays.count}" aria-label="Full eating days count" class="w-14 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>days × S$</span>
                      <input type="number" step="5" min="0" data-pot-input="dt_fullDays_rateSGD" value="${dt.fullDays.rateSGD}" aria-label="Full eating days SGD rate" class="w-16 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>/day</span>
                    </div>
                  </div>
                  <div class="p-2.5 space-y-1.5">
                    <div class="flex items-baseline justify-between gap-2">
                      <div>
                        <span class="font-medium text-ink">Breakfast-included days</span>
                        <span class="text-[10.5px] text-inkMuted"> (Furano BF)</span>
                      </div>
                      <strong class="text-ink shrink-0">${C.formatSgd(dt.bfDays.count * dt.bfDays.rateSGD)}</strong>
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] text-inkMuted">
                      <input type="number" min="0" max="17" data-pot-input="dt_bfDays_count" value="${dt.bfDays.count}" aria-label="Breakfast-included days count" class="w-14 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>days × S$</span>
                      <input type="number" step="5" min="0" data-pot-input="dt_bfDays_rateSGD" value="${dt.bfDays.rateSGD}" aria-label="Breakfast-included days SGD rate" class="w-16 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>/day</span>
                    </div>
                  </div>
                  <div class="p-2.5 space-y-1.5">
                    <div class="flex items-baseline justify-between gap-2">
                      <div>
                        <span class="font-medium text-ink">Half-board resort days</span>
                        <span class="text-[10.5px] text-inkMuted"> (Tamanoyu + Nonokaze)</span>
                      </div>
                      <strong class="text-ink shrink-0">${C.formatSgd(dt.hbDays.count * dt.hbDays.rateSGD)}</strong>
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] text-inkMuted">
                      <input type="number" min="0" max="17" data-pot-input="dt_hbDays_count" value="${dt.hbDays.count}" aria-label="Half-board resort days count" class="w-14 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>days × S$</span>
                      <input type="number" step="5" min="0" data-pot-input="dt_hbDays_rateSGD" value="${dt.hbDays.rateSGD}" aria-label="Half-board resort days SGD rate" class="w-16 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>/day</span>
                    </div>
                  </div>
                  <div class="p-2.5 space-y-1.5">
                    <div class="flex items-baseline justify-between gap-2">
                      <div>
                        <span class="font-medium text-ink">Flight days</span>
                        <span class="text-[10.5px] text-inkMuted"> (Oct 15 &amp; Oct 31 total)</span>
                      </div>
                      <strong class="text-ink shrink-0">${C.formatSgd(dt.flightDays.totalSGD)}</strong>
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] text-inkMuted">
                      <input type="number" min="0" max="17" data-pot-input="dt_flightDays_count" value="${dt.flightDays.count}" aria-label="Flight days count" class="w-14 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>days · S$</span>
                      <input type="number" step="5" min="0" data-pot-input="dt_flightDays_totalSGD" value="${dt.flightDays.totalSGD}" aria-label="Flight days total SGD" class="w-16 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink" />
                      <span>total</span>
                    </div>
                  </div>
                  <div class="p-2.5 space-y-1.5 bg-pine-light/20">
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="font-medium text-ink">Konbini / Street Snacks / Take-Home Food Buffer</span>
                      <strong class="text-pine shrink-0">${C.formatSgd(sp.food.snackBufferSGD)}</strong>
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] text-inkMuted">
                      <span>Trip buffer: S$</span>
                      <input type="number" step="10" min="0" data-pot-input="dt_snackBufferSGD" value="${sp.food.snackBufferSGD}" aria-label="Snack buffer SGD per pax" class="w-20 px-2 py-1 rounded bg-white border border-stoneLine text-right font-medium text-ink" />
                      <span>/pax</span>
                    </div>
                  </div>
                  <div class="p-2.5 bg-sand/40 flex flex-wrap items-center justify-between gap-1.5 font-semibold">
                    <div>
                      <span class="text-ink">Food &amp; Snacks Total</span>
                      <span class="ml-1 ${sp.food.dayTypesTotalDays === 17 ? 'text-pine' : 'text-amberWarm'}">(${sp.food.dayTypesTotalDays}/17d)</span>
                    </div>
                    <div class="text-right">
                      <span class="text-pine">${C.formatSgd(sp.food.activePerPaxSGD)}/pax</span>
                      <span class="font-normal text-inkMuted text-[11px]"> · 5 pax ${C.formatSgd(sp.food.activeTotalSGD)}</span>
                    </div>
                  </div>
                </div>

                <!-- Desktop / Tablet 4-Column Day-Type Table (sm+) -->
                <div class="hidden sm:block rounded-xl bg-white border border-stoneLine overflow-x-auto text-xs tabular-nums">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr class="bg-sand/50 border-b border-stoneLine text-[10px] uppercase tracking-wider text-inkMuted">
                        <th class="py-1.5 px-2.5">Day Type / Buffer</th>
                        <th class="py-1.5 px-2 text-right">Days</th>
                        <th class="py-1.5 px-2 text-right">Rate (SGD)</th>
                        <th class="py-1.5 px-2.5 text-right">Subtotal / Pax</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-stoneLine/60">
                      <tr>
                        <td class="py-1.5 px-2.5 font-medium text-ink">Full eating days</td>
                        <td class="py-1.5 px-2 text-right"><input type="number" min="0" max="17" data-pot-input="dt_fullDays_count" value="${dt.fullDays.count}" class="w-14 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /></td>
                        <td class="py-1.5 px-2 text-right whitespace-nowrap"><input type="number" step="5" min="0" data-pot-input="dt_fullDays_rateSGD" value="${dt.fullDays.rateSGD}" class="w-16 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /> <span class="text-inkMuted">/d</span></td>
                        <td class="py-1.5 px-2.5 text-right font-semibold whitespace-nowrap">${C.formatSgd(dt.fullDays.count * dt.fullDays.rateSGD)}</td>
                      </tr>
                      <tr>
                        <td class="py-1.5 px-2.5 font-medium text-ink">Breakfast-included days <span class="text-[10.5px] text-inkMuted">(Furano BF)</span></td>
                        <td class="py-1.5 px-2 text-right"><input type="number" min="0" max="17" data-pot-input="dt_bfDays_count" value="${dt.bfDays.count}" class="w-14 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /></td>
                        <td class="py-1.5 px-2 text-right whitespace-nowrap"><input type="number" step="5" min="0" data-pot-input="dt_bfDays_rateSGD" value="${dt.bfDays.rateSGD}" class="w-16 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /> <span class="text-inkMuted">/d</span></td>
                        <td class="py-1.5 px-2.5 text-right font-semibold whitespace-nowrap">${C.formatSgd(dt.bfDays.count * dt.bfDays.rateSGD)}</td>
                      </tr>
                      <tr>
                        <td class="py-1.5 px-2.5 font-medium text-ink">Half-board resort days <span class="text-[10.5px] text-inkMuted">(Tamanoyu + Nonokaze)</span></td>
                        <td class="py-1.5 px-2 text-right"><input type="number" min="0" max="17" data-pot-input="dt_hbDays_count" value="${dt.hbDays.count}" class="w-14 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /></td>
                        <td class="py-1.5 px-2 text-right whitespace-nowrap"><input type="number" step="5" min="0" data-pot-input="dt_hbDays_rateSGD" value="${dt.hbDays.rateSGD}" class="w-16 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /> <span class="text-inkMuted">/d</span></td>
                        <td class="py-1.5 px-2.5 text-right font-semibold whitespace-nowrap">${C.formatSgd(dt.hbDays.count * dt.hbDays.rateSGD)}</td>
                      </tr>
                      <tr>
                        <td class="py-1.5 px-2.5 font-medium text-ink">Flight days <span class="text-[10.5px] text-inkMuted">(Oct 15 &amp; Oct 31 total)</span></td>
                        <td class="py-1.5 px-2 text-right"><input type="number" min="0" max="17" data-pot-input="dt_flightDays_count" value="${dt.flightDays.count}" class="w-14 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /></td>
                        <td class="py-1.5 px-2 text-right whitespace-nowrap"><input type="number" step="5" min="0" data-pot-input="dt_flightDays_totalSGD" value="${dt.flightDays.totalSGD}" class="w-16 px-1.5 py-1 rounded bg-paper border border-stoneLine text-right" /> <span class="text-inkMuted">tot</span></td>
                        <td class="py-1.5 px-2.5 text-right font-semibold whitespace-nowrap">${C.formatSgd(dt.flightDays.totalSGD)}</td>
                      </tr>
                      <tr class="bg-pine-light/20">
                        <td class="py-1.5 px-2.5 font-medium text-ink">Konbini / Street Snacks / Take-Home Food Buffer</td>
                        <td class="py-1.5 px-2 text-right text-inkMuted">Trip</td>
                        <td class="py-1.5 px-2 text-right whitespace-nowrap"><input type="number" step="10" min="0" data-pot-input="dt_snackBufferSGD" value="${sp.food.snackBufferSGD}" class="w-16 px-1.5 py-1 rounded bg-white border border-stoneLine text-right" /> <span class="text-inkMuted">/pax</span></td>
                        <td class="py-1.5 px-2.5 text-right font-semibold text-pine whitespace-nowrap">${C.formatSgd(sp.food.snackBufferSGD)}</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr class="bg-sand/40 border-t border-stoneLine font-semibold">
                        <td class="py-1.5 px-2.5">Food &amp; Snacks Base Total</td>
                        <td class="py-1.5 px-2 text-right ${sp.food.dayTypesTotalDays === 17 ? 'text-pine' : 'text-amberWarm'} whitespace-nowrap">${sp.food.dayTypesTotalDays}/17d</td>
                        <td class="py-1.5 px-2 text-right text-inkMuted whitespace-nowrap">5 pax: ${C.formatSgd(sp.food.activeTotalSGD)}</td>
                        <td class="py-1.5 px-2.5 text-right text-pine whitespace-nowrap">${C.formatSgd(sp.food.activePerPaxSGD)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              `}
            </div>

            <!-- 1B. Editable Attractions List (Wanderlog + Pre-Seeded Toggleable Simulator) -->
            <div class="rounded-xl bg-paper border border-stoneLine p-3 sm:p-3.5 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-xs font-semibold text-ink">2. Group Attractions &amp; Activities (${sp.attractions.includedCount}/${sp.attractions.visibleItems.length} active)</div>
                  <div class="text-[11px] text-inkMuted">Toggle big-ticket items like Tokyo DisneySea on/off, or switch to Wanderlog-Only once your itinerary fills out.</div>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <div class="inline-flex rounded-lg bg-sand p-0.5 border border-stoneLine text-[10.5px] font-semibold">
                    <button type="button" data-action="pot-attr-mode" data-mode="all" class="px-2 py-1 rounded cursor-pointer ${sp.attractions.sourceMode === 'all' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">Starter + Wanderlog</button>
                    <button type="button" data-action="pot-attr-mode" data-mode="wanderlog_only" class="px-2 py-1 rounded cursor-pointer ${sp.attractions.sourceMode === 'wanderlog_only' ? 'bg-ink text-paper' : 'text-inkSoft hover:text-ink'}">Wanderlog Only (${sp.attractions.wanderlogCount})</button>
                  </div>
                  <button type="button" data-action="pot-sync-wanderlog" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-stoneLine hover:bg-sand text-pine cursor-pointer whitespace-nowrap" title="Pull newly synced sight stops from Module 3 Itinerary">
                    ↻ Sync Wanderlog
                  </button>
                </div>
              </div>

              <div class="rounded-xl bg-white border border-stoneLine divide-y divide-stoneLine/60 max-h-72 sm:max-h-64 overflow-y-auto rail-scroll text-xs">
                ${sp.attractions.visibleItems.length === 0 ? `
                  <div class="p-4 text-center text-inkMuted italic">
                    No Wanderlog sightseeing stops synced yet. Click <strong>Starter + Wanderlog</strong> to simulate with pre-seeded stops, or add items below.
                  </div>
                ` : sp.attractions.visibleItems.map((item) => {
                  const srcBadge = item.source === 'wanderlog'
                    ? '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-pine-light text-pine border border-pine-border whitespace-nowrap">Wanderlog</span>'
                    : item.source === 'starter'
                      ? '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-sand text-inkMuted border border-stoneLine whitespace-nowrap">Starter</span>'
                      : '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-plum-light text-plum border border-plum-border whitespace-nowrap">Custom</span>';
                  return `
                    <div class="px-2.5 py-2.5 sm:py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${item.included ? '' : 'opacity-60 bg-paper/50'}">
                      <label class="flex items-start sm:items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input type="checkbox" data-pot-attr-toggle="${C.escHtml(item.id)}" ${item.included ? 'checked' : ''} class="mt-0.5 sm:mt-0 w-4 h-4 rounded accent-[#2E5A47] shrink-0 cursor-pointer" />
                        <div class="min-w-0 flex-1">
                          <div class="font-medium text-ink leading-snug sm:truncate ${item.included ? '' : 'line-through text-inkSoft'}">${C.escHtml(item.name)}</div>
                          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-inkMuted mt-0.5">
                            ${item.day ? `<span class="whitespace-nowrap">Day ${item.day}</span>` : ''}
                            ${item.area ? `<span class="whitespace-nowrap">· ${C.escHtml(item.area)}</span>` : ''}
                            ${srcBadge}
                          </div>
                        </div>
                      </label>
                      <div class="flex items-center justify-between sm:justify-end gap-1.5 pl-6 sm:pl-0 shrink-0 tabular-nums">
                        <div class="flex items-center gap-1.5">
                          <select data-pot-attr-currency="${C.escHtml(item.id)}" class="px-1.5 py-1 rounded bg-paper border border-stoneLine text-[11px] font-medium text-ink">
                            <option value="JPY" ${item.currency === 'JPY' ? 'selected' : ''}>¥</option>
                            <option value="SGD" ${item.currency === 'SGD' ? 'selected' : ''}>S$</option>
                          </select>
                          <input type="number" min="0" step="${item.currency === 'JPY' ? '100' : '1'}" data-pot-attr-cost="${C.escHtml(item.id)}" value="${item.costPerPax}" class="w-24 sm:w-20 px-2 py-1 rounded bg-paper border border-stoneLine text-right font-medium text-ink text-[11.5px]" aria-label="Per person cost for ${C.escHtml(item.name)}" />
                        </div>
                        <div class="flex items-center gap-1.5">
                          <span class="min-w-[3.75rem] text-right text-[11px] text-inkMuted">${C.formatSgd(item.perPaxSGD)}</span>
                          <button type="button" data-action="pot-delete-attr" data-id="${C.escHtml(item.id)}" class="text-inkMuted hover:text-maple px-1.5 py-0.5 cursor-pointer" title="Remove attraction">✕</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>

              <!-- Inline Quick Add Attraction Form -->
              <form id="pot-add-attr-form" class="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                <input name="name" type="text" placeholder="Add attraction (e.g. Asahiyama Zoo, Shibuya Sky)" class="w-full sm:flex-1 sm:min-w-[160px] px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine text-ink" required />
                <div class="flex items-center gap-1.5 w-full sm:w-auto">
                  <select name="currency" class="px-2 py-1.5 rounded-lg bg-white border border-stoneLine text-ink shrink-0">
                    <option value="JPY">JPY (¥)</option>
                    <option value="SGD">SGD (S$)</option>
                  </select>
                  <input name="costPerPax" type="number" min="0" step="100" placeholder="Cost / pax" class="flex-1 sm:flex-none sm:w-24 px-2.5 py-1.5 rounded-lg bg-white border border-stoneLine tabular-nums text-right" required />
                  <button type="submit" class="px-3 py-1.5 rounded-lg bg-pine hover:bg-pine-dark text-white font-semibold cursor-pointer whitespace-nowrap shrink-0">+ Add</button>
                </div>
              </form>

              <div class="flex flex-wrap justify-between items-center gap-1 text-xs pt-1 border-t border-stoneLine/70 tabular-nums">
                <span class="text-inkSoft">Active Attractions Subtotal (${sp.attractions.includedCount} checked):</span>
                <strong class="text-ink">${C.formatSgd(sp.attractions.totalPerPaxSGD)}/pax <span class="font-normal text-inkMuted">(${C.formatJpy(sp.attractions.totalPerPaxJPY)} · 5 pax: ${C.formatSgd(sp.attractions.total5PaxSGD)})</span></strong>
              </div>
            </div>

            <!-- 1C. Fixed Group Items Toggles (Hotel Onsite Taxes & JR Hokuto) -->
            <div class="rounded-xl bg-paper border border-stoneLine p-3 sm:p-3.5 space-y-2.5">
              <div class="text-xs font-semibold text-ink">3. Fold Fixed Group Items into Shared Trip Pot (Zero Double-Counting)</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs tabular-nums">
                <label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border ${sp.fixedItems.includeHotelTaxes ? 'border-pine bg-pine-light/30' : 'border-stoneLine'} cursor-pointer">
                  <input type="checkbox" data-pot-toggle="includeHotelTaxesInPot" ${sp.fixedItems.includeHotelTaxes ? 'checked' : ''} class="mt-0.5 w-4 h-4 rounded accent-[#2E5A47] shrink-0 cursor-pointer" />
                  <div class="min-w-0">
                    <div class="font-semibold text-ink">Hotel On-Site Bath &amp; City Taxes</div>
                    <div class="text-[11px] text-inkSoft mt-0.5">${C.formatSgd(sp.fixedItems.taxesPerPaxSGD)}/pax · Total ${C.formatJpy(sp.fixedItems.taxesTotalJPY)} (${C.formatSgd(sp.fixedItems.taxesTotalSGD)})</div>
                    <div class="text-[10px] text-inkMuted mt-0.5">${sp.fixedItems.includeHotelTaxes ? 'Folded into Pot (standalone Taxes row = S$0)' : 'Outside Pot (room-based split in Bill table)'}</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border ${sp.fixedItems.includeJrHokuto ? 'border-pine bg-pine-light/30' : 'border-stoneLine'} cursor-pointer">
                  <input type="checkbox" data-pot-toggle="includeJrHokutoInPot" ${sp.fixedItems.includeJrHokuto ? 'checked' : ''} class="mt-0.5 w-4 h-4 rounded accent-[#2E5A47] shrink-0 cursor-pointer" />
                  <div class="min-w-0">
                    <div class="font-semibold text-ink">JR Limited Express Hokuto</div>
                    <div class="text-[11px] text-inkSoft mt-0.5">${C.formatSgd(sp.fixedItems.jrPerPaxSGD)}/pax · ¥9,770 × 5 = ${C.formatJpy(sp.fixedItems.jrTotalJPY)}</div>
                    <div class="text-[10px] text-inkMuted mt-0.5">${sp.fixedItems.includeJrHokuto ? 'Folded into Pot (standalone JR row = S$0)' : 'Outside Pot (5-way split in Bill table)'}</div>
                  </div>
                </label>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stoneLine/70 text-xs tabular-nums">
                <span class="font-semibold text-ink">Total Estimated Pot (Food + Attractions${sp.fixedItems.includeHotelTaxes ? ' + Taxes' : ''}${sp.fixedItems.includeJrHokuto ? ' + JR' : ''}):</span>
                <span class="font-serif text-base font-semibold text-pine">${C.formatJpy(sp.estimate.perPaxJPY)}/pax · All 5: ${C.formatJpy(sp.estimate.totalJPY)} <span class="font-sans text-[11px] font-normal text-inkMuted">(≈ ${C.formatSgd(sp.estimate.totalSGD)})</span></span>
              </div>
            </div>
          </section>

          <!-- RIGHT CARD: PER-PERSON CONTRIBUTION SETTER & FUNDING SUMMARY (JPY-PRIMARY) -->
          <section class="lg:col-span-5 rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs flex flex-col justify-between min-w-0">
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-2 pb-3 border-b border-stoneLine">
                <div class="min-w-0">
                  <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Shared Trip Pot · Step 2 (JPY Pot Sizing)</span>
                  <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Contribution &amp; Funding Summary</h3>
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-sand text-inkSoft border border-stoneLine shrink-0 whitespace-nowrap">JPY Primary</span>
              </div>

              <!-- Editable Per-Person Contribution (JPY Primary) + Quick Pills + Match Nearest ¥5,000 -->
              <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <label class="text-xs font-semibold text-ink">Per-Person Contribution (JPY)</label>
                  <button type="button" data-action="pot-match-5000" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
                    Match Estimate (Nearest ¥5,000 → ${C.formatJpy(sp.estimate.matchedRound5000JPY)})
                  </button>
                </div>
                <div class="flex items-center gap-2">
                  <div class="relative flex-1">
                    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-inkMuted">¥</span>
                    <input type="number" step="5000" min="0" data-pot-input="perPersonContributionJPY" value="${sp.funding.perPaxJPY}" class="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-stoneLine font-serif text-xl font-semibold text-ink tabular-nums" />
                  </div>
                  <div class="text-right tabular-nums text-xs text-inkMuted shrink-0">
                    <div>≈ <strong class="text-ink">${C.formatSgd(sp.funding.perPaxSGD)}</strong></div>
                    <div>per adult (@ ¥${ledger.fx})</div>
                  </div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${[160000, 170000, 175000, 185000].map((amt) => `
                    <button type="button" data-action="pot-set-contrib-jpy" data-amount="${amt}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer tabular-nums ${sp.funding.perPaxJPY === amt ? 'bg-ink text-paper border-ink' : 'bg-white text-inkSoft border-stoneLine hover:border-ink/40'}">
                      ¥${(amt / 1000).toLocaleString('en-US')}k
                    </button>
                  `).join('')}
                </div>
              </div>

              <!-- Total 5-Person Funded Pot (JPY Primary + Live SGD Equivalent) -->
              <div class="rounded-xl bg-pine-light/60 border border-pine-border p-4 tabular-nums">
                <div class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">Total 5-Person Funded Pot (JPY Locked)</div>
                <div class="flex flex-wrap items-baseline justify-between gap-2 mt-1">
                  <div class="font-serif text-3xl font-semibold text-ink">${C.formatJpy(sp.funding.totalPotJPY)}</div>
                  <div class="font-serif text-xl font-semibold text-pine">≈ ${C.formatSgd(sp.funding.totalPotSGD)}</div>
                </div>
                <div class="text-[11px] text-inkSoft mt-1">Collect 1 to 2 months pre-departure (Aug/Sep 2027) · Optional early transfer to lock FX · Live S$1 = ¥${ledger.fx}</div>
              </div>

              <!-- Funding Shares (QY=1, CY=1, ZY=3 [Own + Parents]) -->
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs tabular-nums">
                <div class="rounded-xl bg-paper border border-stoneLine p-2.5 space-y-1">
                  <div class="text-[10px] uppercase font-semibold text-plum leading-snug">${C.escHtml(s.sisterName)} · 1 Share</div>
                  <div class="font-serif text-lg font-semibold text-ink">${C.formatJpy(sp.funding.shares.qyJPY)}</div>
                  <div class="text-[10.5px] text-inkMuted">≈ ${C.formatSgd(sp.funding.shares.qySGD)}</div>
                  <label class="inline-flex items-center gap-1.5 text-[10.5px] text-inkSoft cursor-pointer pt-0.5">
                    <input type="checkbox" data-pot-toggle="qyFunded" ${sp.funding.qyFunded ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#2E5A47] cursor-pointer" />
                    <span>${sp.funding.qyFunded ? 'Funded ✓' : 'Mark funded'}</span>
                  </label>
                </div>
                <div class="rounded-xl bg-paper border border-stoneLine p-2.5 space-y-1">
                  <div class="text-[10px] uppercase font-semibold text-inkSoft leading-snug">${C.escHtml(s.bro2Name)} · 1 Share</div>
                  <div class="font-serif text-lg font-semibold text-ink">${C.formatJpy(sp.funding.shares.cyJPY)}</div>
                  <div class="text-[10.5px] text-inkMuted">≈ ${C.formatSgd(sp.funding.shares.cySGD)}</div>
                  <label class="inline-flex items-center gap-1.5 text-[10.5px] text-inkSoft cursor-pointer pt-0.5">
                    <input type="checkbox" data-pot-toggle="cyFunded" ${sp.funding.cyFunded ? 'checked' : ''} class="w-3.5 h-3.5 accent-[#2E5A47] cursor-pointer" />
                    <span>${sp.funding.cyFunded ? 'Funded ✓' : 'Mark funded'}</span>
                  </label>
                </div>
                <div class="col-span-2 sm:col-span-1 rounded-xl bg-pine-light/40 border border-pine-border p-2.5 space-y-1">
                  <div class="text-[10px] uppercase font-semibold text-pine leading-snug">${C.escHtml(s.meName)} · 3 Shares</div>
                  <div class="font-serif text-lg font-semibold text-pine">${C.formatJpy(sp.funding.shares.zyTotalJPY)}</div>
                  <div class="text-[10.5px] text-inkSoft">≈ ${C.formatSgd(sp.funding.shares.zyTotalSGD)} (Own + Parents)</div>
                </div>
              </div>

              <!-- Projected Buffer vs. Shortfall (Day 16 Finale Strictly Optional) -->
              <div class="rounded-xl border p-3.5 tabular-nums ${sp.funding.isShortfall ? 'bg-maple/10 border-maple/40' : 'bg-pine-light/50 border-pine-border'}">
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span class="font-semibold ${sp.funding.isShortfall ? 'text-maple' : 'text-pine'}">
                    ${sp.funding.isShortfall ? 'Projected Shortfall vs. Estimates' : 'Projected Pot Buffer (Optional Day 14/16 Headroom)'}
                  </span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 whitespace-nowrap ${sp.funding.isShortfall ? 'bg-maple text-white' : 'bg-pine text-white'}">
                    ${sp.funding.isShortfall ? 'Under-funded' : 'Cushion OK'}
                  </span>
                </div>
                <div class="grid grid-cols-2 gap-2 mt-2 text-xs">
                  <div>
                    <div class="text-[10px] uppercase text-inkMuted">Per Person</div>
                    <div class="font-semibold ${sp.funding.isShortfall ? 'text-maple' : 'text-pine'}">
                      ${sp.funding.finaleBufferPerPaxJPY >= 0 ? '+' : '-'}${C.formatJpy(Math.abs(sp.funding.finaleBufferPerPaxJPY))}
                      <span class="font-normal text-inkSoft">(${sp.funding.finaleBufferPerPaxSGD >= 0 ? '+' : '-'}${C.formatSgd(Math.abs(sp.funding.finaleBufferPerPaxSGD))})</span>
                    </div>
                  </div>
                  <div>
                    <div class="text-[10px] uppercase text-inkMuted">All 5 Adults</div>
                    <div class="font-semibold ${sp.funding.isShortfall ? 'text-maple' : 'text-pine'}">
                      ${sp.funding.finaleBufferTotalJPY >= 0 ? '+' : '-'}${C.formatJpy(Math.abs(sp.funding.finaleBufferTotalJPY))}
                      <span class="font-normal text-inkSoft">(${sp.funding.finaleBufferTotalSGD >= 0 ? '+' : '-'}${C.formatSgd(Math.abs(sp.funding.finaleBufferTotalSGD))})</span>
                    </div>
                  </div>
                </div>
                <div class="text-[10.5px] text-inkSoft mt-1.5">
                  ${sp.funding.isShortfall
                    ? 'Raise JPY contribution or trim estimates so the pot comfortably covers food, attractions, taxes & JR Hokuto.'
                    : 'Burn-to-Zero: no refunds for normal leftovers. Optional Day 16 Ginza A5 Wagyu is only triggered if excess remains at Day 14.'}
                </div>
              </div>

              <!-- Physical Cash Pouch (¥100k-¥120k) vs. Card Pool Remainder -->
              <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2.5 text-xs tabular-nums">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-semibold text-ink">Physical Cash Pouch vs. Card Pool Split</span>
                  <div class="flex items-center gap-1.5">
                    ${[100000, 120000].map((cAmt) => `
                      <button type="button" data-action="pot-set-cash-target" data-amount="${cAmt}" class="px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${sp.pools.cashPouchTargetJPY === cAmt ? 'bg-ink text-paper border-ink' : 'bg-white text-inkSoft border-stoneLine hover:border-ink/40'}">
                        ¥${(cAmt / 1000)}k
                      </button>
                    `).join('')}
                    ${ledger.fxLockinsSummary.cashJpyTotal > 0 ? `
                      <button type="button" data-action="pot-sync-cash-fx" class="text-[10px] font-semibold text-pine hover:underline cursor-pointer">
                        Sync FX (${C.formatJpy(ledger.fxLockinsSummary.cashJpyTotal)})
                      </button>
                    ` : ''}
                  </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div class="rounded-lg bg-white border ${sp.pools.cashPouchExceedsPot ? 'border-maple' : 'border-stoneLine'} p-2.5">
                    <label class="block text-[10px] uppercase text-inkMuted">Physical Cash Pouch (JPY)</label>
                    <input type="number" step="10000" min="0" data-pot-input="cashPouchTargetJPY" value="${sp.pools.cashPouchTargetJPY}" class="mt-1 w-full px-2 py-1 rounded bg-paper border border-stoneLine font-semibold text-ink text-sm tabular-nums" />
                    <div class="text-[10.5px] text-inkMuted mt-1">≈ ${C.formatSgd(sp.pools.cashPouchTargetSGD)} · Konbini, stalls, rural cash &amp; onsen taxes (manual note count)</div>
                  </div>
                  <div class="rounded-lg bg-white border border-stoneLine p-2.5">
                    <label class="block text-[10px] uppercase text-inkMuted">Card Pool Remainder (Raw JPY)</label>
                    <div class="font-serif text-lg font-semibold ${sp.pools.cardPoolTargetJPY < 0 ? 'text-maple' : 'text-ink'} mt-1">${C.formatJpy(sp.pools.cardPoolTargetJPY)}</div>
                    <div class="text-[10.5px] text-inkMuted mt-1">≈ ${C.formatSgd(sp.pools.cardPoolTargetSGD)} · Multi-card raw JPY receipts (ZY absorbs bank FX fees for miles)</div>
                  </div>
                </div>
                ${sp.pools.cashPouchExceedsPot ? `<div class="text-[11px] font-semibold text-maple">Cash Pouch exceeds Total Pot. Lower Cash Pouch JPY or raise Per-Person Contribution.</div>` : ''}
              </div>
            </div>
          </section>
        </div>

        <!-- ================================================================ -->
        <!-- ON-TRIP LIVE POT TRACKER (MANUAL CASH COUNT + RAW JPY CARD POOL) -->
        <!-- ================================================================ -->
        <section class="rounded-2xl bg-white border border-stoneLine p-4 sm:p-5 space-y-4 shadow-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-stoneLine">
            <div>
              <span class="text-[10.5px] uppercase tracking-wider font-semibold text-pine">On-Trip Live Pot Tracker · JPY Primary · Hard Stop at ¥0</span>
              <h3 class="font-serif text-xl font-medium text-ink mt-0.5">Live Pot Balance, Note Count &amp; Daily Pace</h3>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <label class="inline-flex items-center gap-1.5 text-inkSoft">
                <span>Trip Day Check-In:</span>
                <select data-pot-select="activeTripDayOverride" class="px-2.5 py-1.5 rounded-xl bg-paper border border-stoneLine font-medium text-ink text-xs">
                  ${dayCheckInOptions.join('')}
                </select>
              </label>
              <button type="button" data-action="open-add-expense" data-alloc="shared_pot" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine hover:bg-pine-dark text-white cursor-pointer">
                + Log Card Pot Swipe (JPY)
              </button>
            </div>
          </div>

          <!-- Top 4 Pot KPI Cards (JPY Primary, Live SGD Secondary; Negative Allowed on Overrun) -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5">
              <div class="text-[10px] uppercase tracking-wider text-inkMuted">Total Funded Pot</div>
              <div class="font-serif text-xl font-semibold text-ink mt-1">${C.formatJpy(sp.funding.totalPotJPY)}</div>
              <div class="text-[11px] text-inkSoft">≈ ${C.formatSgd(sp.funding.totalPotSGD)}</div>
            </div>
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5">
              <div class="text-[10px] uppercase tracking-wider text-inkMuted">Spent (${sp.actuals.cardCount} card + cash)</div>
              <div class="font-serif text-xl font-semibold text-ink mt-1">${C.formatJpy(sp.actuals.spentJPY)}</div>
              <div class="text-[11px] text-inkSoft">≈ ${C.formatSgd(sp.actuals.spentSGD)} · ${sp.actuals.pctUsed}% used</div>
            </div>
            <div class="rounded-xl ${sp.actuals.isOverrun ? 'bg-maple/10 border-maple/40' : 'bg-pine-light/60 border-pine-border'} border p-3.5">
              <div class="text-[10px] uppercase tracking-wider ${potRemTone}">${sp.actuals.isOverrun ? 'Hard Stop · Negative Balance' : 'Remaining Balance'}</div>
              <div class="font-serif text-xl font-semibold ${potRemTone} mt-1">${sp.actuals.remainingJPY < 0 ? '-' : ''}${C.formatJpy(Math.abs(sp.actuals.remainingJPY))}</div>
              <div class="text-[11px] text-inkSoft">≈ ${sp.actuals.remainingSGD < 0 ? '-' : ''}${C.formatSgd(Math.abs(sp.actuals.remainingSGD))}</div>
            </div>
            <div class="rounded-xl bg-amberWarm-light/60 border border-amberWarm-border p-3.5">
              <div class="text-[10px] uppercase tracking-wider text-amberWarm">Remaining Daily Pace</div>
              <div class="font-serif text-xl font-semibold ${sp.actuals.isOverrun ? 'text-maple' : 'text-ink'} mt-1">
                ${sp.actuals.isOverrun ? 'Pay-As-We-Go' : (sp.pace.remainingDays > 0 ? `${C.formatJpy(sp.pace.groupPerDayJPY)}/d` : 'Trip Done')}
              </div>
              <div class="text-[11px] text-inkSoft">
                ${sp.actuals.isOverrun
                  ? `3-way split: ${C.formatJpy(sp.overrun.split3WaysJPY)} (${C.formatSgd(sp.overrun.split3WaysSGD)}) ea`
                  : (sp.pace.remainingDays > 0
                      ? `≈ ${C.formatSgd(sp.pace.groupPerDaySGD)}/d all 5 · ${C.formatJpy(sp.pace.perPaxPerDayJPY)}/pax (${sp.pace.remainingDays}d left)`
                      : `Final balance: ${C.formatJpy(sp.actuals.remainingJPY)}`)}
              </div>
            </div>
          </div>

          <!-- Overall Pot Progress Bar -->
          <div class="space-y-1">
            <div class="flex justify-between text-[11px] text-inkSoft tabular-nums">
              <span>Overall Pot Utilization (${sp.actuals.pctUsed}%)</span>
              <span>${C.formatJpy(sp.actuals.spentJPY)} / ${C.formatJpy(sp.funding.totalPotJPY)}</span>
            </div>
            <div class="w-full h-2.5 rounded-full bg-sand overflow-hidden border border-stoneLine">
              <div class="h-full transition-all ${sp.actuals.isOverrun ? 'bg-maple' : sp.actuals.pctUsed >= 80 ? 'bg-amberWarm' : 'bg-pine'}" style="width:${potBarPct}%"></div>
            </div>
          </div>

          <!-- Physical Cash Pouch (Manual Note Count) vs. Card Pool (Raw JPY Receipts) -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                <div>
                  <span class="font-semibold text-ink">Physical Cash Pouch (Manual Note Count)</span>
                  <div class="text-[10px] text-inkMuted">Do not log individual cash receipts · count physical yen notes periodically</div>
                </div>
                <span class="font-semibold text-pine">Left: ${C.formatJpy(sp.actuals.cashPouchRemainingJPY)} <span class="font-normal text-inkMuted">(≈ ${C.formatSgd(sp.actuals.cashPouchRemainingSGD)})</span></span>
              </div>
              <div class="flex flex-wrap items-center gap-2 bg-white rounded-lg border border-stoneLine px-2.5 py-2 text-xs">
                <label class="flex items-center gap-1.5 flex-1 min-w-[180px]">
                  <span class="text-[11px] font-medium text-inkSoft whitespace-nowrap">Notes Left (¥):</span>
                  <input type="number" step="1000" min="0" data-pot-input="cashPouchActualCountJPY" value="${sp.actuals.cashPouchRemainingJPY}" class="w-full px-2 py-1 rounded bg-paper border border-stoneLine font-semibold text-ink text-right tabular-nums" aria-label="Current Cash Pouch Note Count in JPY" />
                </label>
                ${sp.actuals.hasManualCashCount ? `
                  <button type="button" data-action="pot-reset-cash-count" class="px-2 py-1 rounded bg-sand hover:bg-stoneLine/70 text-[10.5px] font-semibold text-inkSoft cursor-pointer whitespace-nowrap">Reset to ¥${(sp.pools.cashPouchTargetJPY / 1000)}k</button>
                ` : ''}
              </div>
              <div class="w-full h-2 rounded-full bg-sand overflow-hidden">
                <div class="h-full bg-amberWarm" style="width:${cashBarPct}%"></div>
              </div>
              <div class="flex flex-wrap justify-between gap-1 text-[10.5px] text-inkMuted">
                <span>Implied Cash Spent: ${C.formatJpy(sp.actuals.cashPouchSpentJPY)} (≈ ${C.formatSgd(sp.actuals.cashPouchSpentSGD)})</span>
                <span>${sp.actuals.cashPouchCountUpdatedAt ? `Counted: ${C.escHtml(sp.actuals.cashPouchCountUpdatedAt)}` : `Target: ${C.formatJpy(sp.pools.cashPouchTargetJPY)}`}</span>
              </div>
            </div>

            <div class="rounded-xl bg-paper border border-stoneLine p-3.5 space-y-2.5 flex flex-col justify-between">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <div>
                    <span class="font-semibold text-ink">Card Pool (Multi-Card Raw JPY Receipts)</span>
                    <div class="text-[10px] text-inkMuted">Log exact JPY receipt amounts across your 5 cards · ZY absorbs 3.25-3.5% FX fee for miles</div>
                  </div>
                  <span class="font-semibold ${sp.actuals.cardPoolRemainingJPY < 0 ? 'text-maple' : 'text-pine'}">
                    Left: ${sp.actuals.cardPoolRemainingJPY < 0 ? '-' : ''}${C.formatJpy(Math.abs(sp.actuals.cardPoolRemainingJPY))} <span class="font-normal text-inkMuted">(≈ ${sp.actuals.cardPoolRemainingSGD < 0 ? '-' : ''}${C.formatSgd(Math.abs(sp.actuals.cardPoolRemainingSGD))})</span>
                  </span>
                </div>
                <div class="w-full h-2 rounded-full bg-sand overflow-hidden">
                  <div class="h-full ${sp.actuals.cardPoolRemainingJPY < 0 ? 'bg-maple' : 'bg-pine'}" style="width:${cardBarPct}%"></div>
                </div>
              </div>
              <div class="flex flex-wrap justify-between gap-1 text-[10.5px] text-inkMuted pt-1">
                <span>Card Swipes (${sp.actuals.cardCount}): ${C.formatJpy(sp.actuals.cardPoolSpentJPY)} (≈ ${C.formatSgd(sp.actuals.cardPoolSpentSGD)})</span>
                <span>Target: ${C.formatJpy(sp.pools.cardPoolTargetJPY)} (≈ ${C.formatSgd(sp.pools.cardPoolTargetSGD)})</span>
              </div>
            </div>
          </div>

          <!-- Day 14 Tokyo Checkpoint: Optional Finale Sizer & Hard Stop / Refund Floor Policy -->
          <div class="rounded-xl border ${sp.overrun.isOverrun ? 'bg-maple/10 border-maple/40' : 'bg-amberWarm-light/40 border-amberWarm-border'} p-4 space-y-3 tabular-nums">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="text-[10px] uppercase tracking-wider font-semibold ${sp.overrun.isOverrun ? 'text-maple' : 'text-amberWarm'}">Day 14 Tokyo Checkpoint · Burn-to-Zero &amp; Hard Stop</span>
                <h4 class="font-serif text-base font-medium text-ink">
                  ${sp.overrun.isOverrun ? 'Hard Stop Reached: Pot Closed (Negative Balance)' : `Tokyo Checkpoint & Optional Finale Guide (${C.escHtml(sp.pace.label)})`}
                </h4>
              </div>
              <span class="px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${sp.overrun.isOverrun ? 'bg-maple text-white' : 'bg-pine text-white'}">
                ${sp.overrun.isOverrun ? `Overrun -${C.formatJpy(sp.overrun.overrunTotalJPY)}` : 'Day 16 Finale Strictly Optional'}
              </span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div class="rounded-lg bg-white/90 border border-stoneLine p-3">
                <div class="text-[10px] uppercase tracking-wider font-semibold text-amberWarm">1. Physical Cash Pouch to Burn First (Days 14-17)</div>
                <div class="font-serif text-lg font-semibold text-ink mt-1">
                  ${C.formatJpy(sp.finaleSizer.cashPouchBurnFirstJPY)}
                  <span class="font-sans text-xs font-normal text-inkSoft">(≈ ${C.formatSgd(sp.finaleSizer.cashPouchBurnFirstSGD)})</span>
                </div>
                <div class="text-[10.5px] text-inkMuted mt-0.5">Spend remaining physical yen notes &amp; coins on Tokyo snacks, stalls &amp; Day 17 Haneda airport food/snack boxes.</div>
              </div>
              <div class="rounded-lg bg-white/90 border border-stoneLine p-3">
                <div class="text-[10px] uppercase tracking-wider font-semibold ${sp.overrun.isOverrun ? 'text-maple' : 'text-pine'}">
                  ${sp.overrun.isOverrun ? '2. Negative Overrun End-of-Trip Split' : '2. Optional Day 16 Ginza A5 Wagyu (Only If Excess Remains)'}
                </div>
                ${sp.overrun.isOverrun ? `
                  <div class="font-serif text-lg font-semibold text-maple mt-1">
                    -${C.formatJpy(sp.overrun.overrunTotalJPY)}
                    <span class="font-sans text-xs font-normal text-inkSoft">(≈ -${C.formatSgd(sp.overrun.overrunTotalSGD)})</span>
                  </div>
                  <div class="text-[10.5px] text-inkSoft mt-0.5">
                    <strong>3-way sibling split (CY / QY / ZY):</strong> ${C.formatJpy(sp.overrun.split3WaysJPY)} (≈ ${C.formatSgd(sp.overrun.split3WaysSGD)}) each · <span class="text-inkMuted">5-way ref: ${C.formatJpy(sp.overrun.split5WaysJPY)}/pax</span>
                  </div>
                ` : `
                  <div class="font-serif text-lg font-semibold text-pine mt-1">
                    ${C.formatJpy(sp.finaleSizer.wagyuTotalJPY)}
                    <span class="font-sans text-xs font-normal text-inkSoft">(≈ ${C.formatSgd(sp.finaleSizer.wagyuTotalSGD)} all 5 · ${C.formatJpy(sp.finaleSizer.wagyuPerPaxJPY)} / ${C.formatSgd(sp.finaleSizer.wagyuPerPaxSGD)} per pax)</span>
                  </div>
                  <div class="text-[10.5px] text-inkMuted mt-0.5">
                    Strictly optional: only triggered if excess remains after Day 14 Tokyo check-in.
                  </div>
                `}
              </div>
            </div>

            <div class="pt-2 border-t border-stoneLine/70 text-[11px] text-inkSoft leading-relaxed">
              <strong class="text-ink">Hard Stop &amp; Refund Floor:</strong> Once the pot hits ¥0, balance goes negative and remaining meals switch to pay-as-we-go or a simple 3-way split at trip end. No refunds for normal leftovers; only if a major ticket (e.g. DisneySea) is cancelled and unspent excess exceeds ~S$500 (~¥62,000), refund a flat 1/5th split.
            </div>
          </div>
        </section>

        <!-- LIVE PROJECTED BILL BREAKDOWN (FULL TRANSPARENCY TABLE) -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-3 shadow-xs">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="font-serif text-lg font-medium text-ink">Live Projected Bill Breakdown</h3>
              <p class="text-xs text-inkMuted">Every dollar behind <strong>${C.formatSgd(ms.projectedTrueTotalSGD)}</strong>: Taxes &amp; JR Hokuto automatically zero out here when folded into the Shared Trip Pot, and Car charges stay 100% ${C.escHtml(s.meName)} with zero double-counting.</p>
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
                  <th class="py-2 pr-3 text-right text-pine">${C.escHtml(s.meName)}'s Bill</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.bro2Name)}</th>
                  <th class="py-2 text-right">${C.escHtml(s.sisterName)}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/70">
                ${breakdown.map((row) => {
                  const statusCls = row.foldedIntoPot
                    ? 'bg-pine-light/60 text-pine border border-pine-border'
                    : row.isBooked
                      ? 'bg-pine-light text-pine border border-pine-border'
                      : row.id === 'shared_pot'
                        ? 'bg-amberWarm-light text-amberWarm border border-amberWarm-border'
                        : row.id === 'train'
                          ? 'bg-plum-light text-plum border border-plum-border'
                          : 'bg-sand text-inkSoft border border-stoneLine';
                  const rowDelta = Math.abs(row.deltaMyTotalSGD) >= 0.01
                    ? `<div class="text-[10px] ${row.deltaMyTotalSGD < 0 ? 'text-pine' : 'text-maple'}">${row.deltaMyTotalSGD < 0 ? '-' : '+'}${C.formatSgd(Math.abs(row.deltaMyTotalSGD))} vs plan</div>`
                    : '';
                  return `
                    <tr class="hover:bg-paper/60 ${row.foldedIntoPot ? 'opacity-70 bg-paper/40' : ''}">
                      <td class="py-2.5 pr-3 min-w-[180px]">
                        <div class="font-semibold text-ink flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>${C.escHtml(row.label)}</span>
                          ${row.expandable ? `<button type="button" data-action="toggle-hotel-breakdown" class="text-[10.5px] font-semibold text-pine hover:underline cursor-pointer whitespace-nowrap shrink-0">${showHotelDetails ? 'Hide stops ▲' : '7 stops ▾'}</button>` : ''}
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
                                        ${C.formatSgd(stMy)}${Math.abs(stDiff) >= 0.01 ? ` <span class="text-[9.5px] ${stDiff < 0 ? 'text-pine' : 'text-maple'}">(${stDiff < 0 ? '-' : '+'}${C.formatSgd(Math.abs(stDiff))})</span>` : ''}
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
                  <td class="py-2.5 pr-3" colspan="2">Total Live Projected Bill (excl. Parents' Self-Paid Flights)</td>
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

        <!-- SIBLING-FACING FULL TRIP FORMULA SUMMARY CARDS -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-3 shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="font-serif text-lg font-medium text-ink">Sibling-Facing "Full Trip Formula" Summary</h3>
              <p class="text-xs text-inkMuted">Clean per-sibling breakdown using the Burn-to-Zero Shared Trip Pot (synced automatically to the Hotel Picker Full Trip Formula card).</p>
            </div>
            <span class="text-xs text-inkMuted tabular-nums">Pot Includes: ${C.escHtml(sf.potIncludedItems.join(' · '))}</span>
          </div>
          <div class="rounded-xl bg-pine-light/40 border border-pine-border px-3.5 py-2.5 text-xs text-inkSoft">
            <strong class="text-pine">Pot Rule:</strong> ${C.escHtml(sf.potBoundaryRule || C.POT_BOUNDARY_RULE_TEXT)}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs tabular-nums">
            ${[
              { sib: b2, fullTotal: sf.bro2FullTripSGD, taxVal: sf.standaloneTaxBro2SGD, roleNote: '2p room ÷ 2' },
              { sib: sis, fullTotal: sf.sisterFullTripSGD, taxVal: sf.standaloneTaxSisterSGD, roleNote: '3p room ÷ 3' },
            ].map((item) => `
              <div class="rounded-xl bg-paper border border-stoneLine p-4 space-y-2.5">
                <div class="flex items-center justify-between gap-2 pb-2 border-b border-stoneLine/70">
                  <div>
                    <span class="font-serif text-lg font-semibold text-ink">${C.escHtml(item.sib.name)}</span>
                    <span class="ml-1.5 text-[11px] text-inkMuted">(${item.roleNote})</span>
                  </div>
                  <button type="button" data-action="copy-sibling-formula" data-sib="${item.sib.id}" class="px-2.5 py-1 rounded-lg bg-white border border-stoneLine hover:bg-sand text-[11px] font-semibold text-pine cursor-pointer">
                    Copy Formula
                  </button>
                </div>
                <div class="space-y-1.5">
                  <div class="flex justify-between"><span class="text-inkSoft">Hotels (16 nights, 3+2 split)</span><strong class="text-ink">${C.formatSgd(item.sib.projectedHotelSGD)}</strong></div>
                  <div class="flex justify-between"><span class="text-inkSoft">Flights (SIN ⇄ HND ⇄ CTS)</span><strong class="text-ink">${C.formatSgd(sf.flightPerAdultSGD)}</strong></div>
                  <div class="flex justify-between gap-2">
                    <div>
                      <span class="font-medium text-ink">Shared Trip Pot (1 share · JPY-primary)</span>
                      <div class="text-[10.5px] text-inkMuted">${C.escHtml(sf.potIncludedItems.join(', '))} · Collect Aug/Sep 2027</div>
                    </div>
                    <div class="text-right shrink-0">
                      <strong class="text-pine">${C.formatJpy(sf.potPerPersonJPY)}</strong>
                      <div class="text-[10px] text-inkMuted">≈ ${C.formatSgd(sf.potPerPersonSGD)}</div>
                    </div>
                  </div>
                  ${!sf.includeHotelTaxesInPot ? `<div class="flex justify-between"><span class="text-inkSoft">Hotel On-Site Taxes</span><strong class="text-ink">${C.formatSgd(item.taxVal)}</strong></div>` : ''}
                  ${!sf.includeJrHokutoInPot ? `<div class="flex justify-between"><span class="text-inkSoft">JR Limited Express Hokuto</span><strong class="text-ink">${C.formatSgd(sf.standaloneJrPerPaxSGD)}</strong></div>` : ''}
                  <div class="flex justify-between"><span class="text-inkSoft">Rental Car + Driving Costs (fuel, HEP, tolls, parking)</span><strong class="text-pine">S$0</strong></div>
                  <div class="flex justify-between"><span class="text-inkMuted">Wear, Keep &amp; Move (Shopping, Personal Suica, Insurance, eSIM)</span><span class="text-inkMuted shrink-0">Own card</span></div>
                </div>
                <div class="pt-2 border-t border-stoneLine flex items-baseline justify-between">
                  <span class="font-semibold text-ink">Est. Full Trip Total</span>
                  <span class="font-serif text-xl font-semibold text-ink">${C.formatSgd(item.fullTotal)}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <!-- PAYMENT MODES & CARD MONTHLY CAP TRACKER + FX LOCK-INS -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section class="lg:col-span-8 rounded-2xl bg-white border border-stoneLine p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-serif text-lg font-medium text-ink">Spend by Mode of Payment &amp; Card Cap Monitor</h3>
                <p class="text-xs text-inkMuted">Includes Shared Pot, Car, and Core expenses across all 7 payment modes. Watch 4 MPD monthly caps below.</p>
              </div>
              <button type="button" data-action="open-settings" class="text-xs font-medium text-pine hover:underline cursor-pointer">Manage Settings</button>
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
            <h3 class="font-serif text-lg font-medium text-ink">Planned vs. Booked Hotel Breakdown (3+2 · Room-Based Split)</h3>
            <span class="text-xs text-inkMuted tabular-nums">Sibling Hotel Pool: ${C.formatSgd(hs.projected.siblingPoolSGD)} · Parents Coverage: ${C.formatSgd(hs.projected.parentsCoverageSGD)}</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                  <th class="py-2 pr-3">Stop &amp; Hotel</th>
                  <th class="py-2 pr-3 text-right">Both Rooms</th>
                  <th class="py-2 pr-3 text-right">Parents (2/3 T)</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.meName)} (1/2 D)</th>
                  <th class="py-2 pr-3 text-right text-pine">My Total</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.bro2Name)} (1/2 D)</th>
                  <th class="py-2 pr-3 text-right">${C.escHtml(s.sisterName)} (1/3 T)</th>
                  <th class="py-2 text-right">Est. Tax</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stoneLine/60">
                ${hs.stops.map((st) => `
                  <tr class="hover:bg-paper">
                    <td class="py-2 pr-3 font-medium text-ink">Stop ${st.stopId} · ${C.escHtml(st.hotelName)}</td>
                    <td class="py-2 pr-3 text-right">${C.formatJpy(st.actualOrProjJPY)} <span class="text-inkMuted">(${C.formatSgd(st.actualOrProjJPY / ledger.fx)})</span></td>
                    <td class="py-2 pr-3 text-right text-inkSoft">${C.formatSgd(st.actualParentsSGD)}</td>
                    <td class="py-2 pr-3 text-right">${C.formatSgd(st.actualMeSGD)}</td>
                    <td class="py-2 pr-3 text-right text-pine font-semibold">${C.formatSgd(st.actualMyTotalSGD)}</td>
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
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.parentsCoverageSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.meShareSGD)}</td>
                  <td class="py-2.5 pr-3 text-right text-pine">${C.formatSgd(hs.projected.myTotalSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.bro2ShareSGD)}</td>
                  <td class="py-2.5 pr-3 text-right">${C.formatSgd(hs.projected.sisterShareSGD)}</td>
                  <td class="py-2.5 text-right">${C.formatJpy(hs.onsiteTaxTotalJPY)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <!-- EXPENSE LEDGER (WITH ALLOCATION + PAYMENT MODE FILTERS) + SETTLEMENT LOG -->
        <section class="rounded-2xl bg-white border border-stoneLine p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 class="font-serif text-lg font-medium text-ink">Expense Ledger (${filteredExp.length})</h3>
              <p class="text-xs text-inkMuted">Filter by Allocation Type or Payment Mode to reconcile the Shared Trip Pot, ZY Car expenses, and credit card statements.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select data-action="filter-expense-alloc" class="px-3 py-1.5 rounded-xl bg-paper border border-stoneLine text-xs font-medium text-ink">
                <option value="ALL" ${allocFilter === 'ALL' ? 'selected' : ''}>All Allocations</option>
                <option value="shared_pot" ${allocFilter === 'shared_pot' ? 'selected' : ''}>Shared Pot Only</option>
                <option value="zy_car" ${allocFilter === 'zy_car' ? 'selected' : ''}>ZY Car Only</option>
                <option value="custom" ${allocFilter === 'custom' ? 'selected' : ''}>Custom / Core Splits</option>
              </select>
              <select data-action="filter-expense-paymode" class="px-3 py-1.5 rounded-xl bg-paper border border-stoneLine text-xs font-medium text-ink">
                <option value="ALL" ${payFilter === 'ALL' ? 'selected' : ''}>All Payment Modes</option>
                ${modes.map((m) => `<option value="${C.escHtml(m.Label)}" ${payFilter === m.Label ? 'selected' : ''}>${C.escHtml(m.Label)}</option>`).join('')}
              </select>
              <button type="button" data-action="open-add-expense" data-alloc="shared_pot" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white cursor-pointer">+ Add Expense</button>
            </div>
          </div>

          ${filteredExp.length === 0 ? `
            <div class="rounded-xl bg-paper border border-dashed border-stoneLine p-6 text-center text-xs text-inkMuted">
              No matching expenses logged yet. Click <strong>+ Add Expense</strong> to log a <strong>Shared Pot</strong> meal/attraction, a <strong>ZY Car Expense</strong> (fuel, HEP/tolls, parking), or a <strong>Custom / Core Split</strong>.
            </div>
          ` : `
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr class="border-b border-stoneLine text-[10.5px] uppercase tracking-wider text-inkMuted">
                    <th class="py-2 pr-3">Date</th>
                    <th class="py-2 pr-3">Item &amp; Allocation</th>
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
                    const isCashJpy = String(e.PaymentMode || '').trim() === 'Cash (JPY)';
                    const allocBadge = al.allocationType === 'shared_pot'
                      ? `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-pine-light text-pine border border-pine-border">Shared Pot · ${isCashJpy ? 'Cash Pouch' : 'Card Pool'}</span>`
                      : al.allocationType === 'zy_car'
                        ? `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amberWarm-light text-amberWarm border border-amberWarm-border">ZY Car (100% ${C.escHtml(s.meName)})</span>`
                        : `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-plum-light text-plum border border-plum-border">Custom / Core</span>`;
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
    buildSiblingFormulaText,
    buildSiblingCopyText,
    renderBudgetModule,
  };
})(window);
