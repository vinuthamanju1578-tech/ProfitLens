import mongoose, { Document, Schema } from 'mongoose';

export type UserRole = 'public' | 'owner';

export interface IUser extends Document {
  name: string;
  username?: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  phone?: string;
  resetTokenHash?: string;
  resetCodeHash?: string;
  resetTokenExpires?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 60,
      sparse: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['public', 'owner'],
      required: true,
      default: 'public',
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
    },
    resetTokenHash: {
      type: String,
    },
    resetCodeHash: {
      type: String,
    },
    resetTokenExpires: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.resetTokenHash;
        delete ret.resetCodeHash;
        delete ret.resetTokenExpires;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const User = mongoose.model<IUser>('User', userSchema);
