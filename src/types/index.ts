export type UserRole = 'public' | 'owner';

export type BusinessCategory =
  | 'Grocery Store'
  | 'Retail Shop'
  | 'Supermarket'
  | 'Clothing Store'
  | 'Electronics Shop'
  | 'Restaurant'
  | 'Small Business'
  | 'Other';

export const BUSINESS_CATEGORIES: BusinessCategory[] = [
  'Grocery Store',
  'Retail Shop',
  'Supermarket',
  'Clothing Store',
  'Electronics Shop',
  'Restaurant',
  'Small Business',
  'Other',
];

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salaries',
  'Transportation',
  'Purchasing',
  'Maintenance',
  'Marketing',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  createdAt?: string;
}

export interface Business {
  _id: string;
  ownerId: string;
  name: string;
  category: BusinessCategory;
  location?: string;
  currency: string;
  monthlyFixedBudget: number;
  lowStockThreshold: number;
  slowMovingDays: number;
  description?: string;
  isDemo?: boolean;
  demoKey?: string;
}

export interface LossFinding {
  code: string;
  problemName: string;
  severity: 'Low' | 'Medium' | 'High';
  area: string;
  explanation: string;
  financialImpact: number | null;
  recommendedAction: string;
}

export interface AISuggestion {
  title: string;
  reason: string;
  actionSteps: string[];
}

export interface YearlyComparisonPoint {
  year: string;
  previousYear?: string | null;
  gapYears?: string[];
  revenue: number;
  expenses: number;
  profit: number;
  loss: number;
  profitMargin?: number | null;
  revenueChangePct: number | null;
  expenseChangePct?: number | null;
  profitChangePct: number | null;
  lossChangeAmount: number | null;
  trend: 'improved' | 'declined' | 'stable' | 'baseline';
}

export interface UploadValidationReport {
  totalRowsInspected: number;
  validRows: number;
  skippedRows: number;
  invalidNumericCells: number;
  invalidDates: number;
  detectedColumns: string[];
  warnings: string[];
}

export interface LossAnalysisRecord {
  _id?: string;
  businessName?: string;
  businessCategory: string;
  periodLabel: string;
  inputs: {
    totalRevenue: number;
    purchasingCost: number;
    operatingExpenses: number;
    inventoryCost: number;
    discounts: number;
    otherExpenses: number;
  };
  metrics: {
    totalRevenue: number;
    totalExpenses: number;
    netProfit: number;
    profitMargin: number | null;
    expenseRatio: number | null;
    purchasingRatio: number | null;
    discountRatio: number | null;
    inventoryRatio: number | null;
  };
  status: 'profit' | 'breakeven' | 'loss';
  summaryExplanation: string;
  findings: LossFinding[];
  aiSuggestions: AISuggestion[];
  yearlyComparison?: YearlyComparisonPoint[];
  validationReport?: UploadValidationReport;
  usedGemini?: boolean;
  savedToHistory?: boolean;
  createdAt?: string;
}

export interface ProductItem {
  _id: string;
  name: string;
  sku?: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  reorderLevel: number;
  unitsSold: number;
  lastSoldAt?: string | null;
  unitProfit: number;
  marginPercent: number | null;
  profitStatus: 'positive' | 'low' | 'negative';
  stockValue: number;
  isLowStock: boolean;
  isSlowMoving: boolean;
}

export interface SaleItem {
  _id: string;
  productId?: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discount: number;
  totalAmount: number;
  paymentMethod: 'Cash' | 'Card' | 'UPI / Digital' | 'Bank Transfer' | 'Other';
  saleDate: string;
  notes?: string;
}

export interface ExpenseItem {
  _id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  isRecurring: boolean;
  notes?: string;
}

export interface InventoryTransactionItem {
  _id: string;
  productId: string;
  productName: string;
  type: 'restock' | 'sale' | 'wastage' | 'adjustment';
  quantityChange: number;
  previousStock: number;
  newStock: number;
  unitCost: number;
  reason?: string;
  transactionDate: string;
}

export interface OwnerDashboardSnapshot {
  isDemoMode?: boolean;
  business: {
    _id: string;
    name: string;
    category: BusinessCategory;
    location?: string;
    currency: string;
    isDemo: boolean;
  };
  periodLabel: string;
  overview: {
    totalRevenue: number;
    totalExpenses: number;
    netProfit: number;
    profitMargin: number | null;
    expenseRatio: number | null;
    purchasingCost: number;
    purchasingSource: 'purchasing_expenses' | 'sold_cogs' | 'none';
    soldCogs: number;
    operatingExpenses: number;
    discountsGiven: number;
    wastageCost: number;
    unsoldInventoryValue: number;
    totalProducts: number;
    lowStockCount: number;
    slowMovingCount: number;
    status: 'profit' | 'breakeven' | 'loss';
  };
  summaryExplanation: string;
  findings: LossFinding[];
  fallbackSuggestions: AISuggestion[];
  aiSuggestions?: AISuggestion[];
  usedGemini?: boolean;
  charts: {
    timeSeries: Array<{ period: string; revenue: number; expenses: number; profit: number }>;
    yearlyComparison?: YearlyComparisonPoint[];
    expenseDistribution: Array<{ category: string; amount: number }>;
    productPerformance: Array<{
      name: string;
      unitsSold: number;
      estimatedProfit: number;
      unitProfit: number;
      stockQuantity: number;
    }>;
  };
  products: ProductItem[];
  recentTransactions: Array<{
    id: string;
    kind: 'sale' | 'expense';
    title: string;
    subtitle: string;
    amount: number;
    date: string;
  }>;
  counts: {
    salesCount: number;
    expensesCount: number;
  };
  sales?: SaleItem[];
  expenses?: ExpenseItem[];
}

