import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { ProductItem, SaleItem } from '../../types';
import { formatCurrency, formatDate } from '../../utils/format';

interface SalesManagerProps {
  currency: string;
  products: ProductItem[];
  onChanged: () => void;
}

export function SalesManager({ currency, products, onChanged }: SalesManagerProps) {
  const [sales, setSales] = useState<SaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [productId, setProductId] = useState('');
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<SaleItem['paymentMethod']>('Cash');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSales = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (period !== 'all') qs.set('period', period);
      if (search.trim()) qs.set('search', search.trim());
      const data = await apiRequest<{ sales: SaleItem[] }>(`/api/sales?${qs.toString()}`);
      setSales(data.sales || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sales.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSales();
  }, [period]);

  const handleSelectProduct = (pid: string) => {
    setProductId(pid);
    const prod = products.find((p) => p._id === pid);
    if (prod) {
      setItemName(prod.name);
      setUnitPrice(String(prod.sellingPrice));
      setCostPrice(String(prod.purchasePrice));
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setProductId('');
    setItemName('');
    setQuantity('1');
    setUnitPrice('');
    setCostPrice('');
    setDiscount('0');
    setPaymentMethod('Cash');
    setSaleDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setError(null);
  };

  const handleEdit = (sale: SaleItem) => {
    setEditingId(sale._id);
    setProductId(sale.productId || '');
    setItemName(sale.itemName);
    setQuantity(String(sale.quantity));
    setUnitPrice(String(sale.unitPrice));
    setCostPrice(String(sale.costPrice));
    setDiscount(String(sale.discount));
    setPaymentMethod(sale.paymentMethod);
    setSaleDate(new Date(sale.saleDate).toISOString().slice(0, 10));
    setNotes(sale.notes || '');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const qty = Number(quantity);
    const price = Number(unitPrice);
    const cost = Number(costPrice || 0);
    const disc = Number(discount || 0);

    if (!itemName.trim()) {
      setError('Item or sale title is required.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 1 || !Number.isFinite(price) || price <= 0) {
      setError('Quantity (>= 1) and unit price (> 0) must be valid numbers.');
      return;
    }
    if (disc > qty * price) {
      setError('Discount cannot exceed gross sale total.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        productId: productId || undefined,
        itemName: itemName.trim(),
        quantity: qty,
        unitPrice: price,
        costPrice: cost,
        discount: disc,
        paymentMethod,
        saleDate,
        notes: notes.trim() || undefined,
      };

      if (editingId) {
        await apiRequest(`/api/sales/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/sales', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      resetForm();
      await loadSales();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save sale.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/sales/${id}`, { method: 'DELETE' });
      await loadSales();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete sale.');
    }
  };

  const previewTotal = Math.max(
    0,
    (Number(quantity) || 0) * (Number(unitPrice) || 0) - (Number(discount) || 0)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add/Edit Sale Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            {editingId ? 'Edit Sale Entry' : 'Record New Sale'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          )}
        </div>

        {!editingId && products.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Link Product (Auto-Deducts Stock)
            </label>
            <select
              value={productId}
              onChange={(e) => handleSelectProduct(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Custom / Manual Sale Entry</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} (Stock: {p.stockQuantity})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Item / Title *</label>
          <input
            type="text"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g., Basmati Rice 5kg"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
            <input
              type="number"
              min="1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Unit Price *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Unit Cost</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Discount</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as SaleItem['paymentMethod'])}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
              <option value="UPI / Digital">UPI / Digital</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sale Date</label>
            <input
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
          <span className="text-slate-600 font-medium">Net Sale Total</span>
          <span className="text-sm font-bold font-mono-tabular text-emerald-700">
            {formatCurrency(previewTotal, currency)}
          </span>
        </div>

        {error && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {saving ? 'Saving...' : editingId ? 'Update Sale' : 'Add Sale'}
        </button>
      </form>

      {/* Sales Table */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">Sales History</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadSales();
                }}
                placeholder="Search item..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-40"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadSales()}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Filter
            </button>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            >
              <option value="all">All Dates</option>
              <option value="daily">Today</option>
              <option value="weekly">Last 7 Days</option>
              <option value="monthly">This Month</option>
              <option value="yearly">This Year</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-6">Loading sales records...</p>
        ) : sales.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
            No sales records found for this filter. Record your first sale on the left.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-3 font-semibold">Date</th>
                  <th className="py-2.5 pr-3 font-semibold">Item</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Qty</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Discount</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Total</th>
                  <th className="py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr key={s._id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDate(s.saleDate)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-900">{s.itemName}</p>
                      <p className="text-xs text-slate-500">{s.paymentMethod}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular">{s.quantity}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-rose-700">
                      {s.discount > 0 ? `-${formatCurrency(s.discount, currency)}` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular font-semibold text-emerald-700">
                      {formatCurrency(s.totalAmount, currency)}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(s)}
                        aria-label="Edit sale"
                        className="p-1 text-slate-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(s._id)}
                        aria-label="Delete sale"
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
