// server.ts
import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import mongoose14 from "mongoose";

// server/config/database.ts
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
var memoryServer = null;
var isConnected = false;
var activeMode = "none";
var activeUri = "";
var activeWarning = null;
var activeError = null;
var connectInFlight = null;
function normalizeMongoUri(raw) {
  if (!raw) return "";
  let value = raw.trim().replace(/[\r\n]+/g, "");
  if (/^export\s+/i.test(value)) {
    value = value.replace(/^export\s+/i, "").trim();
  }
  if (/^MONGODB_URI\s*[=:]/i.test(value)) {
    value = value.replace(/^MONGODB_URI\s*[=:]/i, "").trim();
  }
  if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'") || value.startsWith("\u201C") && value.endsWith("\u201D") || value.startsWith("\u2018") && value.endsWith("\u2019")) {
    value = value.slice(1, -1).trim();
  }
  return value;
}
function isValidMongoScheme(uri) {
  if (!uri) return false;
  return /^mongodb(\+srv)?:\/\/.+/i.test(uri.trim());
}
function describeInvalidMongoUri(uri) {
  const schemeMatch = uri.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (schemeMatch) {
    return `Detected scheme "${schemeMatch[1]}://" instead.`;
  }
  if (/mongodb\.net/i.test(uri)) {
    return 'Looks like a MongoDB Atlas host missing the "mongodb+srv://" prefix.';
  }
  if (/^(MY_|YOUR_|<|mongodb_uri$|placeholder)/i.test(uri)) {
    return "Value looks like a placeholder rather than a real connection string.";
  }
  return `No "mongodb://" or "mongodb+srv://" prefix found (value length: ${uri.length}).`;
}
function getDatabaseStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    mode: activeMode,
    persistent: activeMode === "external",
    warning: activeWarning,
    error: activeError
  };
}
async function connectDatabase(_options = {}) {
  if (isConnected && mongoose.connection.readyState === 1 && (activeMode === "external" || activeMode === "embedded")) {
    return { mode: activeMode, uri: activeUri };
  }
  if (connectInFlight) {
    return connectInFlight;
  }
  connectInFlight = (async () => {
    const rawEnvUri = normalizeMongoUri(process.env.MONGODB_URI);
    const isProduction = process.env.NODE_ENV === "production";
    const envAllowEmbedded = process.env.ALLOW_EMBEDDED_DB?.trim().toLowerCase();
    const allowEmbeddedInProd = envAllowEmbedded === "true";
    activeError = null;
    activeWarning = null;
    if (rawEnvUri) {
      if (!isValidMongoScheme(rawEnvUri)) {
        const hint = describeInvalidMongoUri(rawEnvUri);
        const msg = `Invalid MONGODB_URI (must start with "mongodb://" or "mongodb+srv://"). ${hint} Update or remove MONGODB_URI in Settings > Secrets. Refusing fallback to temporary in-memory storage.`;
        activeMode = "none";
        activeError = msg;
        isConnected = false;
        throw new Error(msg);
      }
      try {
        await mongoose.connect(rawEnvUri, {
          serverSelectionTimeoutMS: 8e3
        });
        isConnected = true;
        activeMode = "external";
        activeUri = rawEnvUri;
        activeWarning = null;
        activeError = null;
        console.log("[MongoDB] Connected to configured MONGODB_URI (persistent storage).");
        return { mode: "external", uri: activeUri };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const isAuthError = /bad auth|authentication failed|auth failed/i.test(reason);
        const authHint = isAuthError ? " Check the database user and password in MongoDB Atlas (Database Access), remove any < > brackets around the password, and URL-encode special characters (@, :, /, ?, #, %) in MONGODB_URI under Settings > Secrets." : "";
        const msg = `Failed to connect to configured MONGODB_URI: ${reason}.${authHint} Refusing fallback to temporary in-memory storage.`;
        activeMode = "none";
        activeError = msg;
        isConnected = false;
        throw new Error(msg);
      }
    }
    if (isProduction && !allowEmbeddedInProd) {
      const msg = "Missing MONGODB_URI environment variable in production. Configure a valid, reachable MongoDB Atlas or self-hosted MongoDB URI (or explicitly set ALLOW_EMBEDDED_DB=true for ephemeral preview).";
      activeMode = "none";
      activeError = msg;
      isConnected = false;
      throw new Error(msg);
    }
    activeWarning = isProduction ? "ALLOW_EMBEDDED_DB=true is enabled in production with no MONGODB_URI. Running with temporary non-persistent embedded MongoDB \u2014 data will be lost on server restart." : "MONGODB_URI is not set in development. Running with temporary non-persistent embedded MongoDB \u2014 data will be lost on server restart.";
    console.warn("[MongoDB WARNING]", activeWarning);
    try {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: "profitlens_dss"
        }
      });
    } catch {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: "profitlens_dss",
          storageEngine: "wiredTiger"
        }
      });
    }
    const uri = memoryServer.getUri();
    if (!isValidMongoScheme(uri)) {
      const msg = `Embedded MongoDB returned an invalid URI: ${uri}`;
      activeMode = "none";
      activeError = msg;
      isConnected = false;
      throw new Error(msg);
    }
    await mongoose.connect(uri);
    isConnected = true;
    activeMode = "embedded";
    activeUri = uri;
    activeError = null;
    console.log(`[MongoDB] Connected to local embedded MongoDB instance at ${uri}`);
    return { mode: "embedded", uri: activeUri };
  })();
  try {
    return await connectInFlight;
  } finally {
    connectInFlight = null;
  }
}

// server/services/demoSeedService.ts
import bcrypt from "bcryptjs";

// server/models/User.ts
import mongoose2, { Schema } from "mongoose";
var userSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 60,
      sparse: true,
      unique: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    passwordHash: {
      type: String,
      required: true
    },
    role: {
      type: String,
      enum: ["public", "owner"],
      required: true,
      default: "public",
      index: true
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30
    },
    resetTokenHash: {
      type: String
    },
    resetCodeHash: {
      type: String
    },
    resetTokenExpires: {
      type: Date
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.resetTokenHash;
        delete ret.resetCodeHash;
        delete ret.resetTokenExpires;
        delete ret.__v;
        return ret;
      }
    }
  }
);
var User = mongoose2.model("User", userSchema);

// server/models/Business.ts
import mongoose3, { Schema as Schema2 } from "mongoose";
var BUSINESS_CATEGORIES = [
  "Grocery Store",
  "Retail Shop",
  "Supermarket",
  "Clothing Store",
  "Electronics Shop",
  "Restaurant",
  "Small Business",
  "Other"
];
var businessSchema = new Schema2(
  {
    ownerId: {
      type: Schema2.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140
    },
    category: {
      type: String,
      enum: BUSINESS_CATEGORIES,
      required: true,
      default: "Retail Shop"
    },
    location: {
      type: String,
      trim: true,
      maxlength: 160
    },
    currency: {
      type: String,
      trim: true,
      default: "USD",
      maxlength: 10
    },
    monthlyFixedBudget: {
      type: Number,
      default: 0,
      min: 0
    },
    lowStockThreshold: {
      type: Number,
      default: 10,
      min: 1
    },
    slowMovingDays: {
      type: Number,
      default: 30,
      min: 1
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true
    },
    demoKey: {
      type: String,
      trim: true,
      index: true
    }
  },
  {
    timestamps: true
  }
);
var Business = mongoose3.model("Business", businessSchema);

// server/models/Product.ts
import mongoose4, { Schema as Schema3 } from "mongoose";
var productSchema = new Schema3(
  {
    businessId: {
      type: Schema3.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema3.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    sku: {
      type: String,
      trim: true,
      maxlength: 60
    },
    category: {
      type: String,
      trim: true,
      default: "General",
      maxlength: 80
    },
    purchasePrice: {
      type: Number,
      required: true,
      min: 0
    },
    sellingPrice: {
      type: Number,
      required: true,
      min: 0
    },
    stockQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    reorderLevel: {
      type: Number,
      min: 0,
      default: 10
    },
    unitsSold: {
      type: Number,
      min: 0,
      default: 0
    },
    lastSoldAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);
productSchema.index({ businessId: 1, name: 1 });
var Product = mongoose4.model("Product", productSchema);

// server/models/Sale.ts
import mongoose5, { Schema as Schema4 } from "mongoose";
var saleSchema = new Schema4(
  {
    businessId: {
      type: Schema4.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema4.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    productId: {
      type: Schema4.Types.ObjectId,
      ref: "Product"
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    costPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    discount: {
      type: Number,
      default: 0,
      min: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    paymentMethod: {
      type: String,
      enum: ["Cash", "Card", "UPI / Digital", "Bank Transfer", "Other"],
      default: "Cash"
    },
    saleDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300
    }
  },
  {
    timestamps: true
  }
);
saleSchema.index({ businessId: 1, saleDate: -1 });
var Sale = mongoose5.model("Sale", saleSchema);

// server/models/Expense.ts
import mongoose6, { Schema as Schema5 } from "mongoose";
var EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Salaries",
  "Transportation",
  "Purchasing",
  "Maintenance",
  "Marketing",
  "Other"
];
var expenseSchema = new Schema5(
  {
    businessId: {
      type: Schema5.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema5.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
      index: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    expenseDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true
    },
    isRecurring: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300
    }
  },
  {
    timestamps: true
  }
);
expenseSchema.index({ businessId: 1, expenseDate: -1 });
var Expense = mongoose6.model("Expense", expenseSchema);

// server/models/InventoryTransaction.ts
import mongoose7, { Schema as Schema6 } from "mongoose";
var inventoryTransactionSchema = new Schema6(
  {
    businessId: {
      type: Schema6.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema6.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    productId: {
      type: Schema6.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true
    },
    productName: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: ["restock", "sale", "wastage", "adjustment"],
      required: true
    },
    quantityChange: {
      type: Number,
      required: true
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0
    },
    newStock: {
      type: Number,
      required: true,
      min: 0
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 250
    },
    transactionDate: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  {
    timestamps: true
  }
);
var InventoryTransaction = mongoose7.model(
  "InventoryTransaction",
  inventoryTransactionSchema
);

// server/models/LossAnalysis.ts
import mongoose8, { Schema as Schema7 } from "mongoose";
var findingSchema = new Schema7(
  {
    code: { type: String, required: true },
    problemName: { type: String, required: true },
    severity: { type: String, enum: ["Low", "Medium", "High"], required: true },
    area: { type: String, required: true },
    explanation: { type: String, required: true },
    financialImpact: { type: Number, default: null },
    recommendedAction: { type: String, required: true }
  },
  { _id: false }
);
var suggestionSchema = new Schema7(
  {
    title: { type: String, required: true },
    reason: { type: String, required: true },
    actionSteps: [{ type: String }]
  },
  { _id: false }
);
var lossAnalysisSchema = new Schema7(
  {
    userId: {
      type: Schema7.Types.ObjectId,
      ref: "User",
      index: true
    },
    businessId: {
      type: Schema7.Types.ObjectId,
      ref: "Business",
      index: true
    },
    sourceType: {
      type: String,
      enum: ["public_checker", "owner_audit", "demo"],
      required: true
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 140
    },
    businessCategory: {
      type: String,
      required: true,
      trim: true
    },
    periodLabel: {
      type: String,
      required: true,
      trim: true
    },
    inputs: {
      totalRevenue: { type: Number, required: true, min: 0 },
      purchasingCost: { type: Number, required: true, min: 0 },
      operatingExpenses: { type: Number, required: true, min: 0 },
      inventoryCost: { type: Number, required: true, min: 0 },
      discounts: { type: Number, required: true, min: 0 },
      otherExpenses: { type: Number, required: true, min: 0 }
    },
    metrics: {
      totalRevenue: { type: Number, required: true },
      totalExpenses: { type: Number, required: true },
      netProfit: { type: Number, required: true },
      profitMargin: { type: Number, default: null },
      expenseRatio: { type: Number, default: null },
      purchasingRatio: { type: Number, default: null },
      discountRatio: { type: Number, default: null },
      inventoryRatio: { type: Number, default: null }
    },
    status: {
      type: String,
      enum: ["profit", "breakeven", "loss"],
      required: true
    },
    summaryExplanation: {
      type: String,
      required: true
    },
    findings: [findingSchema],
    aiSuggestions: [suggestionSchema],
    isDemo: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);
lossAnalysisSchema.index({ userId: 1, createdAt: -1 });
lossAnalysisSchema.index({ businessId: 1, createdAt: -1 });
var LossAnalysis = mongoose8.model("LossAnalysis", lossAnalysisSchema);

// server/services/demoSeedService.ts
function daysAgo(days) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() - days);
  return d;
}
async function ensureDemoDataSeeded() {
  const existingDemos = await Business.countDocuments({ isDemo: true });
  if (existingDemos >= 3) {
    return;
  }
  let demoOwner = await User.findOne({ email: "demo-showcase@profitlens.local" });
  if (!demoOwner) {
    const hash = await bcrypt.hash("DemoShowcase#2026!", 12);
    demoOwner = await User.create({
      name: "Demo Showcase Account",
      email: "demo-showcase@profitlens.local",
      passwordHash: hash,
      role: "owner"
    });
  }
  const oldDemos = await Business.find({ isDemo: true }).select("_id");
  const oldIds = oldDemos.map((b) => b._id);
  if (oldIds.length > 0) {
    await Promise.all([
      Product.deleteMany({ businessId: { $in: oldIds } }),
      Sale.deleteMany({ businessId: { $in: oldIds } }),
      Expense.deleteMany({ businessId: { $in: oldIds } }),
      InventoryTransaction.deleteMany({ businessId: { $in: oldIds } }),
      LossAnalysis.deleteMany({ businessId: { $in: oldIds } }),
      Business.deleteMany({ _id: { $in: oldIds } })
    ]);
  }
  const groceryBiz = await Business.create({
    ownerId: demoOwner._id,
    name: "GreenBasket Neighborhood Grocery (Demo)",
    category: "Grocery Store",
    location: "Market Street District",
    currency: "USD",
    monthlyFixedBudget: 2500,
    lowStockThreshold: 12,
    slowMovingDays: 25,
    description: "Sample neighborhood grocery shop demonstrating perishable wastage and high supplier costs.",
    isDemo: true,
    demoKey: "grocery-shop"
  });
  const gProducts = await Product.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: "Organic Milk 1L",
      sku: "GR-101",
      category: "Dairy",
      purchasePrice: 2.8,
      sellingPrice: 3.1,
      stockQuantity: 42,
      reorderLevel: 15,
      unitsSold: 180,
      lastSoldAt: daysAgo(1)
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: "Fresh Tomatoes (1kg)",
      sku: "GR-102",
      category: "Produce",
      purchasePrice: 1.9,
      sellingPrice: 1.75,
      // Negative margin example
      stockQuantity: 30,
      reorderLevel: 10,
      unitsSold: 140,
      lastSoldAt: daysAgo(1)
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: "Imported Olive Oil 750ml",
      sku: "GR-103",
      category: "Pantry",
      purchasePrice: 11.5,
      sellingPrice: 14,
      stockQuantity: 54,
      reorderLevel: 8,
      unitsSold: 3,
      lastSoldAt: daysAgo(45)
      // Slow moving
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      name: "Basmati Rice 5kg",
      sku: "GR-104",
      category: "Grains",
      purchasePrice: 6.5,
      sellingPrice: 9.2,
      stockQuantity: 8,
      // Low stock
      reorderLevel: 12,
      unitsSold: 95,
      lastSoldAt: daysAgo(2)
    }
  ]);
  await Sale.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[0]._id,
      itemName: "Organic Milk 1L",
      quantity: 120,
      unitPrice: 3.1,
      costPrice: 2.8,
      discount: 12,
      totalAmount: 360,
      paymentMethod: "Cash",
      saleDate: daysAgo(5)
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[1]._id,
      itemName: "Fresh Tomatoes (1kg)",
      quantity: 140,
      unitPrice: 1.75,
      costPrice: 1.9,
      discount: 15,
      totalAmount: 230,
      paymentMethod: "UPI / Digital",
      saleDate: daysAgo(8)
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[3]._id,
      itemName: "Basmati Rice 5kg",
      quantity: 95,
      unitPrice: 9.2,
      costPrice: 6.5,
      discount: 20,
      totalAmount: 854,
      paymentMethod: "Card",
      saleDate: daysAgo(12)
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      itemName: "Daily Counter Basket Sales",
      quantity: 220,
      unitPrice: 9.5,
      costPrice: 6.9,
      discount: 90,
      totalAmount: 2e3,
      paymentMethod: "Cash",
      saleDate: daysAgo(35)
    }
  ]);
  await Expense.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: "Wholesale Produce & Dairy Restock",
      category: "Purchasing",
      amount: 2450,
      expenseDate: daysAgo(10),
      isRecurring: true
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: "Storefront Monthly Rent",
      category: "Rent",
      amount: 950,
      expenseDate: daysAgo(15),
      isRecurring: true
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: "Refrigeration & Electricity Bill",
      category: "Electricity",
      amount: 420,
      expenseDate: daysAgo(6),
      isRecurring: true
    },
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      title: "Part-Time Staff Wages",
      category: "Salaries",
      amount: 680,
      expenseDate: daysAgo(7),
      isRecurring: true
    }
  ]);
  await InventoryTransaction.insertMany([
    {
      businessId: groceryBiz._id,
      ownerId: demoOwner._id,
      productId: gProducts[1]._id,
      productName: "Fresh Tomatoes (1kg)",
      type: "wastage",
      quantityChange: -65,
      previousStock: 95,
      newStock: 30,
      unitCost: 1.9,
      reason: "Perishable spoilage from over-ordering",
      transactionDate: daysAgo(4)
    }
  ]);
  const retailBiz = await Business.create({
    ownerId: demoOwner._id,
    name: "MetroStyle Retail Shop (Demo)",
    category: "Retail Shop",
    location: "Central Avenue Mall",
    currency: "USD",
    monthlyFixedBudget: 3800,
    lowStockThreshold: 10,
    slowMovingDays: 30,
    description: "Sample apparel & lifestyle retail store experiencing margin erosion from heavy discounts.",
    isDemo: true,
    demoKey: "retail-shop"
  });
  const rProducts = await Product.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: "Cotton Crewneck Tee",
      sku: "RT-201",
      category: "Apparel",
      purchasePrice: 9,
      sellingPrice: 22,
      stockQuantity: 45,
      reorderLevel: 15,
      unitsSold: 130,
      lastSoldAt: daysAgo(2)
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: "Canvas Tote Bag",
      sku: "RT-202",
      category: "Accessories",
      purchasePrice: 7.5,
      sellingPrice: 14,
      stockQuantity: 9,
      // Low stock
      reorderLevel: 10,
      unitsSold: 84,
      lastSoldAt: daysAgo(3)
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      name: "Winter Wool Jacket",
      sku: "RT-203",
      category: "Outerwear",
      purchasePrice: 48,
      sellingPrice: 72,
      stockQuantity: 28,
      reorderLevel: 5,
      unitsSold: 2,
      lastSoldAt: daysAgo(52)
      // Slow moving
    }
  ]);
  await Sale.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      productId: rProducts[0]._id,
      itemName: "Cotton Crewneck Tee",
      quantity: 130,
      unitPrice: 22,
      costPrice: 9,
      discount: 460,
      totalAmount: 2400,
      paymentMethod: "Card",
      saleDate: daysAgo(6)
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      productId: rProducts[1]._id,
      itemName: "Canvas Tote Bag",
      quantity: 84,
      unitPrice: 14,
      costPrice: 7.5,
      discount: 210,
      totalAmount: 966,
      paymentMethod: "UPI / Digital",
      saleDate: daysAgo(14)
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      itemName: "Seasonal Collection Sales",
      quantity: 90,
      unitPrice: 38,
      costPrice: 21,
      discount: 520,
      totalAmount: 2900,
      paymentMethod: "Card",
      saleDate: daysAgo(40)
    }
  ]);
  await Expense.insertMany([
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: "Apparel Supplier Invoice",
      category: "Purchasing",
      amount: 3150,
      expenseDate: daysAgo(12),
      isRecurring: false
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: "Mall Unit Rent",
      category: "Rent",
      amount: 1850,
      expenseDate: daysAgo(10),
      isRecurring: true
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: "Social Media & Print Flyers",
      category: "Marketing",
      amount: 780,
      expenseDate: daysAgo(9),
      isRecurring: false
    },
    {
      businessId: retailBiz._id,
      ownerId: demoOwner._id,
      title: "Sales Associate Salaries",
      category: "Salaries",
      amount: 1100,
      expenseDate: daysAgo(5),
      isRecurring: true
    }
  ]);
  const smallBiz = await Business.create({
    ownerId: demoOwner._id,
    name: "SparkCraft Stationery & Gifts (Demo)",
    category: "Small Business",
    location: "University Boulevard",
    currency: "USD",
    monthlyFixedBudget: 1600,
    lowStockThreshold: 10,
    slowMovingDays: 30,
    description: "Sample profitable small stationery business with healthy margins and one slow-moving item.",
    isDemo: true,
    demoKey: "small-business"
  });
  const sProducts = await Product.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: "Hardcover Dotted Notebook",
      sku: "SB-301",
      category: "Stationery",
      purchasePrice: 3.2,
      sellingPrice: 11.5,
      stockQuantity: 64,
      reorderLevel: 15,
      unitsSold: 210,
      lastSoldAt: daysAgo(1)
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: "Fountain Pen Gift Set",
      sku: "SB-302",
      category: "Gifts",
      purchasePrice: 14,
      sellingPrice: 34,
      stockQuantity: 18,
      reorderLevel: 8,
      unitsSold: 62,
      lastSoldAt: daysAgo(4)
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      name: "Desk Organizer Brass Tray",
      sku: "SB-303",
      category: "Deskware",
      purchasePrice: 16,
      sellingPrice: 28,
      stockQuantity: 22,
      reorderLevel: 5,
      unitsSold: 1,
      lastSoldAt: daysAgo(42)
    }
  ]);
  await Sale.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      productId: sProducts[0]._id,
      itemName: "Hardcover Dotted Notebook",
      quantity: 210,
      unitPrice: 11.5,
      costPrice: 3.2,
      discount: 65,
      totalAmount: 2350,
      paymentMethod: "Card",
      saleDate: daysAgo(3)
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      productId: sProducts[1]._id,
      itemName: "Fountain Pen Gift Set",
      quantity: 62,
      unitPrice: 34,
      costPrice: 14,
      discount: 40,
      totalAmount: 2068,
      paymentMethod: "UPI / Digital",
      saleDate: daysAgo(11)
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      itemName: "Bulk Campus Orders",
      quantity: 110,
      unitPrice: 15,
      costPrice: 6,
      discount: 50,
      totalAmount: 1600,
      paymentMethod: "Bank Transfer",
      saleDate: daysAgo(34)
    }
  ]);
  await Expense.insertMany([
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: "Paper & Packaging Wholesale",
      category: "Purchasing",
      amount: 1950,
      expenseDate: daysAgo(14),
      isRecurring: false
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: "Shop Rent",
      category: "Rent",
      amount: 750,
      expenseDate: daysAgo(10),
      isRecurring: true
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: "Utilities & Internet",
      category: "Electricity",
      amount: 165,
      expenseDate: daysAgo(8),
      isRecurring: true
    },
    {
      businessId: smallBiz._id,
      ownerId: demoOwner._id,
      title: "Local Delivery Courier",
      category: "Transportation",
      amount: 190,
      expenseDate: daysAgo(5),
      isRecurring: false
    }
  ]);
  console.log("[MongoDB] Demo sample businesses seeded (Grocery, Retail, Small Business).");
}

// server/middleware/errorMiddleware.ts
function notFoundApiHandler(req, res) {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
}
function errorMiddleware(err, _req, res, _next) {
  const statusCode = typeof err?.status === "number" ? err.status : 500;
  const message = statusCode < 500 && err instanceof Error ? err.message : "An unexpected server error occurred. Please try again.";
  if (statusCode >= 500) {
    console.error("[ServerError]", err);
  }
  res.status(statusCode).json({ error: message });
}

// server/routes/authRoutes.ts
import { Router } from "express";
import rateLimit from "express-rate-limit";

// server/controllers/authController.ts
import bcrypt2 from "bcryptjs";
import crypto2 from "crypto";

// server/utils/jwt.ts
import jwt from "jsonwebtoken";
import crypto from "crypto";
var RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : RUNTIME_FALLBACK_SECRET;
}
function signAuthToken(payload) {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "7d" });
}
function verifyAuthToken(token) {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded !== "object" || decoded === null || typeof decoded.sub !== "string") {
    throw new Error("Invalid token payload");
  }
  return decoded;
}