export interface ChatMessage {
  _id: string;
  role: 'user' | 'assistant';
  message: string;
  usedGemini?: boolean;
  createdAt: string;
}

export interface GeneratedReportData {
  reportType: string;
  title: string;
  businessName: string;
  businessCategory: string;
  currency: string;
  periodLabel: string;
  generatedAt: string;
  overview: OwnerDashboardSnapshot['overview'];
  summaryExplanation: string;
  expenseDistribution: Array<{ category: string; amount: number }>;
  findings: LossFinding[];
  products: ProductItem[];
  sales: Array<{
    date: string;
    itemName: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    totalAmount: number;
    paymentMethod: string;
  }>;
  expenses: Array<{
    date: string;
    title: string;
    category: string;
    amount: number;
    isRecurring: boolean;
  }>;
}

export const FEEDBACK_CATEGORIES = [
  'Feedback',
  'Question',
  'Business Inquiry',
  'Feature Request',
  'Bug Report',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
export type FeedbackStatus = 'unread' | 'read' | 'replied' | 'resolved';
export type EmailDeliveryStatus = 'sent' | 'failed' | 'not_configured' | 'skipped_duplicate';

export interface EmailDeliveryRecord {
  delivered?: boolean;
  status: EmailDeliveryStatus;
  provider: 'resend' | 'smtp' | 'none';
  recipient?: string;
  senderDisplayName?: string;
  reason?: string;
  attemptedAt?: string;
}

export interface FeedbackReply {
  _id?: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  subject: string;
  body: string;
  emailDelivery: EmailDeliveryRecord;
  createdAt: string;
}

export interface FeedbackItem {
  _id: string;
  userId?: string;
  senderRole: 'public' | 'owner' | 'guest';
  name: string;
  email: string;
  category: FeedbackCategory;
  message: string;
  status: FeedbackStatus;
  ownerNote?: string;
  notificationEmail?: EmailDeliveryRecord;
  replies?: FeedbackReply[];
  readAt?: string;
  repliedAt?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface FeedbackInboxResponse {
  feedbacks: FeedbackItem[];
  counts: {
    total: number;
    unread: number;
    read: number;
    replied: number;
    resolved: number;
  };
}

export interface SavedReportItem {
  _id: string;
  source: 'generated' | 'uploaded';
  reportType: string;
  title: string;
  fileName?: string;
  fileType?: 'csv' | 'pdf' | 'zip';
  fileSizeBytes?: number;
  summary: {
    totalRevenue?: number;
    totalExpenses?: number;
    netProfit?: number;
    profitMargin?: number | null;
    status?: string;
    findingsCount?: number;
    rowCount?: number;
    pageCount?: number;
    yearsDetected?: number;
  };
  validationReport?: UploadValidationReport;
  analysisResult?: Record<string, unknown>;
  createdAt: string;
}

export interface MonthlyHistoricalPoint {
  month: string;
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
}

export interface TrendSignal {
  id: string;
  label: string;
  direction: 'improving' | 'worsening' | 'stable' | 'insufficient_data';
  summary: string;
  periodUsed: string;
  changePct: number | null;
}

export interface EarlyWarningItem {
  _id: string;
  code: string;
  title: string;
  detectedIssue: string;
  supportingValues: string;
  supportingMetrics?: Record<string, number | string | null>;
  comparisonPeriod: string;
  triggerReason: string;
  severity: 'Low' | 'Medium' | 'High';
  suggestedAction: string;
  status: 'active' | 'acknowledged' | 'resolved';
  conditionImproved: boolean;
  resolutionNote?: string;
  occurrenceCount: number;
  firstDetectedAt: string;
  lastEvaluatedAt: string;
  resolvedAt?: string;
}

export interface HistoricalTrendResponse {
  message?: string;
  evaluation: {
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
    forecast: {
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
      points: Array<{
        month: string;
        projectedRevenue: number;
        projectedExpenses: number;
        projectedNetProfit: number;
        projectedMargin: number | null;
        isForecast: true;
      }>;
    };
    negativeMarginProducts: Array<{
      name: string;
      category: string;
      purchasePrice: number;
      sellingPrice: number;
      unitProfit: number;
      marginPercent: number | null;
      unitsSold: number;
      stockQuantity: number;
    }>;
    lowMarginProducts: Array<{
      name: string;
      category: string;
      purchasePrice: number;
      sellingPrice: number;
      unitProfit: number;
      marginPercent: number | null;
      unitsSold: number;
      stockQuantity: number;
    }>;
  };
  activeWarnings: EarlyWarningItem[];
  previousWarnings: EarlyWarningItem[];
  counts: {
    active: number;
    acknowledged: number;
    resolved: number;
    highSeverityActive: number;
  };
}

