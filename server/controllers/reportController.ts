import type { Response } from 'express';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { Report, type ReportType } from '../models/Report.ts';
import { LossAnalysis } from '../models/LossAnalysis.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { buildOwnerFinancialSnapshot } from '../services/financialAnalysisService.ts';
import {
  MAX_UPLOAD_BYTES,
  parseCsvBufferForLossDetector,
  parsePdfBufferForLossDetector,
  parseZipBufferForLossDetector,
} from '../services/fileUploadParserService.ts';
import {
  computePublicMetrics,
  detectPublicLossFindings,
} from '../services/lossDetectionService.ts';
import { isValidObjectId, parseDateRange, safeString } from '../utils/validation.ts';

const VALID_REPORT_TYPES: ReportType[] = [
  'daily',
  'monthly',
  'yearly',
  'profit_loss',
  'expense',
  'sales',
  'inventory',
  'loss_detection',
];

export async function generateBusinessReport(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const reportTypeRaw = typeof req.body?.reportType === 'string' ? req.body.reportType : 'monthly';
    const reportType: ReportType = VALID_REPORT_TYPES.includes(reportTypeRaw as ReportType)
      ? (reportTypeRaw as ReportType)
      : 'monthly';

    const periodParam =
      reportType === 'daily'
        ? 'daily'
        : reportType === 'monthly'
          ? 'monthly'
          : reportType === 'yearly'
            ? 'yearly'
            : typeof req.body?.period === 'string'
              ? req.body.period
              : 'all';

    const startStr = typeof req.body?.startDate === 'string' ? req.body.startDate : undefined;
    const endStr = typeof req.body?.endDate === 'string' ? req.body.endDate : undefined;
    const { startDate, endDate, label } = parseDateRange(periodParam, startStr, endStr);

    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      periodParam,
      startStr,
      endStr
    );

    const saleFilter: Record<string, unknown> = { businessId: req.business._id };
    const expenseFilter: Record<string, unknown> = { businessId: req.business._id };
    if (startDate && endDate) {
      saleFilter.saleDate = { $gte: startDate, $lte: endDate };
      expenseFilter.expenseDate = { $gte: startDate, $lte: endDate };
    }

    const [sales, expenses] = await Promise.all([
      Sale.find(saleFilter).sort({ saleDate: -1 }).lean(),
      Expense.find(expenseFilter).sort({ expenseDate: -1 }).lean(),
    ]);

    const titles: Record<string, string> = {
      daily: `Daily Business Report (${label})`,
      monthly: `Monthly Business Report (${label})`,
      yearly: `Yearly Business Report (${label})`,
      profit_loss: `Profit & Loss Statement (${label})`,
      expense: `Expense Breakdown Report (${label})`,
      sales: `Sales Ledger Report (${label})`,
      inventory: `Product & Inventory Valuation Report`,
      loss_detection: `Loss Detection & Diagnostic Report (${label})`,
    };

    const reportPayload = {
      reportType,
      title: titles[reportType] || `Business Report (${label})`,
      businessName: req.business.name,
      businessCategory: req.business.category,
      currency: req.business.currency || 'USD',
      periodLabel: label,
      generatedAt: new Date().toISOString(),
      overview: snapshot.overview,
      summaryExplanation: snapshot.summaryExplanation,
      expenseDistribution: snapshot.charts.expenseDistribution,
      findings: snapshot.findings,
      products: snapshot.products,
      sales: sales.map((s) => ({
        date: new Date(s.saleDate).toISOString().slice(0, 10),
        itemName: s.itemName,
        quantity: s.quantity,
        unitPrice: s.unitPrice,
        discount: s.discount,
        totalAmount: s.totalAmount,
        paymentMethod: s.paymentMethod,
      })),
      expenses: expenses.map((e) => ({
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        title: e.title,
        category: e.category,
        amount: e.amount,
        isRecurring: e.isRecurring,
      })),
    };

    await Report.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      source: 'generated',
      reportType,
      title: reportPayload.title,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      summary: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        findingsCount: snapshot.findings.length,
      },
      analysisResult: reportPayload,
    });

    res.json({ report: reportPayload });
  } catch (error) {
    console.error('[generateBusinessReport]', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
}

export async function uploadOwnerBusinessReport(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const file = (req as AuthenticatedRequest & { file?: Express.Multer.File }).file;
    if (!file) {
      res.status(400).json({ error: 'Please select a CSV, PDF, or ZIP business report to upload.' });
      return;
    }

    if (file.size === 0) {
      res.status(400).json({ error: 'The uploaded file is empty.' });
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Uploaded file exceeds the 5 MB size limit.' });
      return;
    }

    const safeFileName = safeString(file.originalname || 'report', 180).replace(/[^\w.\- ()]/g, '_');
    const lowerName = safeFileName.toLowerCase();
    const isZip =
      lowerName.endsWith('.zip') ||
      [
        'application/zip',
        'application/x-zip-compressed',
        'application/x-zip',
        'multipart/x-zip',
      ].includes(file.mimetype);
    const isPdf = !isZip && (lowerName.endsWith('.pdf') || file.mimetype === 'application/pdf');
    const isCsv =
      !isZip &&
      !isPdf &&
      (lowerName.endsWith('.csv') ||
        file.mimetype === 'text/csv' ||
        file.mimetype === 'application/csv' ||
        file.mimetype === 'application/vnd.ms-excel' ||
        file.mimetype === 'text/plain');

    if (!isZip && !isPdf && !isCsv) {
      res.status(400).json({ error: 'Unsupported file type. Only .csv, .pdf, and .zip files are allowed.' });
      return;
    }

    let parsed;
    try {
      parsed = isZip
        ? await parseZipBufferForLossDetector(safeFileName, file.buffer)
        : isPdf
          ? await parsePdfBufferForLossDetector(safeFileName, file.buffer)
          : parseCsvBufferForLossDetector(safeFileName, file.buffer);
    } catch (parseErr) {
      res.status(400).json({
        error:
          parseErr instanceof Error
            ? parseErr.message
            : 'Unable to parse financial figures from this file.',
      });
      return;
    }

    const businessName = parsed.businessName || req.business.name;
    const businessCategory = req.business.category || 'Retail';
    const periodLabel = parsed.periodLabel || 'Monthly';

    const inputs = {
      businessName,
      businessCategory,
      periodLabel,
      totalRevenue: parsed.totalRevenue,
      purchasingCost: parsed.purchasingCost,
      operatingExpenses: parsed.operatingExpenses,
      inventoryCost: parsed.inventoryCost,
      discounts: parsed.discounts,
      otherExpenses: parsed.otherExpenses,
    };

    const metrics = computePublicMetrics(inputs);
    const { summaryExplanation, findings, fallbackSuggestions } = detectPublicLossFindings(
      inputs,
      metrics,
      parsed.yearlyComparison
    );

    const analysisDoc = await LossAnalysis.create({
      userId: req.user._id,
      businessId: req.business._id,
      sourceType: 'owner_audit',
      businessName,
      businessCategory,
      periodLabel,
      inputs: {
        totalRevenue: inputs.totalRevenue,
        purchasingCost: inputs.purchasingCost,
        operatingExpenses: inputs.operatingExpenses,
        inventoryCost: inputs.inventoryCost,
        discounts: inputs.discounts,
        otherExpenses: inputs.otherExpenses,
      },
      metrics: {
        totalRevenue: metrics.totalRevenue,
        totalExpenses: metrics.totalExpenses,
        netProfit: metrics.netProfit,
        profitMargin: metrics.profitMargin,
        expenseRatio: metrics.expenseRatio,
        purchasingRatio: metrics.purchasingRatio,
        discountRatio: metrics.discountRatio,
        inventoryRatio: metrics.inventoryRatio,
      },
      status: metrics.status,
      summaryExplanation,
      findings,
      aiSuggestions: fallbackSuggestions,
      isDemo: false,
    });

    const analysisPayload = {
      _id: String(analysisDoc._id),
      businessName,
      businessCategory,
      periodLabel,
      currency: req.business.currency || 'USD',
      inputs,
      metrics,
      status: metrics.status,
      summaryExplanation,
      findings,
      aiSuggestions: fallbackSuggestions,
      yearlyComparison: parsed.yearlyComparison,
      usedGemini: false,
      extractedSummary: {
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        extractedFiles: parsed.extractedFiles,
        summaryNote: parsed.summaryNote,
      },
      validationReport: parsed.validationReport,
      createdAt: analysisDoc.createdAt,
    };

    const reportDoc = await Report.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      source: 'uploaded',
      reportType:
        parsed.fileType === 'csv'
          ? 'uploaded_csv'
          : parsed.fileType === 'pdf'
            ? 'uploaded_pdf'
            : 'uploaded_zip',
      title: `Uploaded ${parsed.fileType.toUpperCase()} Report: ${parsed.fileName}`,
      fileName: parsed.fileName,
      fileType: parsed.fileType,
      fileSizeBytes: file.size,
      summary: {
        totalRevenue: metrics.totalRevenue,
        totalExpenses: metrics.totalExpenses,
        netProfit: metrics.netProfit,
        profitMargin: metrics.profitMargin,
        status: metrics.status,
        findingsCount: findings.length,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        yearsDetected: parsed.yearlyComparison.length,
      },
      validationReport: parsed.validationReport as unknown as Record<string, unknown>,
      analysisResult: analysisPayload as unknown as Record<string, unknown>,
    });

    res.status(201).json({
      message: `Uploaded and analyzed "${parsed.fileName}" (${parsed.validationReport.validRows} valid row(s) extracted).`,
      report: reportDoc,
      analysis: analysisPayload,
      validationReport: parsed.validationReport,
    });
  } catch (error) {
    console.error('[uploadOwnerBusinessReport]', error);
    res.status(500).json({ error: 'Failed to process uploaded report.' });
  }
}

export async function listSavedReports(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const sourceParam = safeString(req.query?.source, 20);
    const filter: Record<string, unknown> = {
      businessId: req.business._id,
      ownerId: req.user._id,
    };
    if (sourceParam === 'uploaded' || sourceParam === 'generated') {
      filter.source = sourceParam;
    }

    const reports = await Report.find(filter)
      .select('-analysisResult')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({ reports });
  } catch (error) {
    console.error('[listSavedReports]', error);
    res.status(500).json({ error: 'Failed to load saved reports.' });
  }
}

export async function getSavedReportById(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }

    const report = await Report.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    }).lean();

    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    res.json({ report });
  } catch (error) {
    console.error('[getSavedReportById]', error);
    res.status(500).json({ error: 'Failed to load report details.' });
  }
}

export async function deleteSavedReport(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }

    const deleted = await Report.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });

    if (!deleted) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    res.json({ message: 'Report deleted from history.' });
  } catch (error) {
    console.error('[deleteSavedReport]', error);
    res.status(500).json({ error: 'Failed to delete report.' });
  }
}
