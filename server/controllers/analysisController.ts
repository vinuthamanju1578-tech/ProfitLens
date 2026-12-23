import type { Response } from 'express';
import { LossAnalysis } from '../models/LossAnalysis.ts';
import { Business, BUSINESS_CATEGORIES } from '../models/Business.ts';
import { Report } from '../models/Report.ts';
import { EarlyWarning, type WarningStatus } from '../models/EarlyWarning.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import {
  computePublicMetrics,
  detectPublicLossFindings,
  type PublicFinancialInputs,
} from '../services/lossDetectionService.ts';
import { buildOwnerFinancialSnapshot } from '../services/financialAnalysisService.ts';
import { analyzeAndSyncBusinessTrends } from '../services/historicalTrendService.ts';
import { generateAIBusinessSuggestions } from '../services/aiService.ts';
import { isValidObjectId, safeNonNegativeNumber, safeString } from '../utils/validation.ts';
import {
  parseCsvBufferForLossDetector,
  parsePdfBufferForLossDetector,
  parseZipBufferForLossDetector,
  type ParsedUploadedFinancialData,
} from '../services/fileUploadParserService.ts';

export async function analyzePublicBusiness(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const businessName = safeString(req.body?.businessName, 140) || 'My Business Check';
    const rawCat = safeString(req.body?.businessCategory, 60);
    const businessCategory = (BUSINESS_CATEGORIES as readonly string[]).includes(rawCat)
      ? rawCat
      : 'Small Business';
    const periodLabel = safeString(req.body?.periodLabel, 60) || 'Monthly';

    const totalRevenue = safeNonNegativeNumber(req.body?.totalRevenue, -1);
    const purchasingCost = safeNonNegativeNumber(req.body?.purchasingCost, 0);
    const operatingExpenses = safeNonNegativeNumber(req.body?.operatingExpenses, 0);
    const inventoryCost = safeNonNegativeNumber(req.body?.inventoryCost, 0);
    const discounts = safeNonNegativeNumber(req.body?.discounts, 0);
    const otherExpenses = safeNonNegativeNumber(req.body?.otherExpenses, 0);

    if (totalRevenue < 0) {
      res.status(400).json({ error: 'Please enter a valid non-negative Total Revenue.' });
      return;
    }

    const inputs: PublicFinancialInputs = {
      businessName,
      businessCategory,
      periodLabel,
      totalRevenue,
      purchasingCost,
      operatingExpenses,
      inventoryCost,
      discounts,
      otherExpenses,
    };

    const metrics = computePublicMetrics(inputs);
    const { summaryExplanation, findings, fallbackSuggestions } = detectPublicLossFindings(
      inputs,
      metrics
    );

    const aiResult = await generateAIBusinessSuggestions({
      businessName,
      businessCategory,
      periodLabel,
      metrics,
      findings,
      fallbackSuggestions,
      extraContext: `Entered breakdown: Purchasing=${purchasingCost}, Operating=${operatingExpenses}, Inventory=${inventoryCost}, Discounts=${discounts}, Other=${otherExpenses}.`,
    });

    let savedRecord = null;
    if (req.user) {
      savedRecord = await LossAnalysis.create({
        userId: req.user._id,
        sourceType: 'public_checker',
        businessName,
        businessCategory,
        periodLabel,
        inputs: {
          totalRevenue,
          purchasingCost,
          operatingExpenses,
          inventoryCost,
          discounts,
          otherExpenses,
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
        aiSuggestions: aiResult.suggestions,
        isDemo: false,
      });
    }

    res.json({
      analysis: {
        _id: savedRecord ? String(savedRecord._id) : undefined,
        businessName,
        businessCategory,
        periodLabel,
        inputs,
        metrics,
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        usedGemini: aiResult.usedGemini,
        savedToHistory: Boolean(savedRecord),
        createdAt: savedRecord ? savedRecord.createdAt : new Date(),
      },
    });
  } catch (error) {
    console.error('[analyzePublicBusiness]', error);
    res.status(500).json({ error: 'Failed to analyze business financial data.' });
  }
}

