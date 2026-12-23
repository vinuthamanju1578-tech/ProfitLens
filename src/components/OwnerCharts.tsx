import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OwnerDashboardSnapshot } from '../types';
import { formatCurrency } from '../utils/format';
import { YearlyComparisonChart } from './YearlyComparisonChart';

const EXPENSE_COLORS = [
  '#1d4ed8',
  '#0f766e',
  '#d97706',
  '#dc2626',
  '#475569',
  '#0284c7',
  '#64748b',
  '#b45309',
];

export function OwnerCharts({
  snapshot,
  showAll = false,
}: {
  snapshot: OwnerDashboardSnapshot;
  showAll?: boolean;
}) {
  const currency = snapshot.business.currency || 'USD';
  const { timeSeries, yearlyComparison, expenseDistribution, productPerformance } = snapshot.charts;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Monthly Revenue vs Expenses */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">Revenue vs Expenses Comparison</h3>
          <p className="text-xs text-slate-500">Calculated directly from recorded sales and expense entries</p>
        </div>
        {timeSeries.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg">
            No sales or expense records for this period yet.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), currency)} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="revenue" name="Revenue" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Expense Category Distribution */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">Expense Category Distribution</h3>
          <p className="text-xs text-slate-500">Identify which spending areas consume the most budget</p>
        </div>
        {expenseDistribution.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg">
            No expenses logged for this period yet.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={expenseDistribution}
                  dataKey="amount"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  outerRadius={84}
                  label={({ name, percent }) =>
                    `${name} (${((percent ?? 0) * 100).toFixed(0)}%)`
                  }
                  labelLine={false}
                >
                  {expenseDistribution.map((_entry, index) => (
                    <Cell
                      key={index}
                      fill={EXPENSE_COLORS[index % EXPENSE_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), currency)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {(showAll || (yearlyComparison && yearlyComparison.length > 0)) && (
        <div className="lg:col-span-2">
          <YearlyComparisonChart data={yearlyComparison} currency={currency} />
        </div>
      )}

      {showAll && (
        <>
          {/* Profit / Loss Trend */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-slate-900">Net Profit / Loss Trend</h3>
              <p className="text-xs text-slate-500">Period-by-period earnings progression</p>
            </div>
            {timeSeries.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg">
                No trend data available yet.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeSeries} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), currency)} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="profit"
                      name="Net Profit/Loss"
                      stroke="#16a34a"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Product Performance */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-slate-900">Product Profit Contribution</h3>
              <p className="text-xs text-slate-500">Estimated gross profit generated per product</p>
            </div>
            {productPerformance.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg">
                Add products to view product performance metrics.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={productPerformance}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), currency)} />
                    <Bar dataKey="estimatedProfit" name="Est. Gross Profit" radius={[0, 4, 4, 0]}>
                      {productPerformance.map((item, idx) => (
                        <Cell
                          key={idx}
                          fill={item.estimatedProfit >= 0 ? '#16a34a' : '#dc2626'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
