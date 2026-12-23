import type { Types } from 'mongoose';
import type { IBusiness } from '../models/Business.ts';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import { EarlyWarning, type WarningSeverity } from '../models/EarlyWarning.ts';
import {
  computeYearlyComparison,
  type YearlyComparisonPoint,
} from './lossDetectionService.ts';

export interface MonthlyHistoricalPoint {
  month: string; // YYYY-MM
  revenue: number;
  purchasingCost: number;
  operatingExpenses: number;
  wastageCost: number;
  discounts: number;
  totalExpenses: number;
  netProfit: number;
  loss: number;
  profitMargin: number | null;
  expenseRatio: number | null;
  isLossMonth: boolean;
  isForecast?: boolean;
}

export interface ProductMarginSnapshot {
  name: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  unitProfit: number;
  marginPercent: number | null;
  unitsSold: number;
  stockQuantity: number;
}

export interface TrendSignal {
  id: string;
  label: string;
  direction: 'improving' | 'worsening' | 'stable' | 'insufficient_data';
  summary: string;
  periodUsed: string;
  changePct: number | null;
}

export interface GeneratedWarningCandidate {
  code: string;
  title: string;
  detectedIssue: string;
  supportingValues: string;
  supportingMetrics: Record<string, number | string | null>;
  comparisonPeriod: string;
  triggerReason: string;
  severity: WarningSeverity;
  suggestedAction: string;
}

export interface ForecastPoint {
  month: string;
  projectedRevenue: number;
  projectedExpenses: number;
  projectedNetProfit: number;
  projectedMargin: number | null;
  isForecast: true;
}

export interface StatisticalForecastResult {
  available: boolean;
  method: string;
  minimumMonthsRequired: number;
  monthsAvailable: number;
  dataPeriodUsed: string | null;
  reliabilityNote: string;
  reasonUnavailable?: string;
  revenueSlopePerMonth?: number;
  expenseSlopePerMonth?: number;
  profitSlopePerMonth?: number;
  revenueRSquared?: number;
  expenseRSquared?: number;
  points: ForecastPoint[];
}

export interface HistoricalTrendEvaluation {
  currency: string;
  dataCoverage: {
    totalMonths: number;
    totalYears: number;
    firstMonth: string | null;
    lastMonth: string | null;
    lossMonthCount: number;
    consecutiveLossMonths: number;
    hasSufficientTrendData: boolean;
    hasSufficientForecastData: boolean;
  };
  monthlySeries: MonthlyHistoricalPoint[];
  yearlySeries: YearlyComparisonPoint[];
  recurringLossMonths: Array<{ monthName: string; lossOccurrences: number; years: string[] }>;
  trendSignals: TrendSignal[];
  warnings: GeneratedWarningCandidate[];
  forecast: StatisticalForecastResult;
  negativeMarginProducts: ProductMarginSnapshot[];
  lowMarginProducts: ProductMarginSnapshot[];
}

