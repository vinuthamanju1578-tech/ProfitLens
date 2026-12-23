import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ILossFinding {
  code: string;
  problemName: string;
  severity: 'Low' | 'Medium' | 'High';
  area: string;
  explanation: string;
  financialImpact: number | null;
  recommendedAction: string;
}

export interface IAISuggestion {
  title: string;
  reason: string;
  actionSteps: string[];
}

export interface ILossAnalysis extends Document {
  userId?: Types.ObjectId;
  businessId?: Types.ObjectId;
  sourceType: 'public_checker' | 'owner_audit' | 'demo';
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
  findings: ILossFinding[];
  aiSuggestions: IAISuggestion[];
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const findingSchema = new Schema<ILossFinding>(
  {
    code: { type: String, required: true },
    problemName: { type: String, required: true },
    severity: { type: String, enum: ['Low', 'Medium', 'High'], required: true },
    area: { type: String, required: true },
    explanation: { type: String, required: true },
    financialImpact: { type: Number, default: null },
    recommendedAction: { type: String, required: true },
  },
  { _id: false }
);

const suggestionSchema = new Schema<IAISuggestion>(
  {
    title: { type: String, required: true },
    reason: { type: String, required: true },
    actionSteps: [{ type: String }],
  },
  { _id: false }
);

const lossAnalysisSchema = new Schema<ILossAnalysis>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      index: true,
    },
    sourceType: {
      type: String,
      enum: ['public_checker', 'owner_audit', 'demo'],
      required: true,
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 140,
    },
    businessCategory: {
      type: String,
      required: true,
      trim: true,
    },
    periodLabel: {
      type: String,
      required: true,
      trim: true,
    },
    inputs: {
      totalRevenue: { type: Number, required: true, min: 0 },
      purchasingCost: { type: Number, required: true, min: 0 },
      operatingExpenses: { type: Number, required: true, min: 0 },
      inventoryCost: { type: Number, required: true, min: 0 },
      discounts: { type: Number, required: true, min: 0 },
      otherExpenses: { type: Number, required: true, min: 0 },
    },
    metrics: {
      totalRevenue: { type: Number, required: true },
      totalExpenses: { type: Number, required: true },
      netProfit: { type: Number, required: true },
      profitMargin: { type: Number, default: null },
      expenseRatio: { type: Number, default: null },
      purchasingRatio: { type: Number, default: null },
      discountRatio: { type: Number, default: null },
      inventoryRatio: { type: Number, default: null },
    },
    status: {
      type: String,
      enum: ['profit', 'breakeven', 'loss'],
      required: true,
    },
    summaryExplanation: {
      type: String,
      required: true,
    },
    findings: [findingSchema],
    aiSuggestions: [suggestionSchema],
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

lossAnalysisSchema.index({ userId: 1, createdAt: -1 });
lossAnalysisSchema.index({ businessId: 1, createdAt: -1 });

export const LossAnalysis = mongoose.model<ILossAnalysis>('LossAnalysis', lossAnalysisSchema);
