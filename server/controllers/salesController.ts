import type { Response } from 'express';
import { Sale } from '../models/Sale.ts';
import { Product } from '../models/Product.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import {
  isValidObjectId,
  parseDateRange,
  safeNonNegativeNumber,
  safeString,
} from '../utils/validation.ts';

export async function listSales(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    const startStr = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endStr = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const { startDate, endDate } = parseDateRange(period, startStr, endStr);
    const filter: Record<string, unknown> = {
      businessId: req.business._id,
      ownerId: req.user._id,
    };

    if (startDate && endDate) {
      filter.saleDate = { $gte: startDate, $lte: endDate };
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.itemName = { $regex: escaped, $options: 'i' };
    }

    const sales = await Sale.find(filter).sort({ saleDate: -1 }).limit(300).lean();
    res.json({ sales });
  } catch (error) {
    console.error('[listSales]', error);
    res.status(500).json({ error: 'Failed to load sales.' });
  }
}

export async function createSale(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const productIdRaw = req.body?.productId;
    let product = null;
    if (isValidObjectId(productIdRaw)) {
      product = await Product.findOne({
        _id: productIdRaw,
        businessId: req.business._id,
        ownerId: req.user._id,
      });
      if (!product) {
        res.status(404).json({ error: 'Selected product not found in your inventory.' });
        return;
      }
    }

    const itemName = product ? product.name : safeString(req.body?.itemName, 140);
    const quantity = Math.max(1, Math.floor(safeNonNegativeNumber(req.body?.quantity, 0)));
    const unitPrice = safeNonNegativeNumber(
      req.body?.unitPrice,
      product ? product.sellingPrice : 0
    );
    const costPrice = safeNonNegativeNumber(
      req.body?.costPrice,
      product ? product.purchasePrice : 0
    );
    const discount = safeNonNegativeNumber(req.body?.discount, 0);
    const gross = Math.round(quantity * unitPrice * 100) / 100;
    const totalAmount = Math.max(0, Math.round((gross - discount) * 100) / 100);
    const allowedMethods = ['Cash', 'Card', 'UPI / Digital', 'Bank Transfer', 'Other'];
    const paymentMethod = allowedMethods.includes(req.body?.paymentMethod)
      ? req.body.paymentMethod
      : 'Cash';
    const notes = safeString(req.body?.notes, 300);

    let saleDate = new Date();
    if (typeof req.body?.saleDate === 'string' && req.body.saleDate.trim()) {
      const parsedDate = new Date(req.body.saleDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        saleDate = parsedDate;
      }
    }

    if (!itemName) {
      res.status(400).json({ error: 'Item or sale description is required.' });
      return;
    }
    if (quantity <= 0 || unitPrice <= 0) {
      res.status(400).json({ error: 'Quantity and unit price must be greater than zero.' });
      return;
    }
    if (discount > gross) {
      res.status(400).json({ error: 'Discount cannot exceed the gross sale amount.' });
      return;
    }

    if (product) {
      if (product.stockQuantity < quantity) {
        res.status(400).json({
          error: `Insufficient stock for ${product.name}. Available stock: ${product.stockQuantity}.`,
        });
        return;
      }
      const prevStock = product.stockQuantity;
      product.stockQuantity = prevStock - quantity;
      product.unitsSold = (product.unitsSold || 0) + quantity;
      product.lastSoldAt = saleDate;
      await product.save();

      await InventoryTransaction.create({
        businessId: req.business._id,
        ownerId: req.user._id,
        productId: product._id,
        productName: product.name,
        type: 'sale',
        quantityChange: -quantity,
        previousStock: prevStock,
        newStock: product.stockQuantity,
        unitCost: product.purchasePrice,
        reason: `Sale recorded (${quantity} units)`,
        transactionDate: saleDate,
      });
    }

    const sale = await Sale.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      productId: product ? product._id : undefined,
      itemName,
      quantity,
      unitPrice,
      costPrice,
      discount,
      totalAmount,
      paymentMethod,
      saleDate,
      notes: notes || undefined,
    });

    res.status(201).json({ sale });
  } catch (error) {
    console.error('[createSale]', error);
    res.status(500).json({ error: 'Failed to record sale.' });
  }
}

