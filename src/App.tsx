import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar, type AppRoute } from './components/Navbar';
import { Footer } from './components/Footer';
import { LandingPage } from './pages/LandingPage';
import { LossCheckerPage } from './pages/LossCheckerPage';
import { DemoShowcasePage } from './pages/DemoShowcasePage';
import { AuthPage } from './pages/AuthPages';
import { PublicDashboard } from './pages/PublicDashboard';
import { OwnerDashboard } from './pages/OwnerDashboard';

function getInitialRoute(): AppRoute {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  if (path === '/reset-password' || params.has('resetToken') || (params.has('token') && path === '/')) {
    return 'reset-password';
  }
  switch (path) {
    case '/loss-checker':
      return 'loss-checker';
    case '/demo':
      return 'demo';
    case '/public-login':
      return 'public-login';
    case '/public-register':
      return 'public-register';
    case '/owner-login':
      return 'owner-login';
    case '/owner-register':
      return 'owner-register';
    case '/public-dashboard':
      return 'public-dashboard';
    case '/owner-dashboard':
      return 'owner-dashboard';
    default:
      return 'home';
  }
}

function getInitialResetPortal(): 'owner' | 'public' {
  const params = new URLSearchParams(window.location.search);
  return params.get('role') === 'public' ? 'public' : 'owner';
}

function routeToPath(route: AppRoute): string {
  return route === 'home' ? '/' : `/${route}`;
}

function AppShell() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);

  useEffect(() => {
    const onPopState = () => setRoute(getInitialRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = (nextRoute: AppRoute, sectionId?: string, searchQuery?: string) => {
    const basePath = routeToPath(nextRoute);
    const targetPath = searchQuery ? `${basePath}${searchQuery}` : basePath;
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);

    if (sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Enforce login-first gate and strict role guards (backed by server RBAC),
  // while permitting Quick Loss Checker and Reset Password links when unauthenticated.
  const isAuthRoute =
    route === 'public-login' ||
    route === 'public-register' ||
    route === 'owner-login' ||
    route === 'owner-register' ||
    route === 'reset-password';

  let effectiveRoute: AppRoute = route;
  if (!loading) {
    if (!user) {
      effectiveRoute = isAuthRoute || route === 'loss-checker' ? route : 'owner-login';
    } else {
      if (isAuthRoute && route !== 'reset-password') {
        effectiveRoute = user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard';
      } else if (route === 'owner-dashboard' && user.role !== 'owner') {
        effectiveRoute = 'public-dashboard';
      } else if (route === 'public-dashboard' && user.role !== 'public') {
        effectiveRoute = 'owner-dashboard';
      }
    }
  }

  const showFooter =
    Boolean(user) &&
    effectiveRoute !== 'owner-dashboard' &&
    effectiveRoute !== 'public-dashboard' &&
    effectiveRoute !== 'reset-password';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar currentRoute={effectiveRoute} onNavigate={handleNavigate} />

      <main className="flex-1">
        {loading ? (
          <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4">
            <div className="bg-white border border-slate-200 rounded-2xl px-8 py-7 flex flex-col items-center gap-3 text-center shadow-sm">
              <div className="w-10 h-10 rounded-full border-4 border-blue-100 border-t-blue-700 animate-spin" />
              <p className="text-sm font-semibold text-slate-900">Loading ProfitLens...</p>
              <p className="text-xs text-slate-500">Verifying your session</p>
            </div>
          </div>
        ) : effectiveRoute === 'home' ? (
          <LandingPage onNavigate={handleNavigate} />
        ) : effectiveRoute === 'loss-checker' ? (
          <LossCheckerPage onNavigate={handleNavigate} />
        ) : effectiveRoute === 'demo' ? (
          <DemoShowcasePage onNavigate={handleNavigate} />
        ) : effectiveRoute === 'public-login' ? (
          <AuthPage portal="public" initialMode="login" onNavigate={handleNavigate} />
        ) : effectiveRoute === 'public-register' ? (
          <AuthPage portal="public" initialMode="register" onNavigate={handleNavigate} />
        ) : effectiveRoute === 'owner-login' ? (
          <AuthPage portal="owner" initialMode="login" onNavigate={handleNavigate} />
        ) : effectiveRoute === 'owner-register' ? (
          <AuthPage portal="owner" initialMode="register" onNavigate={handleNavigate} />
        ) : effectiveRoute === 'reset-password' ? (
          <AuthPage
            key={window.location.search}
            portal={getInitialResetPortal()}
            initialMode="forgot"
            onNavigate={handleNavigate}
          />
        ) : effectiveRoute === 'public-dashboard' ? (
          <PublicDashboard onNavigate={handleNavigate} />
        ) : (
          <OwnerDashboard onNavigate={handleNavigate} />
        )}
      </main>

      {showFooter && <Footer onNavigate={handleNavigate} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
