import mongoose, { Document, Schema, Types } from 'mongoose';

export type WarningSeverity = 'Low' | 'Medium' | 'High';
export type WarningStatus = 'active' | 'acknowledged' | 'resolved';

export interface IEarlyWarning extends Document {
  businessId: Types.ObjectId;
  ownerId: Types.ObjectId;
  code: string;
  title: string;
  detectedIssue: string;
  supportingValues: string;
  supportingMetrics: Record<string, number | string | null>;
  comparisonPeriod: string;
  triggerReason: string;
  severity: WarningSeverity;
  suggestedAction: string;
  status: WarningStatus;
  conditionImproved: boolean;
  resolutionNote?: string;
  occurrenceCount: number;
  firstDetectedAt: Date;
  lastEvaluatedAt: Date;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const earlyWarningSchema = new Schema<IEarlyWarning>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    detectedIssue: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    supportingValues: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    supportingMetrics: {
      type: Schema.Types.Mixed,
      default: {},
    },
    comparisonPeriod: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    triggerReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    severity: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      required: true,
      index: true,
    },
    suggestedAction: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    status: {
      type: String,
      enum: ['active', 'acknowledged', 'resolved'],
      default: 'active',
      index: true,
    },
    conditionImproved: {
      type: Boolean,
      default: false,
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 400,
    },
    occurrenceCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    firstDetectedAt: {
      type: Date,
      default: Date.now,
    },
    lastEvaluatedAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

earlyWarningSchema.index({ businessId: 1, ownerId: 1, status: 1, lastEvaluatedAt: -1 });
earlyWarningSchema.index({ businessId: 1, code: 1, status: 1 });

export const EarlyWarning = mongoose.model<IEarlyWarning>('EarlyWarning', earlyWarningSchema);
