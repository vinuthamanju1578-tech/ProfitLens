import type { NextFunction, Request, Response } from 'express';
import { User, type IUser } from '../models/User.ts';
import type { IBusiness } from '../models/Business.ts';
import { verifyAuthToken } from '../utils/jwt.ts';

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  business?: IBusiness;
  authSource?: 'bearer' | 'cookie';
}

export const AUTH_COOKIE_NAME = 'profitlens_token';

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      result[key] = val;
    }
  }
  return result;
}

function extractToken(req: Request): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[AUTH_COOKIE_NAME]) {
    return { token: cookies[AUTH_COOKIE_NAME], source: 'cookie' };
  }
  return { token: null, source: null };
}

function verifyCsrfForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token, source } = extractToken(req);
    if (!token || !source) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    if (source === 'cookie' && !verifyCsrfForCookieMutation(req)) {
      res.status(403).json({ error: 'Request origin verification failed.' });
      return;
    }

    const payload = verifyAuthToken(token);
    const user = await User.findById(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Session is no longer valid. Please log in again.' });
      return;
    }

    req.user = user;
    req.authSource = source;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token, source } = extractToken(req);
    if (token && source) {
      if (source === 'cookie' && !verifyCsrfForCookieMutation(req)) {
        next();
        return;
      }
      const payload = verifyAuthToken(token);
      const user = await User.findById(payload.sub);
      if (user) {
        req.user = user;
        req.authSource = source;
      }
    }
  } catch {
    // Guest access proceeds without error
  }
  next();
}
