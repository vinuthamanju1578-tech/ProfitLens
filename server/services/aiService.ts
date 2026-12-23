import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { IAISuggestion, ILossFinding } from '../models/LossAnalysis.ts';

interface ModelCandidate {
  model: string;
  thinkingLevel: ThinkingLevel;
}

const MODEL_CANDIDATES: ModelCandidate[] = [
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
];

const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const modelCooldownUntil = new Map<string, number>();

function isQuotaOrRateLimitError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const lower = message.toLowerCase();
  const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status?: unknown }).status) : NaN;
  return (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate-limit') ||
    lower.includes('rate limit')
  );
}

function getCooldownDurationMs(err: unknown): number {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const retryDelayMatch = message.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (retryDelayMatch) {
    const seconds = Number(retryDelayMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(seconds * 1000, 60_000), MAX_QUOTA_COOLDOWN_MS);
    }
  }
  return DEFAULT_QUOTA_COOLDOWN_MS;
}

function isModelAvailable(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return true;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return true;
  }
  return false;
}

function recordModelFailure(model: string, err: unknown): boolean {
  if (isQuotaOrRateLimitError(err)) {
    modelCooldownUntil.set(model, Date.now() + getCooldownDurationMs(err));
    return true;
  }
  return false;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms = 8000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('AI request timed out')), ms)
    ),
  ]);
}

export async function generateAIBusinessSuggestions(params: {
  businessName: string;
  businessCategory: string;
  periodLabel: string;
  metrics: {
    totalRevenue: number;
    totalExpenses: number;
    netProfit: number;
    profitMargin: number | null;
    expenseRatio: number | null;
  };
  findings: ILossFinding[];
  fallbackSuggestions: IAISuggestion[];
  extraContext?: string;
}): Promise<{ suggestions: IAISuggestion[]; usedGemini: boolean; note?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      suggestions: params.fallbackSuggestions,
      usedGemini: false,
      note: 'Generated using built-in rule-based recommendations.',
    };
  }

  const promptPayload = {
    businessName: params.businessName,
    businessCategory: params.businessCategory,
    period: params.periodLabel,
    measuredMetrics: params.metrics,
    detectedProblems: params.findings,
    additionalContext: params.extraContext || '',
  };

  let hitQuotaLimit = false;

  for (const candidate of MODEL_CANDIDATES) {
    if (!isModelAvailable(candidate.model)) {
      hitQuotaLimit = true;
      continue;
    }

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: candidate.model,
          contents: `Analyze this real business financial summary and provide practical, plain-language improvement suggestions strictly grounded in the provided numbers.\n\nData:\n${JSON.stringify(
            promptPayload,
            null,
            2
          )}`,
          config: {
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            systemInstruction:
              'You are a practical small-business financial advisor. Use simple, everyday English suitable for shop owners. Never invent sales figures, expenses, or problems that are not supported by the input JSON. Clearly distinguish measured facts from possible explanations. Return 3 to 5 concrete suggestions.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  actionSteps: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['title', 'reason', 'actionSteps'],
              },
            },
          },
        }),
        8000
      );

      const parsed = JSON.parse((response.text ?? '[]').trim()) as unknown;
      const normalized: IAISuggestion[] = [];
      if (Array.isArray(parsed)) {
        for (const raw of parsed.slice(0, 5)) {
          if (!raw || typeof raw !== 'object') continue;
          const item = raw as Partial<IAISuggestion>;
          const title = typeof item.title === 'string' ? item.title.trim() : '';
          const rawReason = typeof item.reason === 'string' ? item.reason.trim() : '';
          const steps = Array.isArray(item.actionSteps)
            ? item.actionSteps
                .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                .map((s) => s.trim())
            : [];
          const reason =
            rawReason ||
            steps[0] ||
            (title ? `Based on your recorded financial metrics for ${params.periodLabel}.` : '');

          if (!title || !reason) continue;

          normalized.push({
            title,
            reason,
            actionSteps: steps.length > 0 ? steps : [reason],
          });
        }
      }

      if (normalized.length > 0) {
        return {
          suggestions: normalized,
          usedGemini: true,
        };
      }
    } catch (err) {
      if (recordModelFailure(candidate.model, err)) {
        hitQuotaLimit = true;
      }
    }
  }

  return {
    suggestions: params.fallbackSuggestions,
    usedGemini: false,
    note: hitQuotaLimit
      ? 'AI free-tier quota limit reached; showing built-in rule-based recommendations. You can select a billing-enabled API key in Settings > Secrets for higher quota.'
      : 'Generated using built-in rule-based recommendations.',
  };
}

