import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Minus,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../services/api';
import type { EarlyWarningItem, HistoricalTrendResponse } from '../../types';
import { formatCurrency, formatDate, formatPercent } from '../../utils/format';
import { YearlyComparisonChart } from '../YearlyComparisonChart';

interface HistoricalTrendsPanelProps {
  currency?: string;
  onActiveWarningCountChange?: (count: number) => void;
}

export function HistoricalTrendsPanel({
  currency = 'USD',
  onActiveWarningCountChange,
}: HistoricalTrendsPanelProps) {
  const [data, setData] = useState<HistoricalTrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyWarningId, setBusyWarningId] = useState<string | null>(null);
  const [warningTab, setWarningTab] = useState<'active' | 'previous'>('active');

  const loadTrends = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<HistoricalTrendResponse>('/api/analysis/owner/trends');
      setData(res);
      onActiveWarningCountChange?.(res.counts.active);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load historical trend analysis.'
      );
    } finally {
      setLoading(false);
    }
  }, [onActiveWarningCountChange]);

  useEffect(() => {
    void loadTrends();
  }, [loadTrends]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<HistoricalTrendResponse>('/api/analysis/owner/trends/sync', {
        method: 'POST',
      });
      setData(res);
      onActiveWarningCountChange?.(res.counts.active);
      setNotice(
        res.message || 'Historical trend analysis refreshed and warning records saved in MongoDB.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh trend analysis.');
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateWarning = async (
    id: string,
    status: 'active' | 'acknowledged' | 'resolved',
    conditionImproved?: boolean
  ) => {
    setBusyWarningId(id);
    setError(null);
    try {
      await apiRequest(`/api/analysis/owner/warnings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          conditionImproved,
          resolutionNote:
            status === 'resolved' ? 'Marked resolved by business owner.' : undefined,
        }),
      });
      await loadTrends();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update warning status.');
    } finally {
      setBusyWarningId(null);
    }
  };

  const severityBadge = (severity: EarlyWarningItem['severity']) => {
    if (severity === 'High') {
      return 'bg-rose-50 text-rose-800 border-rose-200';
    }
    if (severity === 'Medium') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-blue-50 text-blue-800 border-blue-200';
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
        Analyzing historical financial records from MongoDB...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-xs text-rose-700 font-medium">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { evaluation, activeWarnings, previousWarnings, counts } = data;
  const cur = evaluation.currency || currency;
  const { dataCoverage, monthlySeries, yearlySeries, trendSignals, forecast, recurringLossMonths } =
    evaluation;

  // Build combined historical + forecast chart series (strictly separated keys)
  const combinedSeries = [
    ...monthlySeries.map((m) => ({
      month: m.month,
      historicalRevenue: m.revenue,
      historicalExpenses: m.totalExpenses,
      historicalProfit: m.netProfit,
      forecastRevenue: null as number | null,
      forecastExpenses: null as number | null,
      forecastProfit: null as number | null,
    })),
    ...(forecast.available
      ? forecast.points.map((f) => ({
          month: `${f.month} (Est.)`,
          historicalRevenue: null as number | null,
          historicalExpenses: null as number | null,
          historicalProfit: null as number | null,
          forecastRevenue: f.projectedRevenue,
          forecastExpenses: f.projectedExpenses,
          forecastProfit: f.projectedNetProfit,
        }))
      : []),
  ];

  const displayedWarnings = warningTab === 'active' ? activeWarnings : previousWarnings;

  return (
    <div className="space-y-6">
      {/* Header & Refresh Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <Activity className="w-4 h-4" />
            Historical Business Loss Trend Analysis &amp; Early Warning System
          </div>
          <h2 className="text-base font-bold text-slate-900">
            Longitudinal Risk &amp; Loss Pattern Monitor
          </h2>
          <p className="text-xs text-slate-600">
            Integrates historical sales, operating expenses, product margins, and inventory wastage
            from MongoDB using transparent rule-based indicators and statistical trend tracking.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Evaluating & Saving...' : 'Run Trend & Warning Audit'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium">
          {notice}
        </div>
      )}

      {/* Coverage & Warning KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Months Recorded</p>
          <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
            {dataCoverage.totalMonths}
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            {dataCoverage.firstMonth && dataCoverage.lastMonth
              ? `${dataCoverage.firstMonth} – ${dataCoverage.lastMonth}`
              : 'No data yet'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Years Covered</p>
          <p className="text-lg font-bold font-mono-tabular text-slate-900 mt-1">
            {dataCoverage.totalYears}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Loss Months</p>
          <p
            className={`text-lg font-bold font-mono-tabular mt-1 ${
              dataCoverage.lossMonthCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {dataCoverage.lossMonthCount}
          </p>
          {dataCoverage.consecutiveLossMonths > 1 && (
            <p className="text-[11px] text-rose-600 font-medium">
              {dataCoverage.consecutiveLossMonths} consecutive
            </p>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Warnings</p>
          <p
            className={`text-lg font-bold font-mono-tabular mt-1 ${
              counts.active > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {counts.active}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">High Severity</p>
          <p
            className={`text-lg font-bold font-mono-tabular mt-1 ${
              counts.highSeverityActive > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {counts.highSeverityActive}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Resolved / Improved</p>
          <p className="text-lg font-bold font-mono-tabular text-emerald-700 mt-1">
            {counts.resolved}
          </p>
        </div>
      </div>

      {/* Detected Trend Signals */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Detected Historical Trends</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {trendSignals.map((sig) => (
            <div
              key={sig.id}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{sig.label}</span>
                {sig.direction === 'improving' ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Improving
                  </span>
                ) : sig.direction === 'worsening' ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-700">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    Worsening
                  </span>
                ) : sig.direction === 'stable' ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600">
                    <Minus className="w-3 h-3" />
                    Stable
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-slate-500">Needs More Data</span>
                )}
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{sig.summary}</p>
              <p className="text-[11px] text-slate-500">Period: {sig.periodUsed}</p>
            </div>
          ))}
        </div>

        {recurringLossMonths.length > 0 && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
            <TrendingDown className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Recurring Seasonal Loss Pattern Detected:</strong>{' '}
              {recurringLossMonths
                .map((r) => `${r.monthName} (${r.lossOccurrences}x: ${r.years.join(', ')})`)
                .join(' · ')}
            </span>
          </div>
        )}
      </div>

      {/* Early Warning Dashboard (Active & Previous Persisted Warnings) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Early Warning Alerts (Saved in MongoDB)
            </h3>
            <p className="text-xs text-slate-500">
              Automatically tracks active financial risks and resolves prior warnings when
              conditions improve.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWarningTab('active')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                warningTab === 'active'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Active Warnings ({activeWarnings.length})
            </button>
            <button
              type="button"
              onClick={() => setWarningTab('previous')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                warningTab === 'previous'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Previous / Resolved ({previousWarnings.length})
            </button>
          </div>
        </div>

        {displayedWarnings.length === 0 ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg text-center space-y-1.5">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">
              {warningTab === 'active'
                ? 'No active early warnings triggered'
                : 'No resolved or previous warnings yet'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {warningTab === 'active'
                ? dataCoverage.hasSufficientTrendData
                  ? 'Current historical records show no active loss-trend deterioration alerts.'
                  : 'Log dated sales and expenses across at least 2 distinct months to evaluate multi-period trend warnings.'
                : 'Once an active warning is resolved or financial performance improves, it will be archived here for longitudinal tracking.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedWarnings.map((w) => {
              const busy = busyWarningId === w._id;
              return (
                <div
                  key={w._id}
                  className={`p-4 border rounded-xl space-y-2.5 ${
                    w.status === 'resolved'
                      ? 'bg-slate-50 border-slate-200'
                      : w.severity === 'High'
                        ? 'bg-rose-50/40 border-rose-200'
                        : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 ${
                            w.status === 'resolved'
                              ? 'text-emerald-600'
                              : w.severity === 'High'
                                ? 'text-rose-600'
                                : w.severity === 'Medium'
                                  ? 'text-amber-600'
                                  : 'text-blue-600'
                          }`}
                        />
                        <h4 className="text-sm font-bold text-slate-900">{w.title}</h4>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${severityBadge(
                            w.severity
                          )}`}
                        >
                          {w.severity} Severity
                        </span>
                        {w.status === 'acknowledged' && (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-md">
                            Acknowledged
                          </span>
                        )}
                        {w.status === 'resolved' && w.conditionImproved && (
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
                            Condition Improved
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Comparison Period: <strong>{w.comparisonPeriod}</strong>
                        </span>
                        <span>·</span>
                        <span>First detected: {formatDate(w.firstDetectedAt)}</span>
                        {w.resolvedAt && (
                          <>
                            <span>·</span>
                            <span>Resolved: {formatDate(w.resolvedAt)}</span>
                          </>
                        )}
                      </p>
                    </div>

                    {w.status !== 'resolved' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {w.status === 'active' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateWarning(w._id, 'acknowledged')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateWarning(w._id, 'resolved', false)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="font-semibold text-slate-700">Detected Issue: </span>
                      <span className="text-slate-800">{w.detectedIssue}</span>
                    </div>
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="font-semibold text-slate-700">Supporting Values: </span>
                      <span className="font-mono-tabular text-slate-800">{w.supportingValues}</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    <strong className="text-slate-700">Trigger Reason:</strong> {w.triggerReason}
                  </p>

                  <p className="text-xs text-blue-900 bg-blue-50 border border-blue-100 px-3 py-2 rounded-lg">
                    <strong>Suggested Corrective Action:</strong> {w.suggestedAction}
                  </p>

                  {w.resolutionNote && (
                    <p className="text-[11px] text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-md">
                      {w.resolutionNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Historical Trend Visualizations */}
      {monthlySeries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          No historical monthly records yet. Record dated sales and expenses to display Revenue,
          Expense, Profit/Loss, and Profit Margin trend charts.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Revenue & Expense Trends (+ Dashed Forecast if available) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Revenue &amp; Expense Trend{' '}
                {forecast.available ? '(Historical vs. Forecast)' : '(Historical)'}
              </h3>
              <p className="text-xs text-slate-500">
                Solid lines represent actual MongoDB records
                {forecast.available
                  ? '; dashed lines represent statistical OLS projections.'
                  : '.'}
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={combinedSeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0), cur)} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="historicalRevenue"
                    name="Actual Revenue"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="historicalExpenses"
                    name="Actual Expenses"
                    stroke="#dc2626"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls={false}
                  />
                  {forecast.available && (
                    <>
                      <Line
                        type="monotone"
                        dataKey="forecastRevenue"
                        name="Projected Revenue"
                        stroke="#1d4ed8"
                        strokeDasharray="5 5"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="forecastExpenses"
                        name="Projected Expenses"
                        stroke="#dc2626"
                        strokeDasharray="5 5"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </>
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Net Profit & Historical Loss Pattern Bar Chart */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Monthly Profit &amp; Loss Pattern
              </h3>
              <p className="text-xs text-slate-500">
                Green bars indicate profitable months; red bars highlight net loss months.
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0), cur)} />
                  <Bar dataKey="netProfit" name="Net Profit / Loss" radius={[4, 4, 0, 0]}>
                    {monthlySeries.map((pt, idx) => (
                      <Cell key={idx} fill={pt.netProfit >= 0 ? '#16a34a' : '#dc2626'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Profit Margin Trend */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 lg:col-span-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Net Profit Margin Trend (%)</h3>
              <p className="text-xs text-slate-500">
                Tracks whether net margin percentage is compressing toward zero or negative territory.
              </p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                  <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="3 3" />
                  <Tooltip formatter={(v) => formatPercent(v === null ? null : Number(v))} />
                  <Area
                    type="monotone"
                    dataKey="profitMargin"
                    name="Profit Margin %"
                    stroke="#0f766e"
                    fill="#ccfbf1"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Statistical Forecast Transparency Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Statistical Trend Forecast (Next 3 Months)
            </h3>
            <p className="text-xs text-slate-500">Method: {forecast.method}</p>
          </div>
          {forecast.dataPeriodUsed && (
            <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
              Data Period Used: {forecast.dataPeriodUsed}
            </span>
          )}
        </div>

        {!forecast.available ? (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Forecast Unavailable — Insufficient Historical Data</p>
              <p className="mt-0.5">{forecast.reasonUnavailable}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {forecast.points.map((pt) => (
                <div
                  key={pt.month}
                  className="p-3.5 bg-slate-50 border border-dashed border-slate-300 rounded-lg space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{pt.month}</span>
                    <span className="text-[10px] font-semibold uppercase text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                      Forecast
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Projected Revenue</span>
                    <span className="font-mono-tabular font-semibold text-blue-700">
                      {formatCurrency(pt.projectedRevenue, cur)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Projected Expenses</span>
                    <span className="font-mono-tabular text-slate-800">
                      {formatCurrency(pt.projectedExpenses, cur)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-600 font-medium">Projected Net</span>
                    <span
                      className={`font-mono-tabular font-bold ${
                        pt.projectedNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatCurrency(pt.projectedNetProfit, cur)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <strong>Reliability Note:</strong> {forecast.reliabilityNote}
            </p>
          </>
        )}
      </div>

      {/* Multi-Year Comparison */}
      <YearlyComparisonChart data={yearlySeries} currency={cur} />

      {/* Product-Level Negative/Low Margin Snapshot */}
      {(evaluation.negativeMarginProducts.length > 0 || evaluation.lowMarginProducts.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Product-Level Margin Risk Summary
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3 text-right">Purchase</th>
                  <th className="py-2 px-3 text-right">Selling</th>
                  <th className="py-2 px-3 text-right">Unit Profit</th>
                  <th className="py-2 pl-3 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...evaluation.negativeMarginProducts, ...evaluation.lowMarginProducts].map(
                  (p, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-2 px-3 text-slate-600">{p.category}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">
                        {formatCurrency(p.purchasePrice, cur)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular">
                        {formatCurrency(p.sellingPrice, cur)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono-tabular font-semibold ${
                          p.unitProfit < 0 ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {formatCurrency(p.unitProfit, cur)}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono-tabular">
                        {formatPercent(p.marginPercent)}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