export async function updateSale(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }

    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid sale ID.' });
      return;
    }

    const sale = await Sale.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!sale) {
      res.status(404).json({ error: 'Sale record not found.' });
      return;
    }

    const itemName = safeString(req.body?.itemName, 140) || sale.itemName;
    const quantity = Math.max(1, Math.floor(safeNonNegativeNumber(req.body?.quantity, sale.quantity)));
    const unitPrice = safeNonNegativeNumber(req.body?.unitPrice, sale.unitPrice);
    const costPrice = safeNonNegativeNumber(req.body?.costPrice, sale.costPrice);
    const discount = safeNonNegativeNumber(req.body?.discount, sale.discount);
    const gross = Math.round(quantity * unitPrice * 100) / 100;

    if (discount > gross) {
      res.status(400).json({ error: 'Discount cannot exceed gross sale amount.' });
      return;
    }

    // Adjust linked product stock if quantity changed
    if (sale.productId && quantity !== sale.quantity) {
      const diff = quantity - sale.quantity;
      const product = await Product.findOne({
        _id: sale.productId,
        businessId: req.business._id,
        ownerId: req.user._id,
      });
      if (product) {
        if (product.stockQuantity - diff < 0) {
          res.status(400).json({
            error: `Cannot increase quantity: only ${product.stockQuantity} more units in stock.`,
          });
          return;
        }
        product.stockQuantity -= diff;
        product.unitsSold = Math.max(0, (product.unitsSold || 0) + diff);
        await product.save();
      }
    }

    sale.itemName = itemName;
    sale.quantity = quantity;
    sale.unitPrice = unitPrice;
    sale.costPrice = costPrice;
    sale.discount = discount;
    sale.totalAmount = Math.max(0, Math.round((gross - discount) * 100) / 100);

    const allowedMethods = ['Cash', 'Card', 'UPI / Digital', 'Bank Transfer', 'Other'];
    if (allowedMethods.includes(req.body?.paymentMethod)) {
      sale.paymentMethod = req.body.paymentMethod;
    }
    if (typeof req.body?.saleDate === 'string' && req.body.saleDate.trim()) {
      const d = new Date(req.body.saleDate);
      if (!Number.isNaN(d.getTime())) sale.saleDate = d;
    }
    if (typeof req.body?.notes === 'string') {
      sale.notes = safeString(req.body.notes, 300) || undefined;
    }

    await sale.save();
    res.json({ sale });
  } catch (error) {
    console.error('[updateSale]', error);
    res.status(500).json({ error: 'Failed to update sale record.' });
  }
}

export async function deleteSale(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: 'Business access required.' });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid sale ID.' });
      return;
    }

    const sale = await Sale.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id,
    });
    if (!sale) {
      res.status(404).json({ error: 'Sale record not found.' });
      return;
    }

    if (sale.productId) {
      const product = await Product.findOne({
        _id: sale.productId,
        businessId: req.business._id,
        ownerId: req.user._id,
      });
      if (product) {
        const prev = product.stockQuantity;
        product.stockQuantity += sale.quantity;
        product.unitsSold = Math.max(0, (product.unitsSold || 0) - sale.quantity);
        await product.save();
        await InventoryTransaction.create({
          businessId: req.business._id,
          ownerId: req.user._id,
          productId: product._id,
          productName: product.name,
          type: 'adjustment',
          quantityChange: sale.quantity,
          previousStock: prev,
          newStock: product.stockQuantity,
          unitCost: product.purchasePrice,
          reason: 'Sale deleted — stock restored',
          transactionDate: new Date(),
        });
      }
    }

    res.json({ message: 'Sale deleted successfully.' });
  } catch (error) {
    console.error('[deleteSale]', error);
    res.status(500).json({ error: 'Failed to delete sale record.' });
  }
}