export async function answerBusinessAssistantQuestion(params: {
  question: string;
  userRole: 'public' | 'owner';
  businessContext: Record<string, unknown>;
  history: Array<{ role: 'user' | 'assistant'; message: string }>;
}): Promise<{ answer: string; usedGemini: boolean }> {
  const ai = getGeminiClient();

  if (ai) {
    const historyText = params.history
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.message}`)
      .join('\n');

    for (const candidate of MODEL_CANDIDATES) {
      if (!isModelAvailable(candidate.model)) {
        continue;
      }

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: candidate.model,
            contents: `Authorized User Business Data (use ONLY this data):\n${JSON.stringify(
              params.businessContext,
              null,
              2
            )}\n\nRecent Conversation:\n${historyText}\n\nUser Question: ${params.question}`,
            config: {
              thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
              systemInstruction:
                'You are "Business Assistant – Ask About Your Business". Answer clearly in simple, friendly language for a small business owner or public user. Strictly use ONLY the authorized business data provided. Never fabricate numbers or mention other users. Explicitly separate measured facts from possible explanations, and give 2-4 practical next steps.',
            },
          }),
          8000
        );

        const text = response.text?.trim();
        if (text) {
          return { answer: text, usedGemini: true };
        }
      } catch (err) {
        recordModelFailure(candidate.model, err);
      }
    }
  }

  // Deterministic rule-based assistant answer grounded in authorized context
  const overview = (params.businessContext.overview ||
    params.businessContext.metrics ||
    {}) as Record<string, number | string | null>;
  const findings = (params.businessContext.findings || []) as ILossFinding[];
  const q = params.question.toLowerCase();

  const rev = Number(overview.totalRevenue ?? 0);
  const exp = Number(overview.totalExpenses ?? 0);
  const profit = Number(overview.netProfit ?? 0);

  if (q.includes('losing') || q.includes('loss') || q.includes('why')) {
    if (findings.length === 0) {
      return {
        answer: `Based on your recorded figures (Revenue: ${rev.toFixed(
          2
        )}, Expenses: ${exp.toFixed(2)}, Net Profit: ${profit.toFixed(
          2
        )}), no major loss drivers were detected. Keep logging sales and expenses to monitor trends over time.`,
        usedGemini: false,
      };
    }
    const topFindings = findings
      .slice(0, 3)
      .map(
        (f, i) =>
          `${i + 1}. ${f.problemName} (${f.severity} severity): ${f.explanation} Action: ${f.recommendedAction}`
      )
      .join('\n\n');
    return {
      answer: `Measured summary: Revenue is ${rev.toFixed(2)}, Expenses are ${exp.toFixed(
        2
      )}, and Net Result is ${profit.toFixed(2)}.\n\nKey detected issues:\n\n${topFindings}`,
      usedGemini: false,
    };
  }

  if (q.includes('product') || q.includes('inventory') || q.includes('stock')) {
    const products = (params.businessContext.products || []) as Array<{
      name: string;
      unitProfit: number;
      stockQuantity: number;
      profitStatus: string;
      isSlowMoving: boolean;
    }>;
    if (products.length === 0) {
      return {
        answer:
          'No individual product inventory records are available in this workspace yet. Add products under Product Management to track per-item profit and slow-moving stock.',
        usedGemini: false,
      };
    }
    const weak = products.filter((p) => p.profitStatus !== 'positive');
    const slow = products.filter((p) => p.isSlowMoving);
    return {
      answer: `Measured product inventory check (${products.length} total items):\n- Low or negative margin items: ${
        weak.length > 0 ? weak.map((p) => `${p.name} (profit/unit: ${p.unitProfit})`).join(', ') : 'None'
      }\n- Slow-moving items: ${
        slow.length > 0 ? slow.map((p) => `${p.name} (${p.stockQuantity} in stock)`).join(', ') : 'None'
      }\n\nRecommended action: Adjust prices on negative-margin items and avoid reordering slow-moving stock until current units sell.`,
      usedGemini: false,
    };
  }

  if (q.includes('expense') || q.includes('reduce') || q.includes('cost')) {
    const byCat = (params.businessContext.expenseByCategory || {}) as Record<string, number>;
    const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const catSummary =
      sorted.length > 0
        ? sorted.map(([k, v]) => `- ${k}: ${Number(v).toFixed(2)}`).join('\n')
        : `Total recorded expenses: ${exp.toFixed(2)}`;
    return {
      answer: `Here is your measured expense breakdown:\n${catSummary}\n\nPractical ways to reduce costs:\n1. Focus on the top spending category above and set a monthly ceiling.\n2. Compare supplier rates for recurring purchases.\n3. Audit miscellaneous or non-essential recurring bills weekly.`,
      usedGemini: false,
    };
  }

  return {
    answer: `Measured snapshot — Revenue: ${rev.toFixed(2)}, Total Expenses: ${exp.toFixed(
      2
    )}, Net Profit/Loss: ${profit.toFixed(2)}. ${
      findings.length > 0
        ? `Top priority to review: ${findings[0].problemName} — ${findings[0].recommendedAction}`
        : 'Your recorded metrics are balanced. Ask about specific expenses, products, or sales trends for deeper details.'
    }`,
    usedGemini: false,
  };
}
