import type { AppRoute } from './Navbar';
import { useAuth } from '../context/AuthContext';

interface FooterProps {
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { user } = useAuth();

  return (
    <footer className="bg-white border-t border-slate-200 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 border-b border-slate-200">
          <div className="md:col-span-2 space-y-3">
            <span className="text-lg font-bold tracking-tight text-slate-900">
              ProfitLens
            </span>
            <p className="text-sm text-slate-600 max-w-md leading-relaxed">
              Business Loss Detection and Decision Support System built on the MERN stack.
              Designed for small shops, grocery stores, retail outlets, and independent owners
              to spot why profits drop and take practical action.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <p className="font-semibold text-slate-900">Platform</p>
            <ul className="space-y-2 text-slate-600">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'about')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  About
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'how-it-works')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  How It Works
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'features')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Features
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('loss-checker')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Business Loss Checker
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-sm">
            <p className="font-semibold text-slate-900">Workspace &amp; Support</p>
            <ul className="space-y-2 text-slate-600">
              {user ? (
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard')
                    }
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    {user.role === 'owner' ? 'Owner Dashboard' : 'My Dashboard'}
                  </button>
                </li>
              ) : (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('public-login')}
                      className="hover:text-slate-900 cursor-pointer"
                    >
                      Public User Login
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('owner-login')}
                      className="hover:text-slate-900 cursor-pointer"
                    >
                      Business Owner Login
                    </button>
                  </li>
                </>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('demo')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Demo Mode
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'contact')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  Contact
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} ProfitLens · Business Loss Detection &amp; Decision Support System</p>
          <p>Built with MongoDB, Express.js, React, and Node.js</p>
        </div>
      </div>
    </footer>
  );
}