// server/middleware/authMiddleware.ts
var AUTH_COOKIE_NAME = "profitlens_token";
function parseCookieHeader(cookieHeader) {
  if (!cookieHeader) return {};
  const result = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      result[key] = val;
    }
  }
  return result;
}
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: "bearer" };
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[AUTH_COOKIE_NAME]) {
    return { token: cookies[AUTH_COOKIE_NAME], source: "cookie" };
  }
  return { token: null, source: null };
}
function verifyCsrfForCookieMutation(req) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (req.headers["x-requested-with"] === "XMLHttpRequest") return true;
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (typeof origin === "string" && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}
async function requireAuth(req, res, next) {
  try {
    const { token, source } = extractToken(req);
    if (!token || !source) {
      res.status(401).json({ error: "Authentication required. Please log in." });
      return;
    }
    if (source === "cookie" && !verifyCsrfForCookieMutation(req)) {
      res.status(403).json({ error: "Request origin verification failed." });
      return;
    }
    const payload = verifyAuthToken(token);
    const user = await User.findById(payload.sub);
    if (!user) {
      res.status(401).json({ error: "Session is no longer valid. Please log in again." });
      return;
    }
    req.user = user;
    req.authSource = source;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication session." });
  }
}
async function optionalAuth(req, _res, next) {
  try {
    const { token, source } = extractToken(req);
    if (token && source) {
      if (source === "cookie" && !verifyCsrfForCookieMutation(req)) {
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
  }
  next();
}

// server/services/emailService.ts
import nodemailer from "nodemailer";
var SENDER_DISPLAY_NAME = "Business Loss Detector";
var SMTP_COOLDOWN_MS = 15 * 60 * 1e3;
var smtpCooldownUntil = 0;
var smtpCooldownLogged = false;
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function isSafeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
function extractEmailAddress(raw) {
  const trimmed = raw.trim();
  const bracketMatch = trimmed.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (bracketMatch) return bracketMatch[1].trim();
  return trimmed.replace(/["<>]/g, "").trim();
}
function formatSenderAddress(rawAddress) {
  const email = extractEmailAddress(rawAddress);
  return `${SENDER_DISPLAY_NAME} <${email}>`;
}
function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
}
function isResendConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}
async function sendViaResend(params) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      delivered: false,
      status: "not_configured",
      provider: "none",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: "RESEND_API_KEY is not configured."
    };
  }
  const rawFrom = process.env.RESEND_FROM?.trim() || "onboarding@resend.dev";
  const from = formatSenderAddress(rawFrom);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7e3);
    const payload = {
      from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
      html: params.html
    };
    if (params.replyTo) {
      payload.reply_to = params.replyTo;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (response.ok) {
      let messageId;
      try {
        const body = await response.json();
        messageId = body?.id;
      } catch {
      }
      return {
        delivered: true,
        status: "sent",
        provider: "resend",
        senderDisplayName: SENDER_DISPLAY_NAME,
        recipient: params.to,
        messageId
      };
    }
    let detail = `Resend API returned HTTP ${response.status}.`;
    try {
      const errBody = await response.json();
      if (errBody?.message) detail = errBody.message;
      else if (errBody?.error) detail = errBody.error;
    } catch {
    }
    return {
      delivered: false,
      status: "failed",
      provider: "resend",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: detail
    };
  } catch (err) {
    return {
      delivered: false,
      status: "failed",
      provider: "resend",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: err instanceof Error ? err.message : "Resend API request failed."
    };
  }
}
async function sendViaSmtp(params) {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      status: "not_configured",
      provider: "none",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: "SMTP credentials are not configured."
    };
  }
  if (Date.now() < smtpCooldownUntil) {
    return {
      delivered: false,
      status: "failed",
      provider: "smtp",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: "Outbound SMTP email server is temporarily unreachable from this network."
    };
  }
  const host = process.env.SMTP_HOST.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER.trim();
  const pass = process.env.SMTP_PASS.trim();
  const rawFrom = process.env.SMTP_FROM?.trim() || user;
  const from = formatSenderAddress(rawFrom);
  const transporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 4500,
    greetingTimeout: 4500,
    socketTimeout: 6e3
  });
  try {
    const info = await transporter.sendMail({
      from,
      to: params.to,
      replyTo: params.replyTo,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    smtpCooldownUntil = 0;
    smtpCooldownLogged = false;
    return {
      delivered: true,
      status: "sent",
      provider: "smtp",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      messageId: info?.messageId
    };
  } catch (err) {
    smtpCooldownUntil = Date.now() + SMTP_COOLDOWN_MS;
    if (!smtpCooldownLogged) {
      smtpCooldownLogged = true;
      console.warn("[EmailService] Outbound SMTP delivery failed:", err instanceof Error ? err.message : err);
    }
    return {
      delivered: false,
      status: "failed",
      provider: "smtp",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: err instanceof Error ? err.message : "Outbound SMTP email server timed out."
    };
  }
}
async function sendTransactionalEmail(params) {
  const resendConfigured = isResendConfigured();
  const smtpConfigured = isSmtpConfigured();
  if (!resendConfigured && !smtpConfigured) {
    return {
      delivered: false,
      status: "not_configured",
      provider: "none",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: "Email delivery is not configured (set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in environment variables)."
    };
  }
  let lastFailure = null;
  if (resendConfigured) {
    const resendRes = await sendViaResend(params);
    if (resendRes.delivered) return resendRes;
    lastFailure = resendRes;
  }
  if (smtpConfigured) {
    const smtpRes = await sendViaSmtp(params);
    if (smtpRes.delivered) return smtpRes;
    lastFailure = smtpRes;
  }
  return lastFailure || {
    delivered: false,
    status: "failed",
    provider: "none",
    senderDisplayName: SENDER_DISPLAY_NAME,
    recipient: params.to,
    reason: "Email delivery failed."
  };
}
async function sendOwnerFeedbackNotificationEmail(params) {
  const safeName = escapeHtml(params.senderName);
  const safeEmail = escapeHtml(params.senderEmail);
  const safeCategory = escapeHtml(params.category);
  const safeMessage = escapeHtml(params.message).replace(/\r?\n/g, "<br />");
  const formattedDate = params.submittedAt.toISOString();
  const subject = `[${SENDER_DISPLAY_NAME}] New ${params.category} from ${params.senderName}`;
  const text = [
    `You have received a new contact/feedback message via ProfitLens (${SENDER_DISPLAY_NAME}).`,
    "",
    `Sender Name: ${params.senderName}`,
    `Sender Email: ${params.senderEmail}`,
    `Category: ${params.category}`,
    `Submitted At (UTC): ${formattedDate}`,
    `Reference ID: ${params.feedbackId}`,
    "",
    "Message:",
    params.message,
    "",
    "You can open the Owner Dashboard -> Feedback Inbox to read and reply directly to the sender."
  ].join("\n");
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.55;">
      <div style="border-bottom: 2px solid #047857; padding-bottom: 12px; margin-bottom: 16px;">
        <h2 style="color: #065f46; margin: 0;">${SENDER_DISPLAY_NAME}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #475569;">New Contact / Feedback Submission</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #475569; width: 130px;"><strong>Sender:</strong></td><td>${safeName}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Email:</strong></td><td>${safeEmail}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Category:</strong></td><td>${safeCategory}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;"><strong>Submitted:</strong></td><td>${escapeHtml(formattedDate)}</td></tr>
      </table>
      <div style="padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
        ${safeMessage}
      </div>
      <p style="font-size: 12px; color: #64748b; margin-top: 18px;">
        Reference ID: ${escapeHtml(params.feedbackId)} \u2014 Open ProfitLens Owner Dashboard &rarr; Feedback Inbox to reply and track status.
      </p>
    </div>
  `;
  return sendTransactionalEmail({
    to: params.ownerEmail,
    replyTo: params.senderEmail,
    subject,
    text,
    html
  });
}
async function sendFeedbackReplyEmail(params) {
  const safeRecipient = escapeHtml(params.recipientName);
  const safeOwnerName = escapeHtml(params.ownerName);
  const safeBody = escapeHtml(params.replyBody).replace(/\r?\n/g, "<br />");
  const safeOriginal = escapeHtml(params.originalMessage).replace(/\r?\n/g, "<br />");
  const text = [
    `Hello ${params.recipientName},`,
    "",
    params.replyBody,
    "",
    `Regards,`,
    `${params.ownerName} (${SENDER_DISPLAY_NAME})`,
    "",
    "--- Original Message ---",
    `Category: ${params.category}`,
    params.originalMessage
  ].join("\n");
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.55;">
      <div style="border-bottom: 2px solid #047857; padding-bottom: 12px; margin-bottom: 16px;">
        <h2 style="color: #065f46; margin: 0;">${SENDER_DISPLAY_NAME}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #475569;">Response to your ${escapeHtml(params.category)}</p>
      </div>
      <p>Hello <strong>${safeRecipient}</strong>,</p>
      <div style="padding: 14px 16px; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; margin: 14px 0;">
        ${safeBody}
      </div>
      <p style="font-size: 14px; margin-top: 16px;">
        Regards,<br />
        <strong>${safeOwnerName}</strong> &mdash; ${SENDER_DISPLAY_NAME}
      </p>
      <div style="margin-top: 22px; padding: 12px 14px; background: #f8fafc; border-left: 3px solid #94a3b8; font-size: 12px; color: #475569;">
        <strong>Your original message:</strong><br />
        ${safeOriginal}
      </div>
    </div>
  `;
  return sendTransactionalEmail({
    to: params.toEmail,
    replyTo: params.ownerEmail,
    subject: params.subject,
    text,
    html
  });
}
function buildResetEmailContent(params) {
  const safeName = escapeHtml(params.name);
  const safePortal = escapeHtml(params.portalLabel);
  const safeCode = escapeHtml(params.resetCode);
  const safeLink = escapeHtml(params.resetLink);
  const subject = `ProfitLens Password Reset (${params.portalLabel})`;
  const text = [
    `Hello ${params.name},`,
    "",
    `We received a password reset request for your ProfitLens ${params.portalLabel} account.`,
    "",
    `Reset Password Link (valid for 15 minutes):`,
    params.resetLink,
    "",
    `Or enter this verification code on the Forgot Password screen: ${params.resetCode}`,
    "",
    "If you did not request this change, you can safely ignore this email."
  ].join("\n");
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; line-height: 1.5;">
      <h2 style="color: #1d4ed8; margin-bottom: 12px;">ProfitLens Password Reset</h2>
      <p>Hello <strong>${safeName}</strong>,</p>
      <p>We received a request to reset the password for your <strong>${safePortal}</strong> account.</p>
      <p style="margin: 24px 0;">
        <a href="${safeLink}" style="display: inline-block; padding: 12px 20px; background-color: #1d4ed8; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">
        If the button does not work, copy and paste this link into your browser:<br />
        <span style="word-break: break-all; color: #1d4ed8;">${safeLink}</span>
      </p>
      <p style="margin-top: 18px; padding: 12px; background: #f1f5f9; border-radius: 8px; font-size: 14px;">
        Backup Verification Code: <strong style="font-family: monospace; font-size: 16px;">${safeCode}</strong>
      </p>
      <p style="font-size: 12px; color: #64748b;">This reset link and code expire in 15 minutes.</p>
    </div>
  `;
  return { subject, text, html };
}
async function sendPasswordResetEmail(params) {
  if (!isSafeHttpUrl(params.resetLink)) {
    return {
      delivered: false,
      status: "failed",
      provider: "preview",
      senderDisplayName: SENDER_DISPLAY_NAME,
      recipient: params.to,
      reason: "Invalid reset URL."
    };
  }
  const { subject, text, html } = buildResetEmailContent(params);
  const result = await sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html
  });
  if (result.delivered) {
    return result;
  }
  return {
    ...result,
    provider: "preview"
  };
}

// server/utils/validation.ts
import mongoose9 from "mongoose";
function isValidObjectId(value) {
  return typeof value === "string" && mongoose9.Types.ObjectId.isValid(value);
}
function safeString(value, maxLen = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}
function safeNonNegativeNumber(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return fallback;
}
function validatePasswordStrength(password) {
  if (typeof password !== "string" || password.length < 8) {
    return { valid: false, message: "Password must be at least 8 characters long." };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: "Password must include at least one uppercase letter." };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: "Password must include at least one lowercase letter." };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: "Password must include at least one number." };
  }
  return { valid: true };
}
function validateEmail(email) {
  if (typeof email !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
function parseDateRange(period, startDateStr, endDateStr) {
  const now = /* @__PURE__ */ new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  if (period === "custom" && startDateStr && endDateStr) {
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      return {
        startDate: start,
        endDate: end,
        label: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`
      };
    }
  }
  if (period === "daily") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, endDate: endOfToday, label: "Today" };
  }
  if (period === "weekly") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, endDate: endOfToday, label: "Last 7 Days" };
  }
  if (period === "monthly") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: start, endDate: endOfToday, label: "This Month" };
  }
  if (period === "yearly") {
    const start = new Date(now.getFullYear(), 0, 1);
    return { startDate: start, endDate: endOfToday, label: "This Year" };
  }
  return { startDate: null, endDate: null, label: "All Time" };
}

// server/controllers/authController.ts
function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.APP_URL?.startsWith("https"));
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    partitioned: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1e3,
    path: "/"
  });
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function resolveAppOrigin(req) {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\/[^/\s]+/i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  const rawHost = (req.get("x-forwarded-host") || req.get("host") || "localhost:3000").split(",")[0].trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : "localhost:3000";
  const rawProto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim().toLowerCase();
  const safeProto = rawProto === "https" ? "https" : "http";
  return `${safeProto}://${safeHost}`;
}
async function findUserByIdentifier(rawIdentifier, preferredRole) {
  const cleaned = safeString(rawIdentifier, 160);
  if (!cleaned) {
    return { user: null };
  }
  const lower = cleaned.toLowerCase();
  if (lower.includes("@")) {
    const user = await User.findOne({ email: lower });
    return { user };
  }
  const byUsername = await User.findOne({ username: lower });
  if (byUsername) {
    return { user: byUsername };
  }
  const namePattern = new RegExp(`^${escapeRegExp(cleaned)}$`, "i");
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
async function registerPublic(req, res) {
  try {
    const name = safeString(req.body?.name, 100);
    const username = safeString(req.body?.username, 60).toLowerCase();
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const phone = safeString(req.body?.phone, 30);
    if (name.length < 2) {
      res.status(400).json({ error: "Please enter your full name (at least 2 characters)." });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (username && username.length < 2) {
      res.status(400).json({ error: "Username must be at least 2 characters if provided." });
      return;
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }
    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    if (username) {
      const existingUsername = await User.findOne({ username });
      if (existingUsername) {
        res.status(409).json({ error: "This username is already taken." });
        return;
      }
    }
    const passwordHash = await bcrypt2.hash(password, 12);
    const user = await User.create({
      name,
      username: username || void 0,
      email,
      passwordHash,
      role: "public",
      phone: phone || void 0
    });
    const token = signAuthToken({ sub: String(user._id), role: "public", email: user.email });
    setAuthCookie(res, token);
    res.status(201).json({
      token,
      user: user.toJSON(),
      business: null
    });
  } catch (error) {
    console.error("[registerPublic]", error);
    res.status(500).json({ error: "Unable to register public user account." });
  }
}
async function registerOwner(req, res) {
  try {
    const name = safeString(req.body?.name, 100);
    const username = safeString(req.body?.username, 60).toLowerCase();
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const phone = safeString(req.body?.phone, 30);
    const businessName = safeString(req.body?.businessName, 140);
    const rawCategory = safeString(req.body?.businessCategory, 60);
    const businessCategory = BUSINESS_CATEGORIES.includes(rawCategory) ? rawCategory : "Retail Shop";
    const location = safeString(req.body?.location, 160);
    const currency = safeString(req.body?.currency, 10) || "USD";
    const monthlyFixedBudget = safeNonNegativeNumber(req.body?.monthlyFixedBudget, 0);
    if (name.length < 2) {
      res.status(400).json({ error: "Please enter the owner full name." });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (username && username.length < 2) {
      res.status(400).json({ error: "Username must be at least 2 characters if provided." });
      return;
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }
    if (businessName.length < 2) {
      res.status(400).json({ error: "Please enter your business name (at least 2 characters)." });
      return;
    }
    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    if (username) {
      const existingUsername = await User.findOne({ username });
      if (existingUsername) {
        res.status(409).json({ error: "This username is already taken." });
        return;
      }
    }
    const passwordHash = await bcrypt2.hash(password, 12);
    const user = await User.create({
      name,
      username: username || void 0,
      email,
      passwordHash,
      role: "owner",
      phone: phone || void 0
    });
    try {
      const business = await Business.create({
        ownerId: user._id,
        name: businessName,
        category: businessCategory,
        location: location || void 0,
        currency,
        monthlyFixedBudget,
        isDemo: false
      });
      const token = signAuthToken({ sub: String(user._id), role: "owner", email: user.email });
      setAuthCookie(res, token);
      res.status(201).json({
        token,
        user: user.toJSON(),
        business: business.toJSON()
      });
    } catch (bizError) {
      await User.deleteOne({ _id: user._id });
      throw bizError;
    }
  } catch (error) {
    console.error("[registerOwner]", error);
    res.status(500).json({ error: "Unable to register business owner account." });
  }
}
async function loginPublic(req, res) {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!identifier || !password) {
      res.status(400).json({ error: "Email or username and password are required." });
      return;
    }
    if (identifier.includes("@") && !validateEmail(identifier)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const { user, ambiguous } = await findUserByIdentifier(identifier, "public");
    if (ambiguous) {
      res.status(400).json({ error: "Multiple accounts share that name. Please sign in with your email address." });
      return;
    }
    if (!user) {
      res.status(401).json({ error: "Invalid email/username or password." });
      return;
    }
    if (user.role !== "public") {
      res.status(403).json({
        error: "This account is registered as a Business Owner. Please sign in via the Business Owner Login tab."
      });
      return;
    }
    const valid = await bcrypt2.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: "Invalid email/username or password." });
      return;
    }
    const token = signAuthToken({ sub: String(user._id), role: "public", email: user.email });
    setAuthCookie(res, token);
    res.json({
      token,
      user: user.toJSON(),
      business: null
    });
  } catch (error) {
    console.error("[loginPublic]", error);
    res.status(500).json({ error: "Login failed. Please try again." });
  }
}
async function loginOwner(req, res) {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!identifier || !password) {
      res.status(400).json({ error: "Email or username and password are required." });
      return;
    }
    if (identifier.includes("@") && !validateEmail(identifier)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const { user, ambiguous } = await findUserByIdentifier(identifier, "owner");
    if (ambiguous) {
      res.status(400).json({ error: "Multiple accounts share that name. Please sign in with your email address." });
      return;
    }
    if (!user) {
      res.status(401).json({ error: "Invalid email/username or password." });
      return;
    }
    if (user.role !== "owner") {
      res.status(403).json({
        error: "This account is a Public User account. Please sign in via Public User Login or register as a Business Owner."
      });
      return;
    }
    const valid = await bcrypt2.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: "Invalid email/username or password." });
      return;
    }
    const business = await Business.findOne({ ownerId: user._id, isDemo: false });
    const token = signAuthToken({ sub: String(user._id), role: "owner", email: user.email });
    setAuthCookie(res, token);
    res.json({
      token,
      user: user.toJSON(),
      business: business ? business.toJSON() : null
    });
  } catch (error) {
    console.error("[loginOwner]", error);
    res.status(500).json({ error: "Login failed. Please try again." });
  }
}
async function forgotPassword(req, res) {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const preferredRole = req.body?.role === "owner" ? "owner" : req.body?.role === "public" ? "public" : void 0;
    if (!identifier) {
      res.status(400).json({ error: "Please enter your registered email address or username." });
      return;
    }
    if (identifier.includes("@") && !validateEmail(identifier)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const { user, ambiguous } = await findUserByIdentifier(identifier, preferredRole);
    if (ambiguous) {
      res.status(400).json({
        error: "Multiple accounts share that name. Please enter your registered email address instead."
      });
      return;
    }
    if (!user || user.email === "demo-showcase@profitlens.local") {
      res.status(404).json({
        error: "No registered Business Owner or Public User account was found for that email or username. Please double-check your entry or register a new account first."
      });
      return;
    }
    const rawToken = crypto2.randomBytes(24).toString("hex");
    const resetCode = crypto2.randomBytes(4).toString("hex").toUpperCase();
    user.resetTokenHash = crypto2.createHash("sha256").update(rawToken).digest("hex");
    user.resetCodeHash = crypto2.createHash("sha256").update(resetCode).digest("hex");
    user.resetTokenExpires = new Date(Date.now() + 15 * 60 * 1e3);
    await user.save();
    const portalLabel = user.role === "owner" ? "Business Owner" : "Public User";
    const resetPath = `/reset-password?token=${rawToken}&email=${encodeURIComponent(user.email)}&role=${user.role}`;
    const resetLink = `${resolveAppOrigin(req)}${resetPath}`;
    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      portalLabel,
      resetLink,
      resetCode
    });
    if (emailResult.delivered) {
      res.json({
        message: `Password reset link and verification code sent to ${user.email}. Check your inbox (and spam folder) or enter the code below.`,
        emailSent: true,
        accountRole: user.role,
        accountEmail: user.email
      });
      return;
    }
    res.json({
      message: "Direct email delivery is unavailable in this environment, so your instant Reset Password Link and Verification Code are provided right below (valid for 15 minutes).",
      emailSent: false,
      smtpReason: emailResult.reason,
      accountRole: user.role,
      accountEmail: user.email,
      resetPath,
      resetLink,
      previewResetCode: resetCode,
      previewResetToken: rawToken
    });
  } catch (error) {
    console.error("[forgotPassword]", error);
    res.status(500).json({ error: "Could not initiate password reset." });
  }
}
async function verifyResetToken(req, res) {
  try {
    const token = safeString(req.query?.token, 128);
    const email = safeString(req.query?.email, 160).toLowerCase();
    if (!token || !/^[a-f0-9]{16,128}$/i.test(token)) {
      res.status(400).json({
        valid: false,
        error: "This password reset link is invalid. Please request a new reset link."
      });
      return;
    }
    const tokenHash = crypto2.createHash("sha256").update(token).digest("hex");
    const query = {
      resetTokenHash: tokenHash,
      resetTokenExpires: { $gt: /* @__PURE__ */ new Date() }
    };
    if (email && validateEmail(email)) {
      query.email = email;
    }
    const user = await User.findOne(query);
    if (!user) {
      res.status(400).json({
        valid: false,
        error: "This password reset link is invalid or has expired. Please request a new reset link."
      });
      return;
    }
    res.json({
      valid: true,
      email: user.email,
      role: user.role,
      name: user.name
    });
  } catch (error) {
    console.error("[verifyResetToken]", error);
    res.status(500).json({ valid: false, error: "Unable to verify password reset link." });
  }
}
async function resetPassword(req, res) {
  try {
    const identifier = safeString(req.body?.identifier ?? req.body?.email, 160);
    const token = safeString(req.body?.token, 128);
    const code = safeString(req.body?.code, 40).toUpperCase();
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    const preferredRole = req.body?.role === "owner" ? "owner" : req.body?.role === "public" ? "public" : void 0;
    if (!token && !code) {
      res.status(400).json({ error: "A reset link token or verification code is required." });
      return;
    }
    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }
    let targetUser = null;
    if (token && /^[a-f0-9]{16,128}$/i.test(token)) {
      const tokenHash = crypto2.createHash("sha256").update(token).digest("hex");
      targetUser = await User.findOne({
        resetTokenHash: tokenHash,
        resetTokenExpires: { $gt: /* @__PURE__ */ new Date() }
      });
    }
    if (!targetUser && code) {
      if (!identifier) {
        res.status(400).json({ error: "Email or username and verification code are required." });
        return;
      }
      const { user, ambiguous } = await findUserByIdentifier(identifier, preferredRole);
      if (ambiguous) {
        res.status(400).json({
          error: "Multiple accounts share that name. Please enter your registered email address."
        });
        return;
      }
      if (user && user.resetTokenExpires && user.resetTokenExpires > /* @__PURE__ */ new Date()) {
        const codeHash = crypto2.createHash("sha256").update(code).digest("hex");
        if (user.resetCodeHash === codeHash || user.resetTokenHash === codeHash) {
          targetUser = user;
        }
      }
    }
    if (!targetUser) {
      res.status(400).json({ error: "Invalid or expired password reset link or verification code." });
      return;
    }
    targetUser.passwordHash = await bcrypt2.hash(newPassword, 12);
    targetUser.resetTokenHash = void 0;
    targetUser.resetCodeHash = void 0;
    targetUser.resetTokenExpires = void 0;
    await targetUser.save();
    res.json({
      message: `Password updated successfully for ${targetUser.email}. You may now sign in.`,
      accountRole: targetUser.role,
      accountEmail: targetUser.email
    });
  } catch (error) {
    console.error("[resetPassword]", error);
    res.status(500).json({ error: "Failed to reset password." });
  }
}
async function getCurrentSession(req, res) {
  if (!req.user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  let business = null;
  if (req.user.role === "owner") {
    business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
  }
  res.json({
    user: req.user.toJSON(),
    business: business ? business.toJSON() : null
  });
}
async function logoutSession(_req, res) {
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.APP_URL?.startsWith("https"));
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    partitioned: isProd,
    path: "/"
  });
  res.json({ message: "Logged out successfully." });
}

// server/routes/authRoutes.ts
var router = Router();
var authLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please wait a few minutes and try again." }
});
router.post("/public/register", authLimiter, registerPublic);
router.post("/public/login", authLimiter, loginPublic);
router.post("/owner/register", authLimiter, registerOwner);
router.post("/owner/login", authLimiter, loginOwner);
router.post("/forgot-password", authLimiter, forgotPassword);
router.get("/verify-reset-token", authLimiter, verifyResetToken);
router.post("/reset-password", authLimiter, resetPassword);
router.get("/me", requireAuth, getCurrentSession);
router.post("/logout", logoutSession);
var authRoutes_default = router;

// server/routes/businessRoutes.ts
import { Router as Router2 } from "express";

// server/controllers/businessController.ts
async function getBusinessProfile(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    res.json({ business: business ? business.toJSON() : null });
  } catch (error) {
    console.error("[getBusinessProfile]", error);
    res.status(500).json({ error: "Failed to load business profile." });
  }
}
async function upsertBusinessProfile(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const name = safeString(req.body?.name, 140);
    const rawCategory = safeString(req.body?.category, 60);
    const category = BUSINESS_CATEGORIES.includes(rawCategory) ? rawCategory : "Retail Shop";
    const location = safeString(req.body?.location, 160);
    const currency = safeString(req.body?.currency, 10) || "USD";
    const monthlyFixedBudget = safeNonNegativeNumber(req.body?.monthlyFixedBudget, 0);
    const lowStockThreshold = Math.max(1, safeNonNegativeNumber(req.body?.lowStockThreshold, 10));
    const slowMovingDays = Math.max(1, safeNonNegativeNumber(req.body?.slowMovingDays, 30));
    const description = safeString(req.body?.description, 500);
    if (name.length < 2) {
      res.status(400).json({ error: "Business name must be at least 2 characters." });
      return;
    }
    let business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    if (business) {
      business.name = name;
      business.category = category;
      business.location = location || void 0;
      business.currency = currency;
      business.monthlyFixedBudget = monthlyFixedBudget;
      business.lowStockThreshold = lowStockThreshold;
      business.slowMovingDays = slowMovingDays;
      business.description = description || void 0;
      await business.save();
    } else {
      business = await Business.create({
        ownerId: req.user._id,
        name,
        category,
        location: location || void 0,
        currency,
        monthlyFixedBudget,
        lowStockThreshold,
        slowMovingDays,
        description: description || void 0,
        isDemo: false
      });
    }
    res.json({ business: business.toJSON() });
  } catch (error) {
    console.error("[upsertBusinessProfile]", error);
    res.status(500).json({ error: "Failed to save business profile." });
  }
}

// server/middleware/roleMiddleware.ts
function requireRole(allowedRole) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (req.user.role !== allowedRole) {
      res.status(403).json({
        error: allowedRole === "owner" ? "Access restricted to registered Business Owners." : "Access restricted to Public User accounts."
      });
      return;
    }
    next();
  };
}
async function loadOwnerBusiness(req, res, next) {
  try {
    if (!req.user || req.user.role !== "owner") {
      res.status(403).json({ error: "Business Owner role required." });
      return;
    }
    const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
    if (!business) {
      res.status(404).json({
        error: "Business profile not found. Please create your business profile first.",
        needsBusinessSetup: true
      });
      return;
    }
    req.business = business;
    next();
  } catch (error) {
    next(error);
  }
}

// server/routes/businessRoutes.ts
var router2 = Router2();
router2.use(requireAuth, requireRole("owner"));
router2.get("/profile", getBusinessProfile);
router2.put("/profile", upsertBusinessProfile);
var businessRoutes_default = router2;

// server/routes/salesRoutes.ts
import { Router as Router3 } from "express";

// server/controllers/salesController.ts
async function listSales(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const period = typeof req.query.period === "string" ? req.query.period : void 0;
    const startStr = typeof req.query.startDate === "string" ? req.query.startDate : void 0;
    const endStr = typeof req.query.endDate === "string" ? req.query.endDate : void 0;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const { startDate, endDate } = parseDateRange(period, startStr, endStr);
    const filter = {
      businessId: req.business._id,
      ownerId: req.user._id
    };
    if (startDate && endDate) {
      filter.saleDate = { $gte: startDate, $lte: endDate };
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.itemName = { $regex: escaped, $options: "i" };
    }
    const sales = await Sale.find(filter).sort({ saleDate: -1 }).limit(300).lean();
    res.json({ sales });
  } catch (error) {
    console.error("[listSales]", error);
    res.status(500).json({ error: "Failed to load sales." });
  }
}
async function createSale(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const productIdRaw = req.body?.productId;
    let product = null;
    if (isValidObjectId(productIdRaw)) {
      product = await Product.findOne({
        _id: productIdRaw,
        businessId: req.business._id,
        ownerId: req.user._id
      });
      if (!product) {
        res.status(404).json({ error: "Selected product not found in your inventory." });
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
    const allowedMethods = ["Cash", "Card", "UPI / Digital", "Bank Transfer", "Other"];
    const paymentMethod = allowedMethods.includes(req.body?.paymentMethod) ? req.body.paymentMethod : "Cash";
    const notes = safeString(req.body?.notes, 300);
    let saleDate = /* @__PURE__ */ new Date();
    if (typeof req.body?.saleDate === "string" && req.body.saleDate.trim()) {
      const parsedDate = new Date(req.body.saleDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        saleDate = parsedDate;
      }
    }
    if (!itemName) {
      res.status(400).json({ error: "Item or sale description is required." });
      return;
    }
    if (quantity <= 0 || unitPrice <= 0) {
      res.status(400).json({ error: "Quantity and unit price must be greater than zero." });
      return;
    }
    if (discount > gross) {
      res.status(400).json({ error: "Discount cannot exceed the gross sale amount." });
      return;
    }
    if (product) {
      if (product.stockQuantity < quantity) {
        res.status(400).json({
          error: `Insufficient stock for ${product.name}. Available stock: ${product.stockQuantity}.`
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
        type: "sale",
        quantityChange: -quantity,
        previousStock: prevStock,
        newStock: product.stockQuantity,
        unitCost: product.purchasePrice,
        reason: `Sale recorded (${quantity} units)`,
        transactionDate: saleDate
      });
    }
    const sale = await Sale.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      productId: product ? product._id : void 0,
      itemName,
      quantity,
      unitPrice,
      costPrice,
      discount,
      totalAmount,
      paymentMethod,
      saleDate,
      notes: notes || void 0
    });
    res.status(201).json({ sale });
  } catch (error) {
    console.error("[createSale]", error);
    res.status(500).json({ error: "Failed to record sale." });
  }
}
async function updateSale(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid sale ID." });
      return;
    }
    const sale = await Sale.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!sale) {
      res.status(404).json({ error: "Sale record not found." });
      return;
    }
    const itemName = safeString(req.body?.itemName, 140) || sale.itemName;
    const quantity = Math.max(1, Math.floor(safeNonNegativeNumber(req.body?.quantity, sale.quantity)));
    const unitPrice = safeNonNegativeNumber(req.body?.unitPrice, sale.unitPrice);
    const costPrice = safeNonNegativeNumber(req.body?.costPrice, sale.costPrice);
    const discount = safeNonNegativeNumber(req.body?.discount, sale.discount);
    const gross = Math.round(quantity * unitPrice * 100) / 100;
    if (discount > gross) {
      res.status(400).json({ error: "Discount cannot exceed gross sale amount." });
      return;
    }
    if (sale.productId && quantity !== sale.quantity) {
      const diff = quantity - sale.quantity;
      const product = await Product.findOne({
        _id: sale.productId,
        businessId: req.business._id,
        ownerId: req.user._id
      });
      if (product) {
        if (product.stockQuantity - diff < 0) {
          res.status(400).json({
            error: `Cannot increase quantity: only ${product.stockQuantity} more units in stock.`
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
    const allowedMethods = ["Cash", "Card", "UPI / Digital", "Bank Transfer", "Other"];
    if (allowedMethods.includes(req.body?.paymentMethod)) {
      sale.paymentMethod = req.body.paymentMethod;
    }
    if (typeof req.body?.saleDate === "string" && req.body.saleDate.trim()) {
      const d = new Date(req.body.saleDate);
      if (!Number.isNaN(d.getTime())) sale.saleDate = d;
    }
    if (typeof req.body?.notes === "string") {
      sale.notes = safeString(req.body.notes, 300) || void 0;
    }
    await sale.save();
    res.json({ sale });
  } catch (error) {
    console.error("[updateSale]", error);
    res.status(500).json({ error: "Failed to update sale record." });
  }
}
async function deleteSale(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid sale ID." });
      return;
    }
    const sale = await Sale.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!sale) {
      res.status(404).json({ error: "Sale record not found." });
      return;
    }
    if (sale.productId) {
      const product = await Product.findOne({
        _id: sale.productId,
        businessId: req.business._id,
        ownerId: req.user._id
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
          type: "adjustment",
          quantityChange: sale.quantity,
          previousStock: prev,
          newStock: product.stockQuantity,
          unitCost: product.purchasePrice,
          reason: "Sale deleted \u2014 stock restored",
          transactionDate: /* @__PURE__ */ new Date()
        });
      }
    }
    res.json({ message: "Sale deleted successfully." });
  } catch (error) {
    console.error("[deleteSale]", error);
    res.status(500).json({ error: "Failed to delete sale record." });
  }
}

// server/routes/salesRoutes.ts
var router3 = Router3();
router3.use(requireAuth, requireRole("owner"), loadOwnerBusiness);
router3.get("/", listSales);
router3.post("/", createSale);
router3.put("/:id", updateSale);
router3.delete("/:id", deleteSale);
var salesRoutes_default = router3;

// server/routes/expenseRoutes.ts
import { Router as Router4 } from "express";

// server/controllers/expenseController.ts
async function listExpenses(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const period = typeof req.query.period === "string" ? req.query.period : void 0;
    const startStr = typeof req.query.startDate === "string" ? req.query.startDate : void 0;
    const endStr = typeof req.query.endDate === "string" ? req.query.endDate : void 0;
    const category = typeof req.query.category === "string" ? req.query.category : void 0;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const { startDate, endDate } = parseDateRange(period, startStr, endStr);
    const filter = {
      businessId: req.business._id,
      ownerId: req.user._id
    };
    if (startDate && endDate) {
      filter.expenseDate = { $gte: startDate, $lte: endDate };
    }
    if (category && EXPENSE_CATEGORIES.includes(category)) {
      filter.category = category;
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.title = { $regex: escaped, $options: "i" };
    }
    const expenses = await Expense.find(filter).sort({ expenseDate: -1 }).limit(300).lean();
    res.json({ expenses });
  } catch (error) {
    console.error("[listExpenses]", error);
    res.status(500).json({ error: "Failed to load expenses." });
  }
}
async function createExpense(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const title = safeString(req.body?.title, 140);
    const rawCat = safeString(req.body?.category, 60);
    const category = EXPENSE_CATEGORIES.includes(rawCat) ? rawCat : "Other";
    const amount = safeNonNegativeNumber(req.body?.amount, -1);
    const isRecurring = Boolean(req.body?.isRecurring);
    const notes = safeString(req.body?.notes, 300);
    let expenseDate = /* @__PURE__ */ new Date();
    if (typeof req.body?.expenseDate === "string" && req.body.expenseDate.trim()) {
      const d = new Date(req.body.expenseDate);
      if (!Number.isNaN(d.getTime())) expenseDate = d;
    }
    if (!title) {
      res.status(400).json({ error: "Expense title is required." });
      return;
    }
    if (amount <= 0) {
      res.status(400).json({ error: "Expense amount must be greater than zero." });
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
      notes: notes || void 0
    });
    res.status(201).json({ expense });
  } catch (error) {
    console.error("[createExpense]", error);
    res.status(500).json({ error: "Failed to create expense." });
  }
}
async function updateExpense(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid expense ID." });
      return;
    }
    const expense = await Expense.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!expense) {
      res.status(404).json({ error: "Expense record not found." });
      return;
    }
    const title = safeString(req.body?.title, 140);
    if (title) expense.title = title;
    const rawCat = safeString(req.body?.category, 60);
    if (EXPENSE_CATEGORIES.includes(rawCat)) {
      expense.category = rawCat;
    }
    if (req.body?.amount !== void 0) {
      const amt = safeNonNegativeNumber(req.body.amount, -1);
      if (amt <= 0) {
        res.status(400).json({ error: "Expense amount must be greater than zero." });
        return;
      }
      expense.amount = amt;
    }
    if (typeof req.body?.isRecurring === "boolean") {
      expense.isRecurring = req.body.isRecurring;
    }
    if (typeof req.body?.expenseDate === "string" && req.body.expenseDate.trim()) {
      const d = new Date(req.body.expenseDate);
      if (!Number.isNaN(d.getTime())) expense.expenseDate = d;
    }
    if (typeof req.body?.notes === "string") {
      expense.notes = safeString(req.body.notes, 300) || void 0;
    }
    await expense.save();
    res.json({ expense });
  } catch (error) {
    console.error("[updateExpense]", error);
    res.status(500).json({ error: "Failed to update expense." });
  }
}
async function deleteExpense(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid expense ID." });
      return;
    }
    const deleted = await Expense.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!deleted) {
      res.status(404).json({ error: "Expense record not found." });
      return;
    }
    res.json({ message: "Expense deleted successfully." });
  } catch (error) {
    console.error("[deleteExpense]", error);
    res.status(500).json({ error: "Failed to delete expense." });
  }
}

