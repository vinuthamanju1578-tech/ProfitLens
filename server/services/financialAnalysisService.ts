import type { Types } from 'mongoose';
import { Business, type IBusiness } from '../models/Business.ts';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import {
  computeYearlyComparison,
  detectOwnerLossFindings,
  type OwnerDiagnosticDataset,
  type ProductDiagnosticItem,
} from './lossDetectionService.ts';
import { parseDateRange } from '../utils/validation.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function buildOwnerFinancialSnapshot(
  business: IBusiness,
  period?: string,
  startDateStr?: string,
  endDateStr?: string
) {
  const { startDate, endDate, label } = parseDateRange(period, startDateStr, endDateStr);

  const saleFilter: Record<string, unknown> = { businessId: business._id };
  const expenseFilter: Record<string, unknown> = { businessId: business._id };
  const wastageFilter: Record<string, unknown> = {
    businessId: business._id,
    type: 'wastage',
  };

  if (startDate && endDate) {
    saleFilter.saleDate = { $gte: startDate, $lte: endDate };
    expenseFilter.expenseDate = { $gte: startDate, $lte: endDate };
    wastageFilter.transactionDate = { $gte: startDate, $lte: endDate };
  }

  const [sales, expenses, products, wastageTxns, allYearSales, allYearExpenses, allYearWastage] =
    await Promise.all([
      Sale.find(saleFilter).sort({ saleDate: -1 }).lean(),
      Expense.find(expenseFilter).sort({ expenseDate: -1 }).lean(),
      Product.find({ businessId: business._id }).sort({ name: 1 }).lean(),
      InventoryTransaction.find(wastageFilter).sort({ transactionDate: -1 }).lean(),
      Sale.find({ businessId: business._id })
        .select('totalAmount costPrice quantity saleDate')
        .lean(),
      Expense.find({ businessId: business._id })
        .select('amount category expenseDate')
        .lean(),
      InventoryTransaction.find({ businessId: business._id, type: 'wastage' })
        .select('quantityChange unitCost transactionDate')
        .lean(),
    ]);

  // Previous period revenue comparison when date range is bounded
  let previousPeriodRevenue: number | null = null;
  if (startDate && endDate) {
    const durationMs = endDate.getTime() - startDate.getTime();
    const prevEnd = new Date(startDate.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - durationMs);
    const prevSales = await Sale.find({
      businessId: business._id,
      saleDate: { $gte: prevStart, $lte: prevEnd },
    }).lean();
    if (prevSales.length > 0) {
      previousPeriodRevenue = round2(
        prevSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0)
      );
    }
  }

  const totalRevenue = round2(sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0));
  const discountsGiven = round2(sales.reduce((sum, s) => sum + (s.discount || 0), 0));
  const grossSalesBeforeDiscounts = round2(totalRevenue + discountsGiven);
  const soldCogs = round2(
    sales.reduce((sum, s) => sum + (s.costPrice || 0) * (s.quantity || 1), 0)
  );

  const expenseByCategory: Record<string, number> = {};
  let purchasingExpenses = 0;
  let operatingExpenses = 0;

  for (const exp of expenses) {
    const amt = round2(exp.amount || 0);
    expenseByCategory[exp.category] = round2((expenseByCategory[exp.category] || 0) + amt);
    if (exp.category === 'Purchasing') {
      purchasingExpenses = round2(purchasingExpenses + amt);
    } else {
      operatingExpenses = round2(operatingExpenses + amt);
    }
  }

  // Never double-count purchasing expenses and COGS on sold goods:
  // If purchasing expenses are logged, use purchasingExpenses; otherwise use soldCogs.
  let purchasingCost = 0;
  let purchasingSource: 'purchasing_expenses' | 'sold_cogs' | 'none' = 'none';
  if (purchasingExpenses > 0) {
    purchasingCost = purchasingExpenses;
    purchasingSource = 'purchasing_expenses';
  } else if (soldCogs > 0) {
    purchasingCost = soldCogs;
    purchasingSource = 'sold_cogs';
  }

  const wastageCost = round2(
    wastageTxns.reduce(
      (sum, t) => sum + Math.abs(t.quantityChange || 0) * (t.unitCost || 0),
      0
    )
  );

  // Build real Year-to-Year aggregates from all recorded years in MongoDB
  const yearBuckets = new Map<
    string,
    {
      revenue: number;
      purchasingExp: number;
      otherExp: number;
      soldCogs: number;
      wastage: number;
    }
  >();

  const ensureYearBucket = (year: string) => {
    let bucket = yearBuckets.get(year);
    if (!bucket) {
      bucket = { revenue: 0, purchasingExp: 0, otherExp: 0, soldCogs: 0, wastage: 0 };
      yearBuckets.set(year, bucket);
    }
    return bucket;
  };

  for (const s of allYearSales) {
    const yr = new Date(s.saleDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    b.revenue = round2(b.revenue + (s.totalAmount || 0));
    b.soldCogs = round2(b.soldCogs + (s.costPrice || 0) * (s.quantity || 1));
  }

  for (const e of allYearExpenses) {
    const yr = new Date(e.expenseDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    if (e.category === 'Purchasing') {
      b.purchasingExp = round2(b.purchasingExp + (e.amount || 0));
    } else {
      b.otherExp = round2(b.otherExp + (e.amount || 0));
    }
  }

  for (const w of allYearWastage) {
    const yr = new Date(w.transactionDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    b.wastage = round2(b.wastage + Math.abs(w.quantityChange || 0) * (w.unitCost || 0));
  }

  const yearlyComparison = computeYearlyComparison(
    Array.from(yearBuckets.entries()).map(([year, b]) => ({
      year,
      revenue: b.revenue,
      expenses: round2(
        (b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs) + b.otherExp + b.wastage
      ),
    }))
  );

  // Active months count in the selected period for fair monthly budget comparison
  const activeMonths = new Set<string>();
  for (const s of sales) {
    activeMonths.add(new Date(s.saleDate).toISOString().slice(0, 7));
  }
  for (const e of expenses) {
    activeMonths.add(new Date(e.expenseDate).toISOString().slice(0, 7));
  }

  const slowMovingCutoff = new Date();
  slowMovingCutoff.setDate(slowMovingCutoff.getDate() - (business.slowMovingDays || 30));

  const productDiagnostics: ProductDiagnosticItem[] = products.map((p) => {
    const unitProfit = round2(p.sellingPrice - p.purchasePrice);
    const marginPercent =
      p.sellingPrice > 0 ? round2((unitProfit / p.sellingPrice) * 100) : null;
    const profitStatus: 'positive' | 'low' | 'negative' =
      unitProfit < 0 ? 'negative' : marginPercent !== null && marginPercent < 10 ? 'low' : 'positive';
    const stockValue = round2(p.stockQuantity * p.purchasePrice);
    const isLowStock = p.stockQuantity <= (p.reorderLevel || business.lowStockThreshold || 10);
    const isSlowMoving =
      p.stockQuantity > 0 &&
      (p.unitsSold === 0 || (p.lastSoldAt ? new Date(p.lastSoldAt) < slowMovingCutoff : true));

    return {
      _id: String(p._id),
      name: p.name,
      category: p.category,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      stockQuantity: p.stockQuantity,
      reorderLevel: p.reorderLevel,
      unitsSold: p.unitsSold,
      lastSoldAt: p.lastSoldAt || null,
      unitProfit,
      marginPercent,
      profitStatus,
      stockValue,
      isLowStock,
      isSlowMoving,
    };
  });

  const unsoldInventoryValue = round2(
    productDiagnostics.reduce((sum, p) => sum + p.stockValue, 0)
  );

  const dataset: OwnerDiagnosticDataset = {
    businessName: business.name,
    businessCategory: business.category,
    periodLabel: label,
    periodKey: period || 'all',
    monthCount: Math.max(1, activeMonths.size),
    monthlyFixedBudget: business.monthlyFixedBudget || 0,
    currency: business.currency || 'USD',
    totalRevenue,
    grossSalesBeforeDiscounts,
    previousPeriodRevenue,
    purchasingCost,
    purchasingSource,
    operatingExpenses,
    expenseByCategory,
    discountsGiven,
    wastageCost,
    unsoldInventoryValue,
    products: productDiagnostics,
    slowMovingDays: business.slowMovingDays || 30,
    yearlyComparison,
  };

  const detection = detectOwnerLossFindings(dataset);

  // Build time-series monthly/daily chart data from actual DB records
  const monthlyMap = new Map<string, { period: string; revenue: number; expenses: number; profit: number }>();

  for (const s of sales) {
    const d = new Date(s.saleDate);
    const key =
      period === 'daily' || period === 'weekly'
        ? d.toISOString().slice(0, 10)
        : d.toISOString().slice(0, 7);
    const entry = monthlyMap.get(key) || { period: key, revenue: 0, expenses: 0, profit: 0 };
    entry.revenue = round2(entry.revenue + s.totalAmount);
    monthlyMap.set(key, entry);
  }

  for (const e of expenses) {
    const d = new Date(e.expenseDate);
    const key =
      period === 'daily' || period === 'weekly'
        ? d.toISOString().slice(0, 10)
        : d.toISOString().slice(0, 7);
    const entry = monthlyMap.get(key) || { period: key, revenue: 0, expenses: 0, profit: 0 };
    entry.expenses = round2(entry.expenses + e.amount);
    monthlyMap.set(key, entry);
  }

  const timeSeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((item) => ({
      ...item,
      profit: round2(item.revenue - item.expenses),
    }));

  const expenseDistribution = Object.entries(expenseByCategory)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const productPerformance = [...productDiagnostics]
    .sort((a, b) => b.unitsSold * b.unitProfit - a.unitsSold * a.unitProfit)
    .slice(0, 8)
    .map((p) => ({
      name: p.name,
      unitsSold: p.unitsSold,
      estimatedProfit: round2(p.unitsSold * p.unitProfit),
      unitProfit: p.unitProfit,
      stockQuantity: p.stockQuantity,
    }));

  const recentTransactions = [
    ...sales.slice(0, 6).map((s) => ({
      id: String(s._id),
      kind: 'sale' as const,
      title: s.itemName,
      subtitle: `${s.quantity} units · ${s.paymentMethod}`,
      amount: s.totalAmount,
      date: s.saleDate,
    })),
    ...expenses.slice(0, 6).map((e) => ({
      id: String(e._id),
      kind: 'expense' as const,
      title: e.title,
      subtitle: e.category,
      amount: e.amount,
      date: e.expenseDate,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 8);

  return {
    business: {
      _id: String(business._id),
      name: business.name,
      category: business.category,
      location: business.location,
      currency: business.currency || 'USD',
      isDemo: business.isDemo,
    },
    periodLabel: label,
    overview: {
      totalRevenue: detection.metrics.totalRevenue,
      totalExpenses: detection.metrics.totalExpenses,
      netProfit: detection.metrics.netProfit,
      profitMargin: detection.metrics.profitMargin,
      expenseRatio: detection.metrics.expenseRatio,
      purchasingCost,
      purchasingSource,
      soldCogs,
      operatingExpenses,
      discountsGiven,
      wastageCost,
      unsoldInventoryValue,
      totalProducts: productDiagnostics.length,
      lowStockCount: productDiagnostics.filter((p) => p.isLowStock).length,
      slowMovingCount: productDiagnostics.filter((p) => p.isSlowMoving).length,
      status: detection.metrics.status,
    },
    summaryExplanation: detection.summaryExplanation,
    findings: detection.findings,
    fallbackSuggestions: detection.fallbackSuggestions,
    charts: {
      timeSeries,
      yearlyComparison,
      expenseDistribution,
      productPerformance,
    },
    products: productDiagnostics,
    recentTransactions,
    counts: {
      salesCount: sales.length,
      expensesCount: expenses.length,
    },
  };
}

export async function getBusinessByIdOrDemo(
  ownerId: Types.ObjectId | string,
  businessId?: string
) {
  if (businessId) {
    return Business.findOne({ _id: businessId, ownerId });
  }
  return Business.findOne({ ownerId, isDemo: false });
}
