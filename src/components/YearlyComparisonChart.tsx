import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { YearlyComparisonPoint } from '../types';
import { formatCurrency, formatPercent } from '../utils/format';

interface YearlyComparisonChartProps {
  data?: YearlyComparisonPoint[];
  currency?: string;
  title?: string;
  emptyMessage?: string;
}

export function YearlyComparisonChart({
  data,
  currency = 'USD',
  title = 'Year-to-Year Performance & Loss Comparison',
  emptyMessage = 'No year-dated records available yet. Add dated sales/expenses or upload a multi-year CSV or PDF report to view year-to-year increases and decreases.',
}: YearlyComparisonChartProps) {
  const rows = data ?? [];
  const [selectedYear, setSelectedYear] = useState<string>(
    rows.length > 0 ? rows[rows.length - 1].year : ''
  );

  useEffect(() => {
    if (rows.length === 0) {
      setSelectedYear('');
    } else if (!rows.some((r) => r.year === selectedYear)) {
      setSelectedYear(rows[rows.length - 1].year);
    }
  }, [rows, selectedYear]);

  const activeIndex = rows.findIndex((r) => r.year === selectedYear);
  const selectedRow = activeIndex >= 0 ? rows[activeIndex] : rows[rows.length - 1];
  const prevRow = activeIndex > 0 ? rows[activeIndex - 1] : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">
            Compares annual revenue, annual expenses, net profit, and business loss strictly from
            actual MongoDB / uploaded records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rows.length >= 2 && (
            <div className="flex items-center gap-1.5">
              <label className="text-xs text-slate-500 font-medium" htmlFor="yoy-year-select">
                Compare Year:
              </label>
              <select
                id="yoy-year-select"
                value={selectedRow?.year || ''}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {rows.map((r) => (
                  <option key={r.year} value={r.year}>
                    {r.year}
                  </option>
                ))}
              </select>
            </div>
          )}
          {rows.length >= 2 && (
            <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
              {rows[0].year} – {rows[rows.length - 1].year} ({rows.length} years)
            </span>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="h-52 flex items-center justify-center text-center px-4 text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
          {emptyMessage}
        </div>
      ) : (
        <>
          {/* Selected Year Highlight Cards */}
          {selectedRow && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">Annual Revenue ({selectedRow.year})</p>
                  <p className="text-base font-bold font-mono-tabular text-blue-700 mt-0.5">
                    {formatCurrency(selectedRow.revenue, currency)}
                  </p>
                  <p className="text-[11px] mt-0.5">
                    {prevRow && selectedRow.revenueChangePct !== null ? (
                      <span
                        className={
                          selectedRow.revenueChangePct >= 0
                            ? 'text-emerald-700 font-medium'
                            : 'text-rose-700 font-medium'
                        }
                      >
                        {selectedRow.revenueChangePct >= 0 ? '+' : ''}
                        {selectedRow.revenueChangePct.toFixed(1)}% vs {prevRow.year}
                      </span>
                    ) : (
                      <span className="text-slate-400">Baseline / No prior year</span>
                    )}
                  </p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">Annual Expenses ({selectedRow.year})</p>
                  <p className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                    {formatCurrency(selectedRow.expenses, currency)}
                  </p>
                  <p className="text-[11px] mt-0.5">
                    {prevRow &&
                    selectedRow.expenseChangePct !== undefined &&
                    selectedRow.expenseChangePct !== null ? (
                      <span
                        className={
                          selectedRow.expenseChangePct <= 0
                            ? 'text-emerald-700 font-medium'
                            : 'text-rose-700 font-medium'
                        }
                      >
                        {selectedRow.expenseChangePct >= 0 ? '+' : ''}
                        {selectedRow.expenseChangePct.toFixed(1)}% vs {prevRow.year}
                      </span>
                    ) : (
                      <span className="text-slate-400">Baseline / No prior year</span>
                    )}
                  </p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">Annual Net Profit ({selectedRow.year})</p>
                  <p
                    className={`text-base font-bold font-mono-tabular mt-0.5 ${
                      selectedRow.profit >= 0 ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {formatCurrency(Math.max(0, selectedRow.profit), currency)}
                  </p>
                  <p className="text-[11px] mt-0.5 text-slate-500">
                    Margin: {formatPercent(selectedRow.profitMargin ?? null)}
                  </p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">
                    Annual Business Loss ({selectedRow.year})
                  </p>
                  <p
                    className={`text-base font-bold font-mono-tabular mt-0.5 ${
                      selectedRow.loss > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrency(selectedRow.loss, currency)}
                  </p>
                  <p className="text-[11px] mt-0.5">
                    {prevRow && selectedRow.lossChangeAmount !== null ? (
                      selectedRow.lossChangeAmount === 0 ? (
                        <span className="text-slate-500">No loss change vs {prevRow.year}</span>
                      ) : (
                        <span
                          className={
                            selectedRow.lossChangeAmount > 0
                              ? 'text-rose-700 font-medium'
                              : 'text-emerald-700 font-medium'
                          }
                        >
                          {selectedRow.lossChangeAmount > 0 ? '+' : '-'}
                          {formatCurrency(Math.abs(selectedRow.lossChangeAmount), currency)} vs{' '}
                          {prevRow.year}
                        </span>
                      )
                    ) : (
                      <span className="text-slate-400">
                        {selectedRow.loss > 0 ? 'Loss recorded' : 'No loss'}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {selectedRow.gapYears && selectedRow.gapYears.length > 0 && prevRow && (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Missing year(s) detected: no records exist for{' '}
                    <strong>{selectedRow.gapYears.join(', ')}</strong>. Comparing{' '}
                    <strong>{selectedRow.year}</strong> directly against the previous available year
                    (<strong>{prevRow.year}</strong>).
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 12, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <ReferenceLine y={0} stroke="#94a3b8" />
                <Tooltip
                  formatter={(val) => formatCurrency(Number(val ?? 0), currency)}
                  contentStyle={{
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="revenue" name="Revenue" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Net Profit / Loss" fill="#16a34a" radius={[4, 4, 0, 0]}>
                  {rows.map((entry, idx) => (
                    <Cell
                      key={`profit-cell-${idx}`}
                      fill={entry.profit >= 0 ? '#16a34a' : '#b91c1c'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {rows.length === 1 ? (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              Only <strong>{rows[0].year}</strong> is present in this dataset (Revenue:{' '}
              {formatCurrency(rows[0].revenue, currency)}, Expenses:{' '}
              {formatCurrency(rows[0].expenses, currency)}, Net:{' '}
              {formatCurrency(rows[0].profit, currency)}). Add records or upload a report covering 2
              or more years to calculate year-to-year percentage changes.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {rows.map((row) => (
                <div
                  key={row.year}
                  onClick={() => setSelectedYear(row.year)}
                  className={`p-3 border rounded-lg space-y-1.5 cursor-pointer transition-colors ${
                    selectedRow?.year === row.year
                      ? 'bg-blue-50/50 border-blue-300'
                      : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {row.year}
                      {row.previousYear ? (
                        <span className="font-normal text-slate-500"> vs {row.previousYear}</span>
                      ) : null}
                    </span>
                    {row.trend === 'baseline' ? (
                      <span className="text-[11px] font-medium text-slate-500">Baseline Year</span>
                    ) : row.trend === 'improved' ? (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Improved
                      </span>
                    ) : row.trend === 'declined' ? (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-700">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        Declined
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600">
                        <Minus className="w-3 h-3" />
                        Stable
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Revenue</span>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {formatCurrency(row.revenue, currency)}
                      {row.revenueChangePct !== null && (
                        <span
                          className={`ml-1.5 ${
                            row.revenueChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          ({row.revenueChangePct >= 0 ? '+' : ''}
                          {row.revenueChangePct.toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Expenses</span>
                    <span className="font-mono-tabular text-slate-800">
                      {formatCurrency(row.expenses, currency)}
                      {row.expenseChangePct !== undefined && row.expenseChangePct !== null && (
                        <span
                          className={`ml-1.5 ${
                            row.expenseChangePct <= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          ({row.expenseChangePct >= 0 ? '+' : ''}
                          {row.expenseChangePct.toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200">
                    <span className="text-slate-600 font-medium">
                      {row.profit >= 0 ? 'Net Profit' : 'Business Loss'}
                    </span>
                    <span
                      className={`font-mono-tabular font-bold ${
                        row.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatCurrency(row.profit, currency)}
                    </span>
                  </div>

                  {row.gapYears && row.gapYears.length > 0 && (
                    <p className="text-[10px] text-amber-700">
                      Skipped missing year(s): {row.gapYears.join(', ')}
                    </p>
                  )}

                  {row.lossChangeAmount !== null && row.lossChangeAmount !== 0 && (
                    <p
                      className={`text-[11px] font-medium ${
                        row.lossChangeAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {row.lossChangeAmount > 0
                        ? `Loss increased by ${formatCurrency(row.lossChangeAmount, currency)}`
                        : `Loss reduced by ${formatCurrency(Math.abs(row.lossChangeAmount), currency)}`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
