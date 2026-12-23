import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { User, type IUser, type UserRole } from '../models/User.ts';
import { Business, BUSINESS_CATEGORIES, type BusinessCategory } from '../models/Business.ts';
import { signAuthToken } from '../utils/jwt.ts';
import { AUTH_COOKIE_NAME, type AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { sendPasswordResetEmail } from '../services/emailService.ts';
import {
  safeNonNegativeNumber,
  safeString,
  validateEmail,
  validatePasswordStrength,
} from '../utils/validation.ts';

function setAuthCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https'));
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    partitioned: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\/[^/\s]+/i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }

  const rawHost = (req.get('x-forwarded-host') || req.get('host') || 'localhost:3000').split(',')[0].trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : 'localhost:3000';
  const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim().toLowerCase();
  const safeProto = rawProto === 'https' ? 'https' : 'http';
  return `${safeProto}://${safeHost}`;
}

async function findUserByIdentifier(
  rawIdentifier: string,
  preferredRole?: UserRole
): Promise<{ user: IUser | null; ambiguous?: boolean }> {
  const cleaned = safeString(rawIdentifier, 160);
  if (!cleaned) {
    return { user: null };
  }

  const lower = cleaned.toLowerCase();

  if (lower.includes('@')) {
    const user = await User.findOne({ email: lower });
    return { user };
  }

  // Try exact username match first
  const byUsername = await User.findOne({ username: lower });
  if (byUsername) {
    return { user: byUsername };
  }

  // Fallback to exact case-insensitive Full Name match
  const namePattern = new RegExp(`^${escapeRegExp(cleaned)}$`, 'i');
  const matches = await User.find({ name: namePattern }).limit(5);

  if (matches.length === 1) {
    return { user: matches[0] };
  }

  if (matches.length > 1) {
    if (preferredRole) {
      const roleFiltered = matches.filter((m) => m.role === preferredRole);
      if (roleFiltered.length === 1) {
        return { user: roleFiltered[0] };
      }
    }
    return { user: null, ambiguous: true };
  }

  return { user: null };
}

