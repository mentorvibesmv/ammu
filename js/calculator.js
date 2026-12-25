const BASE_COST = 299;

const PLAN_COSTS = {
  starter: { label: 'Starter', fee: 499, cycle: 'year', monthlyEq: 499 / 12 },
  studio: { label: 'Studio', fee: 599, cycle: 'year', monthlyEq: 599 / 12 },
  enterprise: { label: 'Enterprise', fee: 699, cycle: 'month', monthlyEq: 699 },
};

const VOLUMES = [
  { qty: 1, tag: 'First order' },
  { qty: 5, tag: 'Light month' },
  { qty: 10, tag: 'Steady pace' },
  { qty: 25, tag: 'Busy season' },
  { qty: 50, tag: 'Peak wedding' },
];

const fmtINR = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export function initCalculator() {
  const sellInput = document.getElementById('sell-price');
  const qtySlider = document.getElementById('qty-slider');
  const qtyDisplay = document.getElementById('qty-display');
  const qtyUnit = document.getElementById('qty-unit');
  const warningEl = document.getElementById('price-warning');
  const volumeGrid = document.getElementById('volume-grid');
  const priceChips = Array.from(document.querySelectorAll('[data-price]'));
  const qtyPills = Array.from(document.querySelectorAll('[data-qty]'));
  const planBtns = Array.from(document.querySelectorAll('[data-calc-plan]'));

  const sumRev = document.getElementById('sum-revenue');
  const sumRevSub = document.getElementById('sum-revenue-sub');
  const sumCost = document.getElementById('sum-cost');
  const sumCostSub = document.getElementById('sum-cost-sub');
  const sumProfit = document.getElementById('sum-profit');
  const sumMargin = document.getElementById('sum-margin');
  const sumNetAfterPlan = document.getElementById('sum-net-after-plan');
  const breakevenEl = document.getElementById('calc-breakeven-text');
  const barCost = document.getElementById('bar-cost');
  const barProfit = document.getElementById('bar-profit');
  const pctCost = document.getElementById('pct-cost');
  const pctProfit = document.getElementById('pct-profit');

  if (!sellInput || !qtySlider || !volumeGrid) return;

  let activePlanKey = 'enterprise';

  function renderVolumeCards(sell, unitProfit, activeQty) {
    volumeGrid.textContent = '';

    for (const item of VOLUMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tier-card${item.qty === activeQty ? ' is-selected' : ''}`;

      const top = document.createElement('div');
      const qtyLine = document.createElement('div');
      qtyLine.className = 'num tier-qty';
      qtyLine.textContent = `${item.qty} ${item.qty === 1 ? 'Sale' : 'Sales'}`;
      const tag = document.createElement('div');
      tag.className = 'tier-tag';
      tag.textContent = item.tag;
      top.appendChild(qtyLine);
      top.appendChild(tag);

      const metrics = document.createElement('div');
      metrics.className = 'tier-metrics';

      const revRow = document.createElement('div');
      revRow.className = 'tier-row';
      const revLbl = document.createElement('span');
      revLbl.textContent = 'Revenue';
      const revVal = document.createElement('span');
      revVal.className = 'num';
      revVal.textContent = fmtINR(sell * item.qty);
      revRow.appendChild(revLbl);
      revRow.appendChild(revVal);

      const profRow = document.createElement('div');
      profRow.className = 'tier-prof';
      const profLbl = document.createElement('span');
      profLbl.textContent = 'Margin';
      const profVal = document.createElement('span');
      profVal.className = 'num';
      profVal.textContent = fmtINR(unitProfit * item.qty);
      profRow.appendChild(profLbl);
      profRow.appendChild(profVal);

      metrics.appendChild(revRow);
      metrics.appendChild(profRow);
      btn.appendChild(top);
      btn.appendChild(metrics);

      btn.addEventListener('click', () => {
        qtySlider.value = String(item.qty);
        update();
      });

      volumeGrid.appendChild(btn);
    }
  }

  function update() {
    const sell = Math.max(0, Number(sellInput.value) || 0);
    const qty = Math.max(1, Math.min(50, Number(qtySlider.value) || 1));
    const unitProfit = sell - BASE_COST;
    const isBelowCost = sell > 0 && sell < BASE_COST;
    const safeUnitProfit = Math.max(0, unitProfit);

    const totalRev = sell * qty;
    const totalCost = BASE_COST * qty;
    const totalOrderProfit = unitProfit * qty;
    const marginPct = sell > 0 ? Math.max(0, (safeUnitProfit / sell) * 100) : 0;
    const costPct = sell > 0 ? Math.min(100, (BASE_COST / sell) * 100) : 100;

    const plan = PLAN_COSTS[activePlanKey];
    const netAfterPlan = totalOrderProfit - plan.monthlyEq;

    warningEl.hidden = !isBelowCost;

    priceChips.forEach((chip) =>
      chip.classList.toggle('is-active', Number(chip.dataset.price) === sell)
    );
    qtyPills.forEach((pill) =>
      pill.classList.toggle('is-active', Number(pill.dataset.qty) === qty)
    );

    qtyDisplay.textContent = String(qty);
    qtyUnit.textContent = qty === 1 ? 'template' : 'templates';

    sumRev.textContent = fmtINR(totalRev);
    sumRevSub.textContent = `${qty} × ${fmtINR(sell)} selling price`;

    sumCost.textContent = fmtINR(totalCost);
    sumCostSub.textContent = `${qty} × ${fmtINR(BASE_COST)} base cost`;

    sumProfit.textContent = totalOrderProfit < 0 ? `−${fmtINR(Math.abs(totalOrderProfit))}` : fmtINR(totalOrderProfit);
    sumMargin.textContent = isBelowCost ? 'Below Cost' : `${marginPct.toFixed(1)}% Margin`;

    if (plan.cycle === 'month') {
      sumNetAfterPlan.textContent =
        netAfterPlan >= 0
          ? `${fmtINR(netAfterPlan)} after ${fmtINR(plan.fee)}/mo ${plan.label} fee`
          : `−${fmtINR(Math.abs(netAfterPlan))} vs ${fmtINR(plan.fee)}/mo ${plan.label} fee`;
    } else {
      sumNetAfterPlan.textContent = `${fmtINR(totalOrderProfit)} / mo · ${plan.label} is ${fmtINR(plan.fee)}/yr (~${fmtINR(plan.monthlyEq)}/mo)`;
    }

    if (safeUnitProfit <= 0) {
      breakevenEl.textContent = `Enter a selling price above ${fmtINR(BASE_COST)} to calculate how many sales cover the ${plan.label} plan.`;
    } else {
      const salesToCover = Math.ceil(plan.fee / safeUnitProfit);
      const periodWord = plan.cycle === 'month' ? 'month' : 'year';
      breakevenEl.textContent = `At ${fmtINR(sell)} per order (${fmtINR(safeUnitProfit)} margin each), ${salesToCover} ${salesToCover === 1 ? 'sale covers' : 'sales cover'} your ${fmtINR(plan.fee)}/${periodWord} ${plan.label} plan fee.`;
    }

    barCost.style.width = `${costPct.toFixed(1)}%`;
    barProfit.style.width = `${Math.max(0, 100 - costPct).toFixed(1)}%`;
    pctCost.textContent = `${costPct.toFixed(1)}%`;
    pctProfit.textContent = `${Math.max(0, 100 - costPct).toFixed(1)}%`;

    renderVolumeCards(sell, safeUnitProfit, qty);
  }

  priceChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      sellInput.value = chip.dataset.price;
      update();
    });
  });

  qtyPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      qtySlider.value = pill.dataset.qty;
      update();
    });
  });

  planBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activePlanKey = btn.dataset.calcPlan;
      planBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      update();
    });
  });

  sellInput.addEventListener('input', update);
  qtySlider.addEventListener('input', update);

  update();
}
