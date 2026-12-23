import { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppRoute =
  | 'home'
  | 'loss-checker'
  | 'demo'
  | 'public-login'
  | 'public-register'
  | 'owner-login'
  | 'owner-register'
  | 'reset-password'
  | 'public-dashboard'
  | 'owner-dashboard';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, sectionId?: string, searchQuery?: string) => void;
}

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const { user, loading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (route: AppRoute, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(route, sectionId);
  };

  const handleLogout = async () => {
    const targetLogin: AppRoute = user?.role === 'public' ? 'public-login' : 'owner-login';
    setMobileOpen(false);
    await logout();
    onNavigate(targetLogin);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand wordmark + active portal label */}
        <button
          type="button"
          onClick={() =>
            handleLink(
              user ? (user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard') : 'owner-login'
            )
          }
          className="inline-flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <span>ProfitLens</span>
          {!loading && user && (
            <span
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                user.role === 'owner'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              {user.role === 'owner' ? 'Owner Portal' : 'Public Portal'}
            </span>
          )}
        </button>

        {!loading && user ? (
          <>
            {/* Zone 2: Full website navigation after login */}
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={() => handleLink('home')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer ${
                  currentRoute === 'home' ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleLink('home', 'features')}
                className="whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => handleLink('home', 'about')}
                className="whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer"
              >
                About &amp; How It Works
              </button>
              <button
                type="button"
                onClick={() => handleLink('loss-checker')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer ${
                  currentRoute === 'loss-checker' ? 'text-blue-700 font-semibold' : ''
                }`}
              >
                Loss Checker
              </button>
              <button
                type="button"
                onClick={() => handleLink('demo')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer ${
                  currentRoute === 'demo' ? 'text-blue-700 font-semibold' : ''
                }`}
              >
                Demo Mode
              </button>
              <button
                type="button"
                onClick={() => handleLink('home', 'contact')}
                className="whitespace-nowrap shrink-0 hover:text-slate-900 hover:underline underline-offset-4 transition-colors cursor-pointer"
              >
                Contact
              </button>
            </nav>

            {/* Zone 3: Dashboard CTA + Logout */}
            <div className="hidden lg:flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  handleLink(user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard')
                }
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user.role === 'owner' ? 'Owner Dashboard' : 'Public Workspace'}
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>

            {/* Mobile menu trigger */}
            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </>
        ) : (
          !loading && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleLink('loss-checker')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  currentRoute === 'loss-checker'
                    ? 'bg-emerald-700 text-white'
                    : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                }`}
              >
                Quick Loss Checker
              </button>
              <button
                type="button"
                onClick={() => handleLink('public-login')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  currentRoute === 'public-login' || currentRoute === 'public-register'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                Public User Login
              </button>
              <button
                type="button"
                onClick={() => handleLink('owner-login')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  currentRoute === 'owner-login' || currentRoute === 'owner-register'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                Business Owner Login
              </button>
            </div>
          )
        )}
      </div>

      {/* Mobile Drawer (when logged in) */}
      {mobileOpen && user && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => handleLink('home')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-50"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'features')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-50"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'about')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-50"
          >
            About &amp; How It Works
          </button>
          <button
            type="button"
            onClick={() => handleLink('loss-checker')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-blue-700 rounded-lg hover:bg-blue-50"
          >
            Business Loss Checker
          </button>
          <button
            type="button"
            onClick={() => handleLink('demo')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-50"
          >
            Demo Mode
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'contact')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 rounded-lg hover:bg-slate-50"
          >
            Contact
          </button>
          <div className="pt-2 border-t border-slate-200 flex flex-col gap-2">
            <button
              type="button"
              onClick={() =>
                handleLink(user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard')
              }
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg"
            >
              {user.role === 'owner' ? 'Owner Dashboard' : 'Public Workspace'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
            >
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
