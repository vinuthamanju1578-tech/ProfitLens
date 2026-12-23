import type { Response } from 'express';
import { Expense, EXPENSE_CATEGORIES, type ExpenseCategory } from '../models/Expense.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import {
  isValidObjectId,
  parseDateRange,
  safeNonNegativeNumber,
  safeString,
} from '../utils/validation.ts';

export async function listExpenses(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    const startStr = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endStr = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const { startDate, endDate } = parseDateRange(period, startStr, endStr);
    const filter: Record<string, unknown> = {
      businessId: req.business._id,
      ownerId: req.user._id,
    };

    if (startDate && endDate) {
      filter.expenseDate = { $gte: startDate, $lte: endDate };
    }
    if (category && (EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
      filter.category = category;
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = { $regex: escaped, $options: 'i' };
    }

    const expenses = await Expense.find(filter).sort({ expenseDate: -1 }).limit(300).lean();
    res.json({ expenses });
  } catch (error) {
    console.error('[listExpenses]', error);
    res.status(500).json({ error: 'Failed to load expenses.' });
  }
}

export async function createExpense(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const title = safeString(req.body?.title, 140);
    const rawCat = safeString(req.body?.category, 60);
    const category: ExpenseCategory = (EXPENSE_CATEGORIES as readonly string[]).includes(rawCat)
      ? (rawCat as ExpenseCategory)
      : 'Other';
    const amount = safeNonNegativeNumber(req.body?.amount, -1);
    const isRecurring = Boolean(req.body?.isRecurring);
    const notes = safeString(req.body?.notes, 300);

    let expenseDate = new Date();
    if (typeof req.body?.expenseDate === 'string' && req.body.expenseDate.trim()) {
      const d = new Date(req.body.expenseDate);
      if (!Number.isNaN(d.getTime())) expenseDate = d;
    }

    if (!title) {
      res.status(400).json({ error: 'Expense title is required.' });
      return;
    }
    if (amount <= 0) {
      res.status(400).json({ error: 'Expense amount must be greater than zero.' });
      return;
    }

    const expense = await Expense.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      title,
      category,
      amount,
      expenseDate,
      isRecurring,
      notes: notes || undefined,
    });

    res.status(201).json({ expense });
  } catch (error) {
    console.error('[createExpense]', error);
    res.status(500).json({ error: 'Failed to create expense.' });
  }
}

export async function updateExpense(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }

    const expense = await Expense.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!expense) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }

    const title = safeString(req.body?.title, 140);
    if (title) expense.title = title;

    const rawCat = safeString(req.body?.category, 60);
    if ((EXPENSE_CATEGORIES as readonly string[]).includes(rawCat)) {
      expense.category = rawCat as typeof expense.category;
    }

    if (req.body?.amount !== undefined) {
      const amt = safeNonNegativeNumber(req.body.amount, -1);
      if (amt <= 0) {
        res.status(400).json({ error: 'Expense amount must be greater than zero.' });
        return;
      }
      expense.amount = amt;
    }

    if (typeof req.body?.isRecurring === 'boolean') {
      expense.isRecurring = req.body.isRecurring;
    }
    if (typeof req.body?.expenseDate === 'string' && req.body.expenseDate.trim()) {
      const d = new Date(req.body.expenseDate);
      if (!Number.isNaN(d.getTime())) expense.expenseDate = d;
    }
    if (typeof req.body?.notes === 'string') {
      expense.notes = safeString(req.body.notes, 300) || undefined;
    }

    await expense.save();
    res.json({ expense });
  } catch (error) {
    console.error('[updateExpense]', error);
    res.status(500).json({ error: 'Failed to update expense.' });
  }
}

export async function deleteExpense(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }

    const deleted = await Expense.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!deleted) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }

    res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    console.error('[deleteExpense]', error);
    res.status(500).json({ error: 'Failed to delete expense.' });
  }
}