export async function analyzeUploadedBusinessFile(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select a .csv, .pdf, or .zip file to analyze.' });
      return;
    }

    const originalName = safeString(file.originalname, 180) || 'uploaded-report';
    const lowerName = originalName.toLowerCase();
    const isZipMime = [
      'application/zip',
      'application/x-zip-compressed',
      'application/x-zip',
      'multipart/x-zip',
    ].includes(file.mimetype);

    let parsed: ParsedUploadedFinancialData;
    try {
      if (lowerName.endsWith('.zip') || isZipMime) {
        parsed = await parseZipBufferForLossDetector(originalName, file.buffer);
      } else if (lowerName.endsWith('.csv') || file.mimetype === 'text/csv') {
        parsed = parseCsvBufferForLossDetector(originalName, file.buffer);
      } else if (lowerName.endsWith('.pdf') || file.mimetype === 'application/pdf') {
        parsed = await parsePdfBufferForLossDetector(originalName, file.buffer);
      } else {
        res.status(400).json({ error: 'Unsupported file format. Please upload a .csv, .pdf, or .zip file.' });
        return;
      }
    } catch (parseErr) {
      res.status(400).json({
        error: parseErr instanceof Error ? parseErr.message : 'Unable to parse the uploaded file.',
      });
      return;
    }

    const fallbackName = originalName.replace(/\.(csv|pdf|zip)$/i, '') || 'Uploaded Report Check';
    const businessName =
      safeString(req.body?.businessName, 140) || parsed.businessName || fallbackName;
    const rawCat = safeString(req.body?.businessCategory, 60);
    const businessCategory = (BUSINESS_CATEGORIES as readonly string[]).includes(rawCat)
      ? rawCat
      : 'Small Business';
    const periodLabel =
      parsed.periodLabel || safeString(req.body?.periodLabel, 60) || 'Monthly';

    const inputs: PublicFinancialInputs = {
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

    const yearlySummaryContext =
      parsed.yearlyComparison.length >= 2
        ? ` Multi-year data: ${parsed.yearlyComparison
            .map((y) => `${y.year} (Rev=${y.revenue}, Exp=${y.expenses}, Net=${y.profit})`)
            .join('; ')}.`
        : '';

    const aiResult = await generateAIBusinessSuggestions({
      businessName,
      businessCategory,
      periodLabel,
      metrics,
      findings,
      fallbackSuggestions,
      extraContext: `Uploaded ${parsed.fileType.toUpperCase()} breakdown: Purchasing=${parsed.purchasingCost}, Operating=${parsed.operatingExpenses}, Inventory=${parsed.inventoryCost}, Discounts=${parsed.discounts}, Other=${parsed.otherExpenses}.${yearlySummaryContext}`,
    });

    let savedRecord = null;
    let savedReportId: string | undefined;
    if (req.user) {
      let ownerBusinessId = undefined;
      if (req.user.role === 'owner') {
        const ownerBiz = await Business.findOne({ ownerId: req.user._id, isDemo: false })
          .select('_id currency')
          .lean();
        if (ownerBiz) {
          ownerBusinessId = ownerBiz._id;
          const savedReport = await Report.create({
            businessId: ownerBiz._id,
            ownerId: req.user._id,
            source: 'uploaded',
            reportType:
              parsed.fileType === 'csv'
                ? 'uploaded_csv'
                : parsed.fileType === 'pdf'
                  ? 'uploaded_pdf'
                  : 'uploaded_zip',
            title: `Uploaded ${parsed.fileType.toUpperCase()}: ${originalName}`,
            fileName: originalName,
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
            analysisResult: {
              businessName,
              businessCategory,
              periodLabel,
              currency: ownerBiz.currency || 'USD',
              inputs,
              metrics,
              status: metrics.status,
              summaryExplanation,
              findings,
              aiSuggestions: aiResult.suggestions,
              yearlyComparison: parsed.yearlyComparison,
              usedGemini: aiResult.usedGemini,
              extractedSummary: {
                fileName: parsed.fileName,
                fileType: parsed.fileType,
                rowCount: parsed.rowCount,
                pageCount: parsed.pageCount,
                extractedFiles: parsed.extractedFiles,
                summaryNote: parsed.summaryNote,
              },
              validationReport: parsed.validationReport,
            },
          });
          savedReportId = String(savedReport._id);
        }
      }

      savedRecord = await LossAnalysis.create({
        userId: req.user._id,
        businessId: ownerBusinessId,
        sourceType: 'public_checker',
        businessName,
        businessCategory,
        periodLabel,
        inputs: {
          totalRevenue: parsed.totalRevenue,
          purchasingCost: parsed.purchasingCost,
          operatingExpenses: parsed.operatingExpenses,
          inventoryCost: parsed.inventoryCost,
          discounts: parsed.discounts,
          otherExpenses: parsed.otherExpenses,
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
        aiSuggestions: aiResult.suggestions,
        isDemo: false,
      });
    }

    res.json({
      savedReportId,
      extractedSummary: {
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        extractedFiles: parsed.extractedFiles,
        summaryNote: parsed.summaryNote,
      },
      validationReport: parsed.validationReport,
      analysis: {
        _id: savedRecord ? String(savedRecord._id) : undefined,
        businessName,
        businessCategory,
        periodLabel,
        inputs,
        metrics,
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        yearlyComparison: parsed.yearlyComparison,
        validationReport: parsed.validationReport,
        usedGemini: aiResult.usedGemini,
        savedToHistory: Boolean(savedRecord),
        createdAt: savedRecord ? savedRecord.createdAt : new Date(),
      },
    });
  } catch (error) {
    console.error('[analyzeUploadedBusinessFile]', error);
    res.status(500).json({ error: 'Failed to analyze the uploaded business file.' });
  }
}

