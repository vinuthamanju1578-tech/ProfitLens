import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { InventoryTransactionItem, ProductItem } from '../../types';
import { formatCurrency, formatDate, formatPercent } from '../../utils/format';

interface ProductInventoryManagerProps {
  mode: 'products' | 'inventory';
  currency: string;
  products: ProductItem[];
  onChanged: () => void;
}

export function ProductInventoryManager({
  mode,
  currency,
  products,
  onChanged,
}: ProductInventoryManagerProps) {
  const [transactions, setTransactions] = useState<InventoryTransactionItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Product Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('General');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [savingProduct, setSavingProduct] = useState(false);

  // Inventory Movement Form
  const [moveProductId, setMoveProductId] = useState('');
  const [moveType, setMoveType] = useState<'restock' | 'wastage' | 'adjustment'>('restock');
  const [moveQty, setMoveQty] = useState('1');
  const [moveReason, setMoveReason] = useState('');
  const [savingMove, setSavingMove] = useState(false);

  const loadTransactions = async () => {
    try {
      const data = await apiRequest<{ transactions: InventoryTransactionItem[] }>(
        '/api/inventory/transactions'
      );
      setTransactions(data.transactions || []);
    } catch {
      setTransactions([]);
    }
  };

  useEffect(() => {
    if (mode === 'inventory') {
      void loadTransactions();
      if (!moveProductId && products.length > 0) {
        setMoveProductId(products[0]._id);
      }
    }
  }, [mode, products]);

  const resetProductForm = () => {
    setEditingId(null);
    setName('');
    setSku('');
    setCategory('General');
    setPurchasePrice('');
    setSellingPrice('');
    setStockQuantity('0');
    setReorderLevel('10');
    setError(null);
  };

  const handleEditProduct = (p: ProductItem) => {
    setEditingId(p._id);
    setName(p.name);
    setSku(p.sku || '');
    setCategory(p.category);
    setPurchasePrice(String(p.purchasePrice));
    setSellingPrice(String(p.sellingPrice));
    setStockQuantity(String(p.stockQuantity));
    setReorderLevel(String(p.reorderLevel));
    setError(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const pur = Number(purchasePrice);
    const sel = Number(sellingPrice);
    const stk = Number(stockQuantity);
    const reo = Number(reorderLevel);

    if (!name.trim()) {
      setError('Product name is required.');
      return;
    }
    if (!Number.isFinite(pur) || pur < 0 || !Number.isFinite(sel) || sel < 0) {
      setError('Purchase and selling prices must be non-negative numbers.');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        name: name.trim(),
        sku: sku.trim() || undefined,
        category: category.trim() || 'General',
        purchasePrice: pur,
        sellingPrice: sel,
        stockQuantity: stk,
        reorderLevel: reo,
      };
      if (editingId) {
        await apiRequest(`/api/products/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetProductForm();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const qty = Number(moveQty);
    if (!moveProductId || !Number.isFinite(qty) || qty <= 0) {
      setError('Select a product and enter a quantity greater than zero.');
      return;
    }
    setSavingMove(true);
    try {
      await apiRequest('/api/inventory/movement', {
        method: 'POST',
        body: JSON.stringify({
          productId: moveProductId,
          type: moveType,
          quantity: qty,
          direction: moveType === 'adjustment' ? 'set' : undefined,
          reason: moveReason.trim() || undefined,
        }),
      });
      setMoveQty('1');
      setMoveReason('');
      await loadTransactions();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record stock movement.');
    } finally {
      setSavingMove(false);
    }
  };

  if (mode === 'products') {
    const unitProfitPreview = (Number(sellingPrice) || 0) - (Number(purchasePrice) || 0);
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveProduct}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit Product' : 'Add Product'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetProductForm}
                className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Product Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Whole Milk 1L"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU (Optional)</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Price *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Selling Price *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Available Stock
              </label>
              <input
                type="number"
                min="0"
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Low-Stock Alert Level
              </label>
              <input
                type="number"
                min="0"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
            <span className="text-slate-600">Profit per Unit</span>
            <span
              className={`font-bold font-mono-tabular ${
                unitProfitPreview >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatCurrency(unitProfitPreview, currency)}
            </span>
          </div>

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={savingProduct}
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {savingProduct ? 'Saving...' : editingId ? 'Update Product' : 'Add Product'}
          </button>
        </form>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Product Catalog &amp; Profit Margins ({products.length})
            </h2>
          </div>

          {products.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
              No products added yet. Add your products on the left to track per-item profit.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-3 font-semibold">Product</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">Purchase</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">Selling</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">Unit Profit</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">Stock</th>
                    <th className="py-2.5 pr-3 font-semibold">Margin Status</th>
                    <th className="py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="text-xs text-slate-500">
                          {p.category} · Sold: {p.unitsSold}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {formatCurrency(p.purchasePrice, currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {formatCurrency(p.sellingPrice, currency)}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono-tabular font-semibold ${
                          p.unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(p.unitProfit, currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {p.stockQuantity}
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            p.profitStatus === 'negative'
                              ? 'text-rose-700'
                              : p.profitStatus === 'low'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }
                        >
                          {p.profitStatus === 'negative'
                            ? 'Negative Profit'
                            : p.profitStatus === 'low'
                              ? `Low (${formatPercent(p.marginPercent)})`
                              : `Positive (${formatPercent(p.marginPercent)})`}
                        </span>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => handleEditProduct(p)}
                          aria-label="Edit product"
                          className="p-1 text-slate-600 hover:text-blue-700 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(p._id)}
                          aria-label="Delete product"
                          className="p-1 text-slate-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Inventory Management View
  const lowStockItems = products.filter((p) => p.isLowStock);
  const slowMovingItems = products.filter((p) => p.isSlowMoving);

  return (
    <div className="space-y-6">
      {/* Stock Alerts Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Low-Stock Products ({lowStockItems.length})
          </h3>
          {lowStockItems.length === 0 ? (
            <p className="text-xs text-emerald-700">All products are above their reorder levels.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {lowStockItems.map((p) => (
                <li key={p._id} className="py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-800">{p.name}</span>
                  <span className="font-mono-tabular text-amber-700 font-semibold">
                    {p.stockQuantity} left (Min: {p.reorderLevel})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Slow-Moving / Unsold Stock ({slowMovingItems.length})
          </h3>
          {slowMovingItems.length === 0 ? (
            <p className="text-xs text-emerald-700">No slow-moving stock detected.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {slowMovingItems.map((p) => (
                <li key={p._id} className="py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-800">{p.name}</span>
                  <span className="font-mono-tabular text-rose-700 font-semibold">
                    {p.stockQuantity} units · Value: {formatCurrency(p.stockValue, currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveMovement}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">Record Stock Movement / Wastage</h2>

          {products.length === 0 ? (
            <p className="text-xs text-slate-500">
              Add products under Product Management first to track inventory movements.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product *</label>
                <select
                  value={moveProductId}
                  onChange={(e) => setMoveProductId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} (Available: {p.stockQuantity})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Movement Type
                  </label>
                  <select
                    value={moveType}
                    onChange={(e) =>
                      setMoveType(e.target.value as 'restock' | 'wastage' | 'adjustment')
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="restock">Restock (+)</option>
                    <option value="wastage">Wastage / Spoilage (-)</option>
                    <option value="adjustment">Set Exact Stock</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={moveQty}
                    onChange={(e) => setMoveQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reason / Note
                </label>
                <input
                  type="text"
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  placeholder="e.g., Supplier batch delivery or expired stock"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {error && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={savingMove}
                className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {savingMove ? 'Updating...' : 'Record Stock Movement'}
              </button>
            </>
          )}
        </form>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Inventory Movement History</h2>
          {transactions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
              No stock movements logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-3 font-semibold">Date</th>
                    <th className="py-2.5 pr-3 font-semibold">Product</th>
                    <th className="py-2.5 pr-3 font-semibold">Type</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">Change</th>
                    <th className="py-2.5 pr-3 font-semibold text-right">New Stock</th>
                    <th className="py-2.5 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => (
                    <tr key={t._id}>
                      <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(t.transactionDate)}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{t.productName}</td>
                      <td className="py-2.5 pr-3 text-xs capitalize text-slate-700">{t.type}</td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono-tabular font-semibold ${
                          t.quantityChange >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {t.quantityChange >= 0 ? `+${t.quantityChange}` : t.quantityChange}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">{t.newStock}</td>
                      <td className="py-2.5 text-xs text-slate-600">{t.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
