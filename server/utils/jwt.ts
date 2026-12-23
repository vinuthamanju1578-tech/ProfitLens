import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import type { UserRole } from '../models/User.ts';

// Runtime-generated fallback ensures no hardcoded fallback secret ever exists
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : RUNTIME_FALLBACK_SECRET;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
}

export function signAuthToken(payload: JwtPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded !== 'object' || decoded === null || typeof decoded.sub !== 'string') {
    throw new Error('Invalid token payload');
  }
  return decoded as JwtPayload;
}