export async function getPublicAnalysisHistory(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const analyses = await LossAnalysis.find({
      userId: req.user._id,
      sourceType: 'public_checker',
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({ analyses });
  } catch (error) {
    console.error('[getPublicAnalysisHistory]', error);
    res.status(500).json({ error: 'Failed to load analysis history.' });
  }
}

export async function deletePublicAnalysis(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid analysis ID.' });
      return;
    }

    const deleted = await LossAnalysis.findOneAndDelete({
      _id: id,
      userId: req.user._id,
      sourceType: 'public_checker',
    });
    if (!deleted) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }

    res.json({ message: 'Analysis deleted from history.' });
  } catch (error) {
    console.error('[deletePublicAnalysis]', error);
    res.status(500).json({ error: 'Failed to delete analysis record.' });
  }
}

export async function getOwnerDashboard(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      period,
      startDate,
      endDate
    );
    res.json(snapshot);
  } catch (error) {
    console.error('[getOwnerDashboard]', error);
    res.status(500).json({ error: 'Failed to load owner financial dashboard.' });
  }
}

export async function runOwnerLossAudit(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const period = typeof req.body?.period === 'string' ? req.body.period : undefined;
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate : undefined;
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate : undefined;

    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      period,
      startDate,
      endDate
    );

    const aiResult = await generateAIBusinessSuggestions({
      businessName: req.business.name,
      businessCategory: req.business.category,
      periodLabel: snapshot.periodLabel,
      metrics: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        profitMargin: snapshot.overview.profitMargin,
        expenseRatio: snapshot.overview.expenseRatio,
      },
      findings: snapshot.findings,
      fallbackSuggestions: snapshot.fallbackSuggestions,
      extraContext: `Total Products: ${snapshot.overview.totalProducts}, Low Stock: ${snapshot.overview.lowStockCount}, Slow-Moving: ${snapshot.overview.slowMovingCount}, Unsold Inventory Value: ${snapshot.overview.unsoldInventoryValue}.`,
    });

    const saved = await LossAnalysis.create({
      userId: req.user._id,
      businessId: req.business._id,
      sourceType: 'owner_audit',
      businessName: req.business.name,
      businessCategory: req.business.category,
      periodLabel: snapshot.periodLabel,
      inputs: {
        totalRevenue: snapshot.overview.totalRevenue,
        purchasingCost: snapshot.overview.purchasingCost,
        operatingExpenses: snapshot.overview.operatingExpenses,
        inventoryCost: snapshot.overview.wastageCost,
        discounts: snapshot.overview.discountsGiven,
        otherExpenses: 0,
      },
      metrics: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        profitMargin: snapshot.overview.profitMargin,
        expenseRatio: snapshot.overview.expenseRatio,
        purchasingRatio:
          snapshot.overview.totalRevenue > 0
            ? Math.round(
                (snapshot.overview.purchasingCost / snapshot.overview.totalRevenue) * 10000
              ) / 100
            : null,
        discountRatio: null,
        inventoryRatio: null,
      },
      status: snapshot.overview.status,
      summaryExplanation: snapshot.summaryExplanation,
      findings: snapshot.findings,
      aiSuggestions: aiResult.suggestions,
      isDemo: false,
    });

    res.json({
      audit: saved.toJSON(),
      usedGemini: aiResult.usedGemini,
      snapshot,
    });
  } catch (error) {
    console.error('[runOwnerLossAudit]', error);
    res.status(500).json({ error: 'Failed to run business loss audit.' });
  }
}

