import mongoose, { Document, Schema } from 'mongoose';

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

export interface IEmailDeliveryRecord {
  delivered: boolean;
  status: EmailDeliveryStatus;
  provider: 'resend' | 'smtp' | 'none' | 'preview';
  senderDisplayName: string;
  recipient?: string;
  messageId?: string;
  reason?: string;
  attemptedAt: Date;
}

export interface IFeedbackReply {
  _id?: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  ownerName: string;
  ownerEmail: string;
  subject: string;
  body: string;
  sentAt: Date;
  emailDelivery: IEmailDeliveryRecord;
}

export interface IFeedback extends Document {
  userId?: mongoose.Types.ObjectId;
  senderRole: 'public' | 'owner' | 'guest';
  name: string;
  email: string;
  category: FeedbackCategory;
  message: string;
  status: FeedbackStatus;
  ownerNote?: string;
  dedupeKey?: string;
  notificationEmail?: IEmailDeliveryRecord;
  replies: IFeedbackReply[];
  readAt?: Date;
  repliedAt?: Date;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const emailDeliverySchema = new Schema<IEmailDeliveryRecord>(
  {
    delivered: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['sent', 'failed', 'not_configured', 'skipped_duplicate'],
      default: 'not_configured',
    },
    provider: {
      type: String,
      enum: ['resend', 'smtp', 'none', 'preview'],
      default: 'none',
    },
    senderDisplayName: {
      type: String,
      default: 'Business Loss Detector',
    },
    recipient: { type: String, trim: true },
    messageId: { type: String, trim: true },
    reason: { type: String, trim: true },
    attemptedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const feedbackReplySchema = new Schema<IFeedbackReply>({
  ownerId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  ownerName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  ownerEmail: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 160,
  },
  subject: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
  },
  body: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 3000,
  },
  sentAt: {
    type: Date,
    default: Date.now,
  },
  emailDelivery: {
    type: emailDeliverySchema,
    required: true,
  },
});

const feedbackSchema = new Schema<IFeedback>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    senderRole: {
      type: String,
      enum: ['public', 'owner', 'guest'],
      default: 'guest',
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: FEEDBACK_CATEGORIES,
      default: 'Feedback',
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ['unread', 'read', 'replied', 'resolved'],
      default: 'unread',
      index: true,
    },
    ownerNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    dedupeKey: {
      type: String,
      index: true,
    },
    notificationEmail: {
      type: emailDeliverySchema,
    },
    replies: {
      type: [feedbackReplySchema],
      default: [],
    },
    readAt: { type: Date },
    repliedAt: { type: Date },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

feedbackSchema.index({ createdAt: -1 });
feedbackSchema.index({ dedupeKey: 1, createdAt: -1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', feedbackSchema);
