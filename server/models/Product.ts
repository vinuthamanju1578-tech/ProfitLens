import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProduct extends Document {
  businessId: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  sku?: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  reorderLevel: number;
  unitsSold: number;
  lastSoldAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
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
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    sku: {
      type: String,
      trim: true,
      maxlength: 60,
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 80,
    },
    purchasePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    sellingPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    stockQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    reorderLevel: {
      type: Number,
      min: 0,
      default: 10,
    },
    unitsSold: {
      type: Number,
      min: 0,
      default: 0,
    },
    lastSoldAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

productSchema.index({ businessId: 1, name: 1 });

export const Product = mongoose.model<IProduct>('Product', productSchema);