const MIN_TREND_MONTHS = 2;
const MIN_FORECAST_MONTHS = 4;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmtMoney(n: number, currency: string): string {
  return `${currency} ${round2(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function addMonths(ym: string, offset: number): string {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function computeLinearRegression(values: number[]): {
  slope: number;
  intercept: number;
  rSquared: number;
} {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] || 0, rSquared: 0 };

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, rSquared: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * i;
    ssTot += (values[i] - meanY) ** 2;
    ssRes += (values[i] - predicted) ** 2;
  }

  const rSquared = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;

  return {
    slope: round2(slope),
    intercept: round2(intercept),
    rSquared: Math.round(rSquared * 1000) / 1000,
  };
}

function countTrailingConsecutive(
  series: MonthlyHistoricalPoint[],
  predicate: (curr: MonthlyHistoricalPoint, prev: MonthlyHistoricalPoint) => boolean
): number {
  let count = 0;
  for (let i = series.length - 1; i >= 1; i--) {
    if (predicate(series[i], series[i - 1])) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

export function evaluateHistoricalTrends(params: {
  monthlySeries: MonthlyHistoricalPoint[];
  yearlySeries: YearlyComparisonPoint[];
  products: ProductMarginSnapshot[];
  currency: string;
}): HistoricalTrendEvaluation {
  const { currency, products } = params;
  const monthlySeries = [...params.monthlySeries].sort((a, b) => a.month.localeCompare(b.month));
  const yearlySeries = [...params.yearlySeries].sort((a, b) => a.year.localeCompare(b.year));

  const n = monthlySeries.length;
  const firstMonth = n > 0 ? monthlySeries[0].month : null;
  const lastMonth = n > 0 ? monthlySeries[n - 1].month : null;
  const fullRangeLabel =
    firstMonth && lastMonth
      ? firstMonth === lastMonth
        ? firstMonth
        : `${firstMonth} to ${lastMonth} (${n} months)`
      : 'No recorded months';

  const lossMonths = monthlySeries.filter((m) => m.isLossMonth);
  let consecutiveLossMonths = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (monthlySeries[i].isLossMonth) consecutiveLossMonths++;
    else break;
  }

  // Recurring calendar month loss patterns (e.g., losing money in March across multiple years)
  const calendarLossMap = new Map<number, string[]>();
  for (const m of lossMonths) {
    const [yr, moStr] = m.month.split('-');
    const moIdx = Number(moStr) - 1;
    if (moIdx >= 0 && moIdx < 12) {
      const yrs = calendarLossMap.get(moIdx) || [];
      if (!yrs.includes(yr)) yrs.push(yr);
      calendarLossMap.set(moIdx, yrs);
    }
  }
  const recurringLossMonths = Array.from(calendarLossMap.entries())
    .filter(([, yrs]) => yrs.length >= 2)
    .map(([moIdx, yrs]) => ({
      monthName: MONTH_NAMES[moIdx],
      lossOccurrences: yrs.length,
      years: yrs.sort(),
    }));

  const negativeMarginProducts = products.filter((p) => p.unitProfit < 0);
  const lowMarginProducts = products.filter(
    (p) => p.unitProfit >= 0 && p.marginPercent !== null && p.marginPercent < 10
  );

  const trendSignals: TrendSignal[] = [];
  const warnings: GeneratedWarningCandidate[] = [];

  // Compare recent window vs preceding window when enough months exist
  if (n >= MIN_TREND_MONTHS) {
    const first = monthlySeries[0];
    const last = monthlySeries[n - 1];
    const prev = monthlySeries[n - 2];

    const revChangePct =
      prev.revenue > 0 ? round2(((last.revenue - prev.revenue) / prev.revenue) * 100) : null;
    const revSpanChangePct =
      first.revenue > 0 ? round2(((last.revenue - first.revenue) / first.revenue) * 100) : null;
    const expChangePct =
      prev.totalExpenses > 0
        ? round2(((last.totalExpenses - prev.totalExpenses) / prev.totalExpenses) * 100)
        : null;
    const expSpanChangePct =
      first.totalExpenses > 0
        ? round2(((last.totalExpenses - first.totalExpenses) / first.totalExpenses) * 100)
        : null;

    const revReg = computeLinearRegression(monthlySeries.map((m) => m.revenue));
    const expReg = computeLinearRegression(monthlySeries.map((m) => m.totalExpenses));
    const consecExpRise = countTrailingConsecutive(
      monthlySeries,
      (c, p) => c.totalExpenses > p.totalExpenses + 0.01
    );
    const consecRevDrop = countTrailingConsecutive(
      monthlySeries,
      (c, p) => c.revenue < p.revenue - 0.01
    );
    const consecMarginDrop = countTrailingConsecutive(
      monthlySeries,
      (c, p) =>
        c.profitMargin !== null && p.profitMargin !== null && c.profitMargin < p.profitMargin - 0.5
    );

    // Trend Signal 1: Revenue
    const revDir: TrendSignal['direction'] =
      revReg.slope < -1 && (revSpanChangePct === null || revSpanChangePct <= -5)
        ? 'worsening'
        : revReg.slope > 1 && (revSpanChangePct === null || revSpanChangePct >= 5)
          ? 'improving'
          : 'stable';
    trendSignals.push({
      id: 'revenue_trend',
      label: 'Revenue Trend',
      direction: revDir,
      summary:
        revSpanChangePct !== null
          ? `Revenue moved from ${fmtMoney(first.revenue, currency)} (${first.month}) to ${fmtMoney(last.revenue, currency)} (${last.month}), a ${revSpanChangePct >= 0 ? '+' : ''}${revSpanChangePct.toFixed(1)}% change.`
          : `Latest monthly revenue is ${fmtMoney(last.revenue, currency)} (${last.month}).`,
      periodUsed: fullRangeLabel,
      changePct: revSpanChangePct,
    });

    // Trend Signal 2: Expenses
    const expDir: TrendSignal['direction'] =
      expReg.slope > 1 && (expSpanChangePct === null || expSpanChangePct >= 5)
        ? 'worsening'
        : expReg.slope < -1 && (expSpanChangePct === null || expSpanChangePct <= -5)
          ? 'improving'
          : 'stable';
    trendSignals.push({
      id: 'expense_trend',
      label: 'Operating & Total Expense Trend',
      direction: expDir,
      summary:
        expSpanChangePct !== null
          ? `Total expenses moved from ${fmtMoney(first.totalExpenses, currency)} (${first.month}) to ${fmtMoney(last.totalExpenses, currency)} (${last.month}), a ${expSpanChangePct >= 0 ? '+' : ''}${expSpanChangePct.toFixed(1)}% change.`
          : `Latest monthly expenses are ${fmtMoney(last.totalExpenses, currency)} (${last.month}).`,
      periodUsed: fullRangeLabel,
      changePct: expSpanChangePct,
    });

    // Trend Signal 3: Profit Margin
    const marginDelta =
      first.profitMargin !== null && last.profitMargin !== null
        ? round2(last.profitMargin - first.profitMargin)
        : null;
    trendSignals.push({
      id: 'margin_trend',
      label: 'Profit Margin Trend',
      direction:
        marginDelta === null
          ? 'insufficient_data'
          : marginDelta <= -3
            ? 'worsening'
            : marginDelta >= 3
              ? 'improving'
              : 'stable',
      summary:
        marginDelta !== null && first.profitMargin !== null && last.profitMargin !== null
          ? `Net margin shifted from ${first.profitMargin.toFixed(1)}% (${first.month}) to ${last.profitMargin.toFixed(1)}% (${last.month}) (${marginDelta >= 0 ? '+' : ''}${marginDelta.toFixed(1)} pts).`
          : 'Margin comparison unavailable due to zero revenue in baseline or latest month.',
      periodUsed: fullRangeLabel,
      changePct: marginDelta,
    });

    // Warning 1: Continuously Increasing Expenses
    if (consecExpRise >= 2 || (n >= 3 && expSpanChangePct !== null && expSpanChangePct >= 15 && expReg.slope > 0)) {
      const startIdx = Math.max(0, n - 1 - Math.max(consecExpRise, 2));
      const basePt = monthlySeries[startIdx];
      const deltaAmt = round2(last.totalExpenses - basePt.totalExpenses);
      const deltaPct =
        basePt.totalExpenses > 0 ? round2((deltaAmt / basePt.totalExpenses) * 100) : null;
      const severity: WarningSeverity =
        consecExpRise >= 3 || (deltaPct !== null && deltaPct >= 25) ? 'High' : 'Medium';

      warnings.push({
        code: 'TREND_INCREASING_EXPENSES',
        title: 'Continuously Increasing Expenses',
        detectedIssue: `Total monthly expenses have climbed${
          consecExpRise >= 2 ? ` for ${consecExpRise + 1} consecutive months` : ' significantly across recent records'
        }.`,
        supportingValues: `${basePt.month}: ${fmtMoney(basePt.totalExpenses, currency)} → ${last.month}: ${fmtMoney(last.totalExpenses, currency)} (+${fmtMoney(deltaAmt, currency)}${deltaPct !== null ? `, +${deltaPct.toFixed(1)}%` : ''})`,
        supportingMetrics: {
          baselineExpenses: basePt.totalExpenses,
          latestExpenses: last.totalExpenses,
          consecutiveIncreases: consecExpRise,
          changePct: deltaPct,
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason:
          consecExpRise >= 2
            ? `Triggered because expenses rose strictly month-over-month for ${consecExpRise + 1} consecutive periods.`
            : `Triggered because expenses grew ${deltaPct?.toFixed(1)}% (threshold ≥ 15%) with positive slope (${expReg.slope.toFixed(2)}/mo).`,
        severity,
        suggestedAction:
          'Audit the top expense categories across these months (rent, utilities, purchasing, salaries) and set a hard monthly spending cap before margins turn negative.',
      });
    }

    // Warning 2: Declining Revenue
    if (
      consecRevDrop >= 2 ||
      (revChangePct !== null && revChangePct <= -15) ||
      (n >= 3 && revSpanChangePct !== null && revSpanChangePct <= -15 && revReg.slope < 0)
    ) {
      const startIdx = consecRevDrop >= 2 ? Math.max(0, n - 1 - consecRevDrop) : Math.max(0, n - 2);
      const basePt = monthlySeries[startIdx];
      const dropAmt = round2(basePt.revenue - last.revenue);
      const dropPct = basePt.revenue > 0 ? round2((dropAmt / basePt.revenue) * 100) : null;
      const severity: WarningSeverity =
        consecRevDrop >= 3 || (dropPct !== null && dropPct >= 25) ? 'High' : 'Medium';

      warnings.push({
        code: 'TREND_DECLINING_REVENUE',
        title: 'Declining Sales Revenue',
        detectedIssue:
          consecRevDrop >= 2
            ? `Sales revenue has declined for ${consecRevDrop + 1} consecutive months.`
            : `Sales revenue dropped sharply compared to the prior period.`,
        supportingValues: `${basePt.month}: ${fmtMoney(basePt.revenue, currency)} → ${last.month}: ${fmtMoney(last.revenue, currency)} (-${fmtMoney(dropAmt, currency)}${dropPct !== null ? `, -${dropPct.toFixed(1)}%` : ''})`,
        supportingMetrics: {
          baselineRevenue: basePt.revenue,
          latestRevenue: last.revenue,
          consecutiveDrops: consecRevDrop,
          dropPct,
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason:
          consecRevDrop >= 2
            ? `Triggered because monthly revenue declined consecutively over ${consecRevDrop + 1} months.`
            : `Triggered because revenue fell ${dropPct?.toFixed(1)}% (threshold ≥ 15% drop).`,
        severity,
        suggestedAction:
          'Identify which product lines dropped in sales volume, verify whether popular items are out of stock, and run targeted retention campaigns.',
      });
    }

    // Warning 3: Expenses Growing Faster Than Revenue
    if (
      expSpanChangePct !== null &&
      revSpanChangePct !== null &&
      expSpanChangePct - revSpanChangePct >= 10 &&
      last.totalExpenses > first.totalExpenses
    ) {
      const gapPts = round2(expSpanChangePct - revSpanChangePct);
      warnings.push({
        code: 'TREND_EXPENSES_OUTPACING_REVENUE',
        title: 'Expenses Increasing Faster Than Revenue',
        detectedIssue: `Expense growth (+${expSpanChangePct.toFixed(1)}%) outpaced revenue growth (${revSpanChangePct >= 0 ? '+' : ''}${revSpanChangePct.toFixed(1)}%) by ${gapPts.toFixed(1)} percentage points.`,
        supportingValues: `Revenue: ${fmtMoney(first.revenue, currency)} → ${fmtMoney(last.revenue, currency)} | Expenses: ${fmtMoney(first.totalExpenses, currency)} → ${fmtMoney(last.totalExpenses, currency)}`,
        supportingMetrics: {
          revenueChangePct: revSpanChangePct,
          expenseChangePct: expSpanChangePct,
          growthGapPct: gapPts,
        },
        comparisonPeriod: `${first.month} vs ${last.month}`,
        triggerReason: `Triggered because expense percentage growth exceeded revenue percentage growth by ${gapPts.toFixed(1)} points (threshold ≥ 10 pts).`,
        severity: gapPts >= 25 ? 'High' : 'Medium',
        suggestedAction:
          'Review supplier cost increases and fixed overhead ratios. Re-price core SKUs or trim variable overheads so cost growth aligns with sales.',
      });
    }

    // Warning 4: Consistently Decreasing Profit Margins
    if (consecMarginDrop >= 2 || (marginDelta !== null && marginDelta <= -8)) {
      const startIdx = consecMarginDrop >= 2 ? Math.max(0, n - 1 - consecMarginDrop) : 0;
      const basePt = monthlySeries[startIdx];
      const baseM = basePt.profitMargin ?? 0;
      const lastM = last.profitMargin ?? 0;
      const mDrop = round2(baseM - lastM);
      warnings.push({
        code: 'TREND_DECREASING_MARGIN',
        title: 'Profit Margins Consistently Decreasing',
        detectedIssue: `Net profit margin fell by ${mDrop.toFixed(1)} percentage points over the comparison window.`,
        supportingValues: `${basePt.month}: ${baseM.toFixed(1)}% → ${last.month}: ${lastM.toFixed(1)}% (-${mDrop.toFixed(1)} percentage points)`,
        supportingMetrics: {
          baselineMargin: baseM,
          latestMargin: lastM,
          marginDropPoints: mDrop,
          consecutiveDrops: consecMarginDrop,
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason:
          consecMarginDrop >= 2
            ? `Triggered because net profit margin compressed across ${consecMarginDrop + 1} consecutive months.`
            : `Triggered because net margin fell ${mDrop.toFixed(1)} percentage points (threshold ≥ 8 pts).`,
        severity: lastM < 0 || mDrop >= 15 ? 'High' : 'Medium',
        suggestedAction:
          'Limit blanket discounts, adjust selling prices on thin-margin items, and negotiate better wholesale rates.',
      });
    }

    // Warning 5: Increasing Inventory Wastage
    const wastageMonths = monthlySeries.filter((m) => m.wastageCost > 0);
    if (wastageMonths.length >= 2) {
      const prevW = wastageMonths[wastageMonths.length - 2];
      const lastW = wastageMonths[wastageMonths.length - 1];
      if (lastW.wastageCost > prevW.wastageCost * 1.15) {
        const wPct = round2(((lastW.wastageCost - prevW.wastageCost) / prevW.wastageCost) * 100);
        warnings.push({
          code: 'TREND_INCREASING_WASTAGE',
          title: 'Increasing Inventory Wastage Cost',
          detectedIssue: `Recorded inventory wastage/spoilage cost rose by ${wPct.toFixed(1)}% compared to the prior month with wastage.`,
          supportingValues: `${prevW.month}: ${fmtMoney(prevW.wastageCost, currency)} → ${lastW.month}: ${fmtMoney(lastW.wastageCost, currency)} (+${fmtMoney(lastW.wastageCost - prevW.wastageCost, currency)})`,
          supportingMetrics: {
            previousWastage: prevW.wastageCost,
            latestWastage: lastW.wastageCost,
            increasePct: wPct,
          },
          comparisonPeriod: `${prevW.month} vs ${lastW.month}`,
          triggerReason: `Triggered because wastage cost increased by ${wPct.toFixed(1)}% (threshold > 15%).`,
          severity: wPct >= 40 ? 'High' : 'Medium',
          suggestedAction:
            'Reduce order batch sizes for perishable SKUs, enforce FIFO shelf rotation, and run early markdowns before expiry.',
        });
      }
    }

    void expChangePct;
  } else {
    trendSignals.push({
      id: 'insufficient_history',
      label: 'Historical Trend Coverage',
      direction: 'insufficient_data',
      summary:
        n === 0
          ? 'No dated sales or expense records found yet. Log transactions across at least 2 distinct months to activate trend detection.'
          : `Only 1 month (${firstMonth}) of records is available. Add transactions in at least 1 additional month to detect trends.`,
      periodUsed: fullRangeLabel,
      changePct: null,
    });
  }

  // Warning 6: Repeated Monthly Losses (works whenever >= 2 loss months exist)
  if (lossMonths.length >= 2) {
    const totalCumulativeLoss = round2(lossMonths.reduce((sum, m) => sum + m.loss, 0));
    const recentLossLabels = lossMonths
      .slice(-4)
      .map((m) => `${m.month} (-${fmtMoney(m.loss, currency)})`)
      .join(', ');
    warnings.push({
      code: 'TREND_REPEATED_LOSSES',
      title:
        consecutiveLossMonths >= 2
          ? `Repeated Consecutive Monthly Losses (${consecutiveLossMonths} Months)`
          : `Repeated Monthly Losses (${lossMonths.length} of ${n} Months)`,
      detectedIssue:
        consecutiveLossMonths >= 2
          ? `The business has operated at a net loss for ${consecutiveLossMonths} straight months.`
          : `The business recorded net losses in ${lossMonths.length} out of ${n} recorded months.`,
      supportingValues: `Cumulative loss: ${fmtMoney(totalCumulativeLoss, currency)} | Recent loss months: ${recentLossLabels}`,
      supportingMetrics: {
        lossMonthCount: lossMonths.length,
        totalMonths: n,
        consecutiveLossMonths,
        cumulativeLoss: totalCumulativeLoss,
      },
      comparisonPeriod: fullRangeLabel,
      triggerReason: `Triggered because net profit was negative in ${lossMonths.length} months (threshold ≥ 2 loss months).`,
      severity: consecutiveLossMonths >= 3 || lossMonths.length >= 4 ? 'High' : 'Medium',
      suggestedAction:
        'Build an immediate breakeven recovery plan: freeze non-essential spending, clear slow-moving inventory for cash, and review supplier contracts.',
    });
  }

  // Warning 7: Products with Negative Margins
  if (negativeMarginProducts.length > 0) {
    const names = negativeMarginProducts
      .slice(0, 4)
      .map((p) => `${p.name} (${fmtMoney(p.unitProfit, currency)}/unit)`)
      .join(', ');
    const estimatedLoss = round2(
      negativeMarginProducts.reduce(
        (sum, p) => sum + Math.abs(p.unitProfit) * Math.max(p.unitsSold, 1),
        0
      )
    );
    warnings.push({
      code: 'TREND_NEGATIVE_MARGIN_PRODUCTS',
      title: 'Products Generating Negative Margins',
      detectedIssue: `${negativeMarginProducts.length} product(s) are priced below purchase cost, creating a guaranteed loss on every unit sold.`,
      supportingValues: `Affected items: ${names} | Estimated impact: ${fmtMoney(estimatedLoss, currency)}`,
      supportingMetrics: {
        productCount: negativeMarginProducts.length,
        estimatedImpact: estimatedLoss,
      },
      comparisonPeriod: 'Current active product catalog',
      triggerReason: 'Triggered because sellingPrice < purchasePrice for one or more products.',
      severity: 'High',
      suggestedAction:
        'Raise selling prices above unit purchase cost immediately or renegotiate supplier purchase rates before selling remaining stock.',
    });
  }

  // Warning 8: Multi-Year Recurring Performance Deterioration
  if (yearlySeries.length >= 2) {
    const prevYr = yearlySeries[yearlySeries.length - 2];
    const currYr = yearlySeries[yearlySeries.length - 1];
    if (currYr.trend === 'declined') {
      const diff = round2(prevYr.profit - currYr.profit);
      warnings.push({
        code: 'TREND_MULTI_YEAR_DETERIORATION',
        title: `Annual Financial Deterioration (${prevYr.year} → ${currYr.year})`,
        detectedIssue: `Annual net earnings declined from ${prevYr.year} to ${currYr.year}${
          currYr.gapYears.length > 0 ? ` (note: no records for ${currYr.gapYears.join(', ')})` : ''
        }.`,
        supportingValues: `${prevYr.year} Net: ${fmtMoney(prevYr.profit, currency)} → ${currYr.year} Net: ${fmtMoney(currYr.profit, currency)} (-${fmtMoney(diff, currency)})`,
        supportingMetrics: {
          previousYearProfit: prevYr.profit,
          currentYearProfit: currYr.profit,
          profitDrop: diff,
        },
        comparisonPeriod: `${prevYr.year} vs ${currYr.year}`,
        triggerReason: `Triggered because ${currYr.year} net profit was lower than ${prevYr.year} net profit.`,
        severity: currYr.loss > prevYr.loss ? 'High' : 'Low',
        suggestedAction: `Compare full-year ${currYr.year} revenue and overhead categories against ${prevYr.year} to reverse recurring annual profit erosion.`,
      });
    }
  }

  // Statistical Forecast (Ordinary Least Squares Linear Regression)
  let forecast: StatisticalForecastResult;
  if (n < MIN_FORECAST_MONTHS) {
    forecast = {
      available: false,
      method: 'Ordinary Least Squares (OLS) Linear Trend Extrapolation',
      minimumMonthsRequired: MIN_FORECAST_MONTHS,
      monthsAvailable: n,
      dataPeriodUsed: firstMonth && lastMonth ? `${firstMonth} to ${lastMonth}` : null,
      reliabilityNote:
        'Forecasts are withheld until enough real historical months exist to prevent misleading predictions.',
      reasonUnavailable: `Insufficient historical data for forecasting. ProfitLens requires at least ${MIN_FORECAST_MONTHS} distinct months of recorded transactions; currently ${n} month(s) are available.`,
      points: [],
    };
  } else {
    const revReg = computeLinearRegression(monthlySeries.map((m) => m.revenue));
    const expReg = computeLinearRegression(monthlySeries.map((m) => m.totalExpenses));
    const profitReg = computeLinearRegression(monthlySeries.map((m) => m.netProfit));

    const points: ForecastPoint[] = [1, 2, 3].map((step) => {
      const idx = n - 1 + step;
      const projectedRevenue = round2(Math.max(0, revReg.intercept + revReg.slope * idx));
      const projectedExpenses = round2(Math.max(0, expReg.intercept + expReg.slope * idx));
      const projectedNetProfit = round2(projectedRevenue - projectedExpenses);
      const projectedMargin =
        projectedRevenue > 0 ? round2((projectedNetProfit / projectedRevenue) * 100) : null;
      return {
        month: addMonths(lastMonth!, step),
        projectedRevenue,
        projectedExpenses,
        projectedNetProfit,
        projectedMargin,
        isForecast: true,
      };
    });

    const avgR2 = (revReg.rSquared + expReg.rSquared) / 2;
    const fitLabel =
      avgR2 >= 0.7 ? 'strong linear fit' : avgR2 >= 0.4 ? 'moderate linear fit' : 'low linear fit (high volatility)';

    forecast = {
      available: true,
      method: 'Ordinary Least Squares (OLS) Linear Trend Extrapolation',
      minimumMonthsRequired: MIN_FORECAST_MONTHS,
      monthsAvailable: n,
      dataPeriodUsed: `${firstMonth} to ${lastMonth} (${n} months)`,
      reliabilityNote: `Statistical trend projection based on ${n} actual historical months (${fitLabel}, Revenue R²=${revReg.rSquared}, Expense R²=${expReg.rSquared}). Projections illustrate current trajectory only and are not guaranteed future outcomes.`,
      revenueSlopePerMonth: revReg.slope,
      expenseSlopePerMonth: expReg.slope,
      profitSlopePerMonth: profitReg.slope,
      revenueRSquared: revReg.rSquared,
      expenseRSquared: expReg.rSquared,
      points,
    };
  }

  return {
    currency,
    dataCoverage: {
      totalMonths: n,
      totalYears: yearlySeries.length,
      firstMonth,
      lastMonth,
      lossMonthCount: lossMonths.length,
      consecutiveLossMonths,
      hasSufficientTrendData: n >= MIN_TREND_MONTHS,
      hasSufficientForecastData: n >= MIN_FORECAST_MONTHS,
    },
    monthlySeries,
    yearlySeries,
    recurringLossMonths,
    trendSignals,
    warnings,
    forecast,
    negativeMarginProducts,
    lowMarginProducts,
  };
}

export async function analyzeAndSyncBusinessTrends(
  business: IBusiness,
  ownerId: Types.ObjectId,
  persistWarnings = true
) {
  const [sales, expenses, products, wastageTxns] = await Promise.all([
    Sale.find({ businessId: business._id })
      .select('totalAmount costPrice quantity discount saleDate')
      .lean(),
    Expense.find({ businessId: business._id })
      .select('amount category expenseDate')
      .lean(),
    Product.find({ businessId: business._id })
      .select('name category purchasePrice sellingPrice unitsSold stockQuantity')
      .lean(),
    InventoryTransaction.find({ businessId: business._id, type: 'wastage' })
      .select('quantityChange unitCost transactionDate')
      .lean(),
  ]);

  const monthBuckets = new Map<
    string,
    {
      revenue: number;
      purchasingExp: number;
      operatingExp: number;
      soldCogs: number;
      wastage: number;
      discounts: number;
    }
  >();

  const yearBuckets = new Map<
    string,
    {
      revenue: number;
      purchasingExp: number;
      operatingExp: number;
      soldCogs: number;
      wastage: number;
    }
  >();

  const getMonth = (key: string) => {
    let b = monthBuckets.get(key);
    if (!b) {
      b = { revenue: 0, purchasingExp: 0, operatingExp: 0, soldCogs: 0, wastage: 0, discounts: 0 };
      monthBuckets.set(key, b);
    }
    return b;
  };

  const getYear = (key: string) => {
    let b = yearBuckets.get(key);
    if (!b) {
      b = { revenue: 0, purchasingExp: 0, operatingExp: 0, soldCogs: 0, wastage: 0 };
      yearBuckets.set(key, b);
    }
    return b;
  };

  for (const s of sales) {
    const iso = new Date(s.saleDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    const amt = s.totalAmount || 0;
    const cogs = (s.costPrice || 0) * (s.quantity || 1);
    mb.revenue = round2(mb.revenue + amt);
    mb.soldCogs = round2(mb.soldCogs + cogs);
    mb.discounts = round2(mb.discounts + (s.discount || 0));
    yb.revenue = round2(yb.revenue + amt);
    yb.soldCogs = round2(yb.soldCogs + cogs);
  }

  for (const e of expenses) {
    const iso = new Date(e.expenseDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    const amt = e.amount || 0;
    if (e.category === 'Purchasing') {
      mb.purchasingExp = round2(mb.purchasingExp + amt);
      yb.purchasingExp = round2(yb.purchasingExp + amt);
    } else {
      mb.operatingExp = round2(mb.operatingExp + amt);
      yb.operatingExp = round2(yb.operatingExp + amt);
    }
  }

  for (const w of wastageTxns) {
    const iso = new Date(w.transactionDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const cost = Math.abs(w.quantityChange || 0) * (w.unitCost || 0);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    mb.wastage = round2(mb.wastage + cost);
    yb.wastage = round2(yb.wastage + cost);
  }

  const monthlySeries: MonthlyHistoricalPoint[] = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, b]) => {
      const purchasingCost = b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs;
      const totalExpenses = round2(purchasingCost + b.operatingExp + b.wastage);
      const netProfit = round2(b.revenue - totalExpenses);
      const loss = netProfit < 0 ? round2(Math.abs(netProfit)) : 0;
      const profitMargin = b.revenue > 0 ? round2((netProfit / b.revenue) * 100) : null;
      const expenseRatio = b.revenue > 0 ? round2((totalExpenses / b.revenue) * 100) : null;
      return {
        month,
        revenue: b.revenue,
        purchasingCost,
        operatingExpenses: b.operatingExp,
        wastageCost: b.wastage,
        discounts: b.discounts,
        totalExpenses,
        netProfit,
        loss,
        profitMargin,
        expenseRatio,
        isLossMonth: netProfit < -0.01,
      };
    });

  const yearlySeries = computeYearlyComparison(
    Array.from(yearBuckets.entries()).map(([year, b]) => ({
      year,
      revenue: b.revenue,
      expenses: round2((b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs) + b.operatingExp + b.wastage),
    }))
  );

  const productSnapshots: ProductMarginSnapshot[] = products.map((p) => {
    const unitProfit = round2(p.sellingPrice - p.purchasePrice);
    const marginPercent = p.sellingPrice > 0 ? round2((unitProfit / p.sellingPrice) * 100) : null;
    return {
      name: p.name,
      category: p.category,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      unitProfit,
      marginPercent,
      unitsSold: p.unitsSold,
      stockQuantity: p.stockQuantity,
    };
  });

  const evaluation = evaluateHistoricalTrends({
    monthlySeries,
    yearlySeries,
    products: productSnapshots,
    currency: business.currency || 'USD',
  });

  if (persistWarnings) {
    const now = new Date();
    const activeCodes = new Set(evaluation.warnings.map((w) => w.code));

    // Upsert active warnings without creating duplicates
    for (const candidate of evaluation.warnings) {
      const existing = await EarlyWarning.findOne({
        businessId: business._id,
        ownerId,
        code: candidate.code,
        status: { $in: ['active', 'acknowledged'] },
      });

      if (existing) {
        existing.title = candidate.title;
        existing.detectedIssue = candidate.detectedIssue;
        existing.supportingValues = candidate.supportingValues;
        existing.supportingMetrics = candidate.supportingMetrics;
        existing.comparisonPeriod = candidate.comparisonPeriod;
        existing.triggerReason = candidate.triggerReason;
        existing.severity = candidate.severity;
        existing.suggestedAction = candidate.suggestedAction;
        existing.lastEvaluatedAt = now;
        existing.occurrenceCount = (existing.occurrenceCount || 1) + 1;
        await existing.save();
      } else {
        await EarlyWarning.create({
          businessId: business._id,
          ownerId,
          code: candidate.code,
          title: candidate.title,
          detectedIssue: candidate.detectedIssue,
          supportingValues: candidate.supportingValues,
          supportingMetrics: candidate.supportingMetrics,
          comparisonPeriod: candidate.comparisonPeriod,
          triggerReason: candidate.triggerReason,
          severity: candidate.severity,
          suggestedAction: candidate.suggestedAction,
          status: 'active',
          conditionImproved: false,
          occurrenceCount: 1,
          firstDetectedAt: now,
          lastEvaluatedAt: now,
        });
      }
    }

    // Automatically resolve previously open warnings whose condition no longer triggers
    const openWarnings = await EarlyWarning.find({
      businessId: business._id,
      ownerId,
      status: { $in: ['active', 'acknowledged'] },
    });

    for (const oldWarn of openWarnings) {
      if (!activeCodes.has(oldWarn.code)) {
        oldWarn.status = 'resolved';
        oldWarn.conditionImproved = true;
        oldWarn.resolvedAt = now;
        oldWarn.lastEvaluatedAt = now;
        oldWarn.resolutionNote =
          'Financial condition improved: this warning condition was no longer triggered in the latest evaluation.';
        await oldWarn.save();
      }
    }
  }

  const storedWarnings = await EarlyWarning.find({
    businessId: business._id,
    ownerId,
  })
    .sort({ status: 1, lastEvaluatedAt: -1 })
    .limit(60)
    .lean();

  const activeWarnings = storedWarnings.filter(
    (w) => w.status === 'active' || w.status === 'acknowledged'
  );
  const previousWarnings = storedWarnings.filter((w) => w.status === 'resolved');

  return {
    evaluation,
    activeWarnings,
    previousWarnings,
    counts: {
      active: storedWarnings.filter((w) => w.status === 'active').length,
      acknowledged: storedWarnings.filter((w) => w.status === 'acknowledged').length,
      resolved: previousWarnings.length,
      highSeverityActive: activeWarnings.filter((w) => w.severity === 'High').length,
    },
  };
}
