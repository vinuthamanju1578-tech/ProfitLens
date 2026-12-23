import type { Response } from 'express';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { isValidObjectId, safeNonNegativeNumber, safeString } from '../utils/validation.ts';

export async function listInventoryTransactions(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const transactions = await InventoryTransaction.find({
      businessId: req.business._id,
      ownerId: req.user._id,
    })
      .sort({ transactionDate: -1 })
      .limit(200)
      .lean();

    res.json({ transactions });
  } catch (error) {
    console.error('[listInventoryTransactions]', error);
    res.status(500).json({ error: 'Failed to load inventory transactions.' });
  }
}

export async function recordStockMovement(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const productId = req.body?.productId;
    const type = req.body?.type;
    const quantity = Math.floor(safeNonNegativeNumber(req.body?.quantity, 0));
    const reason = safeString(req.body?.reason, 250);

    if (!isValidObjectId(productId)) {
      res.status(400).json({ error: 'Valid product selection is required.' });
      return;
    }
    if (!['restock', 'wastage', 'adjustment'].includes(type)) {
      res.status(400).json({ error: 'Invalid stock movement type.' });
      return;
    }
    if (quantity <= 0) {
      res.status(400).json({ error: 'Quantity must be greater than zero.' });
      return;
    }

    const product = await Product.findOne({
      _id: productId,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const previousStock = product.stockQuantity;
    let quantityChange = quantity;
    let newStock = previousStock + quantity;

    if (type === 'wastage') {
      if (quantity > previousStock) {
        res.status(400).json({
          error: `Wastage quantity (${quantity}) cannot exceed available stock (${previousStock}).`,
        });
        return;
      }
      quantityChange = -quantity;
      newStock = previousStock - quantity;
    } else if (type === 'adjustment') {
      // Adjustment sets exact new stock level if direction === 'set', or subtracts if direction === 'reduce'
      const direction = req.body?.direction;
      if (direction === 'reduce') {
        if (quantity > previousStock) {
          res.status(400).json({
            error: `Reduction quantity (${quantity}) cannot exceed available stock (${previousStock}).`,
          });
          return;
        }
        quantityChange = -quantity;
        newStock = previousStock - quantity;
      } else if (direction === 'set') {
        newStock = quantity;
        quantityChange = newStock - previousStock;
      }
    }

    product.stockQuantity = newStock;
    await product.save();

    const txn = await InventoryTransaction.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      productId: product._id,
      productName: product.name,
      type,
      quantityChange,
      previousStock,
      newStock,
      unitCost: product.purchasePrice,
      reason:
        reason ||
        (type === 'restock'
          ? 'Manual inventory restock'
          : type === 'wastage'
            ? 'Damaged / expired stock wastage'
            : 'Inventory stock adjustment'),
      transactionDate: new Date(),
    });

    res.status(201).json({ transaction: txn, product });
  } catch (error) {
    console.error('[recordStockMovement]', error);
    res.status(500).json({ error: 'Failed to update inventory stock.' });
  }
}
