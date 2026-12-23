import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Boxes,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { useAuth, useFileAnalysisUpload, useOwnerDashboard } from '../hooks';
import { apiRequest } from '../services/api';
import {
  BUSINESS_CATEGORIES,
  type Business,
  type BusinessCategory,
} from '../types';
import { OwnerCharts } from '../components/OwnerCharts';
import { SalesManager } from '../components/owner/SalesManager';
import { ExpenseManager } from '../components/owner/ExpenseManager';
import { ProductInventoryManager } from '../components/owner/ProductInventoryManager';
import { ReportsPanel } from '../components/owner/ReportsPanel';
import { BusinessAssistantPanel } from '../components/BusinessAssistantPanel';
import { YearlyComparisonChart } from '../components/YearlyComparisonChart';
import { FeedbackInbox } from '../components/owner/FeedbackInbox';
import { HistoricalTrendsPanel } from '../components/owner/HistoricalTrendsPanel';
import { formatCurrency, formatDate, formatPercent } from '../utils/format';
import type { AppRoute } from '../components/Navbar';

type OwnerSection =
  | 'overview'
  | 'sales'
  | 'expenses'
  | 'products'
  | 'inventory'
  | 'loss-detection'
  | 'trends-warnings'
  | 'analytics'
  | 'ai-suggestions'
  | 'reports'
  | 'feedback'
  | 'settings';

const NAV_ITEMS: Array<{ id: OwnerSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'sales', label: 'Sales Management', icon: DollarSign },
  { id: 'expenses', label: 'Expense Management', icon: Receipt },
  { id: 'products', label: 'Product Management', icon: Package },
  { id: 'inventory', label: 'Inventory Management', icon: Boxes },
  { id: 'loss-detection', label: 'Loss Detection', icon: ShieldAlert },
  { id: 'trends-warnings', label: 'Trends & Warnings', icon: Activity },
  { id: 'analytics', label: 'Business Analytics', icon: BarChart3 },
  { id: 'ai-suggestions', label: 'AI Suggestions', icon: Bot },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'feedback', label: 'Feedback Details', icon: MessageSquare },
  { id: 'settings', label: 'Profile & Settings', icon: Settings },
];

