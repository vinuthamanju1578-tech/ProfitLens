import type { Response } from 'express';
import { Business, BUSINESS_CATEGORIES, type BusinessCategory } from '../models/Business.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { safeNonNegativeNumber, safeString } from '../utils/validation.ts';

export async function getBusinessProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    res.json({ business: business ? business.toJSON() : null });
  } catch (error) {
    console.error('[getBusinessProfile]', error);
    res.status(500).json({ error: 'Failed to load business profile.' });
  }
}

export async function upsertBusinessProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const name = safeString(req.body?.name, 140);
    const rawCategory = safeString(req.body?.category, 60);
    const category: BusinessCategory = (BUSINESS_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as BusinessCategory)
      : 'Retail Shop';
    const location = safeString(req.body?.location, 160);
    const currency = safeString(req.body?.currency, 10) || 'USD';
    const monthlyFixedBudget = safeNonNegativeNumber(req.body?.monthlyFixedBudget, 0);
    const lowStockThreshold = Math.max(1, safeNonNegativeNumber(req.body?.lowStockThreshold, 10));
    const slowMovingDays = Math.max(1, safeNonNegativeNumber(req.body?.slowMovingDays, 30));
    const description = safeString(req.body?.description, 500);

    if (name.length < 2) {
      res.status(400).json({ error: 'Business name must be at least 2 characters.' });
      return;
    }

    let business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    if (business) {
      business.name = name;
      business.category = category as typeof business.category;
      business.location = location || undefined;
      business.currency = currency;
      business.monthlyFixedBudget = monthlyFixedBudget;
      business.lowStockThreshold = lowStockThreshold;
      business.slowMovingDays = slowMovingDays;
      business.description = description || undefined;
      await business.save();
    } else {
      business = await Business.create({
        ownerId: req.user._id,
        name,
        category,
        location: location || undefined,
        currency,
        monthlyFixedBudget,
        lowStockThreshold,
        slowMovingDays,
        description: description || undefined,
        isDemo: false,
      });
    }

    res.json({ business: business.toJSON() });
  } catch (error) {
    console.error('[upsertBusinessProfile]', error);
    res.status(500).json({ error: 'Failed to save business profile.' });
  }
}
