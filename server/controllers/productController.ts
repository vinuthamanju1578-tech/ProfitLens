import type { Response } from 'express';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { isValidObjectId, safeNonNegativeNumber, safeString } from '../utils/validation.ts';

function enrichProduct(
  p: {
    _id: unknown;
    name: string;
    sku?: string;
    category: string;
    purchasePrice: number;
    sellingPrice: number;
    stockQuantity: number;
    reorderLevel: number;
    unitsSold: number;
    lastSoldAt?: Date | null;
    createdAt?: Date;
  },
  slowMovingDays = 30
) {
  const unitProfit = Math.round((p.sellingPrice - p.purchasePrice) * 100) / 100;
  const marginPercent =
    p.sellingPrice > 0 ? Math.round((unitProfit / p.sellingPrice) * 10000) / 100 : null;
  const profitStatus: 'positive' | 'low' | 'negative' =
    unitProfit < 0 ? 'negative' : marginPercent !== null && marginPercent < 10 ? 'low' : 'positive';
  const stockValue = Math.round(p.stockQuantity * p.purchasePrice * 100) / 100;
  const isLowStock = p.stockQuantity <= (p.reorderLevel || 10);

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - slowMovingDays);
  const isSlowMoving =
    p.stockQuantity > 0 &&
    (p.unitsSold === 0 || (p.lastSoldAt ? new Date(p.lastSoldAt) < cutoff : true));

  return {
    ...p,
    _id: String(p._id),
    unitProfit,
    marginPercent,
    profitStatus,
    stockValue,
    isLowStock,
    isSlowMoving,
  };
}

export async function listProducts(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const products = await Product.find({
      businessId: req.business._id,
      ownerId: req.user._id,
    })
      .sort({ name: 1 })
      .lean();

    const enriched = products.map((p) =>
      enrichProduct(p, req.business?.slowMovingDays || 30)
    );
    res.json({ products: enriched });
  } catch (error) {
    console.error('[listProducts]', error);
    res.status(500).json({ error: 'Failed to load products.' });
  }
}

export async function createProduct(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const name = safeString(req.body?.name, 140);
    const sku = safeString(req.body?.sku, 60);
    const category = safeString(req.body?.category, 80) || 'General';
    const purchasePrice = safeNonNegativeNumber(req.body?.purchasePrice, -1);
    const sellingPrice = safeNonNegativeNumber(req.body?.sellingPrice, -1);
    const stockQuantity = Math.floor(safeNonNegativeNumber(req.body?.stockQuantity, 0));
    const reorderLevel = Math.floor(safeNonNegativeNumber(req.body?.reorderLevel, 10));

    if (!name) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    if (purchasePrice < 0 || sellingPrice < 0) {
      res.status(400).json({ error: 'Purchase price and selling price must be valid non-negative numbers.' });
      return;
    }

    const product = await Product.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      name,
      sku: sku || undefined,
      category,
      purchasePrice,
      sellingPrice,
      stockQuantity,
      reorderLevel,
      unitsSold: 0,
    });

    if (stockQuantity > 0) {
      await InventoryTransaction.create({
        businessId: req.business._id,
        ownerId: req.user._id,
        productId: product._id,
        productName: product.name,
        type: 'restock',
        quantityChange: stockQuantity,
        previousStock: 0,
        newStock: stockQuantity,
        unitCost: purchasePrice,
        reason: 'Initial opening stock',
        transactionDate: new Date(),
      });
    }

    res.status(201).json({
      product: enrichProduct(product.toObject(), req.business.slowMovingDays),
    });
  } catch (error) {
    console.error('[createProduct]', error);
    res.status(500).json({ error: 'Failed to create product.' });
  }
}

export async function updateProduct(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const product = await Product.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const name = safeString(req.body?.name, 140);
    if (name) product.name = name;
    if (typeof req.body?.sku === 'string') product.sku = safeString(req.body.sku, 60) || undefined;
    const category = safeString(req.body?.category, 80);
    if (category) product.category = category;

    if (req.body?.purchasePrice !== undefined) {
      product.purchasePrice = safeNonNegativeNumber(req.body.purchasePrice, product.purchasePrice);
    }
    if (req.body?.sellingPrice !== undefined) {
      product.sellingPrice = safeNonNegativeNumber(req.body.sellingPrice, product.sellingPrice);
    }
    if (req.body?.reorderLevel !== undefined) {
      product.reorderLevel = Math.floor(safeNonNegativeNumber(req.body.reorderLevel, product.reorderLevel));
    }
    if (req.body?.stockQuantity !== undefined) {
      const nextStock = Math.floor(safeNonNegativeNumber(req.body.stockQuantity, product.stockQuantity));
      if (nextStock !== product.stockQuantity) {
        const prev = product.stockQuantity;
        product.stockQuantity = nextStock;
        await InventoryTransaction.create({
          businessId: req.business._id,
          ownerId: req.user._id,
          productId: product._id,
          productName: product.name,
          type: 'adjustment',
          quantityChange: nextStock - prev,
          previousStock: prev,
          newStock: nextStock,
          unitCost: product.purchasePrice,
          reason: 'Manual stock edit',
          transactionDate: new Date(),
        });
      }
    }

    await product.save();
    res.json({
      product: enrichProduct(product.toObject(), req.business.slowMovingDays),
    });
  } catch (error) {
    console.error('[updateProduct]', error);
    res.status(500).json({ error: 'Failed to update product.' });
  }
}

export async function deleteProduct(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const deleted = await Product.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!deleted) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    res.json({ message: 'Product deleted successfully.' });
  } catch (error) {
    console.error('[deleteProduct]', error);
    res.status(500).json({ error: 'Failed to delete product.' });
  }
}