// server/routes/expenseRoutes.ts
var router4 = Router4();
router4.use(requireAuth, requireRole("owner"), loadOwnerBusiness);
router4.get("/", listExpenses);
router4.post("/", createExpense);
router4.put("/:id", updateExpense);
router4.delete("/:id", deleteExpense);
var expenseRoutes_default = router4;

// server/routes/productRoutes.ts
import { Router as Router5 } from "express";

// server/controllers/productController.ts
function enrichProduct(p, slowMovingDays = 30) {
  const unitProfit = Math.round((p.sellingPrice - p.purchasePrice) * 100) / 100;
  const marginPercent = p.sellingPrice > 0 ? Math.round(unitProfit / p.sellingPrice * 1e4) / 100 : null;
  const profitStatus = unitProfit < 0 ? "negative" : marginPercent !== null && marginPercent < 10 ? "low" : "positive";
  const stockValue = Math.round(p.stockQuantity * p.purchasePrice * 100) / 100;
  const isLowStock = p.stockQuantity <= (p.reorderLevel || 10);
  const cutoff = /* @__PURE__ */ new Date();
  cutoff.setDate(cutoff.getDate() - slowMovingDays);
  const isSlowMoving = p.stockQuantity > 0 && (p.unitsSold === 0 || (p.lastSoldAt ? new Date(p.lastSoldAt) < cutoff : true));
  return {
    ...p,
    _id: String(p._id),
    unitProfit,
    marginPercent,
    profitStatus,
    stockValue,
    isLowStock,
    isSlowMoving
  };
}
async function listProducts(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const products = await Product.find({
      businessId: req.business._id,
      ownerId: req.user._id
    }).sort({ name: 1 }).lean();
    const enriched = products.map(
      (p) => enrichProduct(p, req.business?.slowMovingDays || 30)
    );
    res.json({ products: enriched });
  } catch (error) {
    console.error("[listProducts]", error);
    res.status(500).json({ error: "Failed to load products." });
  }
}
async function createProduct(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const name = safeString(req.body?.name, 140);
    const sku = safeString(req.body?.sku, 60);
    const category = safeString(req.body?.category, 80) || "General";
    const purchasePrice = safeNonNegativeNumber(req.body?.purchasePrice, -1);
    const sellingPrice = safeNonNegativeNumber(req.body?.sellingPrice, -1);
    const stockQuantity = Math.floor(safeNonNegativeNumber(req.body?.stockQuantity, 0));
    const reorderLevel = Math.floor(safeNonNegativeNumber(req.body?.reorderLevel, 10));
    if (!name) {
      res.status(400).json({ error: "Product name is required." });
      return;
    }
    if (purchasePrice < 0 || sellingPrice < 0) {
      res.status(400).json({ error: "Purchase price and selling price must be valid non-negative numbers." });
      return;
    }
    const product = await Product.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      name,
      sku: sku || void 0,
      category,
      purchasePrice,
      sellingPrice,
      stockQuantity,
      reorderLevel,
      unitsSold: 0
    });
    if (stockQuantity > 0) {
      await InventoryTransaction.create({
        businessId: req.business._id,
        ownerId: req.user._id,
        productId: product._id,
        productName: product.name,
        type: "restock",
        quantityChange: stockQuantity,
        previousStock: 0,
        newStock: stockQuantity,
        unitCost: purchasePrice,
        reason: "Initial opening stock",
        transactionDate: /* @__PURE__ */ new Date()
      });
    }
    res.status(201).json({
      product: enrichProduct(product.toObject(), req.business.slowMovingDays)
    });
  } catch (error) {
    console.error("[createProduct]", error);
    res.status(500).json({ error: "Failed to create product." });
  }
}
async function updateProduct(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid product ID." });
      return;
    }
    const product = await Product.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!product) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    const name = safeString(req.body?.name, 140);
    if (name) product.name = name;
    if (typeof req.body?.sku === "string") product.sku = safeString(req.body.sku, 60) || void 0;
    const category = safeString(req.body?.category, 80);
    if (category) product.category = category;
    if (req.body?.purchasePrice !== void 0) {
      product.purchasePrice = safeNonNegativeNumber(req.body.purchasePrice, product.purchasePrice);
    }
    if (req.body?.sellingPrice !== void 0) {
      product.sellingPrice = safeNonNegativeNumber(req.body.sellingPrice, product.sellingPrice);
    }
    if (req.body?.reorderLevel !== void 0) {
      product.reorderLevel = Math.floor(safeNonNegativeNumber(req.body.reorderLevel, product.reorderLevel));
    }
    if (req.body?.stockQuantity !== void 0) {
      const nextStock = Math.floor(safeNonNegativeNumber(req.body.stockQuantity, product.stockQuantity));
      if (nextStock !== product.stockQuantity) {
        const prev = product.stockQuantity;
        product.stockQuantity = nextStock;
        await InventoryTransaction.create({
          businessId: req.business._id,
          ownerId: req.user._id,
          productId: product._id,
          productName: product.name,
          type: "adjustment",
          quantityChange: nextStock - prev,
          previousStock: prev,
          newStock: nextStock,
          unitCost: product.purchasePrice,
          reason: "Manual stock edit",
          transactionDate: /* @__PURE__ */ new Date()
        });
      }
    }
    await product.save();
    res.json({
      product: enrichProduct(product.toObject(), req.business.slowMovingDays)
    });
  } catch (error) {
    console.error("[updateProduct]", error);
    res.status(500).json({ error: "Failed to update product." });
  }
}
async function deleteProduct(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid product ID." });
      return;
    }
    const deleted = await Product.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!deleted) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    res.json({ message: "Product deleted successfully." });
  } catch (error) {
    console.error("[deleteProduct]", error);
    res.status(500).json({ error: "Failed to delete product." });
  }
}

// server/routes/productRoutes.ts
var router5 = Router5();
router5.use(requireAuth, requireRole("owner"), loadOwnerBusiness);
router5.get("/", listProducts);
router5.post("/", createProduct);
router5.put("/:id", updateProduct);
router5.delete("/:id", deleteProduct);
var productRoutes_default = router5;

// server/routes/inventoryRoutes.ts
import { Router as Router6 } from "express";

// server/controllers/inventoryController.ts
async function listInventoryTransactions(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const transactions = await InventoryTransaction.find({
      businessId: req.business._id,
      ownerId: req.user._id
    }).sort({ transactionDate: -1 }).limit(200).lean();
    res.json({ transactions });
  } catch (error) {
    console.error("[listInventoryTransactions]", error);
    res.status(500).json({ error: "Failed to load inventory transactions." });
  }
}
async function recordStockMovement(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const productId = req.body?.productId;
    const type = req.body?.type;
    const quantity = Math.floor(safeNonNegativeNumber(req.body?.quantity, 0));
    const reason = safeString(req.body?.reason, 250);
    if (!isValidObjectId(productId)) {
      res.status(400).json({ error: "Valid product selection is required." });
      return;
    }
    if (!["restock", "wastage", "adjustment"].includes(type)) {
      res.status(400).json({ error: "Invalid stock movement type." });
      return;
    }
    if (quantity <= 0) {
      res.status(400).json({ error: "Quantity must be greater than zero." });
      return;
    }
    const product = await Product.findOne({
      _id: productId,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!product) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    const previousStock = product.stockQuantity;
    let quantityChange = quantity;
    let newStock = previousStock + quantity;
    if (type === "wastage") {
      if (quantity > previousStock) {
        res.status(400).json({
          error: `Wastage quantity (${quantity}) cannot exceed available stock (${previousStock}).`
        });
        return;
      }
      quantityChange = -quantity;
      newStock = previousStock - quantity;
    } else if (type === "adjustment") {
      const direction = req.body?.direction;
      if (direction === "reduce") {
        if (quantity > previousStock) {
          res.status(400).json({
            error: `Reduction quantity (${quantity}) cannot exceed available stock (${previousStock}).`
          });
          return;
        }
        quantityChange = -quantity;
        newStock = previousStock - quantity;
      } else if (direction === "set") {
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
      reason: reason || (type === "restock" ? "Manual inventory restock" : type === "wastage" ? "Damaged / expired stock wastage" : "Inventory stock adjustment"),
      transactionDate: /* @__PURE__ */ new Date()
    });
    res.status(201).json({ transaction: txn, product });
  } catch (error) {
    console.error("[recordStockMovement]", error);
    res.status(500).json({ error: "Failed to update inventory stock." });
  }
}

// server/routes/inventoryRoutes.ts
var router6 = Router6();
router6.use(requireAuth, requireRole("owner"), loadOwnerBusiness);
router6.get("/transactions", listInventoryTransactions);
router6.post("/movement", recordStockMovement);
var inventoryRoutes_default = router6;

// server/routes/analysisRoutes.ts
import { Router as Router7 } from "express";
import rateLimit2 from "express-rate-limit";
import multer from "multer";

// server/models/Report.ts
import mongoose10, { Schema as Schema8 } from "mongoose";
var reportSchema = new Schema8(
  {
    businessId: {
      type: Schema8.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema8.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    source: {
      type: String,
      enum: ["generated", "uploaded"],
      default: "generated",
      index: true
    },
    reportType: {
      type: String,
      enum: [
        "daily",
        "monthly",
        "yearly",
        "profit_loss",
        "expense",
        "sales",
        "inventory",
        "loss_detection",
        "uploaded_csv",
        "uploaded_pdf",
        "uploaded_zip"
      ],
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    fileName: {
      type: String,
      trim: true,
      maxlength: 255
    },
    fileType: {
      type: String,
      enum: ["csv", "pdf", "zip"]
    },
    fileSizeBytes: {
      type: Number,
      min: 0
    },
    startDate: { type: Date },
    endDate: { type: Date },
    summary: {
      type: Schema8.Types.Mixed,
      default: {}
    },
    validationReport: {
      type: Schema8.Types.Mixed
    },
    analysisResult: {
      type: Schema8.Types.Mixed
    }
  },
  {
    timestamps: true
  }
);
reportSchema.index({ businessId: 1, ownerId: 1, createdAt: -1 });
var Report = mongoose10.model("Report", reportSchema);

// server/models/EarlyWarning.ts
import mongoose11, { Schema as Schema9 } from "mongoose";
var earlyWarningSchema = new Schema9(
  {
    businessId: {
      type: Schema9.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true
    },
    ownerId: {
      type: Schema9.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    code: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180
    },
    detectedIssue: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600
    },
    supportingValues: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600
    },
    supportingMetrics: {
      type: Schema9.Types.Mixed,
      default: {}
    },
    comparisonPeriod: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    triggerReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600
    },
    severity: {
      type: String,
      enum: ["Low", "Medium", "High"],
      required: true,
      index: true
    },
    suggestedAction: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600
    },
    status: {
      type: String,
      enum: ["active", "acknowledged", "resolved"],
      default: "active",
      index: true
    },
    conditionImproved: {
      type: Boolean,
      default: false
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 400
    },
    occurrenceCount: {
      type: Number,
      default: 1,
      min: 1
    },
    firstDetectedAt: {
      type: Date,
      default: Date.now
    },
    lastEvaluatedAt: {
      type: Date,
      default: Date.now
    },
    resolvedAt: {
      type: Date
    }
  },
  { timestamps: true }
);
earlyWarningSchema.index({ businessId: 1, ownerId: 1, status: 1, lastEvaluatedAt: -1 });
earlyWarningSchema.index({ businessId: 1, code: 1, status: 1 });
var EarlyWarning = mongoose11.model("EarlyWarning", earlyWarningSchema);

// server/services/lossDetectionService.ts
function round2(n) {
  return Math.round(n * 100) / 100;
}
function computeYearlyComparison(records) {
  const sorted = [...records].filter((r) => /^\d{4}$/.test(r.year)).sort((a, b) => a.year.localeCompare(b.year));
  return sorted.map((item, idx) => {
    const revenue = round2(item.revenue);
    const expenses = round2(item.expenses);
    const profit = round2(revenue - expenses);
    const loss = profit < 0 ? round2(Math.abs(profit)) : 0;
    const profitMargin = revenue > 0 ? round2(profit / revenue * 100) : null;
    if (idx === 0) {
      return {
        year: item.year,
        previousYear: null,
        gapYears: [],
        revenue,
        expenses,
        profit,
        loss,
        profitMargin,
        revenueChangePct: null,
        expenseChangePct: null,
        profitChangePct: null,
        lossChangeAmount: null,
        trend: "baseline"
      };
    }
    const prev = sorted[idx - 1];
    const prevYearNum = Number(prev.year);
    const currYearNum = Number(item.year);
    const gapYears = [];
    if (currYearNum - prevYearNum > 1 && currYearNum - prevYearNum <= 25) {
      for (let y = prevYearNum + 1; y < currYearNum; y++) {
        gapYears.push(String(y));
      }
    }
    const prevRevenue = round2(prev.revenue);
    const prevExpenses = round2(prev.expenses);
    const prevProfit = round2(prevRevenue - prevExpenses);
    const prevLoss = prevProfit < 0 ? round2(Math.abs(prevProfit)) : 0;
    const revenueChangePct = prevRevenue > 0 ? round2((revenue - prevRevenue) / prevRevenue * 100) : null;
    const expenseChangePct = prevExpenses > 0 ? round2((expenses - prevExpenses) / prevExpenses * 100) : null;
    const profitChangePct = Math.abs(prevProfit) > 0.01 ? round2((profit - prevProfit) / Math.abs(prevProfit) * 100) : null;
    const lossChangeAmount = round2(loss - prevLoss);
    const trend = profit > prevProfit + 0.01 ? "improved" : profit < prevProfit - 0.01 ? "declined" : "stable";
    return {
      year: item.year,
      previousYear: prev.year,
      gapYears,
      revenue,
      expenses,
      profit,
      loss,
      profitMargin,
      revenueChangePct,
      expenseChangePct,
      profitChangePct,
      lossChangeAmount,
      trend
    };
  });
}
function computePublicMetrics(inputs) {
  const totalRevenue = round2(inputs.totalRevenue);
  const totalExpenses = round2(
    inputs.purchasingCost + inputs.operatingExpenses + inputs.inventoryCost + inputs.discounts + inputs.otherExpenses
  );
  const netProfit = round2(totalRevenue - totalExpenses);
  const profitMargin = totalRevenue > 0 ? round2(netProfit / totalRevenue * 100) : null;
  const expenseRatio = totalRevenue > 0 ? round2(totalExpenses / totalRevenue * 100) : null;
  const purchasingRatio = totalRevenue > 0 ? round2(inputs.purchasingCost / totalRevenue * 100) : null;
  const discountRatio = totalRevenue > 0 ? round2(inputs.discounts / totalRevenue * 100) : null;
  const inventoryRatio = totalRevenue > 0 ? round2(inputs.inventoryCost / totalRevenue * 100) : null;
  const status = netProfit > 0.01 ? "profit" : netProfit < -0.01 ? "loss" : "breakeven";
  return {
    totalRevenue,
    totalExpenses,
    netProfit,
    profitMargin,
    expenseRatio,
    purchasingRatio,
    discountRatio,
    inventoryRatio,
    status
  };
}
function detectPublicLossFindings(inputs, metrics, yearlyComparison) {
  const findings = [];
  const rev = metrics.totalRevenue;
  if (rev === 0 && metrics.totalExpenses > 0) {
    findings.push({
      code: "LOW_SALES_ZERO_REVENUE",
      problemName: "Zero Sales Revenue Recorded",
      severity: "High",
      area: "Sales Revenue",
      explanation: `No sales revenue was entered for ${inputs.periodLabel}, while total costs reached ${metrics.totalExpenses.toFixed(2)}.`,
      financialImpact: round2(metrics.totalExpenses),
      recommendedAction: "Verify whether sales records are missing for this period, or focus immediately on generating sales before incurring further stock or operating expenses."
    });
  }
  if (inputs.purchasingCost > 0) {
    if (rev > 0 && metrics.purchasingRatio !== null && metrics.purchasingRatio >= 65) {
      findings.push({
        code: "HIGH_PURCHASING_COST",
        problemName: "High Purchasing Cost",
        severity: metrics.purchasingRatio >= 80 ? "High" : "Medium",
        area: "Procurement & Suppliers",
        explanation: `Purchasing costs (${inputs.purchasingCost.toFixed(2)}) consume ${metrics.purchasingRatio.toFixed(1)}% of your total revenue, leaving very little room for rent, utilities, and profit.`,
        financialImpact: round2(inputs.purchasingCost - rev * 0.55),
        recommendedAction: "Compare prices across at least 2\u20133 suppliers, negotiate bulk discounts only on fast-selling items, and adjust selling prices on thin-margin stock."
      });
    } else if (rev === 0) {
      findings.push({
        code: "UNRECOVERED_PURCHASING_COST",
        problemName: "Unrecovered Purchasing Cost",
        severity: "High",
        area: "Procurement & Suppliers",
        explanation: `You spent ${inputs.purchasingCost.toFixed(2)} on purchasing stock with zero recorded sales revenue in ${inputs.periodLabel}.`,
        financialImpact: round2(inputs.purchasingCost),
        recommendedAction: "Pause new stock purchases until existing purchased goods are sold."
      });
    }
  }
  if (inputs.operatingExpenses > 0 && rev > 0) {
    const opRatio = round2(inputs.operatingExpenses / rev * 100);
    if (opRatio >= 30) {
      findings.push({
        code: "HIGH_OPERATING_EXPENSES",
        problemName: "High Operating Expenses",
        severity: opRatio >= 45 ? "High" : "Medium",
        area: "Store Operations & Overheads",
        explanation: `Operating expenses (${inputs.operatingExpenses.toFixed(2)}) account for ${opRatio.toFixed(1)}% of revenue, which significantly compresses net earnings.`,
        financialImpact: round2(inputs.operatingExpenses - rev * 0.25),
        recommendedAction: "Review recurring monthly bills (rent, electricity, staff scheduling, and transport) and set a fixed spending cap per category."
      });
    }
  }
  if (inputs.discounts > 0 && rev > 0 && metrics.discountRatio !== null) {
    if (metrics.discountRatio >= 8) {
      findings.push({
        code: "EXCESSIVE_DISCOUNTS",
        problemName: "Excessive Discounts",
        severity: metrics.discountRatio >= 15 ? "High" : "Medium",
        area: "Pricing & Promotions",
        explanation: `Discounts given (${inputs.discounts.toFixed(2)}) equal ${metrics.discountRatio.toFixed(1)}% of total revenue, directly reducing your profit margin.`,
        financialImpact: round2(inputs.discounts),
        recommendedAction: "Replace store-wide price cuts with targeted promotions on slow-moving or bundled items so profitable products keep their full margin."
      });
    }
  }
  if (inputs.inventoryCost > 0) {
    if (rev > 0 && metrics.inventoryRatio !== null && metrics.inventoryRatio >= 15) {
      findings.push({
        code: "UNSOLD_INVENTORY",
        problemName: "High Inventory & Wastage Cost",
        severity: metrics.inventoryRatio >= 25 ? "High" : "Medium",
        area: "Inventory Management",
        explanation: `Inventory holding or wastage cost (${inputs.inventoryCost.toFixed(2)}) represents ${metrics.inventoryRatio.toFixed(1)}% of your revenue, tying up cash in unsold stock.`,
        financialImpact: round2(inputs.inventoryCost),
        recommendedAction: "Audit slow-moving or perishable items weekly, reduce reorder quantities for low-demand products, and clear aging stock early."
      });
    } else if (rev === 0) {
      findings.push({
        code: "UNSOLD_INVENTORY",
        problemName: "Inventory Cash Tie-Up",
        severity: "Medium",
        area: "Inventory Management",
        explanation: `You reported ${inputs.inventoryCost.toFixed(2)} in inventory costs without corresponding sales revenue.`,
        financialImpact: round2(inputs.inventoryCost),
        recommendedAction: "Prioritize selling existing stock before placing new supplier orders."
      });
    }
  }
  if (inputs.otherExpenses > 0 && metrics.totalExpenses > 0) {
    const otherShareOfExpenses = round2(inputs.otherExpenses / metrics.totalExpenses * 100);
    if (otherShareOfExpenses >= 15 || rev > 0 && inputs.otherExpenses / rev * 100 >= 10) {
      findings.push({
        code: "UNNECESSARY_OTHER_EXPENSES",
        problemName: "High Uncategorized / Other Expenses",
        severity: otherShareOfExpenses >= 25 ? "High" : "Medium",
        area: "Expense Control",
        explanation: `Miscellaneous expenses (${inputs.otherExpenses.toFixed(2)}) make up ${otherShareOfExpenses.toFixed(1)}% of your total spending.`,
        financialImpact: round2(inputs.otherExpenses),
        recommendedAction: 'Break down "Other" expenses into clear categories (maintenance, transport, marketing) to spot avoidable cash leaks.'
      });
    }
  }
  if (yearlyComparison && yearlyComparison.length >= 2) {
    const prevYr = yearlyComparison[yearlyComparison.length - 2];
    const currYr = yearlyComparison[yearlyComparison.length - 1];
    if (currYr.trend === "declined") {
      const profitDrop = round2(prevYr.profit - currYr.profit);
      const revDeltaText = currYr.revenueChangePct !== null ? currYr.revenueChangePct < 0 ? ` Revenue fell by ${Math.abs(currYr.revenueChangePct).toFixed(1)}% compared to ${prevYr.year}.` : ` Although revenue changed by ${currYr.revenueChangePct >= 0 ? "+" : ""}${currYr.revenueChangePct.toFixed(1)}%, rising expenses compressed earnings.` : "";
      findings.push({
        code: "YEAR_OVER_YEAR_DECLINE",
        problemName: `Year-over-Year Performance Decline (${prevYr.year} \u2192 ${currYr.year})`,
        severity: currYr.loss > prevYr.loss || profitDrop > Math.max(prevYr.revenue * 0.1, 1) ? "High" : "Medium",
        area: "Multi-Year Trend",
        explanation: `Net earnings dropped by ${profitDrop.toFixed(2)} from ${prevYr.year} (${prevYr.profit.toFixed(2)}) to ${currYr.year} (${currYr.profit.toFixed(2)}).${revDeltaText}`,
        financialImpact: profitDrop,
        recommendedAction: `Compare ${currYr.year} supplier invoices and overhead bills directly against ${prevYr.year} to isolate which expense category grew faster than sales.`
      });
    }
  }
  const sortedCostDrivers = [
    {
      label: "purchasing costs",
      value: inputs.purchasingCost,
      action: "Negotiate better wholesale rates with suppliers, buy in smaller batches for slow items, or adjust selling prices on thin-margin goods."
    },
    {
      label: "operating expenses",
      value: inputs.operatingExpenses,
      action: "Audit monthly overhead bills (rent, utilities, payroll, transport) and set a strict spending cap to cut fixed costs."
    },
    {
      label: "inventory / wastage costs",
      value: inputs.inventoryCost,
      action: "Clear aging stock early and stop reordering slow-moving or perishable items until excess inventory is sold."
    },
    {
      label: "discounts given",
      value: inputs.discounts,
      action: "Stop blanket store-wide discounts and limit promotions strictly to slow-moving or clearance items."
    },
    {
      label: "other expenses",
      value: inputs.otherExpenses,
      action: "Itemize miscellaneous spending into specific categories and pause non-essential bills immediately."
    }
  ].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  if (rev > 0 && metrics.profitMargin !== null) {
    if (metrics.netProfit < 0) {
      const lossAmount = round2(Math.abs(metrics.netProfit));
      const driverSummary = sortedCostDrivers.length > 0 ? ` Primary cost drivers: ${sortedCostDrivers.slice(0, 2).map((d) => `${d.label} (${d.value.toFixed(2)}, ${round2(d.value / rev * 100).toFixed(1)}% of revenue)`).join(" and ")}.` : "";
      findings.push({
        code: "OVERALL_OPERATING_LOSS",
        problemName: "Negative Profit Margin (Net Loss)",
        severity: metrics.profitMargin <= -15 ? "High" : "Medium",
        area: "Overall Profitability",
        explanation: `Your total expenses (${metrics.totalExpenses.toFixed(2)}) exceed your revenue (${rev.toFixed(2)}) by ${lossAmount.toFixed(2)}, resulting in a ${metrics.profitMargin.toFixed(1)}% net margin.${driverSummary}`,
        financialImpact: lossAmount,
        recommendedAction: `To break even, reduce total costs by at least ${lossAmount.toFixed(2)} or increase sales revenue by ${lossAmount.toFixed(2)}, starting with ${sortedCostDrivers[0]?.label || "your largest expense"}.`
      });
    } else if (metrics.profitMargin < 8) {
      findings.push({
        code: "LOW_PROFIT_MARGIN",
        problemName: "Thin Profit Margin",
        severity: "Low",
        area: "Overall Profitability",
        explanation: `Your business is currently profitable, but the net profit margin is ${metrics.profitMargin.toFixed(1)}%, leaving a narrow safety buffer against unexpected bills.`,
        financialImpact: null,
        recommendedAction: "Slightly improve margins on high-volume products or trim discretionary overheads to target at least a 10\u201315% buffer."
      });
    }
  }
  let summaryExplanation = "";
  if (metrics.status === "loss") {
    const topDriversText = sortedCostDrivers.length > 0 ? ` The biggest reasons for this loss are ${sortedCostDrivers.slice(0, 2).map((d) => `${d.label} (${d.value.toFixed(2)})`).join(" and ")}.` : "";
    summaryExplanation = `Your business is currently operating at a loss of ${Math.abs(
      metrics.netProfit
    ).toFixed(2)} because your total expenses (${metrics.totalExpenses.toFixed(
      2
    )}) are higher than your total revenue (${metrics.totalRevenue.toFixed(2)}).${topDriversText}`;
  } else if (metrics.status === "breakeven") {
    summaryExplanation = `Your business broke even in ${inputs.periodLabel}: total revenue (${metrics.totalRevenue.toFixed(
      2
    )}) equals total expenses (${metrics.totalExpenses.toFixed(2)}).`;
  } else {
    summaryExplanation = `Your business generated a net profit of ${metrics.netProfit.toFixed(
      2
    )} (${metrics.profitMargin?.toFixed(1)}% margin) in ${inputs.periodLabel}. Total revenue (${metrics.totalRevenue.toFixed(
      2
    )}) exceeded total expenses (${metrics.totalExpenses.toFixed(2)}).`;
  }
  const fallbackSuggestions = findings.slice(0, 4).map((f) => ({
    title: f.problemName,
    reason: f.explanation,
    actionSteps: [f.recommendedAction]
  }));
  if (metrics.status === "loss" && fallbackSuggestions.length < 3) {
    for (const driver of sortedCostDrivers.slice(0, 2)) {
      const pctOfExpenses = metrics.totalExpenses > 0 ? round2(driver.value / metrics.totalExpenses * 100) : 0;
      const title = `Reduce ${driver.label.replace(/^\w/, (c) => c.toUpperCase())}`;
      if (!fallbackSuggestions.some((s) => s.title.toLowerCase().includes(driver.label.split(" ")[0]))) {
        fallbackSuggestions.push({
          title,
          reason: `${driver.label.replace(/^\w/, (c) => c.toUpperCase())} totaled ${driver.value.toFixed(
            2
          )} (${pctOfExpenses.toFixed(1)}% of all costs), contributing directly to your ${Math.abs(
            metrics.netProfit
          ).toFixed(2)} net loss.`,
          actionSteps: [driver.action]
        });
      }
    }
  }
  if (fallbackSuggestions.length === 0) {
    fallbackSuggestions.push({
      title: "Maintain Healthy Margins",
      reason: `Measured figures show a positive ${metrics.profitMargin?.toFixed(1) ?? "0"}% net margin with controlled expenses.`,
      actionSteps: [
        "Continue tracking daily sales and category expenses weekly.",
        "Monitor fast-moving products so high-demand stock never runs out."
      ]
    });
  }
  return { summaryExplanation, findings, fallbackSuggestions };
}
function detectOwnerLossFindings(dataset) {
  const rev = round2(dataset.totalRevenue);
  const totalExpenses = round2(
    dataset.purchasingCost + dataset.operatingExpenses + dataset.discountsGiven + dataset.wastageCost
  );
  const accountingExpenses = round2(
    dataset.purchasingCost + dataset.operatingExpenses + dataset.wastageCost
  );
  const netProfit = round2(rev - accountingExpenses);
  const profitMargin = rev > 0 ? round2(netProfit / rev * 100) : null;
  const expenseRatio = rev > 0 ? round2(accountingExpenses / rev * 100) : null;
  const purchasingRatio = rev > 0 ? round2(dataset.purchasingCost / rev * 100) : null;
  const discountRatio = dataset.grossSalesBeforeDiscounts > 0 ? round2(dataset.discountsGiven / dataset.grossSalesBeforeDiscounts * 100) : null;
  const inventoryRatio = rev > 0 ? round2(dataset.unsoldInventoryValue / rev * 100) : null;
  const status = netProfit > 0.01 ? "profit" : netProfit < -0.01 ? "loss" : "breakeven";
  const metrics = {
    totalRevenue: rev,
    totalExpenses: accountingExpenses,
    netProfit,
    profitMargin,
    expenseRatio,
    purchasingRatio,
    discountRatio,
    inventoryRatio,
    status
  };
  const findings = [];
  if (dataset.purchasingCost > 0 && rev > 0 && purchasingRatio !== null && purchasingRatio >= 62) {
    findings.push({
      code: "HIGH_PURCHASING_COST",
      problemName: "High Purchasing Cost",
      severity: purchasingRatio >= 75 ? "High" : "Medium",
      area: "Procurement & Cost of Goods",
      explanation: `Purchasing cost (${dataset.currency} ${dataset.purchasingCost.toFixed(
        2
      )}) consumes ${purchasingRatio.toFixed(1)}% of sales revenue.`,
      financialImpact: round2(dataset.purchasingCost - rev * 0.55),
      recommendedAction: "Compare supplier quotes for top-selling products, review bulk order quantities, and raise prices slightly on underpriced items."
    });
  }
  if (dataset.operatingExpenses > 0 && rev > 0) {
    const opRatio = round2(dataset.operatingExpenses / rev * 100);
    if (opRatio >= 30) {
      findings.push({
        code: "HIGH_OPERATING_EXPENSES",
        problemName: "High Operating Expenses",
        severity: opRatio >= 45 ? "High" : "Medium",
        area: "Operating Overheads",
        explanation: `Non-purchasing operating expenses (${dataset.currency} ${dataset.operatingExpenses.toFixed(
          2
        )}) equal ${opRatio.toFixed(1)}% of revenue.`,
        financialImpact: round2(dataset.operatingExpenses - rev * 0.25),
        recommendedAction: "Review recurring overheads such as rent, electricity, and staffing shifts and set monthly category budgets."
      });
    }
  }
  if (dataset.monthlyFixedBudget && dataset.monthlyFixedBudget > 0 && dataset.operatingExpenses > 0) {
    const months = Math.max(1, dataset.monthCount || 1);
    const comparableMonthlyOp = dataset.periodKey === "monthly" ? dataset.operatingExpenses : round2(dataset.operatingExpenses / months);
    if ((dataset.periodKey === "monthly" || dataset.periodKey === "all" || !dataset.periodKey) && comparableMonthlyOp > dataset.monthlyFixedBudget) {
      const overage = round2(comparableMonthlyOp - dataset.monthlyFixedBudget);
      findings.push({
        code: "OVER_BUDGET_OPERATIONS",
        problemName: "Operating Expenses Exceed Monthly Budget",
        severity: overage >= dataset.monthlyFixedBudget * 0.25 ? "High" : "Medium",
        area: "Budget Discipline",
        explanation: months > 1 && dataset.periodKey !== "monthly" ? `Average monthly operating expenses (${dataset.currency} ${comparableMonthlyOp.toFixed(
          2
        )}/month across ${months} active months) exceeded your ${dataset.currency} ${dataset.monthlyFixedBudget.toFixed(
          2
        )} monthly budget by ${dataset.currency} ${overage.toFixed(2)}/month.` : `Operating expenses (${dataset.currency} ${comparableMonthlyOp.toFixed(
          2
        )}) exceeded your configured monthly budget (${dataset.currency} ${dataset.monthlyFixedBudget.toFixed(
          2
        )}) by ${dataset.currency} ${overage.toFixed(2)}.`,
        financialImpact: overage,
        recommendedAction: "Review recurring bills against your budget target and cap discretionary overheads for the rest of the month."
      });
    }
  }
  if (dataset.discountsGiven > 0 && discountRatio !== null && discountRatio >= 8) {
    findings.push({
      code: "EXCESSIVE_DISCOUNTS",
      problemName: "Excessive Discounts Reducing Margin",
      severity: discountRatio >= 15 ? "High" : "Medium",
      area: "Sales & Pricing",
      explanation: `Discounts totaled ${dataset.currency} ${dataset.discountsGiven.toFixed(
        2
      )} (${discountRatio.toFixed(1)}% of gross sales), directly lowering realized revenue.`,
      financialImpact: round2(dataset.discountsGiven),
      recommendedAction: "Limit steep discounts to clearance or slow-moving items rather than core daily sellers."
    });
  }
  if (dataset.wastageCost > 0) {
    findings.push({
      code: "INVENTORY_WASTAGE",
      problemName: "Recorded Inventory Wastage / Loss",
      severity: rev > 0 && dataset.wastageCost / rev >= 0.05 ? "High" : "Medium",
      area: "Inventory Control",
      explanation: `Recorded stock wastage or spoilage totaled ${dataset.currency} ${dataset.wastageCost.toFixed(
        2
      )} in ${dataset.periodLabel}.`,
      financialImpact: round2(dataset.wastageCost),
      recommendedAction: "Order perishable or short-shelf-life goods in smaller batches and apply First-In, First-Out (FIFO) shelf rotation."
    });
  }
  if (rev === 0 && (accountingExpenses > 0 || dataset.products.length > 0)) {
    findings.push({
      code: "LOW_SALES",
      problemName: "No Sales Recorded in Selected Period",
      severity: "High",
      area: "Sales Volume",
      explanation: `Zero sales were recorded during ${dataset.periodLabel} while expenses totaled ${dataset.currency} ${accountingExpenses.toFixed(
        2
      )}.`,
      financialImpact: round2(accountingExpenses),
      recommendedAction: "Check if daily sales entries are up to date, review store traffic, and promote top-demand items."
    });
  } else if (dataset.previousPeriodRevenue !== null && dataset.previousPeriodRevenue > 0 && rev < dataset.previousPeriodRevenue * 0.85) {
    const dropPct = round2(
      (dataset.previousPeriodRevenue - rev) / dataset.previousPeriodRevenue * 100
    );
    findings.push({
      code: "DECLINING_SALES",
      problemName: "Decreasing Sales Trend",
      severity: dropPct >= 25 ? "High" : "Medium",
      area: "Sales Performance",
      explanation: `Sales revenue (${dataset.currency} ${rev.toFixed(
        2
      )}) decreased by ${dropPct.toFixed(1)}% compared to the previous period (${dataset.currency} ${dataset.previousPeriodRevenue.toFixed(2)}).`,
      financialImpact: round2(dataset.previousPeriodRevenue - rev),
      recommendedAction: "Investigate which product categories dropped in volume, check stockouts on popular items, and refresh storefront visibility."
    });
  }
  const negativeMarginProducts = dataset.products.filter((p) => p.profitStatus === "negative");
  const lowMarginProducts = dataset.products.filter((p) => p.profitStatus === "low");
  if (negativeMarginProducts.length > 0) {
    const names = negativeMarginProducts.slice(0, 4).map((p) => p.name).join(", ");
    findings.push({
      code: "NEGATIVE_MARGIN_PRODUCTS",
      problemName: "Products Selling Below Cost",
      severity: "High",
      area: "Product Pricing",
      explanation: `${negativeMarginProducts.length} product(s) have a selling price lower than purchase price (${names}), causing a loss on every unit sold.`,
      financialImpact: round2(
        negativeMarginProducts.reduce(
          (sum, p) => sum + Math.abs(p.unitProfit) * Math.max(p.unitsSold, 1),
          0
        )
      ),
      recommendedAction: "Increase selling prices above purchase cost immediately or renegotiate supplier pricing for these items."
    });
  } else if (lowMarginProducts.length > 0) {
    const names = lowMarginProducts.slice(0, 4).map((p) => p.name).join(", ");
    findings.push({
      code: "LOW_PROFIT_MARGIN_PRODUCTS",
      problemName: "Low Profit Margin Products",
      severity: "Medium",
      area: "Product Pricing",
      explanation: `${lowMarginProducts.length} product(s) earn under 10% gross margin (${names}), which may not cover store rent and utilities.`,
      financialImpact: null,
      recommendedAction: "Review pricing or bundle low-margin items with higher-margin complementary products."
    });
  }
  const expenseEntries = Object.entries(dataset.expenseByCategory).filter(([cat, val]) => cat !== "Purchasing" && val > 0).sort((a, b) => b[1] - a[1]);
  if (expenseEntries.length > 0 && dataset.operatingExpenses > 0) {
    const [topCat, topAmount] = expenseEntries[0];
    const shareOfOp = round2(topAmount / dataset.operatingExpenses * 100);
    if (rev > 0 && topAmount / rev * 100 >= 15 || shareOfOp >= 40) {
      findings.push({
        code: "DOMINANT_EXPENSE_CATEGORY",
        problemName: `High ${topCat} Expenses`,
        severity: rev > 0 && topAmount / rev * 100 >= 25 ? "High" : "Medium",
        area: `Expense Category: ${topCat}`,
        explanation: `${topCat} (${dataset.currency} ${topAmount.toFixed(
          2
        )}) represents ${shareOfOp.toFixed(1)}% of all operating expenses${rev > 0 ? ` (${(topAmount / rev * 100).toFixed(1)}% of revenue)` : ""}.`,
        financialImpact: round2(topAmount),
        recommendedAction: `Audit ${topCat.toLowerCase()} bills for avoidable usage, contract renegotiation, or monthly spending limits.`
      });
    }
  }
  const slowMoving = dataset.products.filter((p) => p.isSlowMoving && p.stockQuantity > 0);
  if (slowMoving.length > 0) {
    const tiedUpValue = round2(slowMoving.reduce((sum, p) => sum + p.stockValue, 0));
    const names = slowMoving.slice(0, 4).map((p) => p.name).join(", ");
    findings.push({
      code: "SLOW_MOVING_INVENTORY",
      problemName: "Slow-Moving / Overstocked Inventory",
      severity: tiedUpValue > rev * 0.25 && rev > 0 ? "High" : "Medium",
      area: "Inventory Turnover",
      explanation: `${slowMoving.length} product(s) (${names}) have had minimal or no movement within ${dataset.slowMovingDays} days, tying up ${dataset.currency} ${tiedUpValue.toFixed(
        2
      )} in unsold stock.`,
      financialImpact: tiedUpValue,
      recommendedAction: "Stop restocking these slow-moving SKUs and run targeted clearance bundles to free up working capital."
    });
  }
  if (dataset.yearlyComparison && dataset.yearlyComparison.length >= 2) {
    const prevYr = dataset.yearlyComparison[dataset.yearlyComparison.length - 2];
    const currYr = dataset.yearlyComparison[dataset.yearlyComparison.length - 1];
    if (currYr.trend === "declined") {
      const profitDrop = round2(prevYr.profit - currYr.profit);
      findings.push({
        code: "YEAR_OVER_YEAR_DECLINE",
        problemName: `Year-over-Year Performance Decline (${prevYr.year} \u2192 ${currYr.year})`,
        severity: currYr.loss > prevYr.loss ? "High" : "Medium",
        area: "Multi-Year Performance",
        explanation: `Compared to ${prevYr.year} (${dataset.currency} ${prevYr.profit.toFixed(
          2
        )}), net performance in ${currYr.year} (${dataset.currency} ${currYr.profit.toFixed(
          2
        )}) decreased by ${dataset.currency} ${profitDrop.toFixed(2)}.`,
        financialImpact: profitDrop,
        recommendedAction: `Review year-over-year revenue and expense changes between ${prevYr.year} and ${currYr.year} to pinpoint rising supplier or overhead costs.`
      });
    }
  }
  const ownerCostDrivers = [
    { label: "purchasing costs", value: dataset.purchasingCost },
    { label: "operating expenses", value: dataset.operatingExpenses },
    { label: "inventory wastage", value: dataset.wastageCost }
  ].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  if (status === "loss" && rev > 0 && profitMargin !== null) {
    const lossAmount = round2(Math.abs(netProfit));
    const driverText = ownerCostDrivers.length > 0 ? ` Primary cost drivers: ${ownerCostDrivers.slice(0, 2).map(
      (d) => `${d.label} (${dataset.currency} ${d.value.toFixed(2)}, ${round2(
        d.value / rev * 100
      ).toFixed(1)}% of revenue)`
    ).join(" and ")}.` : "";
    findings.push({
      code: "OVERALL_OPERATING_LOSS",
      problemName: "Negative Profit Margin (Net Loss)",
      severity: profitMargin <= -15 ? "High" : "Medium",
      area: "Overall Profitability",
      explanation: `Accounted costs (${dataset.currency} ${accountingExpenses.toFixed(
        2
      )}) exceed sales revenue (${dataset.currency} ${rev.toFixed(
        2
      )}) by ${dataset.currency} ${lossAmount.toFixed(2)} (${profitMargin.toFixed(
        1
      )}% net margin).${driverText}`,
      financialImpact: lossAmount,
      recommendedAction: `Reduce total spending or lift sales revenue by at least ${dataset.currency} ${lossAmount.toFixed(
        2
      )} to reach breakeven, starting with ${ownerCostDrivers[0]?.label || "your largest expense category"}.`
    });
  }
  let summaryExplanation = "";
  if (status === "loss") {
    const topDriversNote = ownerCostDrivers.length > 0 ? ` Main cost drivers: ${ownerCostDrivers.slice(0, 2).map((d) => `${d.label} (${dataset.currency} ${d.value.toFixed(2)})`).join(" and ")}.` : "";
    summaryExplanation = `${dataset.businessName} is operating at a net loss of ${dataset.currency} ${Math.abs(
      netProfit
    ).toFixed(2)} for ${dataset.periodLabel}. Total accounted costs (${dataset.currency} ${accountingExpenses.toFixed(2)}) exceed revenue (${dataset.currency} ${rev.toFixed(
      2
    )}).${topDriversNote}`;
  } else if (status === "breakeven") {
    summaryExplanation = `${dataset.businessName} is at breakeven for ${dataset.periodLabel} with revenue matching expenses (${dataset.currency} ${rev.toFixed(
      2
    )}).`;
  } else {
    summaryExplanation = `${dataset.businessName} achieved a net profit of ${dataset.currency} ${netProfit.toFixed(
      2
    )} (${profitMargin?.toFixed(1)}% margin) for ${dataset.periodLabel}.`;
  }
  const fallbackSuggestions = findings.slice(0, 5).map((f) => ({
    title: f.problemName,
    reason: f.explanation,
    actionSteps: [f.recommendedAction]
  }));
  if (fallbackSuggestions.length === 0) {
    fallbackSuggestions.push({
      title: "Operations Look Balanced",
      reason: `Measured figures for ${dataset.periodLabel} show healthy margins and no severe cost anomalies.`,
      actionSteps: [
        "Keep logging daily sales and expenses consistently.",
        "Monitor low-stock alerts so fast-moving items stay available."
      ]
    });
  }
  void totalExpenses;
  return { metrics, summaryExplanation, findings, fallbackSuggestions };
}

