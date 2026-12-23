import type { ILossFinding, IAISuggestion } from '../models/LossAnalysis.ts';

export interface PublicFinancialInputs {
  businessName?: string;
  businessCategory: string;
  periodLabel: string;
  totalRevenue: number;
  purchasingCost: number;
  operatingExpenses: number;
  inventoryCost: number;
  discounts: number;
  otherExpenses: number;
}

export interface ProductDiagnosticItem {
  _id: string;
  name: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  reorderLevel: number;
  unitsSold: number;
  lastSoldAt?: Date | string | null;
  unitProfit: number;
  marginPercent: number | null;
  profitStatus: 'positive' | 'low' | 'negative';
  stockValue: number;
  isLowStock: boolean;
  isSlowMoving: boolean;
}

export interface YearlyComparisonPoint {
  year: string;
  previousYear: string | null;
  gapYears: string[];
  revenue: number;
  expenses: number;
  profit: number;
  loss: number;
  profitMargin: number | null;
  revenueChangePct: number | null;
  expenseChangePct: number | null;
  profitChangePct: number | null;
  lossChangeAmount: number | null;
  trend: 'improved' | 'declined' | 'stable' | 'baseline';
}

export interface OwnerDiagnosticDataset {
  businessName: string;
  businessCategory: string;
  periodLabel: string;
  periodKey?: string;
  monthCount?: number;
  monthlyFixedBudget?: number;
  currency: string;
  totalRevenue: number;
  grossSalesBeforeDiscounts: number;
  previousPeriodRevenue: number | null;
  purchasingCost: number;
  purchasingSource: 'purchasing_expenses' | 'sold_cogs' | 'none';
  operatingExpenses: number;
  expenseByCategory: Record<string, number>;
  discountsGiven: number;
  wastageCost: number;
  unsoldInventoryValue: number;
  products: ProductDiagnosticItem[];
  slowMovingDays: number;
  yearlyComparison?: YearlyComparisonPoint[];
}

