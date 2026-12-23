import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import bcrypt from 'bcryptjs';
import { jsPDF } from 'jspdf';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import authRoutes from '../routes/authRoutes.ts';
import businessRoutes from '../routes/businessRoutes.ts';
import salesRoutes from '../routes/salesRoutes.ts';
import expenseRoutes from '../routes/expenseRoutes.ts';
import productRoutes from '../routes/productRoutes.ts';
import inventoryRoutes from '../routes/inventoryRoutes.ts';
import analysisRoutes from '../routes/analysisRoutes.ts';
import reportRoutes from '../routes/reportRoutes.ts';
import feedbackRoutes from '../routes/feedbackRoutes.ts';
import { errorMiddleware, notFoundApiHandler } from '../middleware/errorMiddleware.ts';

import { User } from '../models/User.ts';
import { Business } from '../models/Business.ts';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import { Feedback } from '../models/Feedback.ts';
import { Report } from '../models/Report.ts';
import { EarlyWarning } from '../models/EarlyWarning.ts';

import { signAuthToken, verifyAuthToken } from '../utils/jwt.ts';
import {
  computePublicMetrics,
  computeYearlyComparison,
  detectPublicLossFindings,
} from '../services/lossDetectionService.ts';
import {
  parseCsvBufferForLossDetector,
  parsePdfBufferForLossDetector,
} from '../services/fileUploadParserService.ts';
import {
  computeLinearRegression,
  evaluateHistoricalTrends,
  analyzeAndSyncBusinessTrends,
  type MonthlyHistoricalPoint,
} from '../services/historicalTrendService.ts';
import { formatSenderAddress, SENDER_DISPLAY_NAME } from '../services/emailService.ts';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from '../config/database.ts';

let mongoServer: MongoMemoryServer;
let httpServer: http.Server;
let baseUrl = '';

let owner1Token = '';
let owner1Id = '';
let owner1BusinessId = '';
let owner2Token = '';
let publicToken = '';
let createdFeedbackId = '';
let owner1UploadedReportId = '';
let owner1WarningId = '';

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body,
  });
  const text = await res.text();
  let data = {} as T;
  if (text) {
    data = JSON.parse(text) as T;
  }
  return { status: res.status, data };
}