// server/services/financialAnalysisService.ts
function round22(n) {
  return Math.round(n * 100) / 100;
}
async function buildOwnerFinancialSnapshot(business, period, startDateStr, endDateStr) {
  const { startDate, endDate, label } = parseDateRange(period, startDateStr, endDateStr);
  const saleFilter = { businessId: business._id };
  const expenseFilter = { businessId: business._id };
  const wastageFilter = {
    businessId: business._id,
    type: "wastage"
  };
  if (startDate && endDate) {
    saleFilter.saleDate = { $gte: startDate, $lte: endDate };
    expenseFilter.expenseDate = { $gte: startDate, $lte: endDate };
    wastageFilter.transactionDate = { $gte: startDate, $lte: endDate };
  }
  const [sales, expenses, products, wastageTxns, allYearSales, allYearExpenses, allYearWastage] = await Promise.all([
    Sale.find(saleFilter).sort({ saleDate: -1 }).lean(),
    Expense.find(expenseFilter).sort({ expenseDate: -1 }).lean(),
    Product.find({ businessId: business._id }).sort({ name: 1 }).lean(),
    InventoryTransaction.find(wastageFilter).sort({ transactionDate: -1 }).lean(),
    Sale.find({ businessId: business._id }).select("totalAmount costPrice quantity saleDate").lean(),
    Expense.find({ businessId: business._id }).select("amount category expenseDate").lean(),
    InventoryTransaction.find({ businessId: business._id, type: "wastage" }).select("quantityChange unitCost transactionDate").lean()
  ]);
  let previousPeriodRevenue = null;
  if (startDate && endDate) {
    const durationMs = endDate.getTime() - startDate.getTime();
    const prevEnd = new Date(startDate.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - durationMs);
    const prevSales = await Sale.find({
      businessId: business._id,
      saleDate: { $gte: prevStart, $lte: prevEnd }
    }).lean();
    if (prevSales.length > 0) {
      previousPeriodRevenue = round22(
        prevSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0)
      );
    }
  }
  const totalRevenue = round22(sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0));
  const discountsGiven = round22(sales.reduce((sum, s) => sum + (s.discount || 0), 0));
  const grossSalesBeforeDiscounts = round22(totalRevenue + discountsGiven);
  const soldCogs = round22(
    sales.reduce((sum, s) => sum + (s.costPrice || 0) * (s.quantity || 1), 0)
  );
  const expenseByCategory = {};
  let purchasingExpenses = 0;
  let operatingExpenses = 0;
  for (const exp of expenses) {
    const amt = round22(exp.amount || 0);
    expenseByCategory[exp.category] = round22((expenseByCategory[exp.category] || 0) + amt);
    if (exp.category === "Purchasing") {
      purchasingExpenses = round22(purchasingExpenses + amt);
    } else {
      operatingExpenses = round22(operatingExpenses + amt);
    }
  }
  let purchasingCost = 0;
  let purchasingSource = "none";
  if (purchasingExpenses > 0) {
    purchasingCost = purchasingExpenses;
    purchasingSource = "purchasing_expenses";
  } else if (soldCogs > 0) {
    purchasingCost = soldCogs;
    purchasingSource = "sold_cogs";
  }
  const wastageCost = round22(
    wastageTxns.reduce(
      (sum, t) => sum + Math.abs(t.quantityChange || 0) * (t.unitCost || 0),
      0
    )
  );
  const yearBuckets = /* @__PURE__ */ new Map();
  const ensureYearBucket = (year) => {
    let bucket = yearBuckets.get(year);
    if (!bucket) {
      bucket = { revenue: 0, purchasingExp: 0, otherExp: 0, soldCogs: 0, wastage: 0 };
      yearBuckets.set(year, bucket);
    }
    return bucket;
  };
  for (const s of allYearSales) {
    const yr = new Date(s.saleDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    b.revenue = round22(b.revenue + (s.totalAmount || 0));
    b.soldCogs = round22(b.soldCogs + (s.costPrice || 0) * (s.quantity || 1));
  }
  for (const e of allYearExpenses) {
    const yr = new Date(e.expenseDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    if (e.category === "Purchasing") {
      b.purchasingExp = round22(b.purchasingExp + (e.amount || 0));
    } else {
      b.otherExp = round22(b.otherExp + (e.amount || 0));
    }
  }
  for (const w of allYearWastage) {
    const yr = new Date(w.transactionDate).toISOString().slice(0, 4);
    const b = ensureYearBucket(yr);
    b.wastage = round22(b.wastage + Math.abs(w.quantityChange || 0) * (w.unitCost || 0));
  }
  const yearlyComparison = computeYearlyComparison(
    Array.from(yearBuckets.entries()).map(([year, b]) => ({
      year,
      revenue: b.revenue,
      expenses: round22(
        (b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs) + b.otherExp + b.wastage
      )
    }))
  );
  const activeMonths = /* @__PURE__ */ new Set();
  for (const s of sales) {
    activeMonths.add(new Date(s.saleDate).toISOString().slice(0, 7));
  }
  for (const e of expenses) {
    activeMonths.add(new Date(e.expenseDate).toISOString().slice(0, 7));
  }
  const slowMovingCutoff = /* @__PURE__ */ new Date();
  slowMovingCutoff.setDate(slowMovingCutoff.getDate() - (business.slowMovingDays || 30));
  const productDiagnostics = products.map((p) => {
    const unitProfit = round22(p.sellingPrice - p.purchasePrice);
    const marginPercent = p.sellingPrice > 0 ? round22(unitProfit / p.sellingPrice * 100) : null;
    const profitStatus = unitProfit < 0 ? "negative" : marginPercent !== null && marginPercent < 10 ? "low" : "positive";
    const stockValue = round22(p.stockQuantity * p.purchasePrice);
    const isLowStock = p.stockQuantity <= (p.reorderLevel || business.lowStockThreshold || 10);
    const isSlowMoving = p.stockQuantity > 0 && (p.unitsSold === 0 || (p.lastSoldAt ? new Date(p.lastSoldAt) < slowMovingCutoff : true));
    return {
      _id: String(p._id),
      name: p.name,
      category: p.category,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      stockQuantity: p.stockQuantity,
      reorderLevel: p.reorderLevel,
      unitsSold: p.unitsSold,
      lastSoldAt: p.lastSoldAt || null,
      unitProfit,
      marginPercent,
      profitStatus,
      stockValue,
      isLowStock,
      isSlowMoving
    };
  });
  const unsoldInventoryValue = round22(
    productDiagnostics.reduce((sum, p) => sum + p.stockValue, 0)
  );
  const dataset = {
    businessName: business.name,
    businessCategory: business.category,
    periodLabel: label,
    periodKey: period || "all",
    monthCount: Math.max(1, activeMonths.size),
    monthlyFixedBudget: business.monthlyFixedBudget || 0,
    currency: business.currency || "USD",
    totalRevenue,
    grossSalesBeforeDiscounts,
    previousPeriodRevenue,
    purchasingCost,
    purchasingSource,
    operatingExpenses,
    expenseByCategory,
    discountsGiven,
    wastageCost,
    unsoldInventoryValue,
    products: productDiagnostics,
    slowMovingDays: business.slowMovingDays || 30,
    yearlyComparison
  };
  const detection = detectOwnerLossFindings(dataset);
  const monthlyMap = /* @__PURE__ */ new Map();
  for (const s of sales) {
    const d = new Date(s.saleDate);
    const key = period === "daily" || period === "weekly" ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 7);
    const entry = monthlyMap.get(key) || { period: key, revenue: 0, expenses: 0, profit: 0 };
    entry.revenue = round22(entry.revenue + s.totalAmount);
    monthlyMap.set(key, entry);
  }
  for (const e of expenses) {
    const d = new Date(e.expenseDate);
    const key = period === "daily" || period === "weekly" ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 7);
    const entry = monthlyMap.get(key) || { period: key, revenue: 0, expenses: 0, profit: 0 };
    entry.expenses = round22(entry.expenses + e.amount);
    monthlyMap.set(key, entry);
  }
  const timeSeries = Array.from(monthlyMap.values()).sort((a, b) => a.period.localeCompare(b.period)).map((item) => ({
    ...item,
    profit: round22(item.revenue - item.expenses)
  }));
  const expenseDistribution = Object.entries(expenseByCategory).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  const productPerformance = [...productDiagnostics].sort((a, b) => b.unitsSold * b.unitProfit - a.unitsSold * a.unitProfit).slice(0, 8).map((p) => ({
    name: p.name,
    unitsSold: p.unitsSold,
    estimatedProfit: round22(p.unitsSold * p.unitProfit),
    unitProfit: p.unitProfit,
    stockQuantity: p.stockQuantity
  }));
  const recentTransactions = [
    ...sales.slice(0, 6).map((s) => ({
      id: String(s._id),
      kind: "sale",
      title: s.itemName,
      subtitle: `${s.quantity} units \xB7 ${s.paymentMethod}`,
      amount: s.totalAmount,
      date: s.saleDate
    })),
    ...expenses.slice(0, 6).map((e) => ({
      id: String(e._id),
      kind: "expense",
      title: e.title,
      subtitle: e.category,
      amount: e.amount,
      date: e.expenseDate
    }))
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 8);
  return {
    business: {
      _id: String(business._id),
      name: business.name,
      category: business.category,
      location: business.location,
      currency: business.currency || "USD",
      isDemo: business.isDemo
    },
    periodLabel: label,
    overview: {
      totalRevenue: detection.metrics.totalRevenue,
      totalExpenses: detection.metrics.totalExpenses,
      netProfit: detection.metrics.netProfit,
      profitMargin: detection.metrics.profitMargin,
      expenseRatio: detection.metrics.expenseRatio,
      purchasingCost,
      purchasingSource,
      soldCogs,
      operatingExpenses,
      discountsGiven,
      wastageCost,
      unsoldInventoryValue,
      totalProducts: productDiagnostics.length,
      lowStockCount: productDiagnostics.filter((p) => p.isLowStock).length,
      slowMovingCount: productDiagnostics.filter((p) => p.isSlowMoving).length,
      status: detection.metrics.status
    },
    summaryExplanation: detection.summaryExplanation,
    findings: detection.findings,
    fallbackSuggestions: detection.fallbackSuggestions,
    charts: {
      timeSeries,
      yearlyComparison,
      expenseDistribution,
      productPerformance
    },
    products: productDiagnostics,
    recentTransactions,
    counts: {
      salesCount: sales.length,
      expensesCount: expenses.length
    }
  };
}

