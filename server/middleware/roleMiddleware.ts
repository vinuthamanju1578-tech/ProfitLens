import type { NextFunction, Response } from 'express';
import type { UserRole } from '../models/User.ts';
import { Business } from '../models/Business.ts';
import type { AuthenticatedRequest } from './authMiddleware.ts';

export function requireRole(allowedRole: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role !== allowedRole) {
      res.status(403).json({
        error:
          allowedRole === 'owner'
            ? 'Access restricted to registered Business Owners.'
            : 'Access restricted to Public User accounts.',
      });
      return;
    }
    next();
  };
}

export async function loadOwnerBusiness(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || req.user.role !== 'owner') {
      res.status(403).json({ error: 'Business Owner role required.' });
      return;
    }

    const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    if (!business) {
      res.status(404).json({
        error: 'Business profile not found. Please create your business profile first.',
        needsBusinessSetup: true,
      });
      return;
    }

    req.business = business;
    next();
  } catch (error) {
    next(error);
  }
}