export async function getOwnerAuditHistory(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const audits = await LossAnalysis.find({
      businessId: req.business._id,
      userId: req.user._id,
      sourceType: 'owner_audit',
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.json({ audits });
  } catch (error) {
    console.error('[getOwnerAuditHistory]', error);
    res.status(500).json({ error: 'Failed to load audit history.' });
  }
}

export async function getOwnerHistoricalTrends(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const shouldSync = req.query.sync !== 'false';
    const result = await analyzeAndSyncBusinessTrends(req.business, req.user._id, shouldSync);
    res.json(result);
  } catch (error) {
    console.error('[getOwnerHistoricalTrends]', error);
    res.status(500).json({ error: 'Failed to load historical trend analysis and early warnings.' });
  }
}

export async function syncOwnerHistoricalTrends(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const result = await analyzeAndSyncBusinessTrends(req.business, req.user._id, true);
    res.json({
      message: 'Historical trend analysis completed and warning records updated in MongoDB.',
      ...result,
    });
  } catch (error) {
    console.error('[syncOwnerHistoricalTrends]', error);
    res.status(500).json({ error: 'Failed to sync historical trend analysis.' });
  }
}

export async function updateOwnerWarningStatus(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const id = String(req.params.id || '');
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid warning ID.' });
      return;
    }

    const nextStatus = safeString(req.body?.status, 20) as WarningStatus;
    if (nextStatus !== 'active' && nextStatus !== 'acknowledged' && nextStatus !== 'resolved') {
      res.status(400).json({ error: 'Status must be active, acknowledged, or resolved.' });
      return;
    }

    const warning = await EarlyWarning.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });

    if (!warning) {
      res.status(404).json({ error: 'Warning record not found.' });
      return;
    }

    warning.status = nextStatus;
    if (nextStatus === 'resolved') {
      warning.resolvedAt = new Date();
      if (typeof req.body?.resolutionNote === 'string') {
        warning.resolutionNote = safeString(req.body.resolutionNote, 400) || undefined;
      }
      if (typeof req.body?.conditionImproved === 'boolean') {
        warning.conditionImproved = req.body.conditionImproved;
      }
    } else {
      warning.resolvedAt = undefined;
    }

    await warning.save();
    res.json({ warning });
  } catch (error) {
    console.error('[updateOwnerWarningStatus]', error);
    res.status(500).json({ error: 'Failed to update warning status.' });
  }
}