// server/services/historicalTrendService.ts
var MIN_TREND_MONTHS = 2;
var MIN_FORECAST_MONTHS = 4;
var MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
function round23(n) {
  return Math.round(n * 100) / 100;
}
function fmtMoney(n, currency) {
  return `${currency} ${round23(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}
function addMonths(ym, offset) {
  const [yStr, mStr] = ym.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function computeLinearRegression(values) {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] || 0, rSquared: 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, rSquared: 0 };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * i;
    ssTot += (values[i] - meanY) ** 2;
    ssRes += (values[i] - predicted) ** 2;
  }
  const rSquared = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  return {
    slope: round23(slope),
    intercept: round23(intercept),
    rSquared: Math.round(rSquared * 1e3) / 1e3
  };
}
function countTrailingConsecutive(series, predicate) {
  let count = 0;
  for (let i = series.length - 1; i >= 1; i--) {
    if (predicate(series[i], series[i - 1])) {
      count++;
    } else {
      break;
    }
  }
  return count;
}
function evaluateHistoricalTrends(params) {
  const { currency, products } = params;
  const monthlySeries = [...params.monthlySeries].sort((a, b) => a.month.localeCompare(b.month));
  const yearlySeries = [...params.yearlySeries].sort((a, b) => a.year.localeCompare(b.year));
  const n = monthlySeries.length;
  const firstMonth = n > 0 ? monthlySeries[0].month : null;
  const lastMonth = n > 0 ? monthlySeries[n - 1].month : null;
  const fullRangeLabel = firstMonth && lastMonth ? firstMonth === lastMonth ? firstMonth : `${firstMonth} to ${lastMonth} (${n} months)` : "No recorded months";
  const lossMonths = monthlySeries.filter((m) => m.isLossMonth);
  let consecutiveLossMonths = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (monthlySeries[i].isLossMonth) consecutiveLossMonths++;
    else break;
  }
  const calendarLossMap = /* @__PURE__ */ new Map();
  for (const m of lossMonths) {
    const [yr, moStr] = m.month.split("-");
    const moIdx = Number(moStr) - 1;
    if (moIdx >= 0 && moIdx < 12) {
      const yrs = calendarLossMap.get(moIdx) || [];
      if (!yrs.includes(yr)) yrs.push(yr);
      calendarLossMap.set(moIdx, yrs);
    }
  }
  const recurringLossMonths = Array.from(calendarLossMap.entries()).filter(([, yrs]) => yrs.length >= 2).map(([moIdx, yrs]) => ({
    monthName: MONTH_NAMES[moIdx],
    lossOccurrences: yrs.length,
    years: yrs.sort()
  }));
  const negativeMarginProducts = products.filter((p) => p.unitProfit < 0);
  const lowMarginProducts = products.filter(
    (p) => p.unitProfit >= 0 && p.marginPercent !== null && p.marginPercent < 10
  );
  const trendSignals = [];
  const warnings = [];
  if (n >= MIN_TREND_MONTHS) {
    const first = monthlySeries[0];
    const last = monthlySeries[n - 1];
    const prev = monthlySeries[n - 2];
    const revChangePct = prev.revenue > 0 ? round23((last.revenue - prev.revenue) / prev.revenue * 100) : null;
    const revSpanChangePct = first.revenue > 0 ? round23((last.revenue - first.revenue) / first.revenue * 100) : null;
    const expChangePct = prev.totalExpenses > 0 ? round23((last.totalExpenses - prev.totalExpenses) / prev.totalExpenses * 100) : null;
    const expSpanChangePct = first.totalExpenses > 0 ? round23((last.totalExpenses - first.totalExpenses) / first.totalExpenses * 100) : null;
    const revReg = computeLinearRegression(monthlySeries.map((m) => m.revenue));
    const expReg = computeLinearRegression(monthlySeries.map((m) => m.totalExpenses));
    const consecExpRise = countTrailingConsecutive(
      monthlySeries,
      (c, p) => c.totalExpenses > p.totalExpenses + 0.01
    );
    const consecRevDrop = countTrailingConsecutive(
      monthlySeries,
      (c, p) => c.revenue < p.revenue - 0.01
    );
    const consecMarginDrop = countTrailingConsecutive(
      monthlySeries,
      (c, p) => c.profitMargin !== null && p.profitMargin !== null && c.profitMargin < p.profitMargin - 0.5
    );
    const revDir = revReg.slope < -1 && (revSpanChangePct === null || revSpanChangePct <= -5) ? "worsening" : revReg.slope > 1 && (revSpanChangePct === null || revSpanChangePct >= 5) ? "improving" : "stable";
    trendSignals.push({
      id: "revenue_trend",
      label: "Revenue Trend",
      direction: revDir,
      summary: revSpanChangePct !== null ? `Revenue moved from ${fmtMoney(first.revenue, currency)} (${first.month}) to ${fmtMoney(last.revenue, currency)} (${last.month}), a ${revSpanChangePct >= 0 ? "+" : ""}${revSpanChangePct.toFixed(1)}% change.` : `Latest monthly revenue is ${fmtMoney(last.revenue, currency)} (${last.month}).`,
      periodUsed: fullRangeLabel,
      changePct: revSpanChangePct
    });
    const expDir = expReg.slope > 1 && (expSpanChangePct === null || expSpanChangePct >= 5) ? "worsening" : expReg.slope < -1 && (expSpanChangePct === null || expSpanChangePct <= -5) ? "improving" : "stable";
    trendSignals.push({
      id: "expense_trend",
      label: "Operating & Total Expense Trend",
      direction: expDir,
      summary: expSpanChangePct !== null ? `Total expenses moved from ${fmtMoney(first.totalExpenses, currency)} (${first.month}) to ${fmtMoney(last.totalExpenses, currency)} (${last.month}), a ${expSpanChangePct >= 0 ? "+" : ""}${expSpanChangePct.toFixed(1)}% change.` : `Latest monthly expenses are ${fmtMoney(last.totalExpenses, currency)} (${last.month}).`,
      periodUsed: fullRangeLabel,
      changePct: expSpanChangePct
    });
    const marginDelta = first.profitMargin !== null && last.profitMargin !== null ? round23(last.profitMargin - first.profitMargin) : null;
    trendSignals.push({
      id: "margin_trend",
      label: "Profit Margin Trend",
      direction: marginDelta === null ? "insufficient_data" : marginDelta <= -3 ? "worsening" : marginDelta >= 3 ? "improving" : "stable",
      summary: marginDelta !== null && first.profitMargin !== null && last.profitMargin !== null ? `Net margin shifted from ${first.profitMargin.toFixed(1)}% (${first.month}) to ${last.profitMargin.toFixed(1)}% (${last.month}) (${marginDelta >= 0 ? "+" : ""}${marginDelta.toFixed(1)} pts).` : "Margin comparison unavailable due to zero revenue in baseline or latest month.",
      periodUsed: fullRangeLabel,
      changePct: marginDelta
    });
    if (consecExpRise >= 2 || n >= 3 && expSpanChangePct !== null && expSpanChangePct >= 15 && expReg.slope > 0) {
      const startIdx = Math.max(0, n - 1 - Math.max(consecExpRise, 2));
      const basePt = monthlySeries[startIdx];
      const deltaAmt = round23(last.totalExpenses - basePt.totalExpenses);
      const deltaPct = basePt.totalExpenses > 0 ? round23(deltaAmt / basePt.totalExpenses * 100) : null;
      const severity = consecExpRise >= 3 || deltaPct !== null && deltaPct >= 25 ? "High" : "Medium";
      warnings.push({
        code: "TREND_INCREASING_EXPENSES",
        title: "Continuously Increasing Expenses",
        detectedIssue: `Total monthly expenses have climbed${consecExpRise >= 2 ? ` for ${consecExpRise + 1} consecutive months` : " significantly across recent records"}.`,
        supportingValues: `${basePt.month}: ${fmtMoney(basePt.totalExpenses, currency)} \u2192 ${last.month}: ${fmtMoney(last.totalExpenses, currency)} (+${fmtMoney(deltaAmt, currency)}${deltaPct !== null ? `, +${deltaPct.toFixed(1)}%` : ""})`,
        supportingMetrics: {
          baselineExpenses: basePt.totalExpenses,
          latestExpenses: last.totalExpenses,
          consecutiveIncreases: consecExpRise,
          changePct: deltaPct
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason: consecExpRise >= 2 ? `Triggered because expenses rose strictly month-over-month for ${consecExpRise + 1} consecutive periods.` : `Triggered because expenses grew ${deltaPct?.toFixed(1)}% (threshold \u2265 15%) with positive slope (${expReg.slope.toFixed(2)}/mo).`,
        severity,
        suggestedAction: "Audit the top expense categories across these months (rent, utilities, purchasing, salaries) and set a hard monthly spending cap before margins turn negative."
      });
    }
    if (consecRevDrop >= 2 || revChangePct !== null && revChangePct <= -15 || n >= 3 && revSpanChangePct !== null && revSpanChangePct <= -15 && revReg.slope < 0) {
      const startIdx = consecRevDrop >= 2 ? Math.max(0, n - 1 - consecRevDrop) : Math.max(0, n - 2);
      const basePt = monthlySeries[startIdx];
      const dropAmt = round23(basePt.revenue - last.revenue);
      const dropPct = basePt.revenue > 0 ? round23(dropAmt / basePt.revenue * 100) : null;
      const severity = consecRevDrop >= 3 || dropPct !== null && dropPct >= 25 ? "High" : "Medium";
      warnings.push({
        code: "TREND_DECLINING_REVENUE",
        title: "Declining Sales Revenue",
        detectedIssue: consecRevDrop >= 2 ? `Sales revenue has declined for ${consecRevDrop + 1} consecutive months.` : `Sales revenue dropped sharply compared to the prior period.`,
        supportingValues: `${basePt.month}: ${fmtMoney(basePt.revenue, currency)} \u2192 ${last.month}: ${fmtMoney(last.revenue, currency)} (-${fmtMoney(dropAmt, currency)}${dropPct !== null ? `, -${dropPct.toFixed(1)}%` : ""})`,
        supportingMetrics: {
          baselineRevenue: basePt.revenue,
          latestRevenue: last.revenue,
          consecutiveDrops: consecRevDrop,
          dropPct
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason: consecRevDrop >= 2 ? `Triggered because monthly revenue declined consecutively over ${consecRevDrop + 1} months.` : `Triggered because revenue fell ${dropPct?.toFixed(1)}% (threshold \u2265 15% drop).`,
        severity,
        suggestedAction: "Identify which product lines dropped in sales volume, verify whether popular items are out of stock, and run targeted retention campaigns."
      });
    }
    if (expSpanChangePct !== null && revSpanChangePct !== null && expSpanChangePct - revSpanChangePct >= 10 && last.totalExpenses > first.totalExpenses) {
      const gapPts = round23(expSpanChangePct - revSpanChangePct);
      warnings.push({
        code: "TREND_EXPENSES_OUTPACING_REVENUE",
        title: "Expenses Increasing Faster Than Revenue",
        detectedIssue: `Expense growth (+${expSpanChangePct.toFixed(1)}%) outpaced revenue growth (${revSpanChangePct >= 0 ? "+" : ""}${revSpanChangePct.toFixed(1)}%) by ${gapPts.toFixed(1)} percentage points.`,
        supportingValues: `Revenue: ${fmtMoney(first.revenue, currency)} \u2192 ${fmtMoney(last.revenue, currency)} | Expenses: ${fmtMoney(first.totalExpenses, currency)} \u2192 ${fmtMoney(last.totalExpenses, currency)}`,
        supportingMetrics: {
          revenueChangePct: revSpanChangePct,
          expenseChangePct: expSpanChangePct,
          growthGapPct: gapPts
        },
        comparisonPeriod: `${first.month} vs ${last.month}`,
        triggerReason: `Triggered because expense percentage growth exceeded revenue percentage growth by ${gapPts.toFixed(1)} points (threshold \u2265 10 pts).`,
        severity: gapPts >= 25 ? "High" : "Medium",
        suggestedAction: "Review supplier cost increases and fixed overhead ratios. Re-price core SKUs or trim variable overheads so cost growth aligns with sales."
      });
    }
    if (consecMarginDrop >= 2 || marginDelta !== null && marginDelta <= -8) {
      const startIdx = consecMarginDrop >= 2 ? Math.max(0, n - 1 - consecMarginDrop) : 0;
      const basePt = monthlySeries[startIdx];
      const baseM = basePt.profitMargin ?? 0;
      const lastM = last.profitMargin ?? 0;
      const mDrop = round23(baseM - lastM);
      warnings.push({
        code: "TREND_DECREASING_MARGIN",
        title: "Profit Margins Consistently Decreasing",
        detectedIssue: `Net profit margin fell by ${mDrop.toFixed(1)} percentage points over the comparison window.`,
        supportingValues: `${basePt.month}: ${baseM.toFixed(1)}% \u2192 ${last.month}: ${lastM.toFixed(1)}% (-${mDrop.toFixed(1)} percentage points)`,
        supportingMetrics: {
          baselineMargin: baseM,
          latestMargin: lastM,
          marginDropPoints: mDrop,
          consecutiveDrops: consecMarginDrop
        },
        comparisonPeriod: `${basePt.month} to ${last.month}`,
        triggerReason: consecMarginDrop >= 2 ? `Triggered because net profit margin compressed across ${consecMarginDrop + 1} consecutive months.` : `Triggered because net margin fell ${mDrop.toFixed(1)} percentage points (threshold \u2265 8 pts).`,
        severity: lastM < 0 || mDrop >= 15 ? "High" : "Medium",
        suggestedAction: "Limit blanket discounts, adjust selling prices on thin-margin items, and negotiate better wholesale rates."
      });
    }
    const wastageMonths = monthlySeries.filter((m) => m.wastageCost > 0);
    if (wastageMonths.length >= 2) {
      const prevW = wastageMonths[wastageMonths.length - 2];
      const lastW = wastageMonths[wastageMonths.length - 1];
      if (lastW.wastageCost > prevW.wastageCost * 1.15) {
        const wPct = round23((lastW.wastageCost - prevW.wastageCost) / prevW.wastageCost * 100);
        warnings.push({
          code: "TREND_INCREASING_WASTAGE",
          title: "Increasing Inventory Wastage Cost",
          detectedIssue: `Recorded inventory wastage/spoilage cost rose by ${wPct.toFixed(1)}% compared to the prior month with wastage.`,
          supportingValues: `${prevW.month}: ${fmtMoney(prevW.wastageCost, currency)} \u2192 ${lastW.month}: ${fmtMoney(lastW.wastageCost, currency)} (+${fmtMoney(lastW.wastageCost - prevW.wastageCost, currency)})`,
          supportingMetrics: {
            previousWastage: prevW.wastageCost,
            latestWastage: lastW.wastageCost,
            increasePct: wPct
          },
          comparisonPeriod: `${prevW.month} vs ${lastW.month}`,
          triggerReason: `Triggered because wastage cost increased by ${wPct.toFixed(1)}% (threshold > 15%).`,
          severity: wPct >= 40 ? "High" : "Medium",
          suggestedAction: "Reduce order batch sizes for perishable SKUs, enforce FIFO shelf rotation, and run early markdowns before expiry."
        });
      }
    }
    void expChangePct;
  } else {
    trendSignals.push({
      id: "insufficient_history",
      label: "Historical Trend Coverage",
      direction: "insufficient_data",
      summary: n === 0 ? "No dated sales or expense records found yet. Log transactions across at least 2 distinct months to activate trend detection." : `Only 1 month (${firstMonth}) of records is available. Add transactions in at least 1 additional month to detect trends.`,
      periodUsed: fullRangeLabel,
      changePct: null
    });
  }
  if (lossMonths.length >= 2) {
    const totalCumulativeLoss = round23(lossMonths.reduce((sum, m) => sum + m.loss, 0));
    const recentLossLabels = lossMonths.slice(-4).map((m) => `${m.month} (-${fmtMoney(m.loss, currency)})`).join(", ");
    warnings.push({
      code: "TREND_REPEATED_LOSSES",
      title: consecutiveLossMonths >= 2 ? `Repeated Consecutive Monthly Losses (${consecutiveLossMonths} Months)` : `Repeated Monthly Losses (${lossMonths.length} of ${n} Months)`,
      detectedIssue: consecutiveLossMonths >= 2 ? `The business has operated at a net loss for ${consecutiveLossMonths} straight months.` : `The business recorded net losses in ${lossMonths.length} out of ${n} recorded months.`,
      supportingValues: `Cumulative loss: ${fmtMoney(totalCumulativeLoss, currency)} | Recent loss months: ${recentLossLabels}`,
      supportingMetrics: {
        lossMonthCount: lossMonths.length,
        totalMonths: n,
        consecutiveLossMonths,
        cumulativeLoss: totalCumulativeLoss
      },
      comparisonPeriod: fullRangeLabel,
      triggerReason: `Triggered because net profit was negative in ${lossMonths.length} months (threshold \u2265 2 loss months).`,
      severity: consecutiveLossMonths >= 3 || lossMonths.length >= 4 ? "High" : "Medium",
      suggestedAction: "Build an immediate breakeven recovery plan: freeze non-essential spending, clear slow-moving inventory for cash, and review supplier contracts."
    });
  }
  if (negativeMarginProducts.length > 0) {
    const names = negativeMarginProducts.slice(0, 4).map((p) => `${p.name} (${fmtMoney(p.unitProfit, currency)}/unit)`).join(", ");
    const estimatedLoss = round23(
      negativeMarginProducts.reduce(
        (sum, p) => sum + Math.abs(p.unitProfit) * Math.max(p.unitsSold, 1),
        0
      )
    );
    warnings.push({
      code: "TREND_NEGATIVE_MARGIN_PRODUCTS",
      title: "Products Generating Negative Margins",
      detectedIssue: `${negativeMarginProducts.length} product(s) are priced below purchase cost, creating a guaranteed loss on every unit sold.`,
      supportingValues: `Affected items: ${names} | Estimated impact: ${fmtMoney(estimatedLoss, currency)}`,
      supportingMetrics: {
        productCount: negativeMarginProducts.length,
        estimatedImpact: estimatedLoss
      },
      comparisonPeriod: "Current active product catalog",
      triggerReason: "Triggered because sellingPrice < purchasePrice for one or more products.",
      severity: "High",
      suggestedAction: "Raise selling prices above unit purchase cost immediately or renegotiate supplier purchase rates before selling remaining stock."
    });
  }
  if (yearlySeries.length >= 2) {
    const prevYr = yearlySeries[yearlySeries.length - 2];
    const currYr = yearlySeries[yearlySeries.length - 1];
    if (currYr.trend === "declined") {
      const diff = round23(prevYr.profit - currYr.profit);
      warnings.push({
        code: "TREND_MULTI_YEAR_DETERIORATION",
        title: `Annual Financial Deterioration (${prevYr.year} \u2192 ${currYr.year})`,
        detectedIssue: `Annual net earnings declined from ${prevYr.year} to ${currYr.year}${currYr.gapYears.length > 0 ? ` (note: no records for ${currYr.gapYears.join(", ")})` : ""}.`,
        supportingValues: `${prevYr.year} Net: ${fmtMoney(prevYr.profit, currency)} \u2192 ${currYr.year} Net: ${fmtMoney(currYr.profit, currency)} (-${fmtMoney(diff, currency)})`,
        supportingMetrics: {
          previousYearProfit: prevYr.profit,
          currentYearProfit: currYr.profit,
          profitDrop: diff
        },
        comparisonPeriod: `${prevYr.year} vs ${currYr.year}`,
        triggerReason: `Triggered because ${currYr.year} net profit was lower than ${prevYr.year} net profit.`,
        severity: currYr.loss > prevYr.loss ? "High" : "Low",
        suggestedAction: `Compare full-year ${currYr.year} revenue and overhead categories against ${prevYr.year} to reverse recurring annual profit erosion.`
      });
    }
  }
  let forecast;
  if (n < MIN_FORECAST_MONTHS) {
    forecast = {
      available: false,
      method: "Ordinary Least Squares (OLS) Linear Trend Extrapolation",
      minimumMonthsRequired: MIN_FORECAST_MONTHS,
      monthsAvailable: n,
      dataPeriodUsed: firstMonth && lastMonth ? `${firstMonth} to ${lastMonth}` : null,
      reliabilityNote: "Forecasts are withheld until enough real historical months exist to prevent misleading predictions.",
      reasonUnavailable: `Insufficient historical data for forecasting. ProfitLens requires at least ${MIN_FORECAST_MONTHS} distinct months of recorded transactions; currently ${n} month(s) are available.`,
      points: []
    };
  } else {
    const revReg = computeLinearRegression(monthlySeries.map((m) => m.revenue));
    const expReg = computeLinearRegression(monthlySeries.map((m) => m.totalExpenses));
    const profitReg = computeLinearRegression(monthlySeries.map((m) => m.netProfit));
    const points = [1, 2, 3].map((step) => {
      const idx = n - 1 + step;
      const projectedRevenue = round23(Math.max(0, revReg.intercept + revReg.slope * idx));
      const projectedExpenses = round23(Math.max(0, expReg.intercept + expReg.slope * idx));
      const projectedNetProfit = round23(projectedRevenue - projectedExpenses);
      const projectedMargin = projectedRevenue > 0 ? round23(projectedNetProfit / projectedRevenue * 100) : null;
      return {
        month: addMonths(lastMonth, step),
        projectedRevenue,
        projectedExpenses,
        projectedNetProfit,
        projectedMargin,
        isForecast: true
      };
    });
    const avgR2 = (revReg.rSquared + expReg.rSquared) / 2;
    const fitLabel = avgR2 >= 0.7 ? "strong linear fit" : avgR2 >= 0.4 ? "moderate linear fit" : "low linear fit (high volatility)";
    forecast = {
      available: true,
      method: "Ordinary Least Squares (OLS) Linear Trend Extrapolation",
      minimumMonthsRequired: MIN_FORECAST_MONTHS,
      monthsAvailable: n,
      dataPeriodUsed: `${firstMonth} to ${lastMonth} (${n} months)`,
      reliabilityNote: `Statistical trend projection based on ${n} actual historical months (${fitLabel}, Revenue R\xB2=${revReg.rSquared}, Expense R\xB2=${expReg.rSquared}). Projections illustrate current trajectory only and are not guaranteed future outcomes.`,
      revenueSlopePerMonth: revReg.slope,
      expenseSlopePerMonth: expReg.slope,
      profitSlopePerMonth: profitReg.slope,
      revenueRSquared: revReg.rSquared,
      expenseRSquared: expReg.rSquared,
      points
    };
  }
  return {
    currency,
    dataCoverage: {
      totalMonths: n,
      totalYears: yearlySeries.length,
      firstMonth,
      lastMonth,
      lossMonthCount: lossMonths.length,
      consecutiveLossMonths,
      hasSufficientTrendData: n >= MIN_TREND_MONTHS,
      hasSufficientForecastData: n >= MIN_FORECAST_MONTHS
    },
    monthlySeries,
    yearlySeries,
    recurringLossMonths,
    trendSignals,
    warnings,
    forecast,
    negativeMarginProducts,
    lowMarginProducts
  };
}
async function analyzeAndSyncBusinessTrends(business, ownerId, persistWarnings = true) {
  const [sales, expenses, products, wastageTxns] = await Promise.all([
    Sale.find({ businessId: business._id }).select("totalAmount costPrice quantity discount saleDate").lean(),
    Expense.find({ businessId: business._id }).select("amount category expenseDate").lean(),
    Product.find({ businessId: business._id }).select("name category purchasePrice sellingPrice unitsSold stockQuantity").lean(),
    InventoryTransaction.find({ businessId: business._id, type: "wastage" }).select("quantityChange unitCost transactionDate").lean()
  ]);
  const monthBuckets = /* @__PURE__ */ new Map();
  const yearBuckets = /* @__PURE__ */ new Map();
  const getMonth = (key) => {
    let b = monthBuckets.get(key);
    if (!b) {
      b = { revenue: 0, purchasingExp: 0, operatingExp: 0, soldCogs: 0, wastage: 0, discounts: 0 };
      monthBuckets.set(key, b);
    }
    return b;
  };
  const getYear = (key) => {
    let b = yearBuckets.get(key);
    if (!b) {
      b = { revenue: 0, purchasingExp: 0, operatingExp: 0, soldCogs: 0, wastage: 0 };
      yearBuckets.set(key, b);
    }
    return b;
  };
  for (const s of sales) {
    const iso = new Date(s.saleDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    const amt = s.totalAmount || 0;
    const cogs = (s.costPrice || 0) * (s.quantity || 1);
    mb.revenue = round23(mb.revenue + amt);
    mb.soldCogs = round23(mb.soldCogs + cogs);
    mb.discounts = round23(mb.discounts + (s.discount || 0));
    yb.revenue = round23(yb.revenue + amt);
    yb.soldCogs = round23(yb.soldCogs + cogs);
  }
  for (const e of expenses) {
    const iso = new Date(e.expenseDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    const amt = e.amount || 0;
    if (e.category === "Purchasing") {
      mb.purchasingExp = round23(mb.purchasingExp + amt);
      yb.purchasingExp = round23(yb.purchasingExp + amt);
    } else {
      mb.operatingExp = round23(mb.operatingExp + amt);
      yb.operatingExp = round23(yb.operatingExp + amt);
    }
  }
  for (const w of wastageTxns) {
    const iso = new Date(w.transactionDate).toISOString();
    const ym = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const cost = Math.abs(w.quantityChange || 0) * (w.unitCost || 0);
    const mb = getMonth(ym);
    const yb = getYear(yr);
    mb.wastage = round23(mb.wastage + cost);
    yb.wastage = round23(yb.wastage + cost);
  }
  const monthlySeries = Array.from(monthBuckets.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([month, b]) => {
    const purchasingCost = b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs;
    const totalExpenses = round23(purchasingCost + b.operatingExp + b.wastage);
    const netProfit = round23(b.revenue - totalExpenses);
    const loss = netProfit < 0 ? round23(Math.abs(netProfit)) : 0;
    const profitMargin = b.revenue > 0 ? round23(netProfit / b.revenue * 100) : null;
    const expenseRatio = b.revenue > 0 ? round23(totalExpenses / b.revenue * 100) : null;
    return {
      month,
      revenue: b.revenue,
      purchasingCost,
      operatingExpenses: b.operatingExp,
      wastageCost: b.wastage,
      discounts: b.discounts,
      totalExpenses,
      netProfit,
      loss,
      profitMargin,
      expenseRatio,
      isLossMonth: netProfit < -0.01
    };
  });
  const yearlySeries = computeYearlyComparison(
    Array.from(yearBuckets.entries()).map(([year, b]) => ({
      year,
      revenue: b.revenue,
      expenses: round23((b.purchasingExp > 0 ? b.purchasingExp : b.soldCogs) + b.operatingExp + b.wastage)
    }))
  );
  const productSnapshots = products.map((p) => {
    const unitProfit = round23(p.sellingPrice - p.purchasePrice);
    const marginPercent = p.sellingPrice > 0 ? round23(unitProfit / p.sellingPrice * 100) : null;
    return {
      name: p.name,
      category: p.category,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      unitProfit,
      marginPercent,
      unitsSold: p.unitsSold,
      stockQuantity: p.stockQuantity
    };
  });
  const evaluation = evaluateHistoricalTrends({
    monthlySeries,
    yearlySeries,
    products: productSnapshots,
    currency: business.currency || "USD"
  });
  if (persistWarnings) {
    const now = /* @__PURE__ */ new Date();
    const activeCodes = new Set(evaluation.warnings.map((w) => w.code));
    for (const candidate of evaluation.warnings) {
      const existing = await EarlyWarning.findOne({
        businessId: business._id,
        ownerId,
        code: candidate.code,
        status: { $in: ["active", "acknowledged"] }
      });
      if (existing) {
        existing.title = candidate.title;
        existing.detectedIssue = candidate.detectedIssue;
        existing.supportingValues = candidate.supportingValues;
        existing.supportingMetrics = candidate.supportingMetrics;
        existing.comparisonPeriod = candidate.comparisonPeriod;
        existing.triggerReason = candidate.triggerReason;
        existing.severity = candidate.severity;
        existing.suggestedAction = candidate.suggestedAction;
        existing.lastEvaluatedAt = now;
        existing.occurrenceCount = (existing.occurrenceCount || 1) + 1;
        await existing.save();
      } else {
        await EarlyWarning.create({
          businessId: business._id,
          ownerId,
          code: candidate.code,
          title: candidate.title,
          detectedIssue: candidate.detectedIssue,
          supportingValues: candidate.supportingValues,
          supportingMetrics: candidate.supportingMetrics,
          comparisonPeriod: candidate.comparisonPeriod,
          triggerReason: candidate.triggerReason,
          severity: candidate.severity,
          suggestedAction: candidate.suggestedAction,
          status: "active",
          conditionImproved: false,
          occurrenceCount: 1,
          firstDetectedAt: now,
          lastEvaluatedAt: now
        });
      }
    }
    const openWarnings = await EarlyWarning.find({
      businessId: business._id,
      ownerId,
      status: { $in: ["active", "acknowledged"] }
    });
    for (const oldWarn of openWarnings) {
      if (!activeCodes.has(oldWarn.code)) {
        oldWarn.status = "resolved";
        oldWarn.conditionImproved = true;
        oldWarn.resolvedAt = now;
        oldWarn.lastEvaluatedAt = now;
        oldWarn.resolutionNote = "Financial condition improved: this warning condition was no longer triggered in the latest evaluation.";
        await oldWarn.save();
      }
    }
  }
  const storedWarnings = await EarlyWarning.find({
    businessId: business._id,
    ownerId
  }).sort({ status: 1, lastEvaluatedAt: -1 }).limit(60).lean();
  const activeWarnings = storedWarnings.filter(
    (w) => w.status === "active" || w.status === "acknowledged"
  );
  const previousWarnings = storedWarnings.filter((w) => w.status === "resolved");
  return {
    evaluation,
    activeWarnings,
    previousWarnings,
    counts: {
      active: storedWarnings.filter((w) => w.status === "active").length,
      acknowledged: storedWarnings.filter((w) => w.status === "acknowledged").length,
      resolved: previousWarnings.length,
      highSeverityActive: activeWarnings.filter((w) => w.severity === "High").length
    }
  };
}

// server/services/aiService.ts
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var MODEL_CANDIDATES = [
  { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
  { model: "gemini-3.5-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL }
];
var DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1e3;
var MAX_QUOTA_COOLDOWN_MS = 60 * 60 * 1e3;
var modelCooldownUntil = /* @__PURE__ */ new Map();
function isQuotaOrRateLimitError(err) {
  const message = err instanceof Error ? err.message : String(err ?? "");
  const lower = message.toLowerCase();
  const status = typeof err === "object" && err !== null && "status" in err ? Number(err.status) : NaN;
  return status === 429 || lower.includes("429") || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate-limit") || lower.includes("rate limit");
}
function getCooldownDurationMs(err) {
  const message = err instanceof Error ? err.message : String(err ?? "");
  const retryDelayMatch = message.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (retryDelayMatch) {
    const seconds = Number(retryDelayMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(seconds * 1e3, 6e4), MAX_QUOTA_COOLDOWN_MS);
    }
  }
  return DEFAULT_QUOTA_COOLDOWN_MS;
}
function isModelAvailable(model) {
  const until = modelCooldownUntil.get(model);
  if (!until) return true;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return true;
  }
  return false;
}
function recordModelFailure(model, err) {
  if (isQuotaOrRateLimitError(err)) {
    modelCooldownUntil.set(model, Date.now() + getCooldownDurationMs(err));
    return true;
  }
  return false;
}
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function withTimeout(promise, ms = 8e3) {
  return Promise.race([
    promise,
    new Promise(
      (_, reject) => setTimeout(() => reject(new Error("AI request timed out")), ms)
    )
  ]);
}
async function generateAIBusinessSuggestions(params) {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      suggestions: params.fallbackSuggestions,
      usedGemini: false,
      note: "Generated using built-in rule-based recommendations."
    };
  }
  const promptPayload = {
    businessName: params.businessName,
    businessCategory: params.businessCategory,
    period: params.periodLabel,
    measuredMetrics: params.metrics,
    detectedProblems: params.findings,
    additionalContext: params.extraContext || ""
  };
  let hitQuotaLimit = false;
  for (const candidate of MODEL_CANDIDATES) {
    if (!isModelAvailable(candidate.model)) {
      hitQuotaLimit = true;
      continue;
    }
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: candidate.model,
          contents: `Analyze this real business financial summary and provide practical, plain-language improvement suggestions strictly grounded in the provided numbers.

Data:
${JSON.stringify(
            promptPayload,
            null,
            2
          )}`,
          config: {
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            systemInstruction: "You are a practical small-business financial advisor. Use simple, everyday English suitable for shop owners. Never invent sales figures, expenses, or problems that are not supported by the input JSON. Clearly distinguish measured facts from possible explanations. Return 3 to 5 concrete suggestions.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  actionSteps: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  }
                },
                required: ["title", "reason", "actionSteps"]
              }
            }
          }
        }),
        8e3
      );
      const parsed = JSON.parse((response.text ?? "[]").trim());
      const normalized = [];
      if (Array.isArray(parsed)) {
        for (const raw of parsed.slice(0, 5)) {
          if (!raw || typeof raw !== "object") continue;
          const item = raw;
          const title = typeof item.title === "string" ? item.title.trim() : "";
          const rawReason = typeof item.reason === "string" ? item.reason.trim() : "";
          const steps = Array.isArray(item.actionSteps) ? item.actionSteps.filter((s) => typeof s === "string" && s.trim().length > 0).map((s) => s.trim()) : [];
          const reason = rawReason || steps[0] || (title ? `Based on your recorded financial metrics for ${params.periodLabel}.` : "");
          if (!title || !reason) continue;
          normalized.push({
            title,
            reason,
            actionSteps: steps.length > 0 ? steps : [reason]
          });
        }
      }
      if (normalized.length > 0) {
        return {
          suggestions: normalized,
          usedGemini: true
        };
      }
    } catch (err) {
      if (recordModelFailure(candidate.model, err)) {
        hitQuotaLimit = true;
      }
    }
  }
  return {
    suggestions: params.fallbackSuggestions,
    usedGemini: false,
    note: hitQuotaLimit ? "AI free-tier quota limit reached; showing built-in rule-based recommendations. You can select a billing-enabled API key in Settings > Secrets for higher quota." : "Generated using built-in rule-based recommendations."
  };
}
async function answerBusinessAssistantQuestion(params) {
  const ai = getGeminiClient();
  if (ai) {
    const historyText = params.history.slice(-6).map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.message}`).join("\n");
    for (const candidate of MODEL_CANDIDATES) {
      if (!isModelAvailable(candidate.model)) {
        continue;
      }
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: candidate.model,
            contents: `Authorized User Business Data (use ONLY this data):
${JSON.stringify(
              params.businessContext,
              null,
              2
            )}

Recent Conversation:
${historyText}

User Question: ${params.question}`,
            config: {
              thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
              systemInstruction: 'You are "Business Assistant \u2013 Ask About Your Business". Answer clearly in simple, friendly language for a small business owner or public user. Strictly use ONLY the authorized business data provided. Never fabricate numbers or mention other users. Explicitly separate measured facts from possible explanations, and give 2-4 practical next steps.'
            }
          }),
          8e3
        );
        const text = response.text?.trim();
        if (text) {
          return { answer: text, usedGemini: true };
        }
      } catch (err) {
        recordModelFailure(candidate.model, err);
      }
    }
  }
  const overview = params.businessContext.overview || params.businessContext.metrics || {};
  const findings = params.businessContext.findings || [];
  const q = params.question.toLowerCase();
  const rev = Number(overview.totalRevenue ?? 0);
  const exp = Number(overview.totalExpenses ?? 0);
  const profit = Number(overview.netProfit ?? 0);
  if (q.includes("losing") || q.includes("loss") || q.includes("why")) {
    if (findings.length === 0) {
      return {
        answer: `Based on your recorded figures (Revenue: ${rev.toFixed(
          2
        )}, Expenses: ${exp.toFixed(2)}, Net Profit: ${profit.toFixed(
          2
        )}), no major loss drivers were detected. Keep logging sales and expenses to monitor trends over time.`,
        usedGemini: false
      };
    }
    const topFindings = findings.slice(0, 3).map(
      (f, i) => `${i + 1}. ${f.problemName} (${f.severity} severity): ${f.explanation} Action: ${f.recommendedAction}`
    ).join("\n\n");
    return {
      answer: `Measured summary: Revenue is ${rev.toFixed(2)}, Expenses are ${exp.toFixed(
        2
      )}, and Net Result is ${profit.toFixed(2)}.

Key detected issues:

${topFindings}`,
      usedGemini: false
    };
  }
  if (q.includes("product") || q.includes("inventory") || q.includes("stock")) {
    const products = params.businessContext.products || [];
    if (products.length === 0) {
      return {
        answer: "No individual product inventory records are available in this workspace yet. Add products under Product Management to track per-item profit and slow-moving stock.",
        usedGemini: false
      };
    }
    const weak = products.filter((p) => p.profitStatus !== "positive");
    const slow = products.filter((p) => p.isSlowMoving);
    return {
      answer: `Measured product inventory check (${products.length} total items):
- Low or negative margin items: ${weak.length > 0 ? weak.map((p) => `${p.name} (profit/unit: ${p.unitProfit})`).join(", ") : "None"}
- Slow-moving items: ${slow.length > 0 ? slow.map((p) => `${p.name} (${p.stockQuantity} in stock)`).join(", ") : "None"}

Recommended action: Adjust prices on negative-margin items and avoid reordering slow-moving stock until current units sell.`,
      usedGemini: false
    };
  }
  if (q.includes("expense") || q.includes("reduce") || q.includes("cost")) {
    const byCat = params.businessContext.expenseByCategory || {};
    const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const catSummary = sorted.length > 0 ? sorted.map(([k, v]) => `- ${k}: ${Number(v).toFixed(2)}`).join("\n") : `Total recorded expenses: ${exp.toFixed(2)}`;
    return {
      answer: `Here is your measured expense breakdown:
${catSummary}

Practical ways to reduce costs:
1. Focus on the top spending category above and set a monthly ceiling.
2. Compare supplier rates for recurring purchases.
3. Audit miscellaneous or non-essential recurring bills weekly.`,
      usedGemini: false
    };
  }
  return {
    answer: `Measured snapshot \u2014 Revenue: ${rev.toFixed(2)}, Total Expenses: ${exp.toFixed(
      2
    )}, Net Profit/Loss: ${profit.toFixed(2)}. ${findings.length > 0 ? `Top priority to review: ${findings[0].problemName} \u2014 ${findings[0].recommendedAction}` : "Your recorded metrics are balanced. Ask about specific expenses, products, or sales trends for deeper details."}`,
    usedGemini: false
  };
}

