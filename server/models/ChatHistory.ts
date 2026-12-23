import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IChatHistory extends Document {
  userId: Types.ObjectId;
  businessId?: Types.ObjectId;
  role: 'user' | 'assistant';
  message: string;
  usedGemini: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const chatHistorySchema = new Schema<IChatHistory>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    usedGemini: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

chatHistorySchema.index({ userId: 1, createdAt: 1 });

export const ChatHistory = mongoose.model<IChatHistory>('ChatHistory', chatHistorySchema);
