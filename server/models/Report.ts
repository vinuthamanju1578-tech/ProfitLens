import mongoose, { Document, Schema, Types } from 'mongoose';

export type ReportType =
  | 'daily'
  | 'monthly'
  | 'yearly'
  | 'profit_loss'
  | 'expense'
  | 'sales'
  | 'inventory'
  | 'loss_detection'
  | 'uploaded_csv'
  | 'uploaded_pdf'
  | 'uploaded_zip';

export type ReportSource = 'generated' | 'uploaded';

export interface IReport extends Document {
  businessId: Types.ObjectId;
  ownerId: Types.ObjectId;
  source: ReportSource;
  reportType: ReportType;
  title: string;
  fileName?: string;
  fileType?: 'csv' | 'pdf' | 'zip';
  fileSizeBytes?: number;
  startDate?: Date;
  endDate?: Date;
  summary: Record<string, unknown>;
  validationReport?: Record<string, unknown>;
  analysisResult?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<IReport>(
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
    source: {
      type: String,
      enum: ['generated', 'uploaded'],
      default: 'generated',
      index: true,
    },
    reportType: {
      type: String,
      enum: [
        'daily',
        'monthly',
        'yearly',
        'profit_loss',
        'expense',
        'sales',
        'inventory',
        'loss_detection',
        'uploaded_csv',
        'uploaded_pdf',
        'uploaded_zip',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    fileName: {
      type: String,
      trim: true,
      maxlength: 255,
    },
    fileType: {
      type: String,
      enum: ['csv', 'pdf', 'zip'],
    },
    fileSizeBytes: {
      type: Number,
      min: 0,
    },
    startDate: { type: Date },
    endDate: { type: Date },
    summary: {
      type: Schema.Types.Mixed,
      default: {},
    },
    validationReport: {
      type: Schema.Types.Mixed,
    },
    analysisResult: {
      type: Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
  }
);

reportSchema.index({ businessId: 1, ownerId: 1, createdAt: -1 });

export const Report = mongoose.model<IReport>('Report', reportSchema);
