import mongoose, { Document, Schema, Types } from 'mongoose';

export const BUSINESS_CATEGORIES = [
  'Grocery Store',
  'Retail Shop',
  'Supermarket',
  'Clothing Store',
  'Electronics Shop',
  'Restaurant',
  'Small Business',
  'Other',
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export interface IBusiness extends Document {
  ownerId: Types.ObjectId;
  name: string;
  category: BusinessCategory;
  location?: string;
  currency: string;
  monthlyFixedBudget: number;
  lowStockThreshold: number;
  slowMovingDays: number;
  description?: string;
  isDemo: boolean;
  demoKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<IBusiness>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    category: {
      type: String,
      enum: BUSINESS_CATEGORIES,
      required: true,
      default: 'Retail Shop',
    },
    location: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    currency: {
      type: String,
      trim: true,
      default: 'USD',
      maxlength: 10,
    },
    monthlyFixedBudget: {
      type: Number,
      default: 0,
      min: 0,
    },
    lowStockThreshold: {
      type: Number,
      default: 10,
      min: 1,
    },
    slowMovingDays: {
      type: Number,
      default: 30,
      min: 1,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
    },
    demoKey: {
      type: String,
      trim: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Business = mongoose.model<IBusiness>('Business', businessSchema);
