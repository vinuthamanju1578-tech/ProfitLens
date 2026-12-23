import { LossCheckerWidget } from '../components/LossCheckerWidget';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/Navbar';

export function LossCheckerPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { user } = useAuth();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-blue-700">Public Business Loss Checker</div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Diagnose profit and loss in plain language
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Upload a CSV, PDF, or ZIP file or enter your sales revenue, purchasing costs, operating
            bills, inventory costs, and discounts. Our diagnostic engine calculates exact ratios and
            explains why your business may be getting losses.
          </p>
        </div>

        {!user && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('owner-login')}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to Login
            </button>
            <button
              type="button"
              onClick={() => onNavigate('public-register')}
              className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign Up to Save History
            </button>
          </div>
        )}
      </div>

      <LossCheckerWidget />
    </div>
  );
}
