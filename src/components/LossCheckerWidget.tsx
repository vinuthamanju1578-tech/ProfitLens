import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../services/api';
import { useFileAnalysisUpload } from '../hooks';
import { BUSINESS_CATEGORIES, type LossAnalysisRecord } from '../types';
import { formatCurrency, formatPercent } from '../utils/format';
import { YearlyComparisonChart } from './YearlyComparisonChart';

interface LossCheckerWidgetProps {
  onAnalysisSaved?: (record: LossAnalysisRecord) => void;
  initialRecord?: LossAnalysisRecord | null;
}

export function LossCheckerWidget({ onAnalysisSaved, initialRecord }: LossCheckerWidgetProps) {
  const [businessName, setBusinessName] = useState(initialRecord?.businessName || '');
  const [businessCategory, setBusinessCategory] = useState(
    initialRecord?.businessCategory || 'Grocery Store'
  );
  const [periodLabel, setPeriodLabel] = useState(initialRecord?.periodLabel || 'Monthly');
  const [totalRevenue, setTotalRevenue] = useState(
    initialRecord ? String(initialRecord.inputs.totalRevenue) : ''
  );
  const [purchasingCost, setPurchasingCost] = useState(
    initialRecord ? String(initialRecord.inputs.purchasingCost) : ''
  );
  const [operatingExpenses, setOperatingExpenses] = useState(
    initialRecord ? String(initialRecord.inputs.operatingExpenses) : ''
  );
  const [inventoryCost, setInventoryCost] = useState(
    initialRecord ? String(initialRecord.inputs.inventoryCost) : ''
  );
  const [discounts, setDiscounts] = useState(
    initialRecord ? String(initialRecord.inputs.discounts) : ''
  );
  const [otherExpenses, setOtherExpenses] = useState(
    initialRecord ? String(initialRecord.inputs.otherExpenses) : ''
  );

  const [result, setResult] = useState<LossAnalysisRecord | null>(initialRecord || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    fileName: csvFileName,
    summaryNote: csvInfo,
    error: uploadError,
    setError: setUploadError,
    uploading,
    inputRef: fileInputRef,
    uploadFile,
    resetUpload,
  } = useFileAnalysisUpload();

  const isBusy = submitting || uploading;
  const activeError = error || uploadError;

  const parseNum = (val: string): number => {
    if (!val.trim()) return 0;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : -1;
  };

  const handleLoadSampleLoss = () => {
    setError(null);
    resetUpload();
    setBusinessName('Corner Fresh Mart');
    setBusinessCategory('Grocery Store');
    setPeriodLabel('Monthly');
    setTotalRevenue('4200');
    setPurchasingCost('3150');
    setOperatingExpenses('980');
    setInventoryCost('450');
    setDiscounts('380');
    setOtherExpenses('190');
  };

  const handleReset = () => {
    setBusinessName('');
    setTotalRevenue('');
    setPurchasingCost('');
    setOperatingExpenses('');
    setInventoryCost('');
    setDiscounts('');
    setOtherExpenses('');
    setResult(null);
    setError(null);
    resetUpload();
  };

  const runAnalysisRequest = async (payload: {
    businessName?: string;
    businessCategory: string;
    periodLabel: string;
    totalRevenue: number;
    purchasingCost: number;
    operatingExpenses: number;
    inventoryCost: number;
    discounts: number;
    otherExpenses: number;
  }) => {
    setSubmitting(true);
    try {
      const data = await apiRequest<{ analysis: LossAnalysisRecord }>(
        '/api/analysis/public/check',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setResult(data.analysis);
      if (data.analysis.savedToHistory && onAnalysisSaved) {
        onAnalysisSaved(data.analysis);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze business figures.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBusinessFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    const data = await uploadFile(file, {
      businessName,
      businessCategory,
      periodLabel,
    });
    if (!data) return;

    const a = data.analysis;
    if (a.businessName) setBusinessName(a.businessName);
    if (a.periodLabel) setPeriodLabel(a.periodLabel);
    setTotalRevenue(String(a.inputs.totalRevenue));
    setPurchasingCost(String(a.inputs.purchasingCost));
    setOperatingExpenses(String(a.inputs.operatingExpenses));
    setInventoryCost(String(a.inputs.inventoryCost));
    setDiscounts(String(a.inputs.discounts));
    setOtherExpenses(String(a.inputs.otherExpenses));
    setResult(a);

    if (a.savedToHistory && onAnalysisSaved) {
      onAnalysisSaved(a);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUploadError(null);

    const rev = parseNum(totalRevenue);
    const pur = parseNum(purchasingCost);
    const op = parseNum(operatingExpenses);
    const inv = parseNum(inventoryCost);
    const disc = parseNum(discounts);
    const oth = parseNum(otherExpenses);

    if (totalRevenue.trim() === '' || rev < 0) {
      setError('Please enter a valid non-negative Total Revenue / Sales figure.');
      return;
    }
    if (pur < 0 || op < 0 || inv < 0 || disc < 0 || oth < 0) {
      setError('All expense and cost entries must be zero or positive numbers.');
      return;
    }

    await runAnalysisRequest({
      businessName: businessName.trim() || undefined,
      businessCategory,
      periodLabel,
      totalRevenue: rev,
      purchasingCost: pur,
      operatingExpenses: op,
      inventoryCost: inv,
      discounts: disc,
      otherExpenses: oth,
    });
  };

  const chartData = result
    ? [
        { name: 'Revenue', amount: result.metrics.totalRevenue, fill: '#1d4ed8' },
        { name: 'Purchasing', amount: result.inputs.purchasingCost, fill: '#475569' },
        { name: 'Operating', amount: result.inputs.operatingExpenses, fill: '#64748b' },
        { name: 'Inventory', amount: result.inputs.inventoryCost, fill: '#d97706' },
        { name: 'Discounts', amount: result.inputs.discounts, fill: '#dc2626' },
        { name: 'Other', amount: result.inputs.otherExpenses, fill: '#94a3b8' },
      ]
    : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Input Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Enter Financial Figures</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a CSV, PDF, or ZIP report or enter numbers manually below.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSampleLoss}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
            >
              Sample Loss Data
            </button>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* CSV / PDF / ZIP File Upload */}
        <div className="p-3.5 rounded-lg bg-slate-50 border border-dashed border-slate-300 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Upload CSV, PDF, or ZIP File</span>
            </div>
            {csvFileName && (
              <button
                type="button"
                onClick={resetUpload}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Clear file
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-md cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              <span>{isBusy ? 'Analyzing...' : 'Choose File'}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.pdf,.zip,text/csv,application/pdf,application/zip,application/x-zip-compressed"
                disabled={isBusy}
                onChange={(e) => void handleBusinessFileChange(e)}
                className="sr-only"
              />
            </label>
            <span className="text-xs text-slate-600 truncate max-w-[210px]">
              {csvFileName || 'No file chosen'}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 leading-snug">
            Choose a .csv, .pdf, or .zip archive (max 5 MB) to extract totals, detect exact loss
            reasons, and plot year-to-year comparisons automatically.
          </p>

          {csvInfo && (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5 font-medium">
              {csvInfo}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Business Name (Optional)
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., Sunrise Grocery"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Business Category
            </label>
            <select
              value={businessCategory}
              onChange={(e) => setBusinessCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {BUSINESS_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Analysis Period
            </label>
            <select
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Yearly">Yearly</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Total Revenue / Sales *
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={totalRevenue}
              onChange={(e) => setTotalRevenue(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Total Purchasing Cost
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={purchasingCost}
              onChange={(e) => setPurchasingCost(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Total Operating Expenses
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={operatingExpenses}
              onChange={(e) => setOperatingExpenses(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Inventory / Wastage Cost
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={inventoryCost}
              onChange={(e) => setInventoryCost(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Discounts Given
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={discounts}
              onChange={(e) => setDiscounts(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Other Expenses
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={otherExpenses}
              onChange={(e) => setOtherExpenses(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {activeError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {activeError}
          </div>
        )}

        <button
          type="submit"
          disabled={isBusy}
          className="w-full py-3 px-5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {isBusy ? 'Analyzing Business...' : 'Analyze Business'}
        </button>
      </form>

      {/* Results Area */}
      <div className="lg:col-span-7 space-y-6">
        {!result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
              <BarChart3 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Ready to diagnose your business numbers
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              Upload a CSV, PDF, or ZIP file or enter your sales, purchasing costs, operating bills,
              discounts, and inventory costs on the left, then click{' '}
              <strong>Analyze Business</strong> to see exactly why your business is getting losses
              or profits.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={handleLoadSampleLoss}
                className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                Try Sample Loss Scenario
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Status Banner */}
            <div
              className={`rounded-xl p-5 border ${
                result.status === 'loss'
                  ? 'bg-rose-50 border-rose-200'
                  : result.status === 'profit'
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-blue-50 border-blue-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {result.status === 'loss' ? (
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                ) : result.status === 'profit' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span
                      className={
                        result.status === 'loss'
                          ? 'text-rose-800'
                          : result.status === 'profit'
                            ? 'text-emerald-800'
                            : 'text-blue-800'
                      }
                    >
                      {result.status === 'loss'
                        ? 'Operating at Net Loss'
                        : result.status === 'profit'
                          ? 'Operating at Net Profit'
                          : 'Breakeven Result'}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600">
                      {result.businessName || 'Business Check'} ({result.businessCategory})
                    </span>
                    <span className="text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600">{result.periodLabel}</span>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    {result.summaryExplanation}
                  </p>
                </div>
              </div>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Total Revenue</p>
                <p className="text-lg font-bold font-mono-tabular text-blue-700 mt-1">
                  {formatCurrency(result.metrics.totalRevenue)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Total Expenses</p>
                <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                  {formatCurrency(result.metrics.totalExpenses)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Net Profit / Loss</p>
                <p
                  className={`text-lg font-bold font-mono-tabular mt-1 inline-flex items-center gap-1 ${
                    result.metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {result.metrics.netProfit >= 0 ? (
                    <ArrowUpRight className="w-4 h-4" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4" />
                  )}
                  {formatCurrency(result.metrics.netProfit)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Profit Margin</p>
                <p
                  className={`text-lg font-bold font-mono-tabular mt-1 ${
                    (result.metrics.profitMargin ?? 0) >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {formatPercent(result.metrics.profitMargin)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
                <p className="text-xs text-slate-500">Expense Ratio</p>
                <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
                  {formatPercent(result.metrics.expenseRatio)}
                </p>
              </div>
            </div>

            {/* Revenue-to-Cost Chart */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-4">
                Revenue-to-Cost Breakdown
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: '8px',
                        borderColor: '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                      {chartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {result.yearlyComparison && result.yearlyComparison.length > 0 && (
              <YearlyComparisonChart data={result.yearlyComparison} />
            )}

            {/* Detected Problems */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {result.status === 'loss'
                    ? `Why This Business Is Getting Losses (${result.findings.length})`
                    : `Loss Detection Findings (${result.findings.length})`}
                </h3>
                <span className="text-xs text-slate-500">
                  Based strictly on entered figures
                </span>
              </div>

              {result.findings.length === 0 ? (
                <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
                  No major cost anomalies or margin warnings were triggered by these numbers.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {result.findings.map((finding, idx) => (
                    <div key={`${finding.code}-${idx}`} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {finding.problemName}
                        </span>
                        <div className="flex items-center gap-2 text-xs font-medium">
                          <span className="text-slate-500">{finding.area}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              finding.severity === 'High'
                                ? 'text-rose-700 font-semibold'
                                : finding.severity === 'Medium'
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-blue-700 font-semibold'
                            }
                          >
                            {finding.severity} Severity
                          </span>
                          {finding.financialImpact !== null && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono-tabular text-slate-700">
                                Impact: {formatCurrency(finding.financialImpact)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {finding.explanation}
                      </p>
                      <p className="text-xs text-blue-800 bg-blue-50 px-3 py-2 rounded-lg">
                        <strong>Recommended Action:</strong> {finding.recommendedAction}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI / Practical Suggestions */}
            {result.aiSuggestions && result.aiSuggestions.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Practical Improvement Suggestions
                  </h3>
                  <span className="text-xs text-slate-500">
                    {result.usedGemini ? 'AI-Assisted Analysis' : 'Rule-Based Guidance'}
                  </span>
                </div>
                <div className="space-y-4">
                  {result.aiSuggestions.map((item, idx) => (
                    <div key={idx} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.reason}</p>
                      <ul className="list-disc list-inside text-xs text-slate-800 space-y-1">
                        {item.actionSteps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
