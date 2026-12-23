import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ISale extends Document {
  businessId: Types.ObjectId;
  ownerId: Types.ObjectId;
  productId?: Types.ObjectId;
  itemName: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discount: number;
  totalAmount: number;
  paymentMethod: 'Cash' | 'Card' | 'UPI / Digital' | 'Bank Transfer' | 'Other';
  saleDate: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const saleSchema = new Schema<ISale>(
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
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    costPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'Card', 'UPI / Digital', 'Bank Transfer', 'Other'],
      default: 'Cash',
    },
    saleDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  }
);

saleSchema.index({ businessId: 1, saleDate: -1 });

export const Sale = mongoose.model<ISale>('Sale', saleSchema);