// server/services/fileUploadParserService.ts
import JSZip from "jszip";
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
var MAX_ZIP_ENTRIES = 100;
var MAX_ZIP_DATA_FILES = 25;
var MAX_ZIP_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;
function round24(n) {
  return Math.round(n * 100) / 100;
}
function normalizeHeader(h) {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}
function detectPeriodLabel(text) {
  const lower = text.toLowerCase();
  if (lower.includes("week")) return "Weekly";
  if (lower.includes("quarter")) return "Quarterly";
  if (lower.includes("year") || lower.includes("annual")) return "Yearly";
  if (lower.includes("month")) return "Monthly";
  return void 0;
}
function extractYear(raw) {
  if (!raw) return null;
  const match = raw.match(/\b(19\d{2}|20\d{2}|2100)\b/);
  return match ? match[1] : null;
}
function parseAmount(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("%")) return null;
  const normalized = trimmed.replace(/[(),$\s€£₹]/g, "");
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return Math.abs(num);
}
function parseSignedAmount(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("%")) return null;
  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const normalized = trimmed.replace(/[(),$\s€£₹]/g, "");
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return isParenNeg ? -Math.abs(num) : num;
}
function parseCsvRows(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}
function addYearMetric(yearMap, year, revenueDelta, expenseDelta) {
  if (!year) return;
  const existing = yearMap.get(year) || { year, revenue: 0, expenses: 0 };
  existing.revenue = round24(existing.revenue + revenueDelta);
  existing.expenses = round24(existing.expenses + expenseDelta);
  yearMap.set(year, existing);
}
function parseProfitLensMultiSectionCsv(fileName, rows) {
  const hasSummarySection = rows.some(
    (r) => (r[0] || "").trim().toLowerCase() === "financial summary"
  );
  const hasSalesSection = rows.some(
    (r) => (r[0] || "").trim().toLowerCase() === "sales records"
  );
  const hasExpenseSection = rows.some(
    (r) => (r[0] || "").trim().toLowerCase() === "expense records"
  );
  if (!hasSummarySection && !hasSalesSection && !hasExpenseSection) {
    return null;
  }
  let businessName;
  let periodLabel;
  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let summaryRevenue = 0;
  let summaryExpenses = 0;
  let matchedRows = 0;
  const yearMap = /* @__PURE__ */ new Map();
  let section = "meta";
  let expectSubHeader = false;
  let subHeaders = [];
  for (const r of rows) {
    const first = (r[0] || "").trim();
    const firstLower = first.toLowerCase();
    if (firstLower === "financial summary") {
      section = "summary";
      expectSubHeader = true;
      continue;
    }
    if (firstLower === "detected loss drivers") {
      section = "findings";
      expectSubHeader = true;
      continue;
    }
    if (firstLower === "sales records") {
      section = "sales";
      expectSubHeader = true;
      continue;
    }
    if (firstLower === "expense records") {
      section = "expenses";
      expectSubHeader = true;
      continue;
    }
    if (firstLower === "products & inventory") {
      section = "products";
      expectSubHeader = true;
      continue;
    }
    if (expectSubHeader) {
      subHeaders = r.map(normalizeHeader);
      expectSubHeader = false;
      continue;
    }
    if (section === "meta") {
      if (firstLower === "business" && r[1]) {
        businessName = r[1].replace(/\s*\([^)]*\)\s*$/, "").slice(0, 120);
      } else if (firstLower === "period" && r[1]) {
        periodLabel = detectPeriodLabel(r[1]);
      }
      continue;
    }
    if (section === "summary") {
      const val = parseAmount(r[1]);
      if (val !== null) {
        if (firstLower.includes("total revenue")) summaryRevenue = val;
        if (firstLower.includes("total expenses")) summaryExpenses = val;
      }
      continue;
    }
    if (section === "sales") {
      const dateIdx = subHeaders.indexOf("date");
      const discIdx = subHeaders.indexOf("discount");
      const amtIdx = subHeaders.indexOf("totalamount");
      const amt = parseAmount(r[amtIdx !== -1 ? amtIdx : 5]);
      const disc = parseAmount(r[discIdx !== -1 ? discIdx : 4]) ?? 0;
      const yr = extractYear(r[dateIdx !== -1 ? dateIdx : 0]);
      if (amt !== null) {
        totalRevenue = round24(totalRevenue + amt);
        if (disc > 0) discounts = round24(discounts + disc);
        addYearMetric(yearMap, yr, amt, 0);
        matchedRows++;
      }
      continue;
    }
    if (section === "expenses") {
      const dateIdx = subHeaders.indexOf("date");
      const catIdx = subHeaders.indexOf("category");
      const amtIdx = subHeaders.indexOf("amount");
      const cat = (r[catIdx !== -1 ? catIdx : 2] || "").toLowerCase();
      const amt = parseAmount(r[amtIdx !== -1 ? amtIdx : 3]);
      const yr = extractYear(r[dateIdx !== -1 ? dateIdx : 0]);
      if (amt !== null) {
        if (cat.includes("purchasing")) {
          purchasingCost = round24(purchasingCost + amt);
        } else if (cat.includes("wastage") || cat.includes("inventory")) {
          inventoryCost = round24(inventoryCost + amt);
        } else if (cat === "other" || cat.includes("misc")) {
          otherExpenses = round24(otherExpenses + amt);
        } else {
          operatingExpenses = round24(operatingExpenses + amt);
        }
        addYearMetric(yearMap, yr, 0, amt);
        matchedRows++;
      }
    }
  }
  if (matchedRows === 0 && (summaryRevenue > 0 || summaryExpenses > 0)) {
    totalRevenue = summaryRevenue;
    operatingExpenses = summaryExpenses;
    matchedRows = 1;
  }
  if (matchedRows === 0 || totalRevenue === 0 && purchasingCost === 0 && operatingExpenses === 0 && inventoryCost === 0 && otherExpenses === 0) {
    return null;
  }
  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));
  return {
    fileName,
    fileType: "csv",
    rowCount: matchedRows,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? "Yearly" : void 0),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted ${matchedRows} record(s) from ${fileName}${yearlyComparison.length >= 2 ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}\u2013${yearlyComparison[yearlyComparison.length - 1].year})` : ""}.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: rows.length,
      validRows: matchedRows,
      skippedRows: Math.max(0, rows.length - matchedRows),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: ["Multi-Section ProfitLens Export"],
      warnings: []
    }
  };
}
function parseCsvBufferForLossDetector(fileName, buffer) {
  if (buffer.length === 0) {
    throw new Error("The uploaded CSV file is empty.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("CSV file is too large. Maximum allowed size is 5 MB.");
  }
  const text = buffer.toString("utf8");
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error("CSV file must include a header row and at least one data row.");
  }
  const multiSectionResult = parseProfitLensMultiSectionCsv(fileName, rows);
  if (multiSectionResult) {
    return multiSectionResult;
  }
  const headers = rows[0].map(normalizeHeader);
  const findCol = (candidates) => headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));
  const yearCol = findCol(["year", "fiscalyear", "fy"]);
  const dateCol = findCol(["date", "saledate", "expensedate", "transactiondate"]);
  const revCol = findCol(["totalrevenue", "revenue", "salesrevenue", "totalsales", "sales"]);
  const purCol = findCol(["purchasingcost", "purchasing", "cogs", "costofgoods", "suppliercost"]);
  const opCol = findCol(["operatingexpenses", "operatingcost", "operating", "overheads"]);
  const invCol = findCol(["inventorycost", "wastagecost", "wastage", "spoilage", "unsoldinventory"]);
  const discCol = findCol(["discounts", "discountgiven", "discount"]);
  const otherCol = findCol(["otherexpenses", "miscellaneous", "misc"]);
  const totalExpCol = findCol(["totalexpenses", "totalexpense", "expenses", "totalcost", "costs"]);
  const yearMap = /* @__PURE__ */ new Map();
  if (revCol !== -1 && (purCol !== -1 || opCol !== -1 || invCol !== -1 || otherCol !== -1 || totalExpCol !== -1)) {
    let totalRevenue2 = 0;
    let purchasingCost2 = 0;
    let operatingExpenses2 = 0;
    let inventoryCost2 = 0;
    let discounts2 = 0;
    let otherExpenses2 = 0;
    let validRows = 0;
    let skippedRows = 0;
    let invalidNumericCells = 0;
    let invalidDates = 0;
    const warnings = [];
    const bizCol = findCol(["businessname", "business", "store"]);
    const periodCol = findCol(["periodlabel", "period"]);
    let businessName2;
    let periodLabel2;
    const hasDetailedExpenses = purCol !== -1 || opCol !== -1 || invCol !== -1 || otherCol !== -1;
    const readNumericCell = (raw, colLabel, rowNum) => {
      if (!raw || !raw.trim()) return 0;
      const parsed = parseAmount(raw);
      if (parsed === null) {
        invalidNumericCells++;
        if (warnings.length < 10) {
          warnings.push(`Row ${rowNum}: invalid numeric value "${raw.trim()}" in column "${colLabel}".`);
        }
        return 0;
      }
      return parsed;
    };
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 1;
      const rev = readNumericCell(r[revCol], rows[0][revCol] || "Revenue", rowNum);
      const pur = purCol !== -1 ? readNumericCell(r[purCol], rows[0][purCol] || "Purchasing", rowNum) : 0;
      const op = opCol !== -1 ? readNumericCell(r[opCol], rows[0][opCol] || "Operating", rowNum) : 0;
      const inv = invCol !== -1 ? readNumericCell(r[invCol], rows[0][invCol] || "Inventory", rowNum) : 0;
      const disc = discCol !== -1 ? readNumericCell(r[discCol], rows[0][discCol] || "Discounts", rowNum) : 0;
      const oth = otherCol !== -1 ? readNumericCell(r[otherCol], rows[0][otherCol] || "Other", rowNum) : 0;
      const fallbackExp = !hasDetailedExpenses && totalExpCol !== -1 ? readNumericCell(r[totalExpCol], rows[0][totalExpCol] || "Expenses", rowNum) : 0;
      const rawYearOrDate = (yearCol !== -1 ? r[yearCol] : void 0) || (dateCol !== -1 ? r[dateCol] : void 0);
      const rowYear = (yearCol !== -1 ? extractYear(r[yearCol]) : null) || (dateCol !== -1 ? extractYear(r[dateCol]) : null) || (periodCol !== -1 ? extractYear(r[periodCol]) : null);
      if (rawYearOrDate && rawYearOrDate.trim() && !rowYear) {
        invalidDates++;
        if (warnings.length < 10) {
          warnings.push(`Row ${rowNum}: unrecognized year/date value "${rawYearOrDate.trim()}".`);
        }
      }
      const rowExpenseSum = pur + op + inv + oth + fallbackExp;
      if (rev > 0 || rowExpenseSum > 0 || disc > 0) {
        totalRevenue2 = round24(totalRevenue2 + rev);
        purchasingCost2 = round24(purchasingCost2 + pur);
        operatingExpenses2 = round24(operatingExpenses2 + op + fallbackExp);
        inventoryCost2 = round24(inventoryCost2 + inv);
        discounts2 = round24(discounts2 + disc);
        otherExpenses2 = round24(otherExpenses2 + oth);
        validRows++;
        addYearMetric(yearMap, rowYear, rev, rowExpenseSum);
      } else {
        skippedRows++;
      }
      if (!businessName2 && bizCol !== -1 && r[bizCol]) {
        businessName2 = r[bizCol].slice(0, 120);
      }
      if (!periodLabel2 && periodCol !== -1 && r[periodCol]) {
        periodLabel2 = detectPeriodLabel(r[periodCol]);
      }
    }
    if (validRows === 0) {
      throw new Error("No valid numeric financial figures were found in the CSV rows.");
    }
    const yearlyComparison2 = computeYearlyComparison(Array.from(yearMap.values()));
    return {
      fileName,
      fileType: "csv",
      rowCount: validRows,
      businessName: businessName2,
      periodLabel: periodLabel2 || (yearlyComparison2.length >= 2 ? "Yearly" : void 0),
      totalRevenue: totalRevenue2,
      purchasingCost: purchasingCost2,
      operatingExpenses: operatingExpenses2,
      inventoryCost: inventoryCost2,
      discounts: discounts2,
      otherExpenses: otherExpenses2,
      summaryNote: `Extracted financial totals from ${validRows} summary row(s) in ${fileName}${yearlyComparison2.length >= 2 ? ` covering ${yearlyComparison2.length} years (${yearlyComparison2[0].year}\u2013${yearlyComparison2[yearlyComparison2.length - 1].year})` : ""}.`,
      yearlyComparison: yearlyComparison2,
      validationReport: {
        totalRowsInspected: rows.length - 1,
        validRows,
        skippedRows,
        invalidNumericCells,
        invalidDates,
        detectedColumns: rows[0].filter(Boolean),
        warnings
      }
    };
  }
  const typeCol = findCol(["type", "recordtype", "entrytype", "kind"]);
  const catCol = findCol(["category", "metric", "account", "item", "title", "label", "description"]);
  const amountCol = findCol(["totalamount", "amount", "value", "total", "price", "cost"]);
  const qtyCol = findCol(["quantity", "qty"]);
  const unitPriceCol = findCol(["unitprice"]);
  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let matchedRows = 0;
  let businessName;
  let periodLabel;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i === 0 && (amountCol !== -1 || typeCol !== -1 || catCol !== -1)) continue;
    const firstCell = (r[0] || "").toLowerCase();
    if (firstCell === "business" && r[1]) {
      businessName = r[1].replace(/\s*\([^)]*\)\s*$/, "").slice(0, 120);
      continue;
    }
    if (firstCell === "period" && r[1]) {
      periodLabel = detectPeriodLabel(r[1]);
      continue;
    }
    const rowType = typeCol !== -1 ? (r[typeCol] || "").toLowerCase() : "";
    const rowCat = catCol !== -1 ? (r[catCol] || "").toLowerCase() : firstCell;
    const combinedLabel = `${rowType} ${rowCat} ${r.join(" ")}`.toLowerCase();
    let amt = amountCol !== -1 ? parseAmount(r[amountCol]) : null;
    if (amt === null && unitPriceCol !== -1) {
      const unitP = parseAmount(r[unitPriceCol]);
      const qty = qtyCol !== -1 ? parseAmount(r[qtyCol]) ?? 1 : 1;
      if (unitP !== null) amt = round24(unitP * qty);
    }
    if (amt === null && r.length >= 2) {
      amt = parseAmount(r[1]);
    }
    if (amt === null) continue;
    if (firstCell.includes("net profit") || firstCell.includes("profit margin") || firstCell.includes("total expenses") || firstCell.includes("expense ratio")) {
      continue;
    }
    const rowDisc = discCol !== -1 ? parseAmount(r[discCol]) ?? 0 : 0;
    const rowYear = (yearCol !== -1 ? extractYear(r[yearCol]) : null) || (dateCol !== -1 ? extractYear(r[dateCol]) : null) || extractYear(r[0]);
    if (rowType.includes("sale") || rowType.includes("revenue") || rowType.includes("income") || typeCol === -1 && (rowCat.includes("revenue") || rowCat.includes("sales"))) {
      totalRevenue = round24(totalRevenue + amt);
      if (rowDisc > 0) discounts = round24(discounts + rowDisc);
      addYearMetric(yearMap, rowYear, amt, 0);
      matchedRows++;
    } else if (rowCat.includes("purchasing") || rowCat.includes("cogs") || rowCat.includes("supplier") || rowCat.includes("wholesale") || combinedLabel.includes("purchasing")) {
      purchasingCost = round24(purchasingCost + amt);
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (rowCat.includes("wastage") || rowCat.includes("inventory") || rowCat.includes("spoilage") || rowCat.includes("damaged") || rowCat.includes("expired")) {
      inventoryCost = round24(inventoryCost + amt);
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (rowCat.includes("discount") || rowCat.includes("promo")) {
      discounts = round24(discounts + amt);
      matchedRows++;
    } else if (rowType.includes("expense") || rowType.includes("cost") || rowCat.includes("rent") || rowCat.includes("electric") || rowCat.includes("utilit") || rowCat.includes("salar") || rowCat.includes("wage") || rowCat.includes("transport") || rowCat.includes("marketing") || rowCat.includes("mainten") || rowCat.includes("operating") || rowCat.includes("overhead")) {
      if (rowCat === "other" || rowCat.includes("misc") || rowCat.includes("other expense")) {
        otherExpenses = round24(otherExpenses + amt);
      } else {
        operatingExpenses = round24(operatingExpenses + amt);
      }
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (typeCol === -1 && unitPriceCol !== -1) {
      totalRevenue = round24(totalRevenue + amt);
      if (rowDisc > 0) discounts = round24(discounts + rowDisc);
      addYearMetric(yearMap, rowYear, amt, 0);
      matchedRows++;
    } else if (typeCol === -1 && amountCol !== -1 && (dateCol !== -1 || catCol !== -1)) {
      const lowerFileName = fileName.toLowerCase();
      const hasExpenseHint = headers.some((h) => h.includes("expense") || h === "cost") || /\bexpenses?\b|\bcosts?\b/i.test(lowerFileName);
      const hasSalesHint = headers.some((h) => h.includes("sale") || h.includes("revenue")) || /\bsales?\b|\brevenue\b/i.test(lowerFileName);
      if (hasExpenseHint && !hasSalesHint) {
        if (rowCat === "other" || rowCat.includes("misc")) {
          otherExpenses = round24(otherExpenses + amt);
        } else {
          operatingExpenses = round24(operatingExpenses + amt);
        }
        addYearMetric(yearMap, rowYear, 0, amt);
        matchedRows++;
      } else if (hasSalesHint && !hasExpenseHint) {
        totalRevenue = round24(totalRevenue + amt);
        if (rowDisc > 0) discounts = round24(discounts + rowDisc);
        addYearMetric(yearMap, rowYear, amt, 0);
        matchedRows++;
      }
    }
  }
  if (matchedRows === 0 || totalRevenue === 0 && purchasingCost === 0 && operatingExpenses === 0 && inventoryCost === 0 && discounts === 0 && otherExpenses === 0) {
    throw new Error(
      "Could not find recognizable financial columns in this CSV. Include columns like Revenue/Sales, Purchasing, Operating, Inventory, Discounts, or transaction rows with Date, Type, Category, and Amount."
    );
  }
  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));
  const totalInspected = amountCol !== -1 || typeCol !== -1 || catCol !== -1 ? rows.length - 1 : rows.length;
  return {
    fileName,
    fileType: "csv",
    rowCount: matchedRows,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? "Yearly" : void 0),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted figures from ${matchedRows} record(s) in ${fileName}${yearlyComparison.length >= 2 ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}\u2013${yearlyComparison[yearlyComparison.length - 1].year})` : ""}.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: Math.max(0, totalInspected),
      validRows: matchedRows,
      skippedRows: Math.max(0, totalInspected - matchedRows),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: rows[0].filter(Boolean),
      warnings: totalInspected > matchedRows ? [`${totalInspected - matchedRows} non-financial or summary row(s) were skipped during extraction.`] : []
    }
  };
}
async function parsePdfBufferForLossDetector(fileName, buffer) {
  if (buffer.length === 0) {
    throw new Error("The uploaded PDF file is empty.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("PDF file is too large. Maximum allowed size is 5 MB.");
  }
  const headerSig = buffer.subarray(0, 16).toString("ascii");
  if (!headerSig.includes("%PDF-")) {
    throw new Error("The selected file does not have a valid PDF signature (%PDF-).");
  }
  const { extractText } = await import("unpdf");
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
  const rawText = typeof extracted.text === "string" ? extracted.text : String(extracted.text || "");
  const lines = rawText.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const alphaNumChars = rawText.replace(/[^a-zA-Z0-9]/g, "").length;
  if (lines.length === 0 || alphaNumChars < 12) {
    throw new Error(
      "No readable text was found inside this PDF. Scanned image-only or empty PDFs are not supported; please upload a text-based PDF report or a CSV file."
    );
  }
  let businessName;
  let periodLabel;
  let kvRevenue = 0;
  let kvPurchasing = 0;
  let kvOperating = 0;
  let kvInventory = 0;
  let kvDiscounts = 0;
  let kvOther = 0;
  let kvFallbackTotalExpenses = 0;
  let kvMatches = 0;
  const yearMap = /* @__PURE__ */ new Map();
  let yearlyRowMatches = 0;
  let txRevenue = 0;
  let txPurchasing = 0;
  let txOperating = 0;
  let txInventory = 0;
  let txDiscounts = 0;
  let txOther = 0;
  let txMatches = 0;
  let pdfSection = "unknown";
  const numberTokenRegex = /\(?[$€£₹]?\s*-?\d[\d,]*(?:\.\d{1,2})?\)?(?!%)/g;
  const extractLastNumberFromSegment = (segment) => {
    const matches = segment.match(numberTokenRegex);
    if (!matches || matches.length === 0) return null;
    for (let i = matches.length - 1; i >= 0; i--) {
      const candidate = matches[i];
      if (/^(19\d{2}|20\d{2})$/.test(candidate.trim()) && matches.length > 1) continue;
      const val = parseAmount(candidate);
      if (val !== null) return val;
    }
    return null;
  };
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!businessName) {
      const bizMatch = line.match(/^(?:business\s*name|business|store|company)\s*[:\-]\s*(.+)$/i);
      if (bizMatch?.[1]) {
        businessName = bizMatch[1].replace(/\s*[·|].*$/, "").trim().slice(0, 120);
      } else if (line.includes("\xB7 Period:")) {
        businessName = line.split("\xB7")[0].trim().slice(0, 120);
        periodLabel = detectPeriodLabel(line);
      }
    }
    if (!periodLabel && lower.includes("period:")) {
      periodLabel = detectPeriodLabel(line);
    }
    if (/^date\s+item\s+qty/i.test(line)) {
      pdfSection = "sales";
      continue;
    }
    if (/^date\s+title\s+category\s+amount/i.test(line)) {
      pdfSection = "expenses";
      continue;
    }
    if (/^product\s+purchase\s+selling/i.test(line) || /^detected issue/i.test(line)) {
      pdfSection = "unknown";
      continue;
    }
    const datedMatch = line.match(/^(\d{4}[-/]\d{2}[-/]\d{2})\s+(.+)$/);
    if (datedMatch) {
      const rowYear = extractYear(datedMatch[1]);
      const rest = datedMatch[2];
      const tokens = rest.match(numberTokenRegex) || [];
      const numericVals = tokens.map((t) => parseSignedAmount(t)).filter((v) => v !== null);
      if (numericVals.length >= 1) {
        const lastAmt = Math.abs(numericVals[numericVals.length - 1]);
        const restLower = rest.toLowerCase();
        const looksExpense = pdfSection === "expenses" || /\b(purchasing|rent|electricity|utilities|salaries|wages|transportation|marketing|maintenance|wastage|spoilage)\b/i.test(
          restLower
        );
        const looksSale = pdfSection === "sales" || /\b(sale|revenue|cash|card|upi|transfer)\b/i.test(restLower) || numericVals.length >= 3;
        if (looksExpense && pdfSection !== "sales") {
          if (restLower.includes("purchasing") || restLower.includes("cogs")) {
            txPurchasing = round24(txPurchasing + lastAmt);
          } else if (restLower.includes("wastage") || restLower.includes("spoilage")) {
            txInventory = round24(txInventory + lastAmt);
          } else if (/\bother\b/i.test(restLower)) {
            txOther = round24(txOther + lastAmt);
          } else {
            txOperating = round24(txOperating + lastAmt);
          }
          addYearMetric(yearMap, rowYear, 0, lastAmt);
          txMatches++;
          continue;
        }
        if (looksSale) {
          txRevenue = round24(txRevenue + lastAmt);
          if (numericVals.length >= 2) {
            const possibleDisc = Math.abs(numericVals[numericVals.length - 2]);
            if (possibleDisc > 0 && possibleDisc < lastAmt) {
              txDiscounts = round24(txDiscounts + possibleDisc);
            }
          }
          addYearMetric(yearMap, rowYear, lastAmt, 0);
          txMatches++;
          continue;
        }
      }
    }
    const yearLeadMatch = line.match(/^(?:fy\s*)?(20\d{2}|19\d{2})\b[\s:|,-]+(.+)$/i);
    if (yearLeadMatch && !/generated|report|date/i.test(lower)) {
      const yr = yearLeadMatch[1];
      const rest = yearLeadMatch[2];
      const revLabeled = rest.match(/(?:revenue|sales)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const purLabeled = rest.match(/(?:purchasing(?:\s*cost)?|cogs)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const opLabeled = rest.match(/(?:operating(?:\s*(?:expenses?|costs?))?|overheads?)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const invLabeled = rest.match(/(?:inventory(?:\s*cost)?|wastage)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const expLabeled = rest.match(/(?:total\s*)?(?:expenses?|costs?)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      if (revLabeled && (purLabeled || opLabeled || invLabeled || expLabeled)) {
        const revVal = parseAmount(revLabeled[1]) ?? 0;
        const purVal = purLabeled ? parseAmount(purLabeled[1]) ?? 0 : 0;
        const opVal = opLabeled ? parseAmount(opLabeled[1]) ?? 0 : 0;
        const invVal = invLabeled ? parseAmount(invLabeled[1]) ?? 0 : 0;
        const hasGranular = purVal > 0 || opVal > 0 || invVal > 0;
        const expVal = hasGranular ? round24(purVal + opVal + invVal) : expLabeled ? parseAmount(expLabeled[1]) ?? 0 : 0;
        addYearMetric(yearMap, yr, revVal, expVal);
        if (hasGranular) {
          kvRevenue = round24(kvRevenue + revVal);
          kvPurchasing = round24(kvPurchasing + purVal);
          kvOperating = round24(kvOperating + opVal);
          kvInventory = round24(kvInventory + invVal);
          kvMatches++;
        }
        yearlyRowMatches++;
        continue;
      }
      const colNums = (rest.match(numberTokenRegex) || []).map((t) => parseAmount(t)).filter((v) => v !== null);
      if (colNums.length >= 2) {
        addYearMetric(yearMap, yr, colNums[0], colNums[1]);
        yearlyRowMatches++;
        continue;
      }
    }
    if (lower.includes("net profit") || lower.includes("net loss") || lower.includes("profit margin") || lower.includes("expense ratio") || lower.includes("unsold inventory value")) {
      continue;
    }
    const segments = line.split(/[|;]/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const segLower = seg.toLowerCase();
      const val = extractLastNumberFromSegment(seg);
      if (val === null) continue;
      if (/\b(total revenue|sales revenue|total sales|gross sales|annual revenue|monthly revenue)\b/i.test(
        segLower
      ) || /^revenue\b/i.test(segLower)) {
        kvRevenue = round24(kvRevenue + val);
        kvMatches++;
      } else if (/\b(purchasing cost|total purchasing|cost of goods|cogs|supplier cost|wholesale cost|purchases)\b/i.test(
        segLower
      )) {
        kvPurchasing = round24(kvPurchasing + val);
        kvMatches++;
      } else if (/\b(operating expenses|operating cost|operating overheads|overheads|rent|electricity|utilities|salaries|wages|transportation|marketing|maintenance)\b/i.test(
        segLower
      )) {
        kvOperating = round24(kvOperating + val);
        kvMatches++;
      } else if (/\b(inventory cost|wastage cost|wastage|spoilage|damaged stock|inventory loss)\b/i.test(
        segLower
      )) {
        kvInventory = round24(kvInventory + val);
        kvMatches++;
      } else if (/\b(discounts given|total discounts|discounts?)\b/i.test(segLower)) {
        kvDiscounts = round24(kvDiscounts + val);
        kvMatches++;
      } else if (/\b(other expenses|miscellaneous expenses|misc expenses)\b/i.test(segLower)) {
        kvOther = round24(kvOther + val);
        kvMatches++;
      } else if (/\b(total expenses|total costs?)\b/i.test(segLower)) {
        kvFallbackTotalExpenses = round24(kvFallbackTotalExpenses + val);
        kvMatches++;
      }
    }
  }
  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let rowCount = 0;
  const kvExpenseDetailedSum = kvPurchasing + kvOperating + kvInventory + kvOther;
  const kvHasSummary = kvRevenue > 0 || kvExpenseDetailedSum > 0 || kvFallbackTotalExpenses > 0;
  if (yearlyRowMatches >= 2 && !kvHasSummary) {
    for (const yrEntry of yearMap.values()) {
      totalRevenue = round24(totalRevenue + yrEntry.revenue);
      operatingExpenses = round24(operatingExpenses + yrEntry.expenses);
    }
    rowCount = yearlyRowMatches;
  } else if (kvHasSummary) {
    totalRevenue = kvRevenue;
    purchasingCost = kvPurchasing;
    operatingExpenses = kvExpenseDetailedSum > 0 ? kvOperating : kvFallbackTotalExpenses;
    inventoryCost = kvInventory;
    discounts = kvDiscounts;
    otherExpenses = kvOther;
    rowCount = Math.max(kvMatches, txMatches, yearlyRowMatches);
  } else if (txMatches > 0) {
    totalRevenue = txRevenue;
    purchasingCost = txPurchasing;
    operatingExpenses = txOperating;
    inventoryCost = txInventory;
    discounts = txDiscounts;
    otherExpenses = txOther;
    rowCount = txMatches;
  }
  if (rowCount === 0 || totalRevenue === 0 && purchasingCost === 0 && operatingExpenses === 0 && inventoryCost === 0 && discounts === 0 && otherExpenses === 0) {
    throw new Error(
      "Could not find recognizable financial figures in this PDF. Include labeled metrics (e.g., Total Revenue, Purchasing Cost, Operating Expenses, Inventory Cost, Discounts) or a multi-year Revenue/Expenses table."
    );
  }
  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));
  return {
    fileName,
    fileType: "pdf",
    rowCount,
    pageCount: extracted.totalPages || 1,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? "Yearly" : void 0),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted financial figures from ${extracted.totalPages || 1} PDF page(s) in ${fileName}${yearlyComparison.length >= 2 ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}\u2013${yearlyComparison[yearlyComparison.length - 1].year})` : ""}.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: lines.length,
      validRows: rowCount,
      skippedRows: Math.max(0, lines.length - rowCount),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: ["Text-Based PDF Extraction"],
      warnings: []
    }
  };
}
function isSystemMetadataEntry(entryPath) {
  const normalized = entryPath.replace(/\\/g, "/");
  if (normalized.startsWith("__MACOSX/") || normalized.includes("/__MACOSX/")) {
    return true;
  }
  const baseName = normalized.split("/").pop() || "";
  return baseName === ".DS_Store" || baseName === "Thumbs.db" || baseName === "desktop.ini" || baseName.startsWith("._");
}
function isUnsafeZipEntryPath(entryPath) {
  if (!entryPath || entryPath.includes("\0")) return true;
  const normalized = entryPath.replace(/\\/g, "/");
  if (normalized.startsWith("/")) return true;
  if (/^[a-zA-Z]:/.test(normalized)) return true;
  return normalized.split("/").some((seg) => seg === "..");
}
async function parseZipBufferForLossDetector(fileName, buffer) {
  if (buffer.length === 0) {
    throw new Error("The uploaded ZIP file is empty.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("ZIP file is too large. Maximum allowed size is 5 MB.");
  }
  const hasZipMagic = buffer.length >= 4 && buffer[0] === 80 && buffer[1] === 75 && (buffer[2] === 3 || buffer[2] === 5 || buffer[2] === 7);
  if (!hasZipMagic) {
    throw new Error("The selected file does not have a valid ZIP archive signature.");
  }
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error("Unable to open this ZIP archive. Please ensure it is a valid, unencrypted .zip file.");
  }
  const allEntries = Object.values(zip.files);
  if (allEntries.length === 0) {
    throw new Error(`The uploaded ZIP archive "${fileName}" does not contain any files.`);
  }
  if (allEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error(
      `ZIP archive contains too many entries (${allEntries.length}). Maximum allowed is ${MAX_ZIP_ENTRIES} entries.`
    );
  }
  const warnings = [];
  const skippedUnsupported = [];
  const parseErrors = [];
  const extractedFiles = [];
  const detectedColumnsSet = /* @__PURE__ */ new Set(["ZIP Archive"]);
  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let totalRowCount = 0;
  let totalPageCount = 0;
  let totalRowsInspected = 0;
  let validRows = 0;
  let skippedRows = 0;
  let invalidNumericCells = 0;
  let invalidDates = 0;
  let totalUncompressedBytes = 0;
  let processedDataFiles = 0;
  let businessName;
  let periodLabel;
  const yearMap = /* @__PURE__ */ new Map();
  for (const entry of allEntries) {
    if (entry.dir) continue;
    const entryName = entry.name;
    if (isSystemMetadataEntry(entryName)) continue;
    if (isUnsafeZipEntryPath(entryName)) {
      if (warnings.length < 20) {
        warnings.push(`Skipped "${entryName}": unsafe archive path.`);
      }
      continue;
    }
    const baseName = entryName.replace(/\\/g, "/").split("/").pop() || entryName;
    const lowerBase = baseName.toLowerCase();
    if (lowerBase.endsWith(".zip")) {
      if (warnings.length < 20) {
        warnings.push(`Skipped nested archive "${baseName}".`);
      }
      skippedUnsupported.push(baseName);
      continue;
    }
    const isCsv = lowerBase.endsWith(".csv");
    const isPdf = lowerBase.endsWith(".pdf");
    if (!isCsv && !isPdf) {
      skippedUnsupported.push(baseName);
      if (warnings.length < 20) {
        warnings.push(`Skipped "${baseName}": only .csv and .pdf files inside ZIP archives are analyzed.`);
      }
      continue;
    }
    if (processedDataFiles >= MAX_ZIP_DATA_FILES) {
      if (warnings.length < 20) {
        warnings.push(
          `Stopped after ${MAX_ZIP_DATA_FILES} supported files inside the ZIP archive.`
        );
      }
      break;
    }
    const internalData = entry._data;
    if (internalData?.encrypted) {
      throw new Error(
        `Entry "${baseName}" is password-protected. Please upload an unencrypted ZIP archive.`
      );
    }
    if (typeof internalData?.uncompressedSize === "number" && internalData.uncompressedSize > MAX_UPLOAD_BYTES) {
      const msg = `"${baseName}" exceeds the 5 MB per-file uncompressed limit.`;
      parseErrors.push(msg);
      if (warnings.length < 20) warnings.push(`Skipped ${msg}`);
      continue;
    }
    let entryBuffer;
    try {
      entryBuffer = await entry.async("nodebuffer");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to decompress entry.";
      if (/encrypt|password/i.test(msg)) {
        throw new Error(
          `Entry "${baseName}" is password-protected. Please upload an unencrypted ZIP archive.`
        );
      }
      parseErrors.push(`"${baseName}": ${msg}`);
      if (warnings.length < 20) warnings.push(`Skipped "${baseName}": ${msg}`);
      continue;
    }
    if (entryBuffer.length > MAX_UPLOAD_BYTES) {
      const msg = `"${baseName}" exceeds the 5 MB per-file uncompressed limit.`;
      parseErrors.push(msg);
      if (warnings.length < 20) warnings.push(`Skipped ${msg}`);
      continue;
    }
    totalUncompressedBytes += entryBuffer.length;
    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error(
        "Uncompressed contents of the ZIP archive exceed the 20 MB safety limit."
      );
    }
    processedDataFiles++;
    try {
      const parsed = isPdf ? await parsePdfBufferForLossDetector(baseName, entryBuffer) : parseCsvBufferForLossDetector(baseName, entryBuffer);
      extractedFiles.push(baseName);
      totalRevenue = round24(totalRevenue + parsed.totalRevenue);
      purchasingCost = round24(purchasingCost + parsed.purchasingCost);
      operatingExpenses = round24(operatingExpenses + parsed.operatingExpenses);
      inventoryCost = round24(inventoryCost + parsed.inventoryCost);
      discounts = round24(discounts + parsed.discounts);
      otherExpenses = round24(otherExpenses + parsed.otherExpenses);
      totalRowCount += parsed.rowCount;
      totalPageCount += parsed.pageCount || 0;
      totalRowsInspected += parsed.validationReport.totalRowsInspected;
      validRows += parsed.validationReport.validRows;
      skippedRows += parsed.validationReport.skippedRows;
      invalidNumericCells += parsed.validationReport.invalidNumericCells;
      invalidDates += parsed.validationReport.invalidDates;
      for (const col of parsed.validationReport.detectedColumns) {
        detectedColumnsSet.add(col);
      }
      for (const w of parsed.validationReport.warnings) {
        if (warnings.length < 20) {
          warnings.push(`[${baseName}] ${w}`);
        }
      }
      if (!businessName && parsed.businessName) {
        businessName = parsed.businessName;
      }
      if (!periodLabel && parsed.periodLabel) {
        periodLabel = parsed.periodLabel;
      }
      if (parsed.yearlyComparison.length > 0) {
        for (const yr of parsed.yearlyComparison) {
          addYearMetric(yearMap, yr.year, yr.revenue, yr.expenses);
        }
      } else {
        const fileYear = extractYear(entryName);
        if (fileYear) {
          const entryExpenses = round24(
            parsed.purchasingCost + parsed.operatingExpenses + parsed.inventoryCost + parsed.otherExpenses
          );
          addYearMetric(yearMap, fileYear, parsed.totalRevenue, entryExpenses);
        }
      }
    } catch (entryErr) {
      const reason = entryErr instanceof Error ? entryErr.message : "Unable to extract financial figures.";
      parseErrors.push(`${baseName}: ${reason}`);
      if (warnings.length < 20) {
        warnings.push(`Skipped "${baseName}": ${reason}`);
      }
    }
  }
  if (extractedFiles.length === 0) {
    if (parseErrors.length > 0) {
      throw new Error(
        `Unable to analyze "${fileName}". Could not extract valid financial figures from any CSV/PDF inside the ZIP (${parseErrors[0]}).`
      );
    }
    if (skippedUnsupported.length > 0) {
      throw new Error(
        `No supported .csv or .pdf files were found in "${fileName}". Found unsupported file(s): ${skippedUnsupported.slice(0, 5).join(", ")}.`
      );
    }
    throw new Error(`The uploaded ZIP archive "${fileName}" does not contain any readable files.`);
  }
  if (totalRevenue === 0 && purchasingCost === 0 && operatingExpenses === 0 && inventoryCost === 0 && discounts === 0 && otherExpenses === 0) {
    throw new Error(
      `No non-zero financial figures could be extracted from the files inside "${fileName}".`
    );
  }
  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));
  const previewNames = extractedFiles.slice(0, 3).join(", ");
  const extraCount = extractedFiles.length > 3 ? ` +${extractedFiles.length - 3} more` : "";
  return {
    fileName,
    fileType: "zip",
    rowCount: totalRowCount,
    pageCount: totalPageCount > 0 ? totalPageCount : void 0,
    extractedFiles,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? "Yearly" : void 0),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted financial figures from ${extractedFiles.length} file(s) (${previewNames}${extraCount}) in ${fileName}${yearlyComparison.length >= 2 ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}\u2013${yearlyComparison[yearlyComparison.length - 1].year})` : ""}.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected,
      validRows,
      skippedRows,
      invalidNumericCells,
      invalidDates,
      detectedColumns: Array.from(detectedColumnsSet).slice(0, 20),
      warnings
    }
  };
}

