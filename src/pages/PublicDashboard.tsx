import { useState } from 'react';
import { History, LogOut, Trash2 } from 'lucide-react';
import { useAuth, usePublicHistory } from '../hooks';
import type { LossAnalysisRecord } from '../types';
import { LossCheckerWidget } from '../components/LossCheckerWidget';
import { BusinessAssistantPanel } from '../components/BusinessAssistantPanel';
import { formatCurrency, formatDate, formatPercent } from '../utils/format';
import type { AppRoute } from '../components/Navbar';

export function PublicDashboard({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<'checker' | 'history' | 'assistant'>('checker');
  const { history, loadingHistory, prependHistory, deleteHistoryItem } = usePublicHistory();
  const [selectedRecord, setSelectedRecord] = useState<LossAnalysisRecord | null>(null);

  const handleLogout = async () => {
    await logout();
    onNavigate('public-login');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-blue-700">Public User Workspace</p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
            Welcome, {user?.name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user?.email} · Analyses are saved securely to your personal MongoDB history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('checker')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'checker' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Loss Checker
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Saved History ({history.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('assistant')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'assistant' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Business Assistant
            </button>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      {activeTab === 'checker' && (
        <LossCheckerWidget
          key={selectedRecord?._id || 'new'}
          initialRecord={selectedRecord}
          onAnalysisSaved={prependHistory}
        />
      )}

      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">Your Saved Loss Analyses</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedRecord(null);
                setActiveTab('checker');
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              New Analysis
            </button>
          </div>

          {loadingHistory ? (
            <p className="text-sm text-slate-500">Loading your history...</p>
          ) : history.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No saved analyses yet</p>
              <p className="text-xs text-slate-500">
                Run a Business Loss Check to automatically save results here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 pr-4 font-semibold">Date</th>
                    <th className="py-3 pr-4 font-semibold">Business / Period</th>
                    <th className="py-3 pr-4 font-semibold text-right">Revenue</th>
                    <th className="py-3 pr-4 font-semibold text-right">Expenses</th>
                    <th className="py-3 pr-4 font-semibold text-right">Net Profit/Loss</th>
                    <th className="py-3 pr-4 font-semibold text-right">Margin</th>
                    <th className="py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((item) => (
                    <tr key={item._id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900">
                          {item.businessName || 'Business Check'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.businessCategory} · {item.periodLabel}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-blue-700">
                        {formatCurrency(item.metrics.totalRevenue)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-slate-800">
                        {formatCurrency(item.metrics.totalExpenses)}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono-tabular font-semibold ${
                          item.metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(item.metrics.netProfit)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-slate-700">
                        {formatPercent(item.metrics.profitMargin)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecord(item);
                            setActiveTab('checker');
                          }}
                          className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteHistoryItem(item._id)}
                          aria-label="Delete analysis"
                          className="text-xs text-rose-600 hover:text-rose-800 cursor-pointer inline-flex items-center"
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
      )}

      {activeTab === 'assistant' && <BusinessAssistantPanel />}
    </div>
  );
}