export function OwnerDashboard({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { user, business, logout, updateBusinessState } = useAuth();
  const [section, setSection] = useState<OwnerSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    period,
    setPeriod,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    snapshot,
    loading,
    needsBusinessSetup,
    setNeedsBusinessSetup,
    error,
    setError,
    unreadFeedbackCount,
    setUnreadFeedbackCount,
    activeWarningCount,
    setActiveWarningCount,
    latestAudit,
    runningAudit,
    loadDashboard,
    runAudit: handleRunAudit,
  } = useOwnerDashboard();

  const {
    fileName: csvFileName,
    summaryNote: csvNote,
    error: csvError,
    uploading: csvLoading,
    analysis: csvAnalysis,
    inputRef: csvInputRef,
    uploadFile: uploadOwnerFile,
    resetUpload: resetOwnerFileUpload,
  } = useFileAnalysisUpload();

  // Business Profile Settings Form
  const [bizName, setBizName] = useState(business?.name || '');
  const [bizCategory, setBizCategory] = useState<BusinessCategory>(
    business?.category || 'Retail Shop'
  );
  const [bizLocation, setBizLocation] = useState(business?.location || '');
  const [bizCurrency, setBizCurrency] = useState(business?.currency || 'USD');
  const [bizBudget, setBizBudget] = useState(String(business?.monthlyFixedBudget || 0));
  const [bizLowStock, setBizLowStock] = useState(String(business?.lowStockThreshold || 10));
  const [bizSlowDays, setBizSlowDays] = useState(String(business?.slowMovingDays || 30));
  const [bizDesc, setBizDesc] = useState(business?.description || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (business) {
      setBizName(business.name);
      setBizCategory(business.category);
      setBizLocation(business.location || '');
      setBizCurrency(business.currency || 'USD');
      setBizBudget(String(business.monthlyFixedBudget || 0));
      setBizLowStock(String(business.lowStockThreshold || 10));
      setBizSlowDays(String(business.slowMovingDays || 30));
      setBizDesc(business.description || '');
    }
  }, [business]);

  const handleOwnerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadOwnerFile(file, {
      businessName: business?.name,
      businessCategory: business?.category,
    });
  };

  const handleSaveBusinessProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg(null);
    setError(null);
    try {
      const data = await apiRequest<{ business: Business }>('/api/business/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: bizName.trim(),
          category: bizCategory,
          location: bizLocation.trim() || undefined,
          currency: bizCurrency,
          monthlyFixedBudget: Number(bizBudget || 0),
          lowStockThreshold: Number(bizLowStock || 10),
          slowMovingDays: Number(bizSlowDays || 30),
          description: bizDesc.trim() || undefined,
        }),
      });
      updateBusinessState(data.business);
      setSettingsSavedMsg('Business profile updated successfully.');
      setNeedsBusinessSetup(false);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save business profile.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('owner-login');
  };

  const cur = snapshot?.business.currency || business?.currency || 'USD';

  // If business profile was not created yet
  if (needsBusinessSetup) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <form
          onSubmit={handleSaveBusinessProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h1 className="text-xl font-bold text-slate-900">Complete Your Business Profile</h1>
          <p className="text-sm text-slate-600">
            Enter your store details to activate sales, expense, and loss diagnostics.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business Name *</label>
            <input
              type="text"
              required
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={bizCategory}
                onChange={(e) => setBizCategory(e.target.value as BusinessCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={bizCurrency}
                onChange={(e) => setBizCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="USD">USD ($)</option>
                <option value="INR">INR (₹)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>
          {error && <p className="text-xs text-rose-700">{error}</p>}
          <button
            type="submit"
            disabled={savingSettings}
            className="w-full py-2.5 bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            {savingSettings ? 'Saving...' : 'Save & Open Dashboard'}
          </button>
        </form>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Overview';

  return (
    <div className="min-h-[calc(100vh-64px)] bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="p-5 border-b border-slate-200">
          <p className="text-xs font-semibold text-blue-700">Business Owner Workspace</p>
          <p className="text-sm font-bold text-slate-900 mt-1 truncate">
            {business?.name || 'My Store'}
          </p>
          <p className="text-xs text-slate-500 truncate">{business?.category}</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1 text-left">{item.label}</span>
                {item.id === 'feedback' && unreadFeedbackCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-700 text-white rounded-full">
                    {unreadFeedbackCount}
                  </span>
                )}
                {item.id === 'trends-warnings' && activeWarningCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-full">
                    {activeWarningCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <p className="text-xs text-slate-500 truncate">Signed in as {user?.name}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {/* Top Workspace Toolbar */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
              aria-label="Toggle dashboard navigation"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div>
              <div className="text-xs text-slate-500">
                {business?.name || 'Business'} / {activeNavLabel}
              </div>
              <h1 className="text-lg font-bold text-slate-900">{activeNavLabel}</h1>
            </div>
          </div>

          {/* Date Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
              {(['all', 'daily', 'weekly', 'monthly', 'yearly', 'custom'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2.5 py-1.5 rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    period === p ? 'bg-white text-slate-900 shadow-sm font-semibold' : 'text-slate-600'
                  }`}
                >
                  {p === 'all' ? 'All Time' : p}
                </button>
              ))}
            </div>

            {period === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Mobile Dashboard Nav */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-3 py-2 text-left text-xs font-semibold rounded-lg flex items-center justify-between gap-1 ${
                  section === item.id ? 'bg-blue-50 text-blue-800' : 'text-slate-700 bg-slate-50'
                }`}
              >
                <span className="truncate">{item.label}</span>
                {item.id === 'feedback' && unreadFeedbackCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-700 text-white rounded-full">
                    {unreadFeedbackCount}
                  </span>
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="col-span-2 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 rounded-lg"
            >
              Logout
            </button>
          </div>
        )}

        <div className="p-4 sm:p-6 lg:p-8 space-y-6">
          {error && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          {loading && !snapshot ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading your business records from MongoDB...
            </div>
          ) : (
            snapshot && (
              <>
                {/* 1. OVERVIEW */}
                {section === 'overview' && (
                  <div className="space-y-6">
                    {/* Summary Callout */}
                    <div
                      className={`rounded-xl p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        snapshot.overview.status === 'loss'
                          ? 'bg-rose-50 border-rose-200'
                          : snapshot.overview.status === 'profit'
                            ? 'bg-emerald-50 border-emerald-200'
                            : 'bg-blue-50 border-blue-200'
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
                            Period: {snapshot.periodLabel}
                          </p>
                          <p className="text-sm font-medium text-slate-900 mt-0.5">
                            {snapshot.summaryExplanation}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {activeWarningCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setSection('trends-warnings')}
                            className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            {activeWarningCount} Early {activeWarningCount === 1 ? 'Warning' : 'Warnings'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSection('loss-detection')}
                          className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          View {snapshot.findings.length} Detected Issues
                        </button>
                      </div>
                    </div>

                    {/* 7 Overview KPIs */}
                    <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Total Revenue</p>
                        <p className="text-lg font-bold font-mono-tabular text-blue-700 mt-1">
                          {formatCurrency(snapshot.overview.totalRevenue, cur)}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Total Expenses</p>
                        <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                          {formatCurrency(snapshot.overview.totalExpenses, cur)}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Net Profit / Loss</p>
                        <p
                          className={`text-lg font-bold font-mono-tabular mt-1 ${
                            snapshot.overview.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatCurrency(snapshot.overview.netProfit, cur)}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Profit Margin</p>
                        <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                          {formatPercent(snapshot.overview.profitMargin)}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Total Products</p>
                        <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                          {snapshot.overview.totalProducts}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Low Stock Items</p>
                        <p
                          className={`text-lg font-bold font-mono-tabular mt-1 ${
                            snapshot.overview.lowStockCount > 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {snapshot.overview.lowStockCount}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 md:col-span-1">
                        <p className="text-xs text-slate-500">Slow-Moving</p>
                        <p
                          className={`text-lg font-bold font-mono-tabular mt-1 ${
                            snapshot.overview.slowMovingCount > 0
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {snapshot.overview.slowMovingCount}
                        </p>
                      </div>
                    </div>

                    {/* Quick Action Strip when Empty */}
                    {snapshot.counts.salesCount === 0 &&
                      snapshot.counts.expensesCount === 0 &&
                      snapshot.overview.totalProducts === 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Start by adding your products, sales, and expenses
                            </h3>
                            <p className="text-xs text-slate-600 mt-1">
                              As soon as you enter real records, your graphs, loss detection rules,
                              and AI assistant will calculate insights automatically.
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSection('products')}
                              className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              Add Products
                            </button>
                            <button
                              type="button"
                              onClick={() => setSection('sales')}
                              className="px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer"
                            >
                              Log First Sale
                            </button>
                          </div>
                        </div>
                      )}

                    <OwnerCharts snapshot={snapshot} />

                    {/* Recent Transactions */}
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Recent Transactions</h3>
                        <ClipboardList className="w-4 h-4 text-slate-400" />
                      </div>
                      {snapshot.recentTransactions.length === 0 ? (
                        <p className="text-xs text-slate-500">No recent sales or expense entries.</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {snapshot.recentTransactions.map((t) => (
                            <div
                              key={t.id}
                              className="py-2.5 flex items-center justify-between gap-4 text-xs sm:text-sm"
                            >
                              <div>
                                <p className="font-medium text-slate-900">{t.title}</p>
                                <p className="text-xs text-slate-500">
                                  {t.subtitle} · {formatDate(t.date)}
                                </p>
                              </div>
                              <span
                                className={`font-mono-tabular font-semibold ${
                                  t.kind === 'sale' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {t.kind === 'sale' ? '+' : '-'}
                                {formatCurrency(t.amount, cur)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. SALES MANAGEMENT */}
                {section === 'sales' && (
                  <SalesManager
                    currency={cur}
                    products={snapshot.products}
                    onChanged={() => void loadDashboard()}
                  />
                )}

                {/* 3. EXPENSE MANAGEMENT */}
                {section === 'expenses' && (
                  <ExpenseManager currency={cur} onChanged={() => void loadDashboard()} />
                )}

                {/* 4. PRODUCT MANAGEMENT */}
                {section === 'products' && (
                  <ProductInventoryManager
                    mode="products"
                    currency={cur}
                    products={snapshot.products}
                    onChanged={() => void loadDashboard()}
                  />
                )}

                {/* 5. INVENTORY MANAGEMENT */}
                {section === 'inventory' && (
                  <ProductInventoryManager
                    mode="inventory"
                    currency={cur}
                    products={snapshot.products}
                    onChanged={() => void loadDashboard()}
                  />
                )}

                {/* 6. LOSS DETECTION */}
                {section === 'loss-detection' && (
                  <div className="space-y-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Rule-Based Business Loss Detection Engine
                        </h2>
                        <p className="text-xs text-slate-600 mt-1">
                          Evaluates purchasing ratio, operating overheads, discounts, wastage,
                          sales trends, product margins, and slow-moving stock.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRunAudit()}
                        disabled={runningAudit}
                        className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {runningAudit ? 'Running Deep Audit...' : 'Run & Save Diagnostic Audit'}
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">
                          Detected Problems ({snapshot.findings.length})
                        </h3>
                        <span className="text-xs text-slate-500">
                          Accounting note:{' '}
                          {snapshot.overview.purchasingSource === 'purchasing_expenses'
                            ? 'Using logged Purchasing expenses (sold COGS excluded to avoid double-counting)'
                            : snapshot.overview.purchasingSource === 'sold_cogs'
                              ? 'Using unit cost of sold items'
                              : 'No purchasing costs logged'}
                        </span>
                      </div>

                      {snapshot.findings.length === 0 ? (
                        <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-4">
                          No significant loss problems detected for {snapshot.periodLabel}.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200">
                          {snapshot.findings.map((f, idx) => (
                            <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {f.problemName}
                                </span>
                                <div className="flex items-center gap-2 text-xs font-semibold">
                                  <span className="text-slate-500">{f.area}</span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      f.severity === 'High'
                                        ? 'text-rose-700'
                                        : f.severity === 'Medium'
                                          ? 'text-amber-700'
                                          : 'text-blue-700'
                                    }
                                  >
                                    {f.severity} Severity
                                  </span>
                                  {f.financialImpact !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono-tabular text-slate-800">
                                        Impact: {formatCurrency(f.financialImpact, cur)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <p className="text-sm text-slate-700">{f.explanation}</p>
                              <p className="text-xs text-blue-900 bg-blue-50 px-3 py-2 rounded-lg">
                                <strong>Action:</strong> {f.recommendedAction}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <YearlyComparisonChart
                      data={snapshot.charts.yearlyComparison}
                      currency={cur}
                    />

                    {/* CSV, PDF, or ZIP File Loss Detector */}
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Analyze a CSV, PDF, or ZIP Business Report
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Choose a .csv, .pdf, or .zip archive (max 5 MB) to extract totals,
                              identify loss reasons, generate practical suggestions, and view
                              year-to-year comparisons without modifying your saved store records.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5 text-blue-700" />
                            <span>{csvLoading ? 'Analyzing...' : 'Choose File'}</span>
                            <input
                              ref={csvInputRef}
                              type="file"
                              accept=".csv,.pdf,.zip,text/csv,application/pdf,application/zip,application/x-zip-compressed"
                              disabled={csvLoading}
                              onChange={(e) => void handleOwnerFileUpload(e)}
                              className="sr-only"
                            />
                          </label>
                          <span className="text-xs text-slate-600 max-w-[180px] truncate">
                            {csvFileName || 'No file chosen'}
                          </span>
                          {csvFileName && (
                            <button
                              type="button"
                              onClick={resetOwnerFileUpload}
                              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {csvError && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                          {csvError}
                        </div>
                      )}

                      {csvNote && csvAnalysis && (
                        <div className="space-y-4 pt-2 border-t border-slate-200">
                          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 font-medium">
                            {csvNote}
                          </p>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <p className="text-xs text-slate-500">Extracted Revenue</p>
                              <p className="text-base font-bold font-mono-tabular text-blue-700 mt-0.5">
                                {formatCurrency(csvAnalysis.metrics.totalRevenue, cur)}
                              </p>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <p className="text-xs text-slate-500">Extracted Expenses</p>
                              <p className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                                {formatCurrency(csvAnalysis.metrics.totalExpenses, cur)}
                              </p>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <p className="text-xs text-slate-500">Net Profit / Loss</p>
                              <p
                                className={`text-base font-bold font-mono-tabular mt-0.5 ${
                                  csvAnalysis.metrics.netProfit >= 0
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {formatCurrency(csvAnalysis.metrics.netProfit, cur)}
                              </p>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <p className="text-xs text-slate-500">Profit Margin</p>
                              <p className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                                {formatPercent(csvAnalysis.metrics.profitMargin)}
                              </p>
                            </div>
                          </div>

                          <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                            {csvAnalysis.summaryExplanation}
                          </p>

                          {csvAnalysis.yearlyComparison && csvAnalysis.yearlyComparison.length > 0 && (
                            <YearlyComparisonChart
                              data={csvAnalysis.yearlyComparison}
                              currency={cur}
                              title="Uploaded Report Year-to-Year Comparison"
                            />
                          )}

                          {csvAnalysis.findings.length > 0 && (
                            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg p-4">
                              {csvAnalysis.findings.map((f, idx) => (
                                <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                                    <span className="text-sm font-bold text-slate-900">
                                      {f.problemName}
                                    </span>
                                    <span
                                      className={
                                        f.severity === 'High'
                                          ? 'text-rose-700'
                                          : f.severity === 'Medium'
                                            ? 'text-amber-700'
                                            : 'text-blue-700'
                                      }
                                    >
                                      {f.severity} Severity · {f.area}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-700">{f.explanation}</p>
                                  <p className="text-xs text-blue-900 bg-blue-50 px-2.5 py-1.5 rounded">
                                    <strong>Action:</strong> {f.recommendedAction}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {csvAnalysis.aiSuggestions && csvAnalysis.aiSuggestions.length > 0 && (
                            <div className="space-y-3 pt-2">
                              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                                Practical Improvement Suggestions
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {csvAnalysis.aiSuggestions.map((sug, idx) => (
                                  <div
                                    key={idx}
                                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                                  >
                                    <p className="text-xs font-bold text-slate-900">{sug.title}</p>
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                      {sug.reason}
                                    </p>
                                    <ul className="list-disc list-inside text-xs text-slate-800 space-y-0.5">
                                      {sug.actionSteps.map((step, sIdx) => (
                                        <li key={sIdx}>{step}</li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 6B. HISTORICAL TRENDS & EARLY WARNING SYSTEM */}
                {section === 'trends-warnings' && (
                  <HistoricalTrendsPanel
                    currency={cur}
                    onActiveWarningCountChange={setActiveWarningCount}
                  />
                )}

                {/* 7. BUSINESS ANALYTICS */}
                {section === 'analytics' && (
                  <div className="space-y-6">
                    <OwnerCharts snapshot={snapshot} showAll />
                  </div>
                )}

                {/* 8. AI SUGGESTIONS & CHATBOT */}
                {section === 'ai-suggestions' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-bold text-slate-900">
                            Improvement Recommendations
                          </h2>
                          <p className="text-xs text-slate-500">
                            Grounded in your real sales, expenses, and stock data.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRunAudit()}
                          disabled={runningAudit}
                          className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                        >
                          {runningAudit ? 'Refreshing...' : 'Refresh AI'}
                        </button>
                      </div>

                      <div className="space-y-3">
                        {(latestAudit?.aiSuggestions || snapshot.fallbackSuggestions).map(
                          (sug, idx) => (
                            <div
                              key={idx}
                              className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                            >
                              <p className="text-sm font-bold text-slate-900">{sug.title}</p>
                              <p className="text-xs text-slate-600 leading-relaxed">{sug.reason}</p>
                              <ul className="list-disc list-inside text-xs text-slate-800 space-y-1">
                                {sug.actionSteps.map((st, sIdx) => (
                                  <li key={sIdx}>{st}</li>
                                ))}
                              </ul>
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <BusinessAssistantPanel />
                    </div>
                  </div>
                )}

                {/* 9. REPORTS */}
                {section === 'reports' && <ReportsPanel currency={cur} />}

                {/* 10. FEEDBACK DETAILS */}
                {section === 'feedback' && (
                  <FeedbackInbox onUnreadCountChange={setUnreadFeedbackCount} />
                )}

                {/* 11. PROFILE & SETTINGS */}
                {section === 'settings' && (
                  <form
                    onSubmit={handleSaveBusinessProfile}
                    className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                  >
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Business Profile &amp; Alert Thresholds
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Configure your shop details and inventory warning thresholds.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Business Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={bizName}
                          onChange={(e) => setBizName(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Category
                        </label>
                        <select
                          value={bizCategory}
                          onChange={(e) => setBizCategory(e.target.value as BusinessCategory)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        >
                          {BUSINESS_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Location / City
                        </label>
                        <input
                          type="text"
                          value={bizLocation}
                          onChange={(e) => setBizLocation(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Currency
                        </label>
                        <select
                          value={bizCurrency}
                          onChange={(e) => setBizCurrency(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        >
                          <option value="USD">USD ($)</option>
                          <option value="INR">INR (₹)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="GBP">GBP (£)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Monthly Expense Budget
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={bizBudget}
                          onChange={(e) => setBizBudget(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Default Low-Stock Alert Qty
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={bizLowStock}
                          onChange={(e) => setBizLowStock(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Slow-Moving Cutoff (Days)
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={bizSlowDays}
                          onChange={(e) => setBizSlowDays(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Business Notes / Description
                      </label>
                      <textarea
                        rows={3}
                        value={bizDesc}
                        onChange={(e) => setBizDesc(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>

                    {settingsSavedMsg && (
                      <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
                        {settingsSavedMsg}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                    >
                      {savingSettings ? 'Saving Changes...' : 'Save Business Profile'}
                    </button>
                  </form>
                )}
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
}
