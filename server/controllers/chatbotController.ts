import type { Response } from 'express';
import { ChatHistory } from '../models/ChatHistory.ts';
import { Business } from '../models/Business.ts';
import { LossAnalysis } from '../models/LossAnalysis.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { buildOwnerFinancialSnapshot } from '../services/financialAnalysisService.ts';
import { answerBusinessAssistantQuestion } from '../services/aiService.ts';
import { safeString } from '../utils/validation.ts';

export async function getChatHistory(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const messages = await ChatHistory.find({ userId: req.user._id })
      .sort({ createdAt: 1 })
      .limit(60)
      .lean();

    res.json({ messages });
  } catch (error) {
    console.error('[getChatHistory]', error);
    res.status(500).json({ error: 'Failed to load chat history.' });
  }
}

export async function sendChatMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const question = safeString(req.body?.message, 1000);
    if (!question) {
      res.status(400).json({ error: 'Please enter a question for the Business Assistant.' });
      return;
    }

    let businessContext: Record<string, unknown> = {};
    let businessId = undefined;

    if (req.user.role === 'owner') {
      const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
      if (business) {
        businessId = business._id;
        const snapshot = await buildOwnerFinancialSnapshot(business, 'all');
        const expenseByCategory: Record<string, number> = {};
        for (const item of snapshot.charts.expenseDistribution) {
          expenseByCategory[item.category] = item.amount;
        }
        businessContext = {
          businessName: business.name,
          businessCategory: business.category,
          currency: business.currency,
          overview: snapshot.overview,
          summaryExplanation: snapshot.summaryExplanation,
          findings: snapshot.findings,
          expenseByCategory,
          products: snapshot.products.slice(0, 25),
        };
      } else {
        businessContext = {
          note: 'Owner has not created a business profile or entered sales/expenses yet.',
        };
      }
    } else {
      const latestAnalyses = await LossAnalysis.find({
        userId: req.user._id,
        sourceType: 'public_checker',
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      if (latestAnalyses.length > 0) {
        const latest = latestAnalyses[0];
        businessContext = {
          latestCheck: {
            businessName: latest.businessName,
            businessCategory: latest.businessCategory,
            periodLabel: latest.periodLabel,
            inputs: latest.inputs,
            metrics: latest.metrics,
            summaryExplanation: latest.summaryExplanation,
          },
          metrics: latest.metrics,
          findings: latest.findings,
          totalSavedChecks: latestAnalyses.length,
        };
      } else {
        businessContext = {
          note: 'Public user has not saved any Business Loss Checker analyses yet.',
        };
      }
    }

    const recentHistory = await ChatHistory.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    const orderedHistory = recentHistory
      .reverse()
      .map((h) => ({ role: h.role, message: h.message }));

    const result = await answerBusinessAssistantQuestion({
      question,
      userRole: req.user.role,
      businessContext,
      history: orderedHistory,
    });

    const userMsg = await ChatHistory.create({
      userId: req.user._id,
      businessId,
      role: 'user',
      message: question,
      usedGemini: false,
    });

    const assistantMsg = await ChatHistory.create({
      userId: req.user._id,
      businessId,
      role: 'assistant',
      message: result.answer,
      usedGemini: result.usedGemini,
    });

    res.json({
      userMessage: userMsg.toJSON(),
      assistantMessage: assistantMsg.toJSON(),
    });
  } catch (error) {
    console.error('[sendChatMessage]', error);
    res.status(500).json({ error: 'Unable to process Business Assistant message.' });
  }
}

export async function clearChatHistory(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    await ChatHistory.deleteMany({ userId: req.user._id });
    res.json({ message: 'Chat history cleared.' });
  } catch (error) {
    console.error('[clearChatHistory]', error);
    res.status(500).json({ error: 'Failed to clear chat history.' });
  }
}
