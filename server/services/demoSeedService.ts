import bcrypt from 'bcryptjs';
import { User } from '../models/User.ts';
import { Business } from '../models/Business.ts';
import { Product } from '../models/Product.ts';
import { Sale } from '../models/Sale.ts';
import { Expense } from '../models/Expense.ts';
import { InventoryTransaction } from '../models/InventoryTransaction.ts';
import { LossAnalysis } from '../models/LossAnalysis.ts';

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

export async function ensureDemoDataSeeded(): Promise<void> {
  const existingDemos = await Business.countDocuments({ isDemo: true });
  if (existingDemos >= 3) {
    return;
  }

  // Create a dedicated system demo owner record (cannot log in with public password; used only to own clearly-labelled demo sample datasets)
  let demoOwner = await User.findOne({ email: 'demo-showcase@profitlens.local' });
  if (!demoOwner) {
    const hash = await bcrypt.hash('DemoShowcase#2026!', 12);
    demoOwner = await User.create({
      name: 'Demo Showcase Account',
      email: 'demo-showcase@profitlens.local',
      passwordHash: hash,
      role: 'owner',
    });
  }

  // Clear partial demo data if needed
  const oldDemos = await Business.find({ isDemo: true }).select('_id');
  const oldIds = oldDemos.map((b) => b._id);
  if (oldIds.length > 0) {
    await Promise.all([
      Product.deleteMany({ businessId: { $in: oldIds } }),
      Sale.deleteMany({ businessId: { $in: oldIds } }),
      Expense.deleteMany({ businessId: { $in: oldIds } }),
      InventoryTransaction.deleteMany({ businessId: { $in: oldIds } }),
      LossAnalysis.deleteMany({ businessId: { $in: oldIds } }),
      Business.deleteMany({ _id: { $in: oldIds } }),
    ]);
  }

  // 1. Demo Grocery Shop (experiencing loss due to high purchasing + perishables wastage)
  const groceryBiz = await Business.create({
    ownerId: demoOwner._id,
    name: 'GreenBasket Neighborhood Grocery (Demo)',
    category: 'Grocery Store',
    location: 'Market Street District',
    currency: 'USD',
    monthlyFixedBudget: 2500,
    lowStockThreshold: 12,
    slowMovingDays: 25,
    description: 'Sample neighborhood grocery shop demonstrating perishable wastage and high supplier costs.',
    isDemo: true,
    demoKey: 'grocery-shop',
  });

  const gProducts = await Product.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: 'Organic Milk 1L',
      sku: 'GR-101',
      category: 'Dairy',
      purchasePrice: 2.8,
      sellingPrice: 3.1,
      stockQuantity: 42,
      reorderLevel: 15,
      unitsSold: 180,
      lastSoldAt: daysAgo(1),
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: 'Fresh Tomatoes (1kg)',
      sku: 'GR-102',
      category: 'Produce',
      purchasePrice: 1.9,
      sellingPrice: 1.75, // Negative margin example
      stockQuantity: 30,
      reorderLevel: 10,
      unitsSold: 140,
      lastSoldAt: daysAgo(1),
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: 'Imported Olive Oil 750ml',
      sku: 'GR-103',
      category: 'Pantry',
      purchasePrice: 11.5,
      sellingPrice: 14.0,
      stockQuantity: 54,
      reorderLevel: 8,
      unitsSold: 3,
      lastSoldAt: daysAgo(45), // Slow moving
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: 'Basmati Rice 5kg',
      sku: 'GR-104',
      category: 'Grains',
      purchasePrice: 6.5,
      sellingPrice: 9.2,
      stockQuantity: 8, // Low stock
      reorderLevel: 12,
      unitsSold: 95,
      lastSoldAt: daysAgo(2),
    },
  ]);

  await Sale.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[0]._id,
      itemName: 'Organic Milk 1L',
      quantity: 120,
      unitPrice: 3.1,
      costPrice: 2.8,
      discount: 12,
      totalAmount: 360,
      paymentMethod: 'Cash',
      saleDate: daysAgo(5),
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[1]._id,
      itemName: 'Fresh Tomatoes (1kg)',
      quantity: 140,
      unitPrice: 1.75,
      costPrice: 1.9,
      discount: 15,
      totalAmount: 230,
      paymentMethod: 'UPI / Digital',
      saleDate: daysAgo(8),
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[3]._id,
      itemName: 'Basmati Rice 5kg',
      quantity: 95,
      unitPrice: 9.2,
      costPrice: 6.5,
      discount: 20,
      totalAmount: 854,
      paymentMethod: 'Card',
      saleDate: daysAgo(12),
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      itemName: 'Daily Counter Basket Sales',
      quantity: 220,
      unitPrice: 9.5,
      costPrice: 6.9,
      discount: 90,
      totalAmount: 2000,
      paymentMethod: 'Cash',
      saleDate: daysAgo(35),
    },
  ]);

  await Expense.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: 'Wholesale Produce & Dairy Restock',
      category: 'Purchasing',
      amount: 2450,
      expenseDate: daysAgo(10),
      isRecurring: true,
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: 'Storefront Monthly Rent',
      category: 'Rent',
      amount: 950,
      expenseDate: daysAgo(15),
      isRecurring: true,
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: 'Refrigeration & Electricity Bill',
      category: 'Electricity',
      amount: 420,
      expenseDate: daysAgo(6),
      isRecurring: true,
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: 'Part-Time Staff Wages',
      category: 'Salaries',
      amount: 680,
      expenseDate: daysAgo(7),
      isRecurring: true,
    },
  ]);

  await InventoryTransaction.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[1]._id,
      productName: 'Fresh Tomatoes (1kg)',
      type: 'wastage',
      quantityChange: -65,
      previousStock: 95,
      newStock: 30,
      unitCost: 1.9,
      reason: 'Perishable spoilage from over-ordering',
      transactionDate: daysAgo(4),
    },
  ]);

  // 2. Demo Retail Shop (excessive discounting + high marketing/rent)
  const retailBiz = await Business.create({
    ownerId: demoOwner._id,
    name: 'MetroStyle Retail Shop (Demo)',
    category: 'Retail Shop',
    location: 'Central Avenue Mall',
    currency: 'USD',
    monthlyFixedBudget: 3800,
    lowStockThreshold: 10,
    slowMovingDays: 30,
    description: 'Sample apparel & lifestyle retail store experiencing margin erosion from heavy discounts.',
    isDemo: true,
    demoKey: 'retail-shop',
  });

  const rProducts = await Product.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: 'Cotton Crewneck Tee',
      sku: 'RT-201',
      category: 'Apparel',
      purchasePrice: 9.0,
      sellingPrice: 22.0,
      stockQuantity: 45,
      reorderLevel: 15,
      unitsSold: 130,
      lastSoldAt: daysAgo(2),
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: 'Canvas Tote Bag',
      sku: 'RT-202',
      category: 'Accessories',
      purchasePrice: 7.5,
      sellingPrice: 14.0,
      stockQuantity: 9, // Low stock
      reorderLevel: 10,
      unitsSold: 84,
      lastSoldAt: daysAgo(3),
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: 'Winter Wool Jacket',
      sku: 'RT-203',
      category: 'Outerwear',
      purchasePrice: 48.0,
      sellingPrice: 72.0,
      stockQuantity: 28,
      reorderLevel: 5,
      unitsSold: 2,
      lastSoldAt: daysAgo(52), // Slow moving
    },
  ]);

  await Sale.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      productId: rProducts[0]._id,
      itemName: 'Cotton Crewneck Tee',
      quantity: 130,
      unitPrice: 22.0,
      costPrice: 9.0,
      discount: 460,
      totalAmount: 2400,
      paymentMethod: 'Card',
      saleDate: daysAgo(6),
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      productId: rProducts[1]._id,
      itemName: 'Canvas Tote Bag',
      quantity: 84,
      unitPrice: 14.0,
      costPrice: 7.5,
      discount: 210,
      totalAmount: 966,
      paymentMethod: 'UPI / Digital',
      saleDate: daysAgo(14),
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      itemName: 'Seasonal Collection Sales',
      quantity: 90,
      unitPrice: 38.0,
      costPrice: 21.0,
      discount: 520,
      totalAmount: 2900,
      paymentMethod: 'Card',
      saleDate: daysAgo(40),
    },
  ]);

  await Expense.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: 'Apparel Supplier Invoice',
      category: 'Purchasing',
      amount: 3150,
      expenseDate: daysAgo(12),
      isRecurring: false,
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: 'Mall Unit Rent',
      category: 'Rent',
      amount: 1850,
      expenseDate: daysAgo(10),
      isRecurring: true,
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: 'Social Media & Print Flyers',
      category: 'Marketing',
      amount: 780,
      expenseDate: daysAgo(9),
      isRecurring: false,
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: 'Sales Associate Salaries',
      category: 'Salaries',
      amount: 1100,
      expenseDate: daysAgo(5),
      isRecurring: true,
    },
  ]);

  // 3. Demo Small Business (Healthy profit with minor slow-moving inventory warning)
  const smallBiz = await Business.create({
    ownerId: demoOwner._id,
    name: 'SparkCraft Stationery & Gifts (Demo)',
    category: 'Small Business',
    location: 'University Boulevard',
    currency: 'USD',
    monthlyFixedBudget: 1600,
    lowStockThreshold: 10,
    slowMovingDays: 30,
    description: 'Sample profitable small stationery business with healthy margins and one slow-moving item.',
    isDemo: true,
    demoKey: 'small-business',
  });

  const sProducts = await Product.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: 'Hardcover Dotted Notebook',
      sku: 'SB-301',
      category: 'Stationery',
      purchasePrice: 3.2,
      sellingPrice: 11.5,
      stockQuantity: 64,
      reorderLevel: 15,
      unitsSold: 210,
      lastSoldAt: daysAgo(1),
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: 'Fountain Pen Gift Set',
      sku: 'SB-302',
      category: 'Gifts',
      purchasePrice: 14.0,
      sellingPrice: 34.0,
      stockQuantity: 18,
      reorderLevel: 8,
      unitsSold: 62,
      lastSoldAt: daysAgo(4),
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: 'Desk Organizer Brass Tray',
      sku: 'SB-303',
      category: 'Deskware',
      purchasePrice: 16.0,
      sellingPrice: 28.0,
      stockQuantity: 22,
      reorderLevel: 5,
      unitsSold: 1,
      lastSoldAt: daysAgo(42),
    },
  ]);

  await Sale.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      productId: sProducts[0]._id,
      itemName: 'Hardcover Dotted Notebook',
      quantity: 210,
      unitPrice: 11.5,
      costPrice: 3.2,
      discount: 65,
      totalAmount: 2350,
      paymentMethod: 'Card',
      saleDate: daysAgo(3),
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      productId: sProducts[1]._id,
      itemName: 'Fountain Pen Gift Set',
      quantity: 62,
      unitPrice: 34.0,
      costPrice: 14.0,
      discount: 40,
      totalAmount: 2068,
      paymentMethod: 'UPI / Digital',
      saleDate: daysAgo(11),
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      itemName: 'Bulk Campus Orders',
      quantity: 110,
      unitPrice: 15.0,
      costPrice: 6.0,
      discount: 50,
      totalAmount: 1600,
      paymentMethod: 'Bank Transfer',
      saleDate: daysAgo(34),
    },
  ]);

  await Expense.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: 'Paper & Packaging Wholesale',
      category: 'Purchasing',
      amount: 1950,
      expenseDate: daysAgo(14),
      isRecurring: false,
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: 'Shop Rent',
      category: 'Rent',
      amount: 750,
      expenseDate: daysAgo(10),
      isRecurring: true,
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: 'Utilities & Internet',
      category: 'Electricity',
      amount: 165,
      expenseDate: daysAgo(8),
      isRecurring: true,
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: 'Local Delivery Courier',
      category: 'Transportation',
      amount: 190,
      expenseDate: daysAgo(5),
      isRecurring: false,
    },
  ]);

  console.log('[MongoDB] Demo sample businesses seeded (Grocery, Retail, Small Business).');
}
