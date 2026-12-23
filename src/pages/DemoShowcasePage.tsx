import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { apiRequest } from '../services/api';
import type { OwnerDashboardSnapshot } from '../types';
import { OwnerCharts } from '../components/OwnerCharts';
import { formatCurrency, formatPercent } from '../utils/format';
import type { AppRoute } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';

const DEMO_OPTIONS = [
  { key: 'grocery-shop', label: 'Grocery Shop (Loss Example)' },
  { key: 'retail-shop', label: 'Retail Shop (Discount Erosion)' },
  { key: 'small-business', label: 'Small Business (Healthy Profit)' },
];

export function DemoShowcasePage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { user } = useAuth();
  const [selectedKey, setSelectedKey] = useState('grocery-shop');
  const [snapshot, setSnapshot] = useState<OwnerDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<OwnerDashboardSnapshot>(`/api/demo/businesses/${selectedKey}`)
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load demo data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedKey]);

  const cur = snapshot?.business.currency || 'USD';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Explicit Demo Mode Notice */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-blue-950">
              Demonstration Mode — Sample Business Data Only
            </p>
            <p className="text-xs text-blue-800 mt-0.5">
              These sample businesses are stored in MongoDB so you can preview how ProfitLens
              detects losses before registering your own shop.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onNavigate(
              user
                ? user.role === 'owner'
                  ? 'owner-dashboard'
                  : 'public-dashboard'
                : 'owner-register'
            )
          }
          className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {user
            ? user.role === 'owner'
              ? 'Open Owner Dashboard'
              : 'Open My Dashboard'
            : 'Register My Real Business'}
        </button>
      </div>

      {/* Demo Switcher */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-white border border-slate-200 rounded-xl">
        {DEMO_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setSelectedKey(opt.key)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              selectedKey === opt.key
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading sample business records from MongoDB...
        </div>
      ) : error || !snapshot ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-700">
          {error || 'Unable to load sample data.'}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary Banner */}
          <div
            className={`rounded-xl p-5 border ${
              snapshot.overview.status === 'loss'
                ? 'bg-rose-50 border-rose-200'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {snapshot.overview.status === 'loss' ? (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  {snapshot.business.name} · {snapshot.business.category}
                </p>
                <p className="text-sm font-medium text-slate-900 mt-1">
                  {snapshot.summaryExplanation}
                </p>
              </div>
            </div>
          </div>

          {/* Overview KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Revenue</p>
              <p className="text-2xl font-bold font-mono-tabular text-blue-700 mt-1">
                {formatCurrency(snapshot.overview.totalRevenue, cur)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Expenses</p>
              <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                {formatCurrency(snapshot.overview.totalExpenses, cur)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Net Profit / Loss</p>
              <p
                className={`text-2xl font-bold font-mono-tabular mt-1 ${
                  snapshot.overview.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(snapshot.overview.netProfit, cur)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Profit Margin</p>
              <p
                className={`text-2xl font-bold font-mono-tabular mt-1 ${
                  (snapshot.overview.profitMargin ?? 0) >= 0
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {formatPercent(snapshot.overview.profitMargin)}
              </p>
            </div>
          </div>

          <OwnerCharts snapshot={snapshot} showAll />

          {/* Detected Loss Findings */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Detected Business Problems ({snapshot.findings.length})
            </h2>
            <div className="divide-y divide-slate-200">
              {snapshot.findings.map((f, idx) => (
                <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{f.problemName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        f.severity === 'High'
                          ? 'text-rose-700'
                          : f.severity === 'Medium'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                      }`}
                    >
                      {f.severity} Severity · {f.area}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{f.explanation}</p>
                  <p className="text-xs text-blue-800 bg-blue-50 px-3 py-2 rounded-lg">
                    <strong>Recommended Action:</strong> {f.recommendedAction}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Products Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Sample Product Margins &amp; Stock</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Product</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Purchase</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Selling</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Unit Profit</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Stock</th>
                    <th className="py-2.5 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.products.map((p) => (
                    <tr key={p._id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{p.name}</td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular">
                        {formatCurrency(p.purchasePrice, cur)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular">
                        {formatCurrency(p.sellingPrice, cur)}
                      </td>
                      <td
                        className={`py-2.5 pr-4 text-right font-mono-tabular font-semibold ${
                          p.unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(p.unitProfit, cur)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular">
                        {p.stockQuantity}
                      </td>
                      <td className="py-2.5 text-right text-xs font-semibold">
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
                              ? 'Low Margin'
                              : 'Positive'}
                        </span>
                        {p.isSlowMoving && <span className="text-slate-500"> · Slow-Moving</span>}
                        {p.isLowStock && <span className="text-amber-700"> · Low Stock</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