before(async () => {
  // Ensure clean email env for deterministic notification tests
  delete process.env.RESEND_API_KEY;
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  delete process.env.OWNER_NOTIFICATION_EMAIL;

  try {
    mongoServer = await MongoMemoryServer.create({
      instance: { dbName: 'profitlens_test', storageEngine: 'ephemeralForTest' },
    });
  } catch {
    mongoServer = await MongoMemoryServer.create({
      instance: { dbName: 'profitlens_test' },
    });
  }

  await mongoose.connect(mongoServer.getUri());

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/business', businessRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api', notFoundApiHandler);
  app.use(errorMiddleware);

  await new Promise<void>((resolve) => {
    httpServer = app.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (httpServer) {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('1-6. Authentication, Password Hashing, JWT & RBAC', () => {
  it('TC-01: registers a public user and rejects weak password & duplicate email', async () => {
    const weak = await apiJson('/api/auth/public/register', {
      method: 'POST',
      body: { name: 'Weak User', email: 'weak@example.com', password: '123' },
    });
    assert.equal(weak.status, 400);

    const reg = await apiJson<{ token: string; user: { _id: string; role: string; passwordHash?: string } }>(
      '/api/auth/public/register',
      {
        method: 'POST',
        body: { name: 'Alice Public', email: 'alice.public@example.com', password: 'Password123' },
      }
    );
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'public');
    assert.equal(reg.data.user.passwordHash, undefined, 'passwordHash must never be serialized');
    publicToken = reg.data.token;

    const dup = await apiJson('/api/auth/public/register', {
      method: 'POST',
      body: { name: 'Alice Dup', email: 'alice.public@example.com', password: 'Password123' },
    });
    assert.equal(dup.status, 409);
  });

  it('TC-02: registers two business owners with isolated businesses', async () => {
    const r1 = await apiJson<{ token: string; user: { _id: string; role: string }; business: { _id: string } }>(
      '/api/auth/owner/register',
      {
        method: 'POST',
        body: {
          name: 'Bob Owner',
          email: 'bob.owner@example.com',
          password: 'OwnerPass123',
          businessName: 'Bob Grocery Mart',
          businessCategory: 'Grocery Store',
          currency: 'USD',
        },
      }
    );
    assert.equal(r1.status, 201);
    assert.equal(r1.data.user.role, 'owner');
    owner1Token = r1.data.token;
    owner1Id = r1.data.user._id;
    owner1BusinessId = r1.data.business._id;

    const r2 = await apiJson<{ token: string }>('/api/auth/owner/register', {
      method: 'POST',
      body: {
        name: 'Carol Owner',
        email: 'carol.owner@example.com',
        password: 'OwnerPass123',
        businessName: 'Carol Retail Shop',
        businessCategory: 'Retail Shop',
        currency: 'USD',
      },
    });
    assert.equal(r2.status, 201);
    owner2Token = r2.data.token;
  });

  it('TC-03: stores bcrypt-hashed passwords in MongoDB and verifies login', async () => {
    const dbUser = await User.findOne({ email: 'bob.owner@example.com' }).lean();
    assert.ok(dbUser);
    assert.notEqual(dbUser.passwordHash, 'OwnerPass123');
    assert.ok(dbUser.passwordHash.startsWith('$2'));
    assert.equal(await bcrypt.compare('OwnerPass123', dbUser.passwordHash), true);
    assert.equal(await bcrypt.compare('WrongPass999', dbUser.passwordHash), false);

    const goodLogin = await apiJson('/api/auth/owner/login', {
      method: 'POST',
      body: { identifier: 'bob.owner@example.com', password: 'OwnerPass123' },
    });
    assert.equal(goodLogin.status, 200);

    const badLogin = await apiJson('/api/auth/owner/login', {
      method: 'POST',
      body: { identifier: 'bob.owner@example.com', password: 'WrongPassword1' },
    });
    assert.equal(badLogin.status, 401);
  });

  it('TC-04: verifies JWT signing, validation, and rejects tampered tokens', () => {
    const token = signAuthToken({ sub: owner1Id, role: 'owner', email: 'bob.owner@example.com' });
    const decoded = verifyAuthToken(token);
    assert.equal(decoded.sub, owner1Id);
    assert.equal(decoded.role, 'owner');

    assert.throws(() => verifyAuthToken(`${token}tampered`));
  });

  it('TC-05 & TC-06: enforces RBAC and owner-only API protection', async () => {
    const unauth = await apiJson('/api/analysis/owner/dashboard');
    assert.equal(unauth.status, 401);

    const pubOnOwner = await apiJson('/api/analysis/owner/dashboard', { token: publicToken });
    assert.equal(pubOnOwner.status, 403);

    const pubOnTrends = await apiJson('/api/analysis/owner/trends', { token: publicToken });
    assert.equal(pubOnTrends.status, 403);

    const pubOnFeedback = await apiJson('/api/feedback', { token: publicToken });
    assert.equal(pubOnFeedback.status, 403);

    const ownerOk = await apiJson('/api/analysis/owner/dashboard', { token: owner1Token });
    assert.equal(ownerOk.status, 200);
  });
});

describe('7-12. Sales, Expenses, Revenue, Net Profit/Loss, Margins & Rule-Based Loss Detection', () => {
  it('TC-07 to TC-10: computes exact public financial metrics (loss, profit, breakeven)', () => {
    const lossMetrics = computePublicMetrics({
      businessCategory: 'Grocery Store',
      periodLabel: 'Monthly',
      totalRevenue: 4000,
      purchasingCost: 3000,
      operatingExpenses: 1200,
      inventoryCost: 300,
      discounts: 200,
      otherExpenses: 100,
    });
    assert.equal(lossMetrics.totalRevenue, 4000);
    assert.equal(lossMetrics.totalExpenses, 4800);
    assert.equal(lossMetrics.netProfit, -800);
    assert.equal(lossMetrics.profitMargin, -20);
    assert.equal(lossMetrics.expenseRatio, 120);
    assert.equal(lossMetrics.status, 'loss');

    const profitMetrics = computePublicMetrics({
      businessCategory: 'Retail Shop',
      periodLabel: 'Monthly',
      totalRevenue: 10000,
      purchasingCost: 4500,
      operatingExpenses: 2500,
      inventoryCost: 200,
      discounts: 100,
      otherExpenses: 200,
    });
    assert.equal(profitMetrics.totalExpenses, 7500);
    assert.equal(profitMetrics.netProfit, 2500);
    assert.equal(profitMetrics.profitMargin, 25);
    assert.equal(profitMetrics.status, 'profit');

    const evenMetrics = computePublicMetrics({
      businessCategory: 'Small Business',
      periodLabel: 'Monthly',
      totalRevenue: 5000,
      purchasingCost: 3000,
      operatingExpenses: 2000,
      inventoryCost: 0,
      discounts: 0,
      otherExpenses: 0,
    });
    assert.equal(evenMetrics.netProfit, 0);
    assert.equal(evenMetrics.status, 'breakeven');
  });

  it('TC-11: triggers transparent rule-based loss findings on known loss dataset', () => {
    const inputs = {
      businessName: 'Test Mart',
      businessCategory: 'Grocery Store',
      periodLabel: 'Monthly',
      totalRevenue: 4000,
      purchasingCost: 3200, // 80% -> High purchasing cost
      operatingExpenses: 1400, // 35% -> High operating expenses
      inventoryCost: 700, // 17.5% -> High inventory/wastage
      discounts: 600, // 15% -> Excessive discounts
      otherExpenses: 100,
    };
    const metrics = computePublicMetrics(inputs);
    const { findings } = detectPublicLossFindings(inputs, metrics);
    const codes = findings.map((f) => f.code);
    assert.ok(codes.includes('HIGH_PURCHASING_COST'));
    assert.ok(codes.includes('HIGH_OPERATING_EXPENSES'));
    assert.ok(codes.includes('EXCESSIVE_DISCOUNTS'));
    assert.ok(codes.includes('UNSOLD_INVENTORY'));
    assert.ok(codes.includes('OVERALL_OPERATING_LOSS'));
  });

  it('TC-12: computes product margins and verifies live owner dashboard sales/expense totals', async () => {
    // Positive margin product: buy $10, sell $20 -> +$10 (50%)
    const p1 = await apiJson<{ product: { _id: string } }>('/api/products', {
      method: 'POST',
      token: owner1Token,
      body: {
        name: 'Coffee Beans 1kg',
        category: 'Beverages',
        purchasePrice: 10,
        sellingPrice: 20,
        stockQuantity: 50,
        reorderLevel: 5,
      },
    });
    assert.equal(p1.status, 201);

    // Negative margin product: buy $15, sell $12 -> -$3 (-25%)
    const p2 = await apiJson('/api/products', {
      method: 'POST',
      token: owner1Token,
      body: {
        name: 'Discounted Olive Oil',
        category: 'Pantry',
        purchasePrice: 15,
        sellingPrice: 12,
        stockQuantity: 20,
        reorderLevel: 5,
      },
    });
    assert.equal(p2.status, 201);

    // Record a sale: 10 * $20 - $20 discount = $180 net revenue
    const s1 = await apiJson('/api/sales', {
      method: 'POST',
      token: owner1Token,
      body: {
        productId: p1.data.product._id,
        itemName: 'Coffee Beans 1kg',
        quantity: 10,
        unitPrice: 20,
        costPrice: 10,
        discount: 20,
        paymentMethod: 'Cash',
        saleDate: '2026-01-15',
      },
    });
    assert.equal(s1.status, 201);

    // Record an operating expense: $300 Rent
    const e1 = await apiJson('/api/expenses', {
      method: 'POST',
      token: owner1Token,
      body: {
        title: 'January Store Rent',
        category: 'Rent',
        amount: 300,
        expenseDate: '2026-01-20',
        isRecurring: true,
      },
    });
    assert.equal(e1.status, 201);

    const dash = await apiJson<{
      overview: { totalRevenue: number; totalExpenses: number; netProfit: number; status: string };
      products: Array<{ name: string; unitProfit: number; profitStatus: string; stockQuantity: number }>;
    }>('/api/analysis/owner/dashboard', { token: owner1Token });

    assert.equal(dash.status, 200);
    // Revenue = 180, Sold COGS = 100 (10 * $10), Operating = 300 -> Total accounted expenses = 400 -> Net = -220
    assert.equal(dash.data.overview.totalRevenue, 180);
    assert.equal(dash.data.overview.totalExpenses, 400);
    assert.equal(dash.data.overview.netProfit, -220);
    assert.equal(dash.data.overview.status, 'loss');

    const coffee = dash.data.products.find((p) => p.name === 'Coffee Beans 1kg');
    const oil = dash.data.products.find((p) => p.name === 'Discounted Olive Oil');
    assert.equal(coffee?.unitProfit, 10);
    assert.equal(coffee?.profitStatus, 'positive');
    assert.equal(coffee?.stockQuantity, 40, 'Stock must deduct by sold quantity');
    assert.equal(oil?.unitProfit, -3);
    assert.equal(oil?.profitStatus, 'negative');
  });
});

describe('13-14. CSV Validation, PDF Processing & Cross-Owner Report Isolation', () => {
  it('TC-13: validates valid CSV, flags invalid cells, and rejects malformed/empty CSV', () => {
    const csv = [
      'Year,Revenue,PurchasingCost,OperatingExpenses,InventoryCost,Discounts',
      '2022,50000,25000,15000,2000,500',
      '2024,42000,29000,18000,3000,1000',
      'bad-yr,not-a-num,0,0,0,0',
    ].join('\n');

    const parsed = parseCsvBufferForLossDetector('multi_year.csv', Buffer.from(csv, 'utf8'));
    assert.equal(parsed.totalRevenue, 92000);
    assert.equal(parsed.purchasingCost, 54000);
    assert.equal(parsed.operatingExpenses, 33000);
    assert.equal(parsed.validationReport.validRows, 2);
    assert.equal(parsed.validationReport.skippedRows, 1);
    assert.equal(parsed.validationReport.invalidNumericCells, 1);
    assert.equal(parsed.validationReport.invalidDates, 1);
    assert.equal(parsed.yearlyComparison.length, 2);
    assert.deepEqual(parsed.yearlyComparison[1].gapYears, ['2023']);
    assert.equal(parsed.yearlyComparison[1].previousYear, '2022');

    assert.throws(() => parseCsvBufferForLossDetector('empty.csv', Buffer.from('', 'utf8')));
    assert.throws(() =>
      parseCsvBufferForLossDetector('bad.csv', Buffer.from('Foo,Bar\nhello,world', 'utf8'))
    );
  });

  it('TC-14: extracts figures from text-based PDF and rejects fake/scanned PDFs', async () => {
    const doc = new jsPDF();
    doc.text('Business: Sample Corner Shop', 10, 20);
    doc.text('Period: Yearly', 10, 30);
    doc.text('Total Revenue: $12,000.00', 10, 45);
    doc.text('Purchasing Cost: $8,500.00', 10, 55);
    doc.text('Operating Expenses: $4,200.00', 10, 65);
    doc.text('Discounts Given: $500.00', 10, 75);
    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));

    const parsed = await parsePdfBufferForLossDetector('report.pdf', pdfBuffer);
    assert.equal(parsed.totalRevenue, 12000);
    assert.equal(parsed.purchasingCost, 8500);
    assert.equal(parsed.operatingExpenses, 4200);
    assert.equal(parsed.discounts, 500);

    // Invalid PDF signature
    await assert.rejects(() =>
      parsePdfBufferForLossDetector('fake.pdf', Buffer.from('NOT A REAL PDF', 'utf8'))
    );

    // Blank / scanned-like PDF with no embedded text
    const blankDoc = new jsPDF();
    const blankBuf = Buffer.from(blankDoc.output('arraybuffer'));
    await assert.rejects(
      () => parsePdfBufferForLossDetector('scanned.pdf', blankBuf),
      /scanned|image-only|empty/i
    );
  });

  it('TC-14B: saves uploaded owner report to MongoDB and blocks cross-owner access', async () => {
    const csvContent = 'Year,Revenue,Expenses\n2023,40000,32000\n2024,35000,39000\n';
    const form = new FormData();
    form.append('file', new Blob([csvContent], { type: 'text/csv' }), 'owner1_annual.csv');

    const up = await apiJson<{ report: { _id: string } }>('/api/reports/upload', {
      method: 'POST',
      token: owner1Token,
      body: form,
    });
    assert.equal(up.status, 201);
    owner1UploadedReportId = up.data.report._id;

    // Owner 1 can fetch their own report
    const ownFetch = await apiJson(`/api/reports/saved/${owner1UploadedReportId}`, {
      token: owner1Token,
    });
    assert.equal(ownFetch.status, 200);

    // Owner 2 CANNOT access Owner 1's report
    const crossFetch = await apiJson(`/api/reports/saved/${owner1UploadedReportId}`, {
      token: owner2Token,
    });
    assert.equal(crossFetch.status, 404);

    // Verify MongoDB document exists
    const persisted = await Report.findById(owner1UploadedReportId).lean();
    assert.ok(persisted);
    assert.equal(persisted.source, 'uploaded');
    assert.equal(persisted.fileName, 'owner1_annual.csv');
  });
});

describe('15-16. Historical Trend Analysis, OLS Forecasting & Early Warning System', () => {
  it('TC-15: detects trends, computes OLS forecast with >=4 months, and blocks forecast with <4 months', () => {
    const shortSeries: MonthlyHistoricalPoint[] = [
      {
        month: '2026-01',
        revenue: 5000,
        purchasingCost: 2500,
        operatingExpenses: 1500,
        wastageCost: 0,
        discounts: 0,
        totalExpenses: 4000,
        netProfit: 1000,
        loss: 0,
        profitMargin: 20,
        expenseRatio: 80,
        isLossMonth: false,
      },
      {
        month: '2026-02',
        revenue: 4800,
        purchasingCost: 2600,
        operatingExpenses: 1600,
        wastageCost: 0,
        discounts: 0,
        totalExpenses: 4200,
        netProfit: 600,
        loss: 0,
        profitMargin: 12.5,
        expenseRatio: 87.5,
        isLossMonth: false,
      },
    ];
    const shortEval = evaluateHistoricalTrends({
      monthlySeries: shortSeries,
      yearlySeries: [],
      products: [],
      currency: 'USD',
    });
    assert.equal(shortEval.forecast.available, false);
    assert.match(shortEval.forecast.reasonUnavailable || '', /at least 4 distinct months/i);

    const reg = computeLinearRegression([100, 200, 300, 400]);
    assert.equal(reg.slope, 100);
    assert.equal(reg.intercept, 100);
    assert.equal(reg.rSquared, 1);

    const worseningSeries: MonthlyHistoricalPoint[] = [
      { month: '2025-10', revenue: 10000, purchasingCost: 4500, operatingExpenses: 3000, wastageCost: 100, discounts: 0, totalExpenses: 7600, netProfit: 2400, loss: 0, profitMargin: 24, expenseRatio: 76, isLossMonth: false },
      { month: '2025-11', revenue: 9000, purchasingCost: 5000, operatingExpenses: 3300, wastageCost: 150, discounts: 0, totalExpenses: 8450, netProfit: 550, loss: 0, profitMargin: 6.11, expenseRatio: 93.89, isLossMonth: false },
      { month: '2025-12', revenue: 8000, purchasingCost: 5400, operatingExpenses: 3600, wastageCost: 200, discounts: 0, totalExpenses: 9200, netProfit: -1200, loss: 1200, profitMargin: -15, expenseRatio: 115, isLossMonth: true },
      { month: '2026-01', revenue: 7000, purchasingCost: 5800, operatingExpenses: 4000, wastageCost: 300, discounts: 0, totalExpenses: 10100, netProfit: -3100, loss: 3100, profitMargin: -44.29, expenseRatio: 144.29, isLossMonth: true },
    ];

    const fullEval = evaluateHistoricalTrends({
      monthlySeries: worseningSeries,
      yearlySeries: computeYearlyComparison([
        { year: '2024', revenue: 120000, expenses: 95000 },
        { year: '2025', revenue: 105000, expenses: 112000 },
      ]),
      products: [
        { name: 'Loss Item', category: 'General', purchasePrice: 12, sellingPrice: 9, unitProfit: -3, marginPercent: -33.33, unitsSold: 10, stockQuantity: 5 },
      ],
      currency: 'USD',
    });

    assert.equal(fullEval.forecast.available, true);
    assert.equal(fullEval.forecast.points.length, 3);
    assert.equal(fullEval.forecast.dataPeriodUsed, '2025-10 to 2026-01 (4 months)');

    const warnCodes = fullEval.warnings.map((w) => w.code);
    assert.ok(warnCodes.includes('TREND_INCREASING_EXPENSES'));
    assert.ok(warnCodes.includes('TREND_DECLINING_REVENUE'));
    assert.ok(warnCodes.includes('TREND_EXPENSES_OUTPACING_REVENUE'));
    assert.ok(warnCodes.includes('TREND_DECREASING_MARGIN'));
    assert.ok(warnCodes.includes('TREND_INCREASING_WASTAGE'));
    assert.ok(warnCodes.includes('TREND_REPEATED_LOSSES'));
    assert.ok(warnCodes.includes('TREND_NEGATIVE_MARGIN_PRODUCTS'));
    assert.ok(warnCodes.includes('TREND_MULTI_YEAR_DETERIORATION'));

    // Verify all 7 required fields on every warning
    for (const w of fullEval.warnings) {
      assert.ok(w.title.length > 0);
      assert.ok(w.detectedIssue.length > 0);
      assert.ok(w.supportingValues.length > 0);
      assert.ok(w.comparisonPeriod.length > 0);
      assert.ok(w.triggerReason.length > 0);
      assert.ok(['Low', 'Medium', 'High'].includes(w.severity));
      assert.ok(w.suggestedAction.length > 0);
    }
  });

  it('TC-16: persists early warnings in MongoDB, protects across owners, and auto-resolves on improvement', async () => {
    const biz = await Business.findById(owner1BusinessId);
    assert.ok(biz);

    // Seed 3 more months of worsening data for Owner 1
    await Sale.insertMany([
      { businessId: biz._id, ownerId: owner1Id, itemName: 'Bulk', quantity: 1, unitPrice: 5000, costPrice: 0, discount: 0, totalAmount: 5000, paymentMethod: 'Card', saleDate: new Date('2025-10-10') },
      { businessId: biz._id, ownerId: owner1Id, itemName: 'Bulk', quantity: 1, unitPrice: 4000, costPrice: 0, discount: 0, totalAmount: 4000, paymentMethod: 'Card', saleDate: new Date('2025-11-10') },
      { businessId: biz._id, ownerId: owner1Id, itemName: 'Bulk', quantity: 1, unitPrice: 3000, costPrice: 0, discount: 0, totalAmount: 3000, paymentMethod: 'Card', saleDate: new Date('2025-12-10') },
    ]);
    await Expense.insertMany([
      { businessId: biz._id, ownerId: owner1Id, title: 'Ops Oct', category: 'Rent', amount: 3000, expenseDate: new Date('2025-10-12'), isRecurring: true },
      { businessId: biz._id, ownerId: owner1Id, title: 'Ops Nov', category: 'Rent', amount: 4500, expenseDate: new Date('2025-11-12'), isRecurring: true },
      { businessId: biz._id, ownerId: owner1Id, title: 'Ops Dec', category: 'Rent', amount: 5200, expenseDate: new Date('2025-12-12'), isRecurring: true },
    ]);

    const res = await apiJson<{
      activeWarnings: Array<{ _id: string; code: string }>;
      evaluation: { forecast: { available: boolean } };
    }>('/api/analysis/owner/trends/sync', { method: 'POST', token: owner1Token });

    assert.equal(res.status, 200);
    assert.ok(res.data.activeWarnings.length >= 2);
    assert.equal(res.data.evaluation.forecast.available, true);
    owner1WarningId = res.data.activeWarnings[0]._id;

    // Cross-owner warning update rejected
    const crossPatch = await apiJson(`/api/analysis/owner/warnings/${owner1WarningId}`, {
      method: 'PATCH',
      token: owner2Token,
      body: { status: 'resolved' },
    });
    assert.equal(crossPatch.status, 404);

    // Fix negative-margin product and confirm auto-resolution on re-sync
    await Product.updateMany({ businessId: biz._id, name: 'Discounted Olive Oil' }, { $set: { sellingPrice: 25 } });
    const reSynced = await analyzeAndSyncBusinessTrends(biz, new mongoose.Types.ObjectId(owner1Id), true);
    const resolvedNeg = reSynced.previousWarnings.find((w) => w.code === 'TREND_NEGATIVE_MARGIN_PRODUCTS');
    assert.ok(resolvedNeg, 'Negative margin warning should auto-resolve once product price exceeds cost');
    assert.equal(resolvedNeg.conditionImproved, true);

    const dbCount = await EarlyWarning.countDocuments({ businessId: biz._id });
    assert.ok(dbCount >= 2);
    void InventoryTransaction;
  });
});

describe('17-19. Feedback Submission, Email Notifications & Owner Reply System', () => {
  it('TC-17 & TC-18: formats sender as "Business Loss Detector", validates input, saves feedback, and reports honest email status', async () => {
    assert.equal(SENDER_DISPLAY_NAME, 'Business Loss Detector');
    assert.equal(
      formatSenderAddress('alerts@profitlens.app'),
      'Business Loss Detector <alerts@profitlens.app>'
    );

    const invalid = await apiJson('/api/feedback', {
      method: 'POST',
      body: { name: 'A', email: 'not-an-email', message: 'hi' },
    });
    assert.equal(invalid.status, 400);

    const submit = await apiJson<{
      feedback: { _id: string; status: string };
      emailNotification: { delivered: boolean; status: string; senderDisplayName: string };
    }>('/api/feedback', {
      method: 'POST',
      token: publicToken,
      body: {
        name: 'Alice Public',
        email: 'alice.public@example.com',
        category: 'Business Inquiry',
        message: 'Hello, I would like to know how ProfitLens tracks yearly retail losses.',
      },
    });

    assert.equal(submit.status, 201);
    assert.equal(submit.data.feedback.status, 'unread');
    assert.equal(submit.data.emailNotification.delivered, false);
    assert.equal(submit.data.emailNotification.status, 'not_configured');
    assert.equal(submit.data.emailNotification.senderDisplayName, 'Business Loss Detector');
    createdFeedbackId = submit.data.feedback._id;

    // Message MUST be preserved in MongoDB even though email is not configured
    const stored = await Feedback.findById(createdFeedbackId).lean();
    assert.ok(stored);
    assert.equal(stored.email, 'alice.public@example.com');
  });

  it('TC-19: owner opens message (unread -> read), sends reply (-> replied), and public user is blocked', async () => {
    const pubReply = await apiJson(`/api/feedback/${createdFeedbackId}/reply`, {
      method: 'POST',
      token: publicToken,
      body: { body: 'Unauthorized reply attempt' },
    });
    assert.equal(pubReply.status, 403);

    const openMsg = await apiJson<{ feedback: { status: string } }>(
      `/api/feedback/${createdFeedbackId}?markRead=true`,
      { token: owner1Token }
    );
    assert.equal(openMsg.status, 200);
    assert.equal(openMsg.data.feedback.status, 'read');

    const replyRes = await apiJson<{
      feedback: { status: string; replies: Array<{ body: string; ownerEmail: string; emailDelivery: { status: string } }> };
      emailDelivery: { delivered: boolean; status: string; senderDisplayName: string };
    }>(`/api/feedback/${createdFeedbackId}/reply`, {
      method: 'POST',
      token: owner1Token,
      body: {
        subject: 'Re: Your ProfitLens Inquiry',
        body: 'Thanks Alice! ProfitLens aggregates your real MongoDB sales and expenses by year.',
      },
    });
    assert.equal(replyRes.status, 201);
    assert.equal(replyRes.data.feedback.status, 'replied');
    assert.equal(replyRes.data.feedback.replies.length, 1);
    assert.equal(replyRes.data.emailDelivery.senderDisplayName, 'Business Loss Detector');
    assert.equal(replyRes.data.emailDelivery.status, 'not_configured');

    // Resolve status transition
    const resolved = await apiJson<{ feedback: { status: string } }>(
      `/api/feedback/${createdFeedbackId}`,
      {
        method: 'PATCH',
        token: owner1Token,
        body: { status: 'resolved' },
      }
    );
    assert.equal(resolved.status, 200);
    assert.equal(resolved.data.feedback.status, 'resolved');

    const inbox = await apiJson<{ counts: { total: number; resolved: number } }>('/api/feedback', {
      token: owner1Token,
    });
    assert.equal(inbox.status, 200);
    assert.equal(inbox.data.counts.total, 1);
    assert.equal(inbox.data.counts.resolved, 1);
  });
});

describe('20. MongoDB Production Persistence Safeguard', () => {
  it('TC-20: enforces permanent MONGODB_URI rules in production and development', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevMongoUri = process.env.MONGODB_URI;
    const prevAllow = process.env.ALLOW_EMBEDDED_DB;

    await mongoose.disconnect();

    try {
      // 1. Production with missing MONGODB_URI refuses fallback
      process.env.NODE_ENV = 'production';
      delete process.env.MONGODB_URI;
      delete process.env.ALLOW_EMBEDDED_DB;
      await assert.rejects(
        () => connectDatabase(),
        /Missing MONGODB_URI environment variable in production/i
      );

      // 2. Production with ALLOW_EMBEDDED_DB=false ignores deprecated allowFallbackWithWarning
      process.env.ALLOW_EMBEDDED_DB = 'false';
      await assert.rejects(
        () => connectDatabase({ allowFallbackWithWarning: true }),
        /Missing MONGODB_URI environment variable in production/i
      );

      // 3. Production with invalid MONGODB_URI refuses fallback (even if ALLOW_EMBEDDED_DB=true)
      process.env.ALLOW_EMBEDDED_DB = 'true';
      process.env.MONGODB_URI = 'not-a-valid-uri';
      await assert.rejects(
        () => connectDatabase(),
        /Invalid MONGODB_URI/i
      );

      // 4. Development with invalid MONGODB_URI also throws instead of using temporary storage
      process.env.NODE_ENV = 'development';
      delete process.env.ALLOW_EMBEDDED_DB;
      process.env.MONGODB_URI = 'invalid-scheme://bad';
      await assert.rejects(
        () => connectDatabase(),
        /Invalid MONGODB_URI/i
      );
      assert.equal(getDatabaseStatus().connected, false);
      assert.ok(getDatabaseStatus().error);

      // 5. Development with unreachable MONGODB_URI also throws instead of falling back
      process.env.NODE_ENV = 'development';
      process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/profitlens_unreachable_test';
      await assert.rejects(
        () => connectDatabase(),
        /Failed to connect to configured MONGODB_URI/i
      );
      assert.equal(getDatabaseStatus().connected, false);
      assert.equal(getDatabaseStatus().mode, 'none');

      // 6. Development with missing MONGODB_URI uses embedded DB with clear warning
      delete process.env.MONGODB_URI;
      const embeddedDev = await connectDatabase();
      assert.equal(embeddedDev.mode, 'embedded');
      assert.ok(getDatabaseStatus().warning?.includes('MONGODB_URI is not set in development'));
      await disconnectDatabase();

      // 7. Production with missing MONGODB_URI and ALLOW_EMBEDDED_DB=true uses embedded DB with warning
      process.env.NODE_ENV = 'production';
      delete process.env.MONGODB_URI;
      process.env.ALLOW_EMBEDDED_DB = 'true';
      const embeddedProd = await connectDatabase();
      assert.equal(embeddedProd.mode, 'embedded');
      assert.ok(getDatabaseStatus().warning?.includes('ALLOW_EMBEDDED_DB=true'));
      await disconnectDatabase();
    } finally {
      await disconnectDatabase();
      process.env.NODE_ENV = prevNodeEnv;
      if (prevMongoUri !== undefined) process.env.MONGODB_URI = prevMongoUri;
      else delete process.env.MONGODB_URI;
      if (prevAllow !== undefined) process.env.ALLOW_EMBEDDED_DB = prevAllow;
      else delete process.env.ALLOW_EMBEDDED_DB;
      await mongoose.connect(mongoServer.getUri());
    }
  });
});