// server/controllers/analysisController.ts
async function analyzePublicBusiness(req, res) {
  try {
    const businessName = safeString(req.body?.businessName, 140) || "My Business Check";
    const rawCat = safeString(req.body?.businessCategory, 60);
    const businessCategory = BUSINESS_CATEGORIES.includes(rawCat) ? rawCat : "Small Business";
    const periodLabel = safeString(req.body?.periodLabel, 60) || "Monthly";
    const totalRevenue = safeNonNegativeNumber(req.body?.totalRevenue, -1);
    const purchasingCost = safeNonNegativeNumber(req.body?.purchasingCost, 0);
    const operatingExpenses = safeNonNegativeNumber(req.body?.operatingExpenses, 0);
    const inventoryCost = safeNonNegativeNumber(req.body?.inventoryCost, 0);
    const discounts = safeNonNegativeNumber(req.body?.discounts, 0);
    const otherExpenses = safeNonNegativeNumber(req.body?.otherExpenses, 0);
    if (totalRevenue < 0) {
      res.status(400).json({ error: "Please enter a valid non-negative Total Revenue." });
      return;
    }
    const inputs = {
      businessName,
      businessCategory,
      periodLabel,
      totalRevenue,
      purchasingCost,
      operatingExpenses,
      inventoryCost,
      discounts,
      otherExpenses
    };
    const metrics = computePublicMetrics(inputs);
    const { summaryExplanation, findings, fallbackSuggestions } = detectPublicLossFindings(
      inputs,
      metrics
    );
    const aiResult = await generateAIBusinessSuggestions({
      businessName,
      businessCategory,
      periodLabel,
      metrics,
      findings,
      fallbackSuggestions,
      extraContext: `Entered breakdown: Purchasing=${purchasingCost}, Operating=${operatingExpenses}, Inventory=${inventoryCost}, Discounts=${discounts}, Other=${otherExpenses}.`
    });
    let savedRecord = null;
    if (req.user) {
      savedRecord = await LossAnalysis.create({
        userId: req.user._id,
        sourceType: "public_checker",
        businessName,
        businessCategory,
        periodLabel,
        inputs: {
          totalRevenue,
          purchasingCost,
          operatingExpenses,
          inventoryCost,
          discounts,
          otherExpenses
        },
        metrics: {
          totalRevenue: metrics.totalRevenue,
          totalExpenses: metrics.totalExpenses,
          netProfit: metrics.netProfit,
          profitMargin: metrics.profitMargin,
          expenseRatio: metrics.expenseRatio,
          purchasingRatio: metrics.purchasingRatio,
          discountRatio: metrics.discountRatio,
          inventoryRatio: metrics.inventoryRatio
        },
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        isDemo: false
      });
    }
    res.json({
      analysis: {
        _id: savedRecord ? String(savedRecord._id) : void 0,
        businessName,
        businessCategory,
        periodLabel,
        inputs,
        metrics,
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        usedGemini: aiResult.usedGemini,
        savedToHistory: Boolean(savedRecord),
        createdAt: savedRecord ? savedRecord.createdAt : /* @__PURE__ */ new Date()
      }
    });
  } catch (error) {
    console.error("[analyzePublicBusiness]", error);
    res.status(500).json({ error: "Failed to analyze business financial data." });
  }
}
async function analyzeUploadedBusinessFile(req, res) {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Please select a .csv, .pdf, or .zip file to analyze." });
      return;
    }
    const originalName = safeString(file.originalname, 180) || "uploaded-report";
    const lowerName = originalName.toLowerCase();
    const isZipMime = [
      "application/zip",
      "application/x-zip-compressed",
      "application/x-zip",
      "multipart/x-zip"
    ].includes(file.mimetype);
    let parsed;
    try {
      if (lowerName.endsWith(".zip") || isZipMime) {
        parsed = await parseZipBufferForLossDetector(originalName, file.buffer);
      } else if (lowerName.endsWith(".csv") || file.mimetype === "text/csv") {
        parsed = parseCsvBufferForLossDetector(originalName, file.buffer);
      } else if (lowerName.endsWith(".pdf") || file.mimetype === "application/pdf") {
        parsed = await parsePdfBufferForLossDetector(originalName, file.buffer);
      } else {
        res.status(400).json({ error: "Unsupported file format. Please upload a .csv, .pdf, or .zip file." });
        return;
      }
    } catch (parseErr) {
      res.status(400).json({
        error: parseErr instanceof Error ? parseErr.message : "Unable to parse the uploaded file."
      });
      return;
    }
    const fallbackName = originalName.replace(/\.(csv|pdf|zip)$/i, "") || "Uploaded Report Check";
    const businessName = safeString(req.body?.businessName, 140) || parsed.businessName || fallbackName;
    const rawCat = safeString(req.body?.businessCategory, 60);
    const businessCategory = BUSINESS_CATEGORIES.includes(rawCat) ? rawCat : "Small Business";
    const periodLabel = parsed.periodLabel || safeString(req.body?.periodLabel, 60) || "Monthly";
    const inputs = {
      businessName,
      businessCategory,
      periodLabel,
      totalRevenue: parsed.totalRevenue,
      purchasingCost: parsed.purchasingCost,
      operatingExpenses: parsed.operatingExpenses,
      inventoryCost: parsed.inventoryCost,
      discounts: parsed.discounts,
      otherExpenses: parsed.otherExpenses
    };
    const metrics = computePublicMetrics(inputs);
    const { summaryExplanation, findings, fallbackSuggestions } = detectPublicLossFindings(
      inputs,
      metrics,
      parsed.yearlyComparison
    );
    const yearlySummaryContext = parsed.yearlyComparison.length >= 2 ? ` Multi-year data: ${parsed.yearlyComparison.map((y) => `${y.year} (Rev=${y.revenue}, Exp=${y.expenses}, Net=${y.profit})`).join("; ")}.` : "";
    const aiResult = await generateAIBusinessSuggestions({
      businessName,
      businessCategory,
      periodLabel,
      metrics,
      findings,
      fallbackSuggestions,
      extraContext: `Uploaded ${parsed.fileType.toUpperCase()} breakdown: Purchasing=${parsed.purchasingCost}, Operating=${parsed.operatingExpenses}, Inventory=${parsed.inventoryCost}, Discounts=${parsed.discounts}, Other=${parsed.otherExpenses}.${yearlySummaryContext}`
    });
    let savedRecord = null;
    let savedReportId;
    if (req.user) {
      let ownerBusinessId = void 0;
      if (req.user.role === "owner") {
        const ownerBiz = await Business.findOne({ ownerId: req.user._id, isDemo: false }).select("_id currency").lean();
        if (ownerBiz) {
          ownerBusinessId = ownerBiz._id;
          const savedReport = await Report.create({
            businessId: ownerBiz._id,
            ownerId: req.user._id,
            source: "uploaded",
            reportType: parsed.fileType === "csv" ? "uploaded_csv" : parsed.fileType === "pdf" ? "uploaded_pdf" : "uploaded_zip",
            title: `Uploaded ${parsed.fileType.toUpperCase()}: ${originalName}`,
            fileName: originalName,
            fileType: parsed.fileType,
            fileSizeBytes: file.size,
            summary: {
              totalRevenue: metrics.totalRevenue,
              totalExpenses: metrics.totalExpenses,
              netProfit: metrics.netProfit,
              profitMargin: metrics.profitMargin,
              status: metrics.status,
              findingsCount: findings.length,
              rowCount: parsed.rowCount,
              pageCount: parsed.pageCount,
              yearsDetected: parsed.yearlyComparison.length
            },
            validationReport: parsed.validationReport,
            analysisResult: {
              businessName,
              businessCategory,
              periodLabel,
              currency: ownerBiz.currency || "USD",
              inputs,
              metrics,
              status: metrics.status,
              summaryExplanation,
              findings,
              aiSuggestions: aiResult.suggestions,
              yearlyComparison: parsed.yearlyComparison,
              usedGemini: aiResult.usedGemini,
              extractedSummary: {
                fileName: parsed.fileName,
                fileType: parsed.fileType,
                rowCount: parsed.rowCount,
                pageCount: parsed.pageCount,
                extractedFiles: parsed.extractedFiles,
                summaryNote: parsed.summaryNote
              },
              validationReport: parsed.validationReport
            }
          });
          savedReportId = String(savedReport._id);
        }
      }
      savedRecord = await LossAnalysis.create({
        userId: req.user._id,
        businessId: ownerBusinessId,
        sourceType: "public_checker",
        businessName,
        businessCategory,
        periodLabel,
        inputs: {
          totalRevenue: parsed.totalRevenue,
          purchasingCost: parsed.purchasingCost,
          operatingExpenses: parsed.operatingExpenses,
          inventoryCost: parsed.inventoryCost,
          discounts: parsed.discounts,
          otherExpenses: parsed.otherExpenses
        },
        metrics: {
          totalRevenue: metrics.totalRevenue,
          totalExpenses: metrics.totalExpenses,
          netProfit: metrics.netProfit,
          profitMargin: metrics.profitMargin,
          expenseRatio: metrics.expenseRatio,
          purchasingRatio: metrics.purchasingRatio,
          discountRatio: metrics.discountRatio,
          inventoryRatio: metrics.inventoryRatio
        },
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        isDemo: false
      });
    }
    res.json({
      savedReportId,
      extractedSummary: {
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        extractedFiles: parsed.extractedFiles,
        summaryNote: parsed.summaryNote
      },
      validationReport: parsed.validationReport,
      analysis: {
        _id: savedRecord ? String(savedRecord._id) : void 0,
        businessName,
        businessCategory,
        periodLabel,
        inputs,
        metrics,
        status: metrics.status,
        summaryExplanation,
        findings,
        aiSuggestions: aiResult.suggestions,
        yearlyComparison: parsed.yearlyComparison,
        validationReport: parsed.validationReport,
        usedGemini: aiResult.usedGemini,
        savedToHistory: Boolean(savedRecord),
        createdAt: savedRecord ? savedRecord.createdAt : /* @__PURE__ */ new Date()
      }
    });
  } catch (error) {
    console.error("[analyzeUploadedBusinessFile]", error);
    res.status(500).json({ error: "Failed to analyze the uploaded business file." });
  }
}
async function getPublicAnalysisHistory(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const analyses = await LossAnalysis.find({
      userId: req.user._id,
      sourceType: "public_checker"
    }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ analyses });
  } catch (error) {
    console.error("[getPublicAnalysisHistory]", error);
    res.status(500).json({ error: "Failed to load analysis history." });
  }
}
async function deletePublicAnalysis(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid analysis ID." });
      return;
    }
    const deleted = await LossAnalysis.findOneAndDelete({
      _id: id,
      userId: req.user._id,
      sourceType: "public_checker"
    });
    if (!deleted) {
      res.status(404).json({ error: "Analysis record not found." });
      return;
    }
    res.json({ message: "Analysis deleted from history." });
  } catch (error) {
    console.error("[deletePublicAnalysis]", error);
    res.status(500).json({ error: "Failed to delete analysis record." });
  }
}
async function getOwnerDashboard(req, res) {
  try {
    if (!req.business) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const period = typeof req.query.period === "string" ? req.query.period : void 0;
    const startDate = typeof req.query.startDate === "string" ? req.query.startDate : void 0;
    const endDate = typeof req.query.endDate === "string" ? req.query.endDate : void 0;
    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      period,
      startDate,
      endDate
    );
    res.json(snapshot);
  } catch (error) {
    console.error("[getOwnerDashboard]", error);
    res.status(500).json({ error: "Failed to load owner financial dashboard." });
  }
}
async function runOwnerLossAudit(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const period = typeof req.body?.period === "string" ? req.body.period : void 0;
    const startDate = typeof req.body?.startDate === "string" ? req.body.startDate : void 0;
    const endDate = typeof req.body?.endDate === "string" ? req.body.endDate : void 0;
    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      period,
      startDate,
      endDate
    );
    const aiResult = await generateAIBusinessSuggestions({
      businessName: req.business.name,
      businessCategory: req.business.category,
      periodLabel: snapshot.periodLabel,
      metrics: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        profitMargin: snapshot.overview.profitMargin,
        expenseRatio: snapshot.overview.expenseRatio
      },
      findings: snapshot.findings,
      fallbackSuggestions: snapshot.fallbackSuggestions,
      extraContext: `Total Products: ${snapshot.overview.totalProducts}, Low Stock: ${snapshot.overview.lowStockCount}, Slow-Moving: ${snapshot.overview.slowMovingCount}, Unsold Inventory Value: ${snapshot.overview.unsoldInventoryValue}.`
    });
    const saved = await LossAnalysis.create({
      userId: req.user._id,
      businessId: req.business._id,
      sourceType: "owner_audit",
      businessName: req.business.name,
      businessCategory: req.business.category,
      periodLabel: snapshot.periodLabel,
      inputs: {
        totalRevenue: snapshot.overview.totalRevenue,
        purchasingCost: snapshot.overview.purchasingCost,
        operatingExpenses: snapshot.overview.operatingExpenses,
        inventoryCost: snapshot.overview.wastageCost,
        discounts: snapshot.overview.discountsGiven,
        otherExpenses: 0
      },
      metrics: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        profitMargin: snapshot.overview.profitMargin,
        expenseRatio: snapshot.overview.expenseRatio,
        purchasingRatio: snapshot.overview.totalRevenue > 0 ? Math.round(
          snapshot.overview.purchasingCost / snapshot.overview.totalRevenue * 1e4
        ) / 100 : null,
        discountRatio: null,
        inventoryRatio: null
      },
      status: snapshot.overview.status,
      summaryExplanation: snapshot.summaryExplanation,
      findings: snapshot.findings,
      aiSuggestions: aiResult.suggestions,
      isDemo: false
    });
    res.json({
      audit: saved.toJSON(),
      usedGemini: aiResult.usedGemini,
      snapshot
    });
  } catch (error) {
    console.error("[runOwnerLossAudit]", error);
    res.status(500).json({ error: "Failed to run business loss audit." });
  }
}
async function getOwnerAuditHistory(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const audits = await LossAnalysis.find({
      businessId: req.business._id,
      userId: req.user._id,
      sourceType: "owner_audit"
    }).sort({ createdAt: -1 }).limit(20).lean();
    res.json({ audits });
  } catch (error) {
    console.error("[getOwnerAuditHistory]", error);
    res.status(500).json({ error: "Failed to load audit history." });
  }
}
async function getOwnerHistoricalTrends(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const shouldSync = req.query.sync !== "false";
    const result = await analyzeAndSyncBusinessTrends(req.business, req.user._id, shouldSync);
    res.json(result);
  } catch (error) {
    console.error("[getOwnerHistoricalTrends]", error);
    res.status(500).json({ error: "Failed to load historical trend analysis and early warnings." });
  }
}
async function syncOwnerHistoricalTrends(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const result = await analyzeAndSyncBusinessTrends(req.business, req.user._id, true);
    res.json({
      message: "Historical trend analysis completed and warning records updated in MongoDB.",
      ...result
    });
  } catch (error) {
    console.error("[syncOwnerHistoricalTrends]", error);
    res.status(500).json({ error: "Failed to sync historical trend analysis." });
  }
}
async function updateOwnerWarningStatus(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid warning ID." });
      return;
    }
    const nextStatus = safeString(req.body?.status, 20);
    if (nextStatus !== "active" && nextStatus !== "acknowledged" && nextStatus !== "resolved") {
      res.status(400).json({ error: "Status must be active, acknowledged, or resolved." });
      return;
    }
    const warning = await EarlyWarning.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!warning) {
      res.status(404).json({ error: "Warning record not found." });
      return;
    }
    warning.status = nextStatus;
    if (nextStatus === "resolved") {
      warning.resolvedAt = /* @__PURE__ */ new Date();
      if (typeof req.body?.resolutionNote === "string") {
        warning.resolutionNote = safeString(req.body.resolutionNote, 400) || void 0;
      }
      if (typeof req.body?.conditionImproved === "boolean") {
        warning.conditionImproved = req.body.conditionImproved;
      }
    } else {
      warning.resolvedAt = void 0;
    }
    await warning.save();
    res.json({ warning });
  } catch (error) {
    console.error("[updateOwnerWarningStatus]", error);
    res.status(500).json({ error: "Failed to update warning status." });
  }
}

// server/routes/analysisRoutes.ts
var router7 = Router7();
var aiLimiter = rateLimit2({
  windowMs: 5 * 60 * 1e3,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many analysis requests. Please wait a moment and try again." }
});
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || "").toLowerCase();
    if (lower.endsWith(".csv") || lower.endsWith(".pdf") || lower.endsWith(".zip")) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type. Please choose a .csv, .pdf, or .zip file."));
    }
  }
});
function handleUploadMiddleware(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "File is too large. Maximum allowed size is 5 MB." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid file upload."
    });
  });
}
router7.post("/public/check", optionalAuth, aiLimiter, analyzePublicBusiness);
router7.post("/upload", optionalAuth, aiLimiter, handleUploadMiddleware, analyzeUploadedBusinessFile);
router7.get("/public/history", requireAuth, getPublicAnalysisHistory);
router7.delete("/public/history/:id", requireAuth, deletePublicAnalysis);
router7.get("/owner/dashboard", requireAuth, requireRole("owner"), loadOwnerBusiness, getOwnerDashboard);
router7.post("/owner/audit", requireAuth, requireRole("owner"), loadOwnerBusiness, aiLimiter, runOwnerLossAudit);
router7.get("/owner/audits", requireAuth, requireRole("owner"), loadOwnerBusiness, getOwnerAuditHistory);
router7.get("/owner/trends", requireAuth, requireRole("owner"), loadOwnerBusiness, getOwnerHistoricalTrends);
router7.post("/owner/trends/sync", requireAuth, requireRole("owner"), loadOwnerBusiness, syncOwnerHistoricalTrends);
router7.patch("/owner/warnings/:id", requireAuth, requireRole("owner"), loadOwnerBusiness, updateOwnerWarningStatus);
var analysisRoutes_default = router7;

// server/routes/reportRoutes.ts
import { Router as Router8 } from "express";
import multer2 from "multer";

