import type { Request, Response } from 'express';
import { Business } from '../models/Business.ts';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { buildOwnerFinancialSnapshot } from '../services/financialAnalysisService.ts';
import { generateAIBusinessSuggestions } from '../services/aiService.ts';

export async function listDemoBusinesses(_req: Request, res: Response): Promise<void> {
  try {
    const demos = await Business.find({ isDemo: true })
      .select('name category location currency description demoKey')
      .lean();
    res.json({ demos });
  } catch (error) {
    console.error('[listDemoBusinesses]', error);
    res.status(500).json({ error: 'Failed to load demo businesses.' });
  }
}

export async function getDemoBusinessDashboard(req: Request, res: Response): Promise<void> {
  try {
    const demoKey = typeof req.params.demoKey === 'string' ? req.params.demoKey : 'grocery-shop';
    const business = await Business.findOne({ isDemo: true, demoKey });
    if (!business) {
      res.status(404).json({ error: 'Demo business dataset not found.' });
      return;
    }

    const period = typeof req.query.period === 'string' ? req.query.period : 'all';
    const snapshot = await buildOwnerFinancialSnapshot(business, period);

    const [sales, expenses, ai] = await Promise.all([
      Sale.find({ businessId: business._id }).sort({ saleDate: -1 }).limit(20).lean(),
      Expense.find({ businessId: business._id }).sort({ expenseDate: -1 }).limit(20).lean(),
      generateAIBusinessSuggestions({
        businessName: business.name,
        businessCategory: business.category,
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
      }),
    ]);

    res.json({
      isDemoMode: true,
      ...snapshot,
      sales,
      expenses,
      aiSuggestions: ai.suggestions,
      usedGemini: ai.usedGemini,
    });
  } catch (error) {
    console.error('[getDemoBusinessDashboard]', error);
    res.status(500).json({ error: 'Failed to load demo showcase data.' });
  }
}