export async function registerPublic(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const name = safeString(req.body?.name, 100);
    const username = safeString(req.body?.username, 60).toLowerCase();
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = safeString(req.body?.phone, 30);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (username && username.length < 2) {
      res.status(400).json({ error: 'Username must be at least 2 characters if provided.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }

    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    if (username) {
      const existingUsername = await User.findOne({ username });
      if (existingUsername) {
        res.status(409).json({ error: 'This username is already taken.' });
        return;
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      username: username || undefined,
      email,
      passwordHash,
      role: 'public',
      phone: phone || undefined,
    });

    const token = signAuthToken({ sub: String(user._id), role: 'public', email: user.email });
    setAuthCookie(res, token);

    res.status(201).json({
      token,
      user: user.toJSON(),
      business: null,
    });
  } catch (error) {
    console.error('[registerPublic]', error);
    res.status(500).json({ error: 'Unable to register public user account.' });
  }
}

export async function registerOwner(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const name = safeString(req.body?.name, 100);
    const username = safeString(req.body?.username, 60).toLowerCase();
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = safeString(req.body?.phone, 30);

    const businessName = safeString(req.body?.businessName, 140);
    const rawCategory = safeString(req.body?.businessCategory, 60);
    const businessCategory: BusinessCategory = (BUSINESS_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as BusinessCategory)
      : 'Retail Shop';
    const location = safeString(req.body?.location, 160);
    const currency = safeString(req.body?.currency, 10) || 'USD';
    const monthlyFixedBudget = safeNonNegativeNumber(req.body?.monthlyFixedBudget, 0);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter the owner full name.' });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (username && username.length < 2) {
      res.status(400).json({ error: 'Username must be at least 2 characters if provided.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }
    if (businessName.length < 2) {
      res.status(400).json({ error: 'Please enter your business name (at least 2 characters).' });
      return;
    }

    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    if (username) {
      const existingUsername = await User.findOne({ username });
      if (existingUsername) {
        res.status(409).json({ error: 'This username is already taken.' });
        return;
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      username: username || undefined,
      email,
      passwordHash,
      role: 'owner',
      phone: phone || undefined,
    });

    try {
      const business = await Business.create({
        ownerId: user._id,
        name: businessName,
        category: businessCategory,
        location: location || undefined,
        currency,
        monthlyFixedBudget,
        isDemo: false,
      });

      const token = signAuthToken({ sub: String(user._id), role: 'owner', email: user.email });
      setAuthCookie(res, token);

      res.status(201).json({
        token,
        user: user.toJSON(),
        business: business.toJSON(),
      });
    } catch (bizError) {
      await User.deleteOne({ _id: user._id });
      throw bizError;
    }
  } catch (error) {
    console.error('[registerOwner]', error);
    res.status(500).json({ error: 'Unable to register business owner account.' });
  }
}

export async function loginPublic(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }
    if (identifier.includes('@') && !validateEmail(identifier)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const { user, ambiguous } = await findUserByIdentifier(identifier, 'public');
    if (ambiguous) {
      res.status(400).json({ error: 'Multiple accounts share that name. Please sign in with your email address.' });
      return;
    }
    if (!user) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    if (user.role !== 'public') {
      res.status(403).json({
        error: 'This account is registered as a Business Owner. Please sign in via the Business Owner Login tab.',
      });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const token = signAuthToken({ sub: String(user._id), role: 'public', email: user.email });
    setAuthCookie(res, token);

    res.json({
      token,
      user: user.toJSON(),
      business: null,
    });
  } catch (error) {
    console.error('[loginPublic]', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
}

export async function loginOwner(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }
    if (identifier.includes('@') && !validateEmail(identifier)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const { user, ambiguous } = await findUserByIdentifier(identifier, 'owner');
    if (ambiguous) {
      res.status(400).json({ error: 'Multiple accounts share that name. Please sign in with your email address.' });
      return;
    }
    if (!user) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    if (user.role !== 'owner') {
      res.status(403).json({
        error: 'This account is a Public User account. Please sign in via Public User Login or register as a Business Owner.',
      });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const business = await Business.findOne({ ownerId: user._id, isDemo: false });
    const token = signAuthToken({ sub: String(user._id), role: 'owner', email: user.email });
    setAuthCookie(res, token);

    res.json({
      token,
      user: user.toJSON(),
      business: business ? business.toJSON() : null,
    });
  } catch (error) {
    console.error('[loginOwner]', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
}

export async function forgotPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const preferredRole: UserRole | undefined =
      req.body?.role === 'owner' ? 'owner' : req.body?.role === 'public' ? 'public' : undefined;

    if (!identifier) {
      res.status(400).json({ error: 'Please enter your registered email address or username.' });
      return;
    }

    if (identifier.includes('@') && !validateEmail(identifier)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const { user, ambiguous } = await findUserByIdentifier(identifier, preferredRole);
    if (ambiguous) {
      res.status(400).json({
        error: 'Multiple accounts share that name. Please enter your registered email address instead.',
      });
      return;
    }

    if (!user || user.email === 'demo-showcase@profitlens.local') {
      res.status(404).json({
        error:
          'No registered Business Owner or Public User account was found for that email or username. Please double-check your entry or register a new account first.',
      });
      return;
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    user.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetCodeHash = crypto.createHash('sha256').update(resetCode).digest('hex');
    user.resetTokenExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const portalLabel = user.role === 'owner' ? 'Business Owner' : 'Public User';
    const resetPath = `/reset-password?token=${rawToken}&email=${encodeURIComponent(user.email)}&role=${user.role}`;
    const resetLink = `${resolveAppOrigin(req)}${resetPath}`;

    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      portalLabel,
      resetLink,
      resetCode,
    });

    if (emailResult.delivered) {
      res.json({
        message: `Password reset link and verification code sent to ${user.email}. Check your inbox (and spam folder) or enter the code below.`,
        emailSent: true,
        accountRole: user.role,
        accountEmail: user.email,
      });
      return;
    }

    res.json({
      message:
        'Direct email delivery is unavailable in this environment, so your instant Reset Password Link and Verification Code are provided right below (valid for 15 minutes).',
      emailSent: false,
      smtpReason: emailResult.reason,
      accountRole: user.role,
      accountEmail: user.email,
      resetPath,
      resetLink,
      previewResetCode: resetCode,
      previewResetToken: rawToken,
    });
  } catch (error) {
    console.error('[forgotPassword]', error);
    res.status(500).json({ error: 'Could not initiate password reset.' });
  }
}

export async function verifyResetToken(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const token = safeString(req.query?.token, 128);
    const email = safeString(req.query?.email, 160).toLowerCase();

    if (!token || !/^[a-f0-9]{16,128}$/i.test(token)) {
      res.status(400).json({
        valid: false,
        error: 'This password reset link is invalid. Please request a new reset link.',
      });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const query: Record<string, unknown> = {
      resetTokenHash: tokenHash,
      resetTokenExpires: { $gt: new Date() },
    };
    if (email && validateEmail(email)) {
      query.email = email;
    }

    const user = await User.findOne(query);
    if (!user) {
      res.status(400).json({
        valid: false,
        error: 'This password reset link is invalid or has expired. Please request a new reset link.',
      });
      return;
    }

    res.json({
      valid: true,
      email: user.email,
      role: user.role,
      name: user.name,
    });
  } catch (error) {
    console.error('[verifyResetToken]', error);
    res.status(500).json({ valid: false, error: 'Unable to verify password reset link.' });
  }
}

export async function resetPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const token = safeString(req.body?.token, 128);
    const code = safeString(req.body?.code, 40).toUpperCase();
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const preferredRole: UserRole | undefined =
      req.body?.role === 'owner' ? 'owner' : req.body?.role === 'public' ? 'public' : undefined;

    if (!token && !code) {
      res.status(400).json({ error: 'A reset link token or verification code is required.' });
      return;
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }

    let targetUser: IUser | null = null;

    if (token && /^[a-f0-9]{16,128}$/i.test(token)) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      targetUser = await User.findOne({
        resetTokenHash: tokenHash,
        resetTokenExpires: { $gt: new Date() },
      });
    }

    if (!targetUser && code) {
      if (!identifier) {
        res.status(400).json({ error: 'Email or username and verification code are required.' });
        return;
      }
      const { user, ambiguous } = await findUserByIdentifier(identifier, preferredRole);
      if (ambiguous) {
        res.status(400).json({
          error: 'Multiple accounts share that name. Please enter your registered email address.',
        });
        return;
      }
      if (user && user.resetTokenExpires && user.resetTokenExpires > new Date()) {
        const codeHash = crypto.createHash('sha256').update(code).digest('hex');
        if (user.resetCodeHash === codeHash || user.resetTokenHash === codeHash) {
          targetUser = user;
        }
      }
    }

    if (!targetUser) {
      res.status(400).json({ error: 'Invalid or expired password reset link or verification code.' });
      return;
    }

    targetUser.passwordHash = await bcrypt.hash(newPassword, 12);
    targetUser.resetTokenHash = undefined;
    targetUser.resetCodeHash = undefined;
    targetUser.resetTokenExpires = undefined;
    await targetUser.save();

    res.json({
      message: `Password updated successfully for ${targetUser.email}. You may now sign in.`,
      accountRole: targetUser.role,
      accountEmail: targetUser.email,
    });
  } catch (error) {
    console.error('[resetPassword]', error);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
}

export async function getCurrentSession(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  let business = null;
  if (req.user.role === 'owner') {
    business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
  }

  res.json({
    user: req.user.toJSON(),
    business: business ? business.toJSON() : null,
  });
}

export async function logoutSession(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https'));
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    partitioned: isProd,
    path: '/',
  });
  res.json({ message: 'Logged out successfully.' });
}