export interface ComputedMetrics {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number | null;
  expenseRatio: number | null;
  purchasingRatio: number | null;
  discountRatio: number | null;
  inventoryRatio: number | null;
  status: 'profit' | 'breakeven' | 'loss';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeYearlyComparison(
  records: Array<{ year: string; revenue: number; expenses: number }>
): YearlyComparisonPoint[] {
  const sorted = [...records]
    .filter((r) => /^\d{4}$/.test(r.year))
    .sort((a, b) => a.year.localeCompare(b.year));

  return sorted.map((item, idx) => {
    const revenue = round2(item.revenue);
    const expenses = round2(item.expenses);
    const profit = round2(revenue - expenses);
    const loss = profit < 0 ? round2(Math.abs(profit)) : 0;
    const profitMargin = revenue > 0 ? round2((profit / revenue) * 100) : null;

    if (idx === 0) {
      return {
        year: item.year,
        previousYear: null,
        gapYears: [],
        revenue,
        expenses,
        profit,
        loss,
        profitMargin,
        revenueChangePct: null,
        expenseChangePct: null,
        profitChangePct: null,
        lossChangeAmount: null,
        trend: 'baseline',
      };
    }

    const prev = sorted[idx - 1];
    const prevYearNum = Number(prev.year);
    const currYearNum = Number(item.year);
    const gapYears: string[] = [];
    if (currYearNum - prevYearNum > 1 && currYearNum - prevYearNum <= 25) {
      for (let y = prevYearNum + 1; y < currYearNum; y++) {
        gapYears.push(String(y));
      }
    }

    const prevRevenue = round2(prev.revenue);
    const prevExpenses = round2(prev.expenses);
    const prevProfit = round2(prevRevenue - prevExpenses);
    const prevLoss = prevProfit < 0 ? round2(Math.abs(prevProfit)) : 0;

    const revenueChangePct =
      prevRevenue > 0 ? round2(((revenue - prevRevenue) / prevRevenue) * 100) : null;
    const expenseChangePct =
      prevExpenses > 0 ? round2(((expenses - prevExpenses) / prevExpenses) * 100) : null;
    const profitChangePct =
      Math.abs(prevProfit) > 0.01
        ? round2(((profit - prevProfit) / Math.abs(prevProfit)) * 100)
        : null;
    const lossChangeAmount = round2(loss - prevLoss);
    const trend: YearlyComparisonPoint['trend'] =
      profit > prevProfit + 0.01
        ? 'improved'
        : profit < prevProfit - 0.01
          ? 'declined'
          : 'stable';

    return {
      year: item.year,
      previousYear: prev.year,
      gapYears,
      revenue,
      expenses,
      profit,
      loss,
      profitMargin,
      revenueChangePct,
      expenseChangePct,
      profitChangePct,
      lossChangeAmount,
      trend,
    };
  });
}

export function computePublicMetrics(inputs: PublicFinancialInputs): ComputedMetrics {
  const totalRevenue = round2(inputs.totalRevenue);
  const totalExpenses = round2(
    inputs.purchasingCost +
      inputs.operatingExpenses +
      inputs.inventoryCost +
      inputs.discounts +
      inputs.otherExpenses
  );
  const netProfit = round2(totalRevenue - totalExpenses);

  const profitMargin = totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : null;
  const expenseRatio = totalRevenue > 0 ? round2((totalExpenses / totalRevenue) * 100) : null;
  const purchasingRatio =
    totalRevenue > 0 ? round2((inputs.purchasingCost / totalRevenue) * 100) : null;
  const discountRatio =
    totalRevenue > 0 ? round2((inputs.discounts / totalRevenue) * 100) : null;
  const inventoryRatio =
    totalRevenue > 0 ? round2((inputs.inventoryCost / totalRevenue) * 100) : null;

  const status: 'profit' | 'breakeven' | 'loss' =
    netProfit > 0.01 ? 'profit' : netProfit < -0.01 ? 'loss' : 'breakeven';

  return {
    totalRevenue,
    totalExpenses,
    netProfit,
    profitMargin,
    expenseRatio,
    purchasingRatio,
    discountRatio,
    inventoryRatio,
    status,
  };
}

export function detectPublicLossFindings(
  inputs: PublicFinancialInputs,
  metrics: ComputedMetrics,
  yearlyComparison?: YearlyComparisonPoint[]
): { summaryExplanation: string; findings: ILossFinding[]; fallbackSuggestions: IAISuggestion[] } {
  const findings: ILossFinding[] = [];
  const rev = metrics.totalRevenue;

  if (rev === 0 && metrics.totalExpenses > 0) {
    findings.push({
      code: 'LOW_SALES_ZERO_REVENUE',
      problemName: 'Zero Sales Revenue Recorded',
      severity: 'High',
      area: 'Sales Revenue',
      explanation: `No sales revenue was entered for ${inputs.periodLabel}, while total costs reached ${metrics.totalExpenses.toFixed(2)}.`,
      financialImpact: round2(metrics.totalExpenses),
      recommendedAction:
        'Verify whether sales records are missing for this period, or focus immediately on generating sales before incurring further stock or operating expenses.',
    });
  }

  // A. High Purchasing Cost
  if (inputs.purchasingCost > 0) {
    if (rev > 0 && metrics.purchasingRatio !== null && metrics.purchasingRatio >= 65) {
      findings.push({
        code: 'HIGH_PURCHASING_COST',
        problemName: 'High Purchasing Cost',
        severity: metrics.purchasingRatio >= 80 ? 'High' : 'Medium',
        area: 'Procurement & Suppliers',
        explanation: `Purchasing costs (${inputs.purchasingCost.toFixed(2)}) consume ${metrics.purchasingRatio.toFixed(1)}% of your total revenue, leaving very little room for rent, utilities, and profit.`,
        financialImpact: round2(inputs.purchasingCost - rev * 0.55),
        recommendedAction:
          'Compare prices across at least 2–3 suppliers, negotiate bulk discounts only on fast-selling items, and adjust selling prices on thin-margin stock.',
      });
    } else if (rev === 0) {
      findings.push({
        code: 'UNRECOVERED_PURCHASING_COST',
        problemName: 'Unrecovered Purchasing Cost',
        severity: 'High',
        area: 'Procurement & Suppliers',
        explanation: `You spent ${inputs.purchasingCost.toFixed(2)} on purchasing stock with zero recorded sales revenue in ${inputs.periodLabel}.`,
        financialImpact: round2(inputs.purchasingCost),
        recommendedAction: 'Pause new stock purchases until existing purchased goods are sold.',
      });
    }
  }

  // B. High Operating Expenses
  if (inputs.operatingExpenses > 0 && rev > 0) {
    const opRatio = round2((inputs.operatingExpenses / rev) * 100);
    if (opRatio >= 30) {
      findings.push({
        code: 'HIGH_OPERATING_EXPENSES',
        problemName: 'High Operating Expenses',
        severity: opRatio >= 45 ? 'High' : 'Medium',
        area: 'Store Operations & Overheads',
        explanation: `Operating expenses (${inputs.operatingExpenses.toFixed(2)}) account for ${opRatio.toFixed(1)}% of revenue, which significantly compresses net earnings.`,
        financialImpact: round2(inputs.operatingExpenses - rev * 0.25),
        recommendedAction:
          'Review recurring monthly bills (rent, electricity, staff scheduling, and transport) and set a fixed spending cap per category.',
      });
    }
  }

  // C. Excessive Discounts
  if (inputs.discounts > 0 && rev > 0 && metrics.discountRatio !== null) {
    if (metrics.discountRatio >= 8) {
      findings.push({
        code: 'EXCESSIVE_DISCOUNTS',
        problemName: 'Excessive Discounts',
        severity: metrics.discountRatio >= 15 ? 'High' : 'Medium',
        area: 'Pricing & Promotions',
        explanation: `Discounts given (${inputs.discounts.toFixed(2)}) equal ${metrics.discountRatio.toFixed(1)}% of total revenue, directly reducing your profit margin.`,
        financialImpact: round2(inputs.discounts),
        recommendedAction:
          'Replace store-wide price cuts with targeted promotions on slow-moving or bundled items so profitable products keep their full margin.',
      });
    }
  }

  // D. Unsold Inventory / Inventory Cost
  if (inputs.inventoryCost > 0) {
    if (rev > 0 && metrics.inventoryRatio !== null && metrics.inventoryRatio >= 15) {
      findings.push({
        code: 'UNSOLD_INVENTORY',
        problemName: 'High Inventory & Wastage Cost',
        severity: metrics.inventoryRatio >= 25 ? 'High' : 'Medium',
        area: 'Inventory Management',
        explanation: `Inventory holding or wastage cost (${inputs.inventoryCost.toFixed(2)}) represents ${metrics.inventoryRatio.toFixed(1)}% of your revenue, tying up cash in unsold stock.`,
        financialImpact: round2(inputs.inventoryCost),
        recommendedAction:
          'Audit slow-moving or perishable items weekly, reduce reorder quantities for low-demand products, and clear aging stock early.',
      });
    } else if (rev === 0) {
      findings.push({
        code: 'UNSOLD_INVENTORY',
        problemName: 'Inventory Cash Tie-Up',
        severity: 'Medium',
        area: 'Inventory Management',
        explanation: `You reported ${inputs.inventoryCost.toFixed(2)} in inventory costs without corresponding sales revenue.`,
        financialImpact: round2(inputs.inventoryCost),
        recommendedAction: 'Prioritize selling existing stock before placing new supplier orders.',
      });
    }
  }

  // G. Other / Unnecessary Expenses
  if (inputs.otherExpenses > 0 && metrics.totalExpenses > 0) {
    const otherShareOfExpenses = round2((inputs.otherExpenses / metrics.totalExpenses) * 100);
    if (otherShareOfExpenses >= 15 || (rev > 0 && (inputs.otherExpenses / rev) * 100 >= 10)) {
      findings.push({
        code: 'UNNECESSARY_OTHER_EXPENSES',
        problemName: 'High Uncategorized / Other Expenses',
        severity: otherShareOfExpenses >= 25 ? 'High' : 'Medium',
        area: 'Expense Control',
        explanation: `Miscellaneous expenses (${inputs.otherExpenses.toFixed(2)}) make up ${otherShareOfExpenses.toFixed(1)}% of your total spending.`,
        financialImpact: round2(inputs.otherExpenses),
        recommendedAction:
          'Break down "Other" expenses into clear categories (maintenance, transport, marketing) to spot avoidable cash leaks.',
      });
    }
  }

  // Year-over-Year Performance Decline (when uploaded CSV/PDF contains >= 2 real years)
  if (yearlyComparison && yearlyComparison.length >= 2) {
    const prevYr = yearlyComparison[yearlyComparison.length - 2];
    const currYr = yearlyComparison[yearlyComparison.length - 1];
    if (currYr.trend === 'declined') {
      const profitDrop = round2(prevYr.profit - currYr.profit);
      const revDeltaText =
        currYr.revenueChangePct !== null
          ? currYr.revenueChangePct < 0
            ? ` Revenue fell by ${Math.abs(currYr.revenueChangePct).toFixed(1)}% compared to ${prevYr.year}.`
            : ` Although revenue changed by ${currYr.revenueChangePct >= 0 ? '+' : ''}${currYr.revenueChangePct.toFixed(1)}%, rising expenses compressed earnings.`
          : '';
      findings.push({
        code: 'YEAR_OVER_YEAR_DECLINE',
        problemName: `Year-over-Year Performance Decline (${prevYr.year} → ${currYr.year})`,
        severity: currYr.loss > prevYr.loss || profitDrop > Math.max(prevYr.revenue * 0.1, 1) ? 'High' : 'Medium',
        area: 'Multi-Year Trend',
        explanation: `Net earnings dropped by ${profitDrop.toFixed(2)} from ${prevYr.year} (${prevYr.profit.toFixed(2)}) to ${currYr.year} (${currYr.profit.toFixed(2)}).${revDeltaText}`,
        financialImpact: profitDrop,
        recommendedAction: `Compare ${currYr.year} supplier invoices and overhead bills directly against ${prevYr.year} to isolate which expense category grew faster than sales.`,
      });
    }
  }

  const sortedCostDrivers: { label: string; value: number; action: string }[] = [
    {
      label: 'purchasing costs',
      value: inputs.purchasingCost,
      action:
        'Negotiate better wholesale rates with suppliers, buy in smaller batches for slow items, or adjust selling prices on thin-margin goods.',
    },
    {
      label: 'operating expenses',
      value: inputs.operatingExpenses,
      action:
        'Audit monthly overhead bills (rent, utilities, payroll, transport) and set a strict spending cap to cut fixed costs.',
    },
    {
      label: 'inventory / wastage costs',
      value: inputs.inventoryCost,
      action:
        'Clear aging stock early and stop reordering slow-moving or perishable items until excess inventory is sold.',
    },
    {
      label: 'discounts given',
      value: inputs.discounts,
      action:
        'Stop blanket store-wide discounts and limit promotions strictly to slow-moving or clearance items.',
    },
    {
      label: 'other expenses',
      value: inputs.otherExpenses,
      action:
        'Itemize miscellaneous spending into specific categories and pause non-essential bills immediately.',
    },
  ]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  // F. Low Profit Margin (when profitable or breakeven, or general overall loss)
  if (rev > 0 && metrics.profitMargin !== null) {
    if (metrics.netProfit < 0) {
      const lossAmount = round2(Math.abs(metrics.netProfit));
      const driverSummary =
        sortedCostDrivers.length > 0
          ? ` Primary cost drivers: ${sortedCostDrivers
              .slice(0, 2)
              .map((d) => `${d.label} (${d.value.toFixed(2)}, ${round2((d.value / rev) * 100).toFixed(1)}% of revenue)`)
              .join(' and ')}.`
          : '';

      findings.push({
        code: 'OVERALL_OPERATING_LOSS',
        problemName: 'Negative Profit Margin (Net Loss)',
        severity: metrics.profitMargin <= -15 ? 'High' : 'Medium',
        area: 'Overall Profitability',
        explanation: `Your total expenses (${metrics.totalExpenses.toFixed(2)}) exceed your revenue (${rev.toFixed(2)}) by ${lossAmount.toFixed(2)}, resulting in a ${metrics.profitMargin.toFixed(1)}% net margin.${driverSummary}`,
        financialImpact: lossAmount,
        recommendedAction: `To break even, reduce total costs by at least ${lossAmount.toFixed(2)} or increase sales revenue by ${lossAmount.toFixed(2)}, starting with ${
          sortedCostDrivers[0]?.label || 'your largest expense'
        }.`,
      });
    } else if (metrics.profitMargin < 8) {
      findings.push({
        code: 'LOW_PROFIT_MARGIN',
        problemName: 'Thin Profit Margin',
        severity: 'Low',
        area: 'Overall Profitability',
        explanation: `Your business is currently profitable, but the net profit margin is ${metrics.profitMargin.toFixed(1)}%, leaving a narrow safety buffer against unexpected bills.`,
        financialImpact: null,
        recommendedAction:
          'Slightly improve margins on high-volume products or trim discretionary overheads to target at least a 10–15% buffer.',
      });
    }
  }

  let summaryExplanation = '';
  if (metrics.status === 'loss') {
    const topDriversText =
      sortedCostDrivers.length > 0
        ? ` The biggest reasons for this loss are ${sortedCostDrivers
            .slice(0, 2)
            .map((d) => `${d.label} (${d.value.toFixed(2)})`)
            .join(' and ')}.`
        : '';

    summaryExplanation = `Your business is currently operating at a loss of ${Math.abs(
      metrics.netProfit
    ).toFixed(2)} because your total expenses (${metrics.totalExpenses.toFixed(
      2
    )}) are higher than your total revenue (${metrics.totalRevenue.toFixed(2)}).${topDriversText}`;
  } else if (metrics.status === 'breakeven') {
    summaryExplanation = `Your business broke even in ${inputs.periodLabel}: total revenue (${metrics.totalRevenue.toFixed(
      2
    )}) equals total expenses (${metrics.totalExpenses.toFixed(2)}).`;
  } else {
    summaryExplanation = `Your business generated a net profit of ${metrics.netProfit.toFixed(
      2
    )} (${metrics.profitMargin?.toFixed(1)}% margin) in ${
      inputs.periodLabel
    }. Total revenue (${metrics.totalRevenue.toFixed(
      2
    )}) exceeded total expenses (${metrics.totalExpenses.toFixed(2)}).`;
  }

  const fallbackSuggestions: IAISuggestion[] = findings.slice(0, 4).map((f) => ({
    title: f.problemName,
    reason: f.explanation,
    actionSteps: [f.recommendedAction],
  }));

  if (metrics.status === 'loss' && fallbackSuggestions.length < 3) {
    for (const driver of sortedCostDrivers.slice(0, 2)) {
      const pctOfExpenses =
        metrics.totalExpenses > 0 ? round2((driver.value / metrics.totalExpenses) * 100) : 0;
      const title = `Reduce ${driver.label.replace(/^\w/, (c) => c.toUpperCase())}`;
      if (!fallbackSuggestions.some((s) => s.title.toLowerCase().includes(driver.label.split(' ')[0]))) {
        fallbackSuggestions.push({
          title,
          reason: `${driver.label.replace(/^\w/, (c) => c.toUpperCase())} totaled ${driver.value.toFixed(
            2
          )} (${pctOfExpenses.toFixed(1)}% of all costs), contributing directly to your ${Math.abs(
            metrics.netProfit
          ).toFixed(2)} net loss.`,
          actionSteps: [driver.action],
        });
      }
    }
  }

  if (fallbackSuggestions.length === 0) {
    fallbackSuggestions.push({
      title: 'Maintain Healthy Margins',
      reason: `Measured figures show a positive ${metrics.profitMargin?.toFixed(1) ?? '0'}% net margin with controlled expenses.`,
      actionSteps: [
        'Continue tracking daily sales and category expenses weekly.',
        'Monitor fast-moving products so high-demand stock never runs out.',
      ],
    });
  }

  return { summaryExplanation, findings, fallbackSuggestions };
}

export function detectOwnerLossFindings(dataset: OwnerDiagnosticDataset): {
  metrics: ComputedMetrics;
  summaryExplanation: string;
  findings: ILossFinding[];
  fallbackSuggestions: IAISuggestion[];
} {
  const rev = round2(dataset.totalRevenue);
  const totalExpenses = round2(
    dataset.purchasingCost +
      dataset.operatingExpenses +
      dataset.discountsGiven +
      dataset.wastageCost
  );
  // Note: Net revenue (`totalRevenue`) already reflects discounts deducted from gross sales.
  // To avoid double-counting discounts in Net Profit when `totalRevenue` is net cash received,
  // Net Profit = Net Revenue - (Purchasing + Operating Expenses + Wastage).
  const accountingExpenses = round2(
    dataset.purchasingCost + dataset.operatingExpenses + dataset.wastageCost
  );
  const netProfit = round2(rev - accountingExpenses);

  const profitMargin = rev > 0 ? round2((netProfit / rev) * 100) : null;
  const expenseRatio = rev > 0 ? round2((accountingExpenses / rev) * 100) : null;
  const purchasingRatio = rev > 0 ? round2((dataset.purchasingCost / rev) * 100) : null;
  const discountRatio =
    dataset.grossSalesBeforeDiscounts > 0
      ? round2((dataset.discountsGiven / dataset.grossSalesBeforeDiscounts) * 100)
      : null;
  const inventoryRatio =
    rev > 0 ? round2((dataset.unsoldInventoryValue / rev) * 100) : null;

  const status: 'profit' | 'breakeven' | 'loss' =
    netProfit > 0.01 ? 'profit' : netProfit < -0.01 ? 'loss' : 'breakeven';

  const metrics: ComputedMetrics = {
    totalRevenue: rev,
    totalExpenses: accountingExpenses,
    netProfit,
    profitMargin,
    expenseRatio,
    purchasingRatio,
    discountRatio,
    inventoryRatio,
    status,
  };

  const findings: ILossFinding[] = [];

  // A. High Purchasing Cost
  if (dataset.purchasingCost > 0 && rev > 0 && purchasingRatio !== null && purchasingRatio >= 62) {
    findings.push({
      code: 'HIGH_PURCHASING_COST',
      problemName: 'High Purchasing Cost',
      severity: purchasingRatio >= 75 ? 'High' : 'Medium',
      area: 'Procurement & Cost of Goods',
      explanation: `Purchasing cost (${dataset.currency} ${dataset.purchasingCost.toFixed(
        2
      )}) consumes ${purchasingRatio.toFixed(1)}% of sales revenue.`,
      financialImpact: round2(dataset.purchasingCost - rev * 0.55),
      recommendedAction:
        'Compare supplier quotes for top-selling products, review bulk order quantities, and raise prices slightly on underpriced items.',
    });
  }

  // B. High Operating Expenses
  if (dataset.operatingExpenses > 0 && rev > 0) {
    const opRatio = round2((dataset.operatingExpenses / rev) * 100);
    if (opRatio >= 30) {
      findings.push({
        code: 'HIGH_OPERATING_EXPENSES',
        problemName: 'High Operating Expenses',
        severity: opRatio >= 45 ? 'High' : 'Medium',
        area: 'Operating Overheads',
        explanation: `Non-purchasing operating expenses (${dataset.currency} ${dataset.operatingExpenses.toFixed(
          2
        )}) equal ${opRatio.toFixed(1)}% of revenue.`,
        financialImpact: round2(dataset.operatingExpenses - rev * 0.25),
        recommendedAction:
          'Review recurring overheads such as rent, electricity, and staffing shifts and set monthly category budgets.',
      });
    }
  }

  // B2. Exceeded Monthly Operating Budget (when budget is configured)
  if (dataset.monthlyFixedBudget && dataset.monthlyFixedBudget > 0 && dataset.operatingExpenses > 0) {
    const months = Math.max(1, dataset.monthCount || 1);
    const comparableMonthlyOp =
      dataset.periodKey === 'monthly'
        ? dataset.operatingExpenses
        : round2(dataset.operatingExpenses / months);
    if (
      (dataset.periodKey === 'monthly' || dataset.periodKey === 'all' || !dataset.periodKey) &&
      comparableMonthlyOp > dataset.monthlyFixedBudget
    ) {
      const overage = round2(comparableMonthlyOp - dataset.monthlyFixedBudget);
      findings.push({
        code: 'OVER_BUDGET_OPERATIONS',
        problemName: 'Operating Expenses Exceed Monthly Budget',
        severity: overage >= dataset.monthlyFixedBudget * 0.25 ? 'High' : 'Medium',
        area: 'Budget Discipline',
        explanation:
          months > 1 && dataset.periodKey !== 'monthly'
            ? `Average monthly operating expenses (${dataset.currency} ${comparableMonthlyOp.toFixed(
                2
              )}/month across ${months} active months) exceeded your ${dataset.currency} ${dataset.monthlyFixedBudget.toFixed(
                2
              )} monthly budget by ${dataset.currency} ${overage.toFixed(2)}/month.`
            : `Operating expenses (${dataset.currency} ${comparableMonthlyOp.toFixed(
                2
              )}) exceeded your configured monthly budget (${dataset.currency} ${dataset.monthlyFixedBudget.toFixed(
                2
              )}) by ${dataset.currency} ${overage.toFixed(2)}.`,
        financialImpact: overage,
        recommendedAction:
          'Review recurring bills against your budget target and cap discretionary overheads for the rest of the month.',
      });
    }
  }

  // C. Excessive Discounts
  if (dataset.discountsGiven > 0 && discountRatio !== null && discountRatio >= 8) {
    findings.push({
      code: 'EXCESSIVE_DISCOUNTS',
      problemName: 'Excessive Discounts Reducing Margin',
      severity: discountRatio >= 15 ? 'High' : 'Medium',
      area: 'Sales & Pricing',
      explanation: `Discounts totaled ${dataset.currency} ${dataset.discountsGiven.toFixed(
        2
      )} (${discountRatio.toFixed(1)}% of gross sales), directly lowering realized revenue.`,
      financialImpact: round2(dataset.discountsGiven),
      recommendedAction:
        'Limit steep discounts to clearance or slow-moving items rather than core daily sellers.',
    });
  }

  // D. Unsold Inventory / Wastage
  if (dataset.wastageCost > 0) {
    findings.push({
      code: 'INVENTORY_WASTAGE',
      problemName: 'Recorded Inventory Wastage / Loss',
      severity: rev > 0 && dataset.wastageCost / rev >= 0.05 ? 'High' : 'Medium',
      area: 'Inventory Control',
      explanation: `Recorded stock wastage or spoilage totaled ${dataset.currency} ${dataset.wastageCost.toFixed(
        2
      )} in ${dataset.periodLabel}.`,
      financialImpact: round2(dataset.wastageCost),
      recommendedAction:
        'Order perishable or short-shelf-life goods in smaller batches and apply First-In, First-Out (FIFO) shelf rotation.',
    });
  }

  // E. Low or Declining Sales
  if (rev === 0 && (accountingExpenses > 0 || dataset.products.length > 0)) {
    findings.push({
      code: 'LOW_SALES',
      problemName: 'No Sales Recorded in Selected Period',
      severity: 'High',
      area: 'Sales Volume',
      explanation: `Zero sales were recorded during ${dataset.periodLabel} while expenses totaled ${dataset.currency} ${accountingExpenses.toFixed(
        2
      )}.`,
      financialImpact: round2(accountingExpenses),
      recommendedAction:
        'Check if daily sales entries are up to date, review store traffic, and promote top-demand items.',
    });
  } else if (
    dataset.previousPeriodRevenue !== null &&
    dataset.previousPeriodRevenue > 0 &&
    rev < dataset.previousPeriodRevenue * 0.85
  ) {
    const dropPct = round2(
      ((dataset.previousPeriodRevenue - rev) / dataset.previousPeriodRevenue) * 100
    );
    findings.push({
      code: 'DECLINING_SALES',
      problemName: 'Decreasing Sales Trend',
      severity: dropPct >= 25 ? 'High' : 'Medium',
      area: 'Sales Performance',
      explanation: `Sales revenue (${dataset.currency} ${rev.toFixed(
        2
      )}) decreased by ${dropPct.toFixed(1)}% compared to the previous period (${
        dataset.currency
      } ${dataset.previousPeriodRevenue.toFixed(2)}).`,
      financialImpact: round2(dataset.previousPeriodRevenue - rev),
      recommendedAction:
        'Investigate which product categories dropped in volume, check stockouts on popular items, and refresh storefront visibility.',
    });
  }

  // F. Low or Negative Profit Margin Products
  const negativeMarginProducts = dataset.products.filter((p) => p.profitStatus === 'negative');
  const lowMarginProducts = dataset.products.filter((p) => p.profitStatus === 'low');

  if (negativeMarginProducts.length > 0) {
    const names = negativeMarginProducts
      .slice(0, 4)
      .map((p) => p.name)
      .join(', ');
    findings.push({
      code: 'NEGATIVE_MARGIN_PRODUCTS',
      problemName: 'Products Selling Below Cost',
      severity: 'High',
      area: 'Product Pricing',
      explanation: `${negativeMarginProducts.length} product(s) have a selling price lower than purchase price (${names}), causing a loss on every unit sold.`,
      financialImpact: round2(
        negativeMarginProducts.reduce(
          (sum, p) => sum + Math.abs(p.unitProfit) * Math.max(p.unitsSold, 1),
          0
        )
      ),
      recommendedAction:
        'Increase selling prices above purchase cost immediately or renegotiate supplier pricing for these items.',
    });
  } else if (lowMarginProducts.length > 0) {
    const names = lowMarginProducts
      .slice(0, 4)
      .map((p) => p.name)
      .join(', ');
    findings.push({
      code: 'LOW_PROFIT_MARGIN_PRODUCTS',
      problemName: 'Low Profit Margin Products',
      severity: 'Medium',
      area: 'Product Pricing',
      explanation: `${lowMarginProducts.length} product(s) earn under 10% gross margin (${names}), which may not cover store rent and utilities.`,
      financialImpact: null,
      recommendedAction:
        'Review pricing or bundle low-margin items with higher-margin complementary products.',
    });
  }

  // G. Dominant / Unnecessary Expense Category
  const expenseEntries = Object.entries(dataset.expenseByCategory)
    .filter(([cat, val]) => cat !== 'Purchasing' && val > 0)
    .sort((a, b) => b[1] - a[1]);

  if (expenseEntries.length > 0 && dataset.operatingExpenses > 0) {
    const [topCat, topAmount] = expenseEntries[0];
    const shareOfOp = round2((topAmount / dataset.operatingExpenses) * 100);
    if ((rev > 0 && (topAmount / rev) * 100 >= 15) || shareOfOp >= 40) {
      findings.push({
        code: 'DOMINANT_EXPENSE_CATEGORY',
        problemName: `High ${topCat} Expenses`,
        severity: rev > 0 && (topAmount / rev) * 100 >= 25 ? 'High' : 'Medium',
        area: `Expense Category: ${topCat}`,
        explanation: `${topCat} (${dataset.currency} ${topAmount.toFixed(
          2
        )}) represents ${shareOfOp.toFixed(1)}% of all operating expenses${
          rev > 0 ? ` (${((topAmount / rev) * 100).toFixed(1)}% of revenue)` : ''
        }.`,
        financialImpact: round2(topAmount),
        recommendedAction: `Audit ${topCat.toLowerCase()} bills for avoidable usage, contract renegotiation, or monthly spending limits.`,
      });
    }
  }

  // H. Slow-Moving & Overstocked Inventory
  const slowMoving = dataset.products.filter((p) => p.isSlowMoving && p.stockQuantity > 0);
  if (slowMoving.length > 0) {
    const tiedUpValue = round2(slowMoving.reduce((sum, p) => sum + p.stockValue, 0));
    const names = slowMoving
      .slice(0, 4)
      .map((p) => p.name)
      .join(', ');
    findings.push({
      code: 'SLOW_MOVING_INVENTORY',
      problemName: 'Slow-Moving / Overstocked Inventory',
      severity: tiedUpValue > rev * 0.25 && rev > 0 ? 'High' : 'Medium',
      area: 'Inventory Turnover',
      explanation: `${slowMoving.length} product(s) (${names}) have had minimal or no movement within ${dataset.slowMovingDays} days, tying up ${dataset.currency} ${tiedUpValue.toFixed(
        2
      )} in unsold stock.`,
      financialImpact: tiedUpValue,
      recommendedAction:
        'Stop restocking these slow-moving SKUs and run targeted clearance bundles to free up working capital.',
    });
  }

  // I. Year-over-Year Decline when multiple real years exist
  if (dataset.yearlyComparison && dataset.yearlyComparison.length >= 2) {
    const prevYr = dataset.yearlyComparison[dataset.yearlyComparison.length - 2];
    const currYr = dataset.yearlyComparison[dataset.yearlyComparison.length - 1];
    if (currYr.trend === 'declined') {
      const profitDrop = round2(prevYr.profit - currYr.profit);
      findings.push({
        code: 'YEAR_OVER_YEAR_DECLINE',
        problemName: `Year-over-Year Performance Decline (${prevYr.year} → ${currYr.year})`,
        severity: currYr.loss > prevYr.loss ? 'High' : 'Medium',
        area: 'Multi-Year Performance',
        explanation: `Compared to ${prevYr.year} (${dataset.currency} ${prevYr.profit.toFixed(
          2
        )}), net performance in ${currYr.year} (${dataset.currency} ${currYr.profit.toFixed(
          2
        )}) decreased by ${dataset.currency} ${profitDrop.toFixed(2)}.`,
        financialImpact: profitDrop,
        recommendedAction: `Review year-over-year revenue and expense changes between ${prevYr.year} and ${currYr.year} to pinpoint rising supplier or overhead costs.`,
      });
    }
  }

  // J. Overall Net Loss Summary Driver Breakdown (guarantees clear loss reason even across balanced categories)
  const ownerCostDrivers = [
    { label: 'purchasing costs', value: dataset.purchasingCost },
    { label: 'operating expenses', value: dataset.operatingExpenses },
    { label: 'inventory wastage', value: dataset.wastageCost },
  ]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  if (status === 'loss' && rev > 0 && profitMargin !== null) {
    const lossAmount = round2(Math.abs(netProfit));
    const driverText =
      ownerCostDrivers.length > 0
        ? ` Primary cost drivers: ${ownerCostDrivers
            .slice(0, 2)
            .map(
              (d) =>
                `${d.label} (${dataset.currency} ${d.value.toFixed(2)}, ${round2(
                  (d.value / rev) * 100
                ).toFixed(1)}% of revenue)`
            )
            .join(' and ')}.`
        : '';

    findings.push({
      code: 'OVERALL_OPERATING_LOSS',
      problemName: 'Negative Profit Margin (Net Loss)',
      severity: profitMargin <= -15 ? 'High' : 'Medium',
      area: 'Overall Profitability',
      explanation: `Accounted costs (${dataset.currency} ${accountingExpenses.toFixed(
        2
      )}) exceed sales revenue (${dataset.currency} ${rev.toFixed(
        2
      )}) by ${dataset.currency} ${lossAmount.toFixed(2)} (${profitMargin.toFixed(
        1
      )}% net margin).${driverText}`,
      financialImpact: lossAmount,
      recommendedAction: `Reduce total spending or lift sales revenue by at least ${dataset.currency} ${lossAmount.toFixed(
        2
      )} to reach breakeven, starting with ${ownerCostDrivers[0]?.label || 'your largest expense category'}.`,
    });
  }

  let summaryExplanation = '';
  if (status === 'loss') {
    const topDriversNote =
      ownerCostDrivers.length > 0
        ? ` Main cost drivers: ${ownerCostDrivers
            .slice(0, 2)
            .map((d) => `${d.label} (${dataset.currency} ${d.value.toFixed(2)})`)
            .join(' and ')}.`
        : '';
    summaryExplanation = `${dataset.businessName} is operating at a net loss of ${dataset.currency} ${Math.abs(
      netProfit
    ).toFixed(2)} for ${dataset.periodLabel}. Total accounted costs (${
      dataset.currency
    } ${accountingExpenses.toFixed(2)}) exceed revenue (${dataset.currency} ${rev.toFixed(
      2
    )}).${topDriversNote}`;
  } else if (status === 'breakeven') {
    summaryExplanation = `${dataset.businessName} is at breakeven for ${dataset.periodLabel} with revenue matching expenses (${dataset.currency} ${rev.toFixed(
      2
    )}).`;
  } else {
    summaryExplanation = `${dataset.businessName} achieved a net profit of ${dataset.currency} ${netProfit.toFixed(
      2
    )} (${profitMargin?.toFixed(1)}% margin) for ${dataset.periodLabel}.`;
  }

  const fallbackSuggestions: IAISuggestion[] = findings.slice(0, 5).map((f) => ({
    title: f.problemName,
    reason: f.explanation,
    actionSteps: [f.recommendedAction],
  }));

  if (fallbackSuggestions.length === 0) {
    fallbackSuggestions.push({
      title: 'Operations Look Balanced',
      reason: `Measured figures for ${dataset.periodLabel} show healthy margins and no severe cost anomalies.`,
      actionSteps: [
        'Keep logging daily sales and expenses consistently.',
        'Monitor low-stock alerts so fast-moving items stay available.',
      ],
    });
  }

  void totalExpenses;

  return { metrics, summaryExplanation, findings, fallbackSuggestions };
}