// server/controllers/reportController.ts
var VALID_REPORT_TYPES = [
  "daily",
  "monthly",
  "yearly",
  "profit_loss",
  "expense",
  "sales",
  "inventory",
  "loss_detection"
];
async function generateBusinessReport(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const reportTypeRaw = typeof req.body?.reportType === "string" ? req.body.reportType : "monthly";
    const reportType = VALID_REPORT_TYPES.includes(reportTypeRaw) ? reportTypeRaw : "monthly";
    const periodParam = reportType === "daily" ? "daily" : reportType === "monthly" ? "monthly" : reportType === "yearly" ? "yearly" : typeof req.body?.period === "string" ? req.body.period : "all";
    const startStr = typeof req.body?.startDate === "string" ? req.body.startDate : void 0;
    const endStr = typeof req.body?.endDate === "string" ? req.body.endDate : void 0;
    const { startDate, endDate, label } = parseDateRange(periodParam, startStr, endStr);
    const snapshot = await buildOwnerFinancialSnapshot(
      req.business,
      periodParam,
      startStr,
      endStr
    );
    const saleFilter = { businessId: req.business._id };
    const expenseFilter = { businessId: req.business._id };
    if (startDate && endDate) {
      saleFilter.saleDate = { $gte: startDate, $lte: endDate };
      expenseFilter.expenseDate = { $gte: startDate, $lte: endDate };
    }
    const [sales, expenses] = await Promise.all([
      Sale.find(saleFilter).sort({ saleDate: -1 }).lean(),
      Expense.find(expenseFilter).sort({ expenseDate: -1 }).lean()
    ]);
    const titles = {
      daily: `Daily Business Report (${label})`,
      monthly: `Monthly Business Report (${label})`,
      yearly: `Yearly Business Report (${label})`,
      profit_loss: `Profit & Loss Statement (${label})`,
      expense: `Expense Breakdown Report (${label})`,
      sales: `Sales Ledger Report (${label})`,
      inventory: `Product & Inventory Valuation Report`,
      loss_detection: `Loss Detection & Diagnostic Report (${label})`
    };
    const reportPayload = {
      reportType,
      title: titles[reportType] || `Business Report (${label})`,
      businessName: req.business.name,
      businessCategory: req.business.category,
      currency: req.business.currency || "USD",
      periodLabel: label,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      overview: snapshot.overview,
      summaryExplanation: snapshot.summaryExplanation,
      expenseDistribution: snapshot.charts.expenseDistribution,
      findings: snapshot.findings,
      products: snapshot.products,
      sales: sales.map((s) => ({
        date: new Date(s.saleDate).toISOString().slice(0, 10),
        itemName: s.itemName,
        quantity: s.quantity,
        unitPrice: s.unitPrice,
        discount: s.discount,
        totalAmount: s.totalAmount,
        paymentMethod: s.paymentMethod
      })),
      expenses: expenses.map((e) => ({
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        title: e.title,
        category: e.category,
        amount: e.amount,
        isRecurring: e.isRecurring
      }))
    };
    await Report.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      source: "generated",
      reportType,
      title: reportPayload.title,
      startDate: startDate || void 0,
      endDate: endDate || void 0,
      summary: {
        totalRevenue: snapshot.overview.totalRevenue,
        totalExpenses: snapshot.overview.totalExpenses,
        netProfit: snapshot.overview.netProfit,
        findingsCount: snapshot.findings.length
      },
      analysisResult: reportPayload
    });
    res.json({ report: reportPayload });
  } catch (error) {
    console.error("[generateBusinessReport]", error);
    res.status(500).json({ error: "Failed to generate report." });
  }
}
async function uploadOwnerBusinessReport(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Please select a CSV, PDF, or ZIP business report to upload." });
      return;
    }
    if (file.size === 0) {
      res.status(400).json({ error: "The uploaded file is empty." });
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: "Uploaded file exceeds the 5 MB size limit." });
      return;
    }
    const safeFileName = safeString(file.originalname || "report", 180).replace(/[^\w.\- ()]/g, "_");
    const lowerName = safeFileName.toLowerCase();
    const isZip = lowerName.endsWith(".zip") || [
      "application/zip",
      "application/x-zip-compressed",
      "application/x-zip",
      "multipart/x-zip"
    ].includes(file.mimetype);
    const isPdf = !isZip && (lowerName.endsWith(".pdf") || file.mimetype === "application/pdf");
    const isCsv = !isZip && !isPdf && (lowerName.endsWith(".csv") || file.mimetype === "text/csv" || file.mimetype === "application/csv" || file.mimetype === "application/vnd.ms-excel" || file.mimetype === "text/plain");
    if (!isZip && !isPdf && !isCsv) {
      res.status(400).json({ error: "Unsupported file type. Only .csv, .pdf, and .zip files are allowed." });
      return;
    }
    let parsed;
    try {
      parsed = isZip ? await parseZipBufferForLossDetector(safeFileName, file.buffer) : isPdf ? await parsePdfBufferForLossDetector(safeFileName, file.buffer) : parseCsvBufferForLossDetector(safeFileName, file.buffer);
    } catch (parseErr) {
      res.status(400).json({
        error: parseErr instanceof Error ? parseErr.message : "Unable to parse financial figures from this file."
      });
      return;
    }
    const businessName = parsed.businessName || req.business.name;
    const businessCategory = req.business.category || "Retail";
    const periodLabel = parsed.periodLabel || "Monthly";
    const inputs = {
      businessName,
      businessCategory,
      periodLabel,
      totalRevenue: parsed.totalRevenue,
      purchasingCost: parsed.purchasingCost,
      operatingExpenses: parsed.operatingExpenses,
      inventoryCost: parsed.inventoryCost,
      discounts: parsed.discounts,
      otherExpenses: parsed.otherExpenses
    };
    const metrics = computePublicMetrics(inputs);
    const { summaryExplanation, findings, fallbackSuggestions } = detectPublicLossFindings(
      inputs,
      metrics,
      parsed.yearlyComparison
    );
    const analysisDoc = await LossAnalysis.create({
      userId: req.user._id,
      businessId: req.business._id,
      sourceType: "owner_audit",
      businessName,
      businessCategory,
      periodLabel,
      inputs: {
        totalRevenue: inputs.totalRevenue,
        purchasingCost: inputs.purchasingCost,
        operatingExpenses: inputs.operatingExpenses,
        inventoryCost: inputs.inventoryCost,
        discounts: inputs.discounts,
        otherExpenses: inputs.otherExpenses
      },
      metrics: {
        totalRevenue: metrics.totalRevenue,
        totalExpenses: metrics.totalExpenses,
        netProfit: metrics.netProfit,
        profitMargin: metrics.profitMargin,
        expenseRatio: metrics.expenseRatio,
        purchasingRatio: metrics.purchasingRatio,
        discountRatio: metrics.discountRatio,
        inventoryRatio: metrics.inventoryRatio
      },
      status: metrics.status,
      summaryExplanation,
      findings,
      aiSuggestions: fallbackSuggestions,
      isDemo: false
    });
    const analysisPayload = {
      _id: String(analysisDoc._id),
      businessName,
      businessCategory,
      periodLabel,
      currency: req.business.currency || "USD",
      inputs,
      metrics,
      status: metrics.status,
      summaryExplanation,
      findings,
      aiSuggestions: fallbackSuggestions,
      yearlyComparison: parsed.yearlyComparison,
      usedGemini: false,
      extractedSummary: {
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        extractedFiles: parsed.extractedFiles,
        summaryNote: parsed.summaryNote
      },
      validationReport: parsed.validationReport,
      createdAt: analysisDoc.createdAt
    };
    const reportDoc = await Report.create({
      businessId: req.business._id,
      ownerId: req.user._id,
      source: "uploaded",
      reportType: parsed.fileType === "csv" ? "uploaded_csv" : parsed.fileType === "pdf" ? "uploaded_pdf" : "uploaded_zip",
      title: `Uploaded ${parsed.fileType.toUpperCase()} Report: ${parsed.fileName}`,
      fileName: parsed.fileName,
      fileType: parsed.fileType,
      fileSizeBytes: file.size,
      summary: {
        totalRevenue: metrics.totalRevenue,
        totalExpenses: metrics.totalExpenses,
        netProfit: metrics.netProfit,
        profitMargin: metrics.profitMargin,
        status: metrics.status,
        findingsCount: findings.length,
        rowCount: parsed.rowCount,
        pageCount: parsed.pageCount,
        yearsDetected: parsed.yearlyComparison.length
      },
      validationReport: parsed.validationReport,
      analysisResult: analysisPayload
    });
    res.status(201).json({
      message: `Uploaded and analyzed "${parsed.fileName}" (${parsed.validationReport.validRows} valid row(s) extracted).`,
      report: reportDoc,
      analysis: analysisPayload,
      validationReport: parsed.validationReport
    });
  } catch (error) {
    console.error("[uploadOwnerBusinessReport]", error);
    res.status(500).json({ error: "Failed to process uploaded report." });
  }
}
async function listSavedReports(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const sourceParam = safeString(req.query?.source, 20);
    const filter = {
      businessId: req.business._id,
      ownerId: req.user._id
    };
    if (sourceParam === "uploaded" || sourceParam === "generated") {
      filter.source = sourceParam;
    }
    const reports = await Report.find(filter).select("-analysisResult").sort({ createdAt: -1 }).limit(50).lean();
    res.json({ reports });
  } catch (error) {
    console.error("[listSavedReports]", error);
    res.status(500).json({ error: "Failed to load saved reports." });
  }
}
async function getSavedReportById(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid report ID." });
      return;
    }
    const report = await Report.findOne({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    }).lean();
    if (!report) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    res.json({ report });
  } catch (error) {
    console.error("[getSavedReportById]", error);
    res.status(500).json({ error: "Failed to load report details." });
  }
}
async function deleteSavedReport(req, res) {
  try {
    if (!req.business || !req.user) {
      res.status(403).json({ error: "Business access required." });
      return;
    }
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid report ID." });
      return;
    }
    const deleted = await Report.findOneAndDelete({
      _id: id,
      businessId: req.business._id,
      ownerId: req.user._id
    });
    if (!deleted) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    res.json({ message: "Report deleted from history." });
  } catch (error) {
    console.error("[deleteSavedReport]", error);
    res.status(500).json({ error: "Failed to delete report." });
  }
}

// server/routes/reportRoutes.ts
var router8 = Router8();
var upload2 = multer2({
  storage: multer2.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || "").toLowerCase();
    const allowedExt = lower.endsWith(".csv") || lower.endsWith(".pdf") || lower.endsWith(".zip");
    const allowedMime = [
      "text/csv",
      "application/csv",
      "application/vnd.ms-excel",
      "text/plain",
      "application/pdf",
      "application/zip",
      "application/x-zip-compressed",
      "application/x-zip",
      "multipart/x-zip",
      "application/octet-stream"
    ].includes(file.mimetype);
    if (allowedExt && allowedMime) {
      cb(null, true);
    } else {
      cb(new Error("Only .csv, .pdf, and .zip files up to 5 MB are supported."));
    }
  }
});
function handleUploadMiddleware2(req, res, next) {
  upload2.single("file")(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer2.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Uploaded file is too large. Maximum size is 5 MB." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid file upload."
    });
  });
}
router8.use(requireAuth, requireRole("owner"), loadOwnerBusiness);
router8.post("/generate", generateBusinessReport);
router8.post("/upload", handleUploadMiddleware2, uploadOwnerBusinessReport);
router8.get("/saved", listSavedReports);
router8.get("/saved/:id", getSavedReportById);
router8.delete("/saved/:id", deleteSavedReport);
var reportRoutes_default = router8;

// server/routes/chatbotRoutes.ts
import { Router as Router9 } from "express";
import rateLimit3 from "express-rate-limit";

// server/models/ChatHistory.ts
import mongoose12, { Schema as Schema10 } from "mongoose";
var chatHistorySchema = new Schema10(
  {
    userId: {
      type: Schema10.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    businessId: {
      type: Schema10.Types.ObjectId,
      ref: "Business",
      index: true
    },
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    usedGemini: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);
chatHistorySchema.index({ userId: 1, createdAt: 1 });
var ChatHistory = mongoose12.model("ChatHistory", chatHistorySchema);

// server/controllers/chatbotController.ts
async function getChatHistory(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const messages = await ChatHistory.find({ userId: req.user._id }).sort({ createdAt: 1 }).limit(60).lean();
    res.json({ messages });
  } catch (error) {
    console.error("[getChatHistory]", error);
    res.status(500).json({ error: "Failed to load chat history." });
  }
}
async function sendChatMessage(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const question = safeString(req.body?.message, 1e3);
    if (!question) {
      res.status(400).json({ error: "Please enter a question for the Business Assistant." });
      return;
    }
    let businessContext = {};
    let businessId = void 0;
    if (req.user.role === "owner") {
      const business = await Business.findOne({ ownerId: req.user._id, isDemo: false });
      if (business) {
        businessId = business._id;
        const snapshot = await buildOwnerFinancialSnapshot(business, "all");
        const expenseByCategory = {};
        for (const item of snapshot.charts.expenseDistribution) {
          expenseByCategory[item.category] = item.amount;
        }
        businessContext = {
          businessName: business.name,
          businessCategory: business.category,
          currency: business.currency,
          overview: snapshot.overview,
          summaryExplanation: snapshot.summaryExplanation,
          findings: snapshot.findings,
          expenseByCategory,
          products: snapshot.products.slice(0, 25)
        };
      } else {
        businessContext = {
          note: "Owner has not created a business profile or entered sales/expenses yet."
        };
      }
    } else {
      const latestAnalyses = await LossAnalysis.find({
        userId: req.user._id,
        sourceType: "public_checker"
      }).sort({ createdAt: -1 }).limit(5).lean();
      if (latestAnalyses.length > 0) {
        const latest = latestAnalyses[0];
        businessContext = {
          latestCheck: {
            businessName: latest.businessName,
            businessCategory: latest.businessCategory,
            periodLabel: latest.periodLabel,
            inputs: latest.inputs,
            metrics: latest.metrics,
            summaryExplanation: latest.summaryExplanation
          },
          metrics: latest.metrics,
          findings: latest.findings,
          totalSavedChecks: latestAnalyses.length
        };
      } else {
        businessContext = {
          note: "Public user has not saved any Business Loss Checker analyses yet."
        };
      }
    }
    const recentHistory = await ChatHistory.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(8).lean();
    const orderedHistory = recentHistory.reverse().map((h) => ({ role: h.role, message: h.message }));
    const result = await answerBusinessAssistantQuestion({
      question,
      userRole: req.user.role,
      businessContext,
      history: orderedHistory
    });
    const userMsg = await ChatHistory.create({
      userId: req.user._id,
      businessId,
      role: "user",
      message: question,
      usedGemini: false
    });
    const assistantMsg = await ChatHistory.create({
      userId: req.user._id,
      businessId,
      role: "assistant",
      message: result.answer,
      usedGemini: result.usedGemini
    });
    res.json({
      userMessage: userMsg.toJSON(),
      assistantMessage: assistantMsg.toJSON()
    });
  } catch (error) {
    console.error("[sendChatMessage]", error);
    res.status(500).json({ error: "Unable to process Business Assistant message." });
  }
}
async function clearChatHistory(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    await ChatHistory.deleteMany({ userId: req.user._id });
    res.json({ message: "Chat history cleared." });
  } catch (error) {
    console.error("[clearChatHistory]", error);
    res.status(500).json({ error: "Failed to clear chat history." });
  }
}

// server/routes/chatbotRoutes.ts
var router9 = Router9();
var chatLimiter = rateLimit3({
  windowMs: 5 * 60 * 1e3,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many assistant messages. Please wait a moment." }
});
router9.use(requireAuth);
router9.get("/history", getChatHistory);
router9.post("/message", chatLimiter, sendChatMessage);
router9.delete("/history", clearChatHistory);
var chatbotRoutes_default = router9;

// server/routes/demoRoutes.ts
import { Router as Router10 } from "express";

// server/controllers/demoController.ts
async function listDemoBusinesses(_req, res) {
  try {
    const demos = await Business.find({ isDemo: true }).select("name category location currency description demoKey").lean();
    res.json({ demos });
  } catch (error) {
    console.error("[listDemoBusinesses]", error);
    res.status(500).json({ error: "Failed to load demo businesses." });
  }
}
async function getDemoBusinessDashboard(req, res) {
  try {
    const demoKey = typeof req.params.demoKey === "string" ? req.params.demoKey : "grocery-shop";
    const business = await Business.findOne({ isDemo: true, demoKey });
    if (!business) {
      res.status(404).json({ error: "Demo business dataset not found." });
      return;
    }
    const period = typeof req.query.period === "string" ? req.query.period : "all";
    const snapshot = await buildOwnerFinancialSnapshot(business, period);
    const [sales, expenses, ai] = await Promise.all([
      Sale.find({ businessId: business._id }).sort({ saleDate: -1 }).limit(20).lean(),
      Expense.find({ businessId: business._id }).sort({ expenseDate: -1 }).limit(20).lean(),
      generateAIBusinessSuggestions({
        businessName: business.name,
        businessCategory: business.category,
        periodLabel: snapshot.periodLabel,
        metrics: {
          totalRevenue: snapshot.overview.totalRevenue,
          totalExpenses: snapshot.overview.totalExpenses,
          netProfit: snapshot.overview.netProfit,
          profitMargin: snapshot.overview.profitMargin,
          expenseRatio: snapshot.overview.expenseRatio
        },
        findings: snapshot.findings,
        fallbackSuggestions: snapshot.fallbackSuggestions
      })
    ]);
    res.json({
      isDemoMode: true,
      ...snapshot,
      sales,
      expenses,
      aiSuggestions: ai.suggestions,
      usedGemini: ai.usedGemini
    });
  } catch (error) {
    console.error("[getDemoBusinessDashboard]", error);
    res.status(500).json({ error: "Failed to load demo showcase data." });
  }
}

// server/routes/demoRoutes.ts
var router10 = Router10();
router10.get("/businesses", listDemoBusinesses);
router10.get("/businesses/:demoKey", getDemoBusinessDashboard);
var demoRoutes_default = router10;

// server/routes/feedbackRoutes.ts
import { Router as Router11 } from "express";
import rateLimit4 from "express-rate-limit";

// server/controllers/feedbackController.ts
import crypto3 from "crypto";

// server/models/Feedback.ts
import mongoose13, { Schema as Schema11 } from "mongoose";
var FEEDBACK_CATEGORIES = [
  "Feedback",
  "Question",
  "Business Inquiry",
  "Feature Request",
  "Bug Report"
];
var emailDeliverySchema = new Schema11(
  {
    delivered: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["sent", "failed", "not_configured", "skipped_duplicate"],
      default: "not_configured"
    },
    provider: {
      type: String,
      enum: ["resend", "smtp", "none", "preview"],
      default: "none"
    },
    senderDisplayName: {
      type: String,
      default: "Business Loss Detector"
    },
    recipient: { type: String, trim: true },
    messageId: { type: String, trim: true },
    reason: { type: String, trim: true },
    attemptedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);
var feedbackReplySchema = new Schema11({
  ownerId: {
    type: Schema11.Types.ObjectId,
    ref: "User",
    required: true
  },
  ownerName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  ownerEmail: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 160
  },
  subject: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  body: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 3e3
  },
  sentAt: {
    type: Date,
    default: Date.now
  },
  emailDelivery: {
    type: emailDeliverySchema,
    required: true
  }
});
var feedbackSchema = new Schema11(
  {
    userId: {
      type: Schema11.Types.ObjectId,
      ref: "User",
      index: true
    },
    senderRole: {
      type: String,
      enum: ["public", "owner", "guest"],
      default: "guest",
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160
    },
    category: {
      type: String,
      enum: FEEDBACK_CATEGORIES,
      default: "Feedback"
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2e3
    },
    status: {
      type: String,
      enum: ["unread", "read", "replied", "resolved"],
      default: "unread",
      index: true
    },
    ownerNote: {
      type: String,
      trim: true,
      maxlength: 1e3
    },
    dedupeKey: {
      type: String,
      index: true
    },
    notificationEmail: {
      type: emailDeliverySchema
    },
    replies: {
      type: [feedbackReplySchema],
      default: []
    },
    readAt: { type: Date },
    repliedAt: { type: Date },
    resolvedAt: { type: Date }
  },
  { timestamps: true }
);
feedbackSchema.index({ createdAt: -1 });
feedbackSchema.index({ dedupeKey: 1, createdAt: -1 });
var Feedback = mongoose13.model("Feedback", feedbackSchema);

// server/controllers/feedbackController.ts
var DUPLICATE_NOTIFICATION_WINDOW_MS = 5 * 60 * 1e3;
function computeFeedbackDedupeKey(email, category, message) {
  const normalized = `${email.trim().toLowerCase()}|${category.trim().toLowerCase()}|${message.trim().toLowerCase().replace(/\s+/g, " ")}`;
  return crypto3.createHash("sha256").update(normalized).digest("hex");
}
async function resolveOwnerNotificationRecipient() {
  const configured = process.env.OWNER_NOTIFICATION_EMAIL?.trim().toLowerCase();
  if (configured && validateEmail(configured)) {
    return configured;
  }
  const primaryOwner = await User.findOne({
    role: "owner",
    isDemo: { $ne: true }
  }).sort({ createdAt: 1 }).select("email").lean();
  if (primaryOwner?.email && validateEmail(primaryOwner.email)) {
    return primaryOwner.email.toLowerCase();
  }
  const anyOwner = await User.findOne({ role: "owner" }).sort({ createdAt: 1 }).select("email").lean();
  if (anyOwner?.email && validateEmail(anyOwner.email)) {
    return anyOwner.email.toLowerCase();
  }
  return null;
}
async function submitFeedback(req, res) {
  try {
    const name = safeString(req.body?.name, 120);
    const email = safeString(req.body?.email, 160).toLowerCase();
    const message = safeString(req.body?.message, 2e3);
    const rawCategory = safeString(req.body?.category, 60);
    const category = FEEDBACK_CATEGORIES.includes(rawCategory) ? rawCategory : "Feedback";
    if (name.length < 2) {
      res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (message.length < 10) {
      res.status(400).json({ error: "Please include a brief message (at least 10 characters)." });
      return;
    }
    const senderRole = req.user?.role === "owner" ? "owner" : req.user?.role === "public" ? "public" : "guest";
    const dedupeKey = computeFeedbackDedupeKey(email, category, message);
    const windowStart = new Date(Date.now() - DUPLICATE_NOTIFICATION_WINDOW_MS);
    const recentDuplicate = await Feedback.findOne({
      dedupeKey,
      createdAt: { $gte: windowStart },
      "notificationEmail.status": { $in: ["sent", "skipped_duplicate"] }
    }).select("_id").lean();
    const feedback = await Feedback.create({
      userId: req.user?._id,
      senderRole,
      name,
      email,
      category,
      message,
      status: "unread",
      dedupeKey
    });
    let notificationRecord;
    if (recentDuplicate) {
      notificationRecord = {
        delivered: false,
        status: "skipped_duplicate",
        provider: "none",
        senderDisplayName: SENDER_DISPLAY_NAME,
        reason: "Duplicate message notification suppressed within the 5-minute deduplication window.",
        attemptedAt: /* @__PURE__ */ new Date()
      };
    } else {
      const ownerRecipient = await resolveOwnerNotificationRecipient();
      if (!ownerRecipient) {
        notificationRecord = {
          delivered: false,
          status: "not_configured",
          provider: "none",
          senderDisplayName: SENDER_DISPLAY_NAME,
          reason: "No business owner email address is configured to receive notifications.",
          attemptedAt: /* @__PURE__ */ new Date()
        };
      } else {
        const sendResult = await sendOwnerFeedbackNotificationEmail({
          ownerEmail: ownerRecipient,
          senderName: name,
          senderEmail: email,
          category,
          message,
          submittedAt: feedback.createdAt,
          feedbackId: String(feedback._id)
        });
        notificationRecord = {
          delivered: sendResult.delivered,
          status: sendResult.status,
          provider: sendResult.provider,
          senderDisplayName: sendResult.senderDisplayName,
          recipient: ownerRecipient,
          messageId: sendResult.messageId,
          reason: sendResult.reason,
          attemptedAt: /* @__PURE__ */ new Date()
        };
      }
    }
    feedback.notificationEmail = notificationRecord;
    await feedback.save();
    const responseMessage = notificationRecord.delivered ? "Message saved in database and email notification sent to the business owner." : notificationRecord.status === "skipped_duplicate" ? "Message saved in database. Duplicate email notification was skipped." : notificationRecord.status === "not_configured" ? "Message saved in the owner inbox database. Email notification is not currently configured on this server." : "Message saved in the owner inbox database, but email notification delivery failed.";
    res.status(201).json({
      message: responseMessage,
      feedback,
      emailNotification: notificationRecord
    });
  } catch (error) {
    console.error("[submitFeedback]", error);
    res.status(500).json({ error: "Unable to submit feedback message right now." });
  }
}
async function listOwnerFeedback(req, res) {
  try {
    const statusFilter = safeString(req.query?.status, 20);
    const filter = {};
    if (statusFilter === "unread" || statusFilter === "read" || statusFilter === "replied" || statusFilter === "resolved") {
      filter.status = statusFilter;
    }
    const [items, total, unreadCount, readCount, repliedCount, resolvedCount] = await Promise.all([
      Feedback.find(filter).sort({ createdAt: -1 }).limit(200),
      Feedback.countDocuments(),
      Feedback.countDocuments({ status: "unread" }),
      Feedback.countDocuments({ status: "read" }),
      Feedback.countDocuments({ status: "replied" }),
      Feedback.countDocuments({ status: "resolved" })
    ]);
    res.json({
      feedbacks: items,
      counts: {
        total,
        unread: unreadCount,
        read: readCount,
        replied: repliedCount,
        resolved: resolvedCount
      }
    });
  } catch (error) {
    console.error("[listOwnerFeedback]", error);
    res.status(500).json({ error: "Failed to load feedback messages." });
  }
}
async function getFeedbackById(req, res) {
  try {
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid feedback ID." });
      return;
    }
    const item = await Feedback.findById(id);
    if (!item) {
      res.status(404).json({ error: "Feedback message not found." });
      return;
    }
    const shouldMarkRead = req.query?.markRead === "true";
    if (shouldMarkRead && item.status === "unread") {
      item.status = "read";
      item.readAt = /* @__PURE__ */ new Date();
      await item.save();
    }
    res.json({ feedback: item });
  } catch (error) {
    console.error("[getFeedbackById]", error);
    res.status(500).json({ error: "Failed to load feedback message." });
  }
}
async function replyToFeedback(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid feedback ID." });
      return;
    }
    const body = safeString(req.body?.body, 3e3);
    if (body.length < 2) {
      res.status(400).json({ error: "Please enter a reply message (at least 2 characters)." });
      return;
    }
    const existing = await Feedback.findById(id);
    if (!existing) {
      res.status(404).json({ error: "Feedback message not found." });
      return;
    }
    const rawSubject = safeString(req.body?.subject, 200);
    const subject = rawSubject || `Re: Your ${existing.category} \u2014 ${SENDER_DISPLAY_NAME}`;
    const sendResult = await sendFeedbackReplyEmail({
      toEmail: existing.email,
      recipientName: existing.name,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
      subject,
      replyBody: body,
      originalMessage: existing.message,
      category: existing.category
    });
    const emailDelivery = {
      delivered: sendResult.delivered,
      status: sendResult.status,
      provider: sendResult.provider,
      senderDisplayName: sendResult.senderDisplayName,
      recipient: existing.email,
      messageId: sendResult.messageId,
      reason: sendResult.reason,
      attemptedAt: /* @__PURE__ */ new Date()
    };
    const now = /* @__PURE__ */ new Date();
    existing.replies.push({
      ownerId: req.user._id,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
      subject,
      body,
      sentAt: now,
      emailDelivery
    });
    if (!existing.readAt) existing.readAt = now;
    existing.repliedAt = now;
    if (existing.status !== "resolved") {
      existing.status = "replied";
    }
    await existing.save();
    const responseMessage = emailDelivery.delivered ? `Reply saved and emailed to ${existing.email}.` : emailDelivery.status === "not_configured" ? "Reply saved in MongoDB. Outbound email is not configured on this server, so no email was dispatched." : "Reply saved in MongoDB, but outbound email delivery failed.";
    res.status(201).json({
      message: responseMessage,
      feedback: existing,
      emailDelivery
    });
  } catch (error) {
    console.error("[replyToFeedback]", error);
    res.status(500).json({ error: "Failed to send reply." });
  }
}
async function updateFeedbackStatus(req, res) {
  try {
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid feedback ID." });
      return;
    }
    const existing = await Feedback.findById(id);
    if (!existing) {
      res.status(404).json({ error: "Feedback message not found." });
      return;
    }
    if (req.body?.status !== void 0) {
      const nextStatus = safeString(req.body.status, 20);
      if (nextStatus !== "unread" && nextStatus !== "read" && nextStatus !== "replied" && nextStatus !== "resolved") {
        res.status(400).json({ error: "Invalid feedback status." });
        return;
      }
      existing.status = nextStatus;
      const now = /* @__PURE__ */ new Date();
      if (nextStatus === "read" && !existing.readAt) existing.readAt = now;
      if (nextStatus === "replied" && !existing.repliedAt) existing.repliedAt = now;
      if (nextStatus === "resolved") existing.resolvedAt = now;
    }
    if (req.body?.ownerNote !== void 0) {
      existing.ownerNote = safeString(req.body.ownerNote, 1e3) || void 0;
    }
    await existing.save();
    res.json({ feedback: existing });
  } catch (error) {
    console.error("[updateFeedbackStatus]", error);
    res.status(500).json({ error: "Failed to update feedback status." });
  }
}
async function deleteFeedback(req, res) {
  try {
    const id = String(req.params.id || "");
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: "Invalid feedback ID." });
      return;
    }
    const deleted = await Feedback.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ error: "Feedback message not found." });
      return;
    }
    res.json({ message: "Feedback entry deleted." });
  } catch (error) {
    console.error("[deleteFeedback]", error);
    res.status(500).json({ error: "Failed to delete feedback entry." });
  }
}

// server/routes/feedbackRoutes.ts
var router11 = Router11();
var feedbackSubmitLimiter = rateLimit4({
  windowMs: 15 * 60 * 1e3,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many messages sent. Please wait a few minutes and try again." }
});
var feedbackReplyLimiter = rateLimit4({
  windowMs: 15 * 60 * 1e3,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many replies sent. Please wait a few minutes and try again." }
});
router11.post("/", feedbackSubmitLimiter, optionalAuth, submitFeedback);
router11.get("/", requireAuth, requireRole("owner"), listOwnerFeedback);
router11.get("/:id", requireAuth, requireRole("owner"), getFeedbackById);
router11.post("/:id/reply", requireAuth, requireRole("owner"), feedbackReplyLimiter, replyToFeedback);
router11.patch("/:id", requireAuth, requireRole("owner"), updateFeedbackStatus);
router11.delete("/:id", requireAuth, requireRole("owner"), deleteFeedback);
var feedbackRoutes_default = router11;

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function isAllowedOrigin(origin, allowedOrigins) {
  const normalized = origin.replace(/\/$/, "");
  if (allowedOrigins.has(normalized)) {
    return true;
  }
  return /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(normalized) || /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com$/i.test(normalized) || /^https:\/\/[a-z0-9.-]+\.usercontent\.goog$/i.test(normalized) || /^https:\/\/[a-z0-9.-]+\.google\.com$/i.test(normalized);
}
async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3e3);
  app.set("trust proxy", 1);
  const allowedOrigins = /* @__PURE__ */ new Set([
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ]);
  if (process.env.APP_URL) {
    allowedOrigins.add(process.env.APP_URL.replace(/\/$/, ""));
  }
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        callback(null, isAllowedOrigin(origin, allowedOrigins));
      },
      credentials: true
    })
  );
  app.use(express.json({ limit: "1mb" }));
  const dbReadyPromise = connectDatabase().then(async (info) => {
    await ensureDemoDataSeeded();
    return info;
  }).catch((err) => {
    console.error("[Database Startup Error]", err instanceof Error ? err.message : err);
    throw err;
  });
  dbReadyPromise.catch(() => {
  });
  app.get("/api/health", (_req, res) => {
    const dbStatus = getDatabaseStatus();
    if (dbStatus.error) {
      res.status(503).json({
        status: "error",
        database: "disconnected",
        mongoMode: dbStatus.mode,
        persistent: false,
        error: dbStatus.error
      });
      return;
    }
    res.json({
      status: "ok",
      database: mongoose14.connection.readyState === 1 ? "connected" : "connecting",
      mongoMode: dbStatus.mode,
      persistent: dbStatus.persistent,
      ...dbStatus.warning ? { warning: dbStatus.warning } : {}
    });
  });
  app.use("/api", async (_req, res, next) => {
    try {
      await dbReadyPromise;
      next();
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : "Database is currently unavailable. Please verify MONGODB_URI configuration."
      });
    }
  });
  app.use("/api/auth", authRoutes_default);
  app.use("/api/business", businessRoutes_default);
  app.use("/api/sales", salesRoutes_default);
  app.use("/api/expenses", expenseRoutes_default);
  app.use("/api/products", productRoutes_default);
  app.use("/api/inventory", inventoryRoutes_default);
  app.use("/api/analysis", analysisRoutes_default);
  app.use("/api/reports", reportRoutes_default);
  app.use("/api/chatbot", chatbotRoutes_default);
  app.use("/api/demo", demoRoutes_default);
  app.use("/api/feedback", feedbackRoutes_default);
  app.use("/api", notFoundApiHandler);
  app.use(errorMiddleware);
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server] ProfitLens MERN Server running on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("[Startup Error]", err);
  process.exit(1);
});
