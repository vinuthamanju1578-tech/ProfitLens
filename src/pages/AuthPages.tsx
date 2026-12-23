import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { BUSINESS_CATEGORIES, type Business, type User, type UserRole } from '../types';
import type { AppRoute } from '../components/Navbar';

interface AuthPageProps {
  portal: UserRole;
  initialMode: 'login' | 'register' | 'forgot';
  onNavigate: (route: AppRoute, sectionId?: string, searchQuery?: string) => void;
}

interface ForgotPasswordResponse {
  message: string;
  emailSent?: boolean;
  smtpReason?: string;
  accountRole?: UserRole;
  accountEmail?: string;
  resetPath?: string;
  resetLink?: string;
  previewResetCode?: string;
  previewResetToken?: string;
}

interface VerifyResetTokenResponse {
  valid: boolean;
  email?: string;
  role?: UserRole;
  name?: string;
  error?: string;
}

export function AuthPage({ portal, initialMode, onNavigate }: AuthPageProps) {
  const { setSession } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Business Owner extra fields
  const [businessName, setBusinessName] = useState('');
  const [businessCategory, setBusinessCategory] = useState('Retail Shop');
  const [location, setLocation] = useState('');
  const [currency, setCurrency] = useState('USD');

  // Password reset fields
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [tokenVerified, setTokenVerified] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [resetStepReady, setResetStepReady] = useState(false);
  const [resetAccountEmail, setResetAccountEmail] = useState<string | null>(null);
  const [resetAccountRole, setResetAccountRole] = useState<UserRole | null>(null);
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [previewResetLink, setPreviewResetLink] = useState<string | null>(null);
  const [previewResetPath, setPreviewResetPath] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  const clearResetState = () => {
    setResetCode('');
    setResetToken(null);
    setTokenVerified(false);
    setVerifyingToken(false);
    setResetStepReady(false);
    setResetAccountEmail(null);
    setResetAccountRole(null);
    setPreviewResetCode(null);
    setPreviewResetLink(null);
    setPreviewResetPath(null);
    setNewPassword('');
    setConfirmNewPassword('');
    setCopiedLink(false);
  };

  // Sync mode when route changes and verify URL reset token if arriving via reset link
  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setSuccessMsg(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);

    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token') || params.get('resetToken');
    const urlEmail = params.get('email');

    if (initialMode === 'forgot' && urlToken) {
      let active = true;
      setVerifyingToken(true);
      setResetToken(urlToken);
      if (urlEmail) {
        setEmail(urlEmail);
      }

      const qs = new URLSearchParams({ token: urlToken });
      if (urlEmail) qs.set('email', urlEmail);

      apiRequest<VerifyResetTokenResponse>(`/api/auth/verify-reset-token?${qs.toString()}`)
        .then((res) => {
          if (!active) return;
          if (res.valid) {
            setTokenVerified(true);
            setResetStepReady(true);
            if (res.email) {
              setEmail(res.email);
              setResetAccountEmail(res.email);
            }
            if (res.role) {
              setResetAccountRole(res.role);
            }
            setSuccessMsg(
              `Reset link verified for ${res.email || 'your account'} (${
                res.role === 'owner' ? 'Business Owner' : 'Public User'
              }). Enter your new password below.`
            );
          } else {
            setTokenVerified(false);
            setError(res.error || 'This password reset link is invalid or has expired.');
          }
        })
        .catch((err) => {
          if (!active) return;
          setTokenVerified(false);
          setError(
            err instanceof Error
              ? err.message
              : 'This password reset link is invalid or has expired. Please request a new one.'
          );
        })
        .finally(() => {
          if (active) setVerifyingToken(false);
        });

      return () => {
        active = false;
      };
    } else if (initialMode !== 'forgot') {
      clearResetState();
    }
  }, [initialMode, portal]);

  const activePw = mode === 'forgot' ? newPassword : password;
  const pwHasLength = activePw.length >= 8;
  const pwHasUpper = /[A-Z]/.test(activePw);
  const pwHasLower = /[a-z]/.test(activePw);
  const pwHasNum = /[0-9]/.test(activePw);
  const pwValid = pwHasLength && pwHasUpper && pwHasLower && pwHasNum;

  const handleCopyResetLink = async () => {
    if (!previewResetLink) return;
    try {
      await navigator.clipboard.writeText(previewResetLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard API may be blocked in some contexts; link field remains selectable
    }
  };

  const handleOpenResetLink = () => {
    if (!previewResetPath) return;
    const queryIndex = previewResetPath.indexOf('?');
    const search = queryIndex >= 0 ? previewResetPath.slice(queryIndex) : '';
    onNavigate('reset-password', undefined, search);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (mode === 'login') {
      setSubmitting(true);
      try {
        const endpoint =
          portal === 'owner' ? '/api/auth/owner/login' : '/api/auth/public/login';
        const [data] = await Promise.all([
          apiRequest<{ token: string; user: User; business: Business | null }>(endpoint, {
            method: 'POST',
            body: JSON.stringify({ identifier: email.trim(), password }),
          }),
          new Promise((resolve) => setTimeout(resolve, 450)),
        ]);
        setSession(data);
        onNavigate(data.user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (!pwValid) {
        setError('Please meet all password strength requirements below.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (portal === 'owner' && businessName.trim().length < 2) {
        setError('Please enter your business name.');
        return;
      }

      setSubmitting(true);
      try {
        const endpoint =
          portal === 'owner' ? '/api/auth/owner/register' : '/api/auth/public/register';
        const body =
          portal === 'owner'
            ? {
                name: name.trim(),
                username: username.trim() || undefined,
                email: email.trim(),
                phone: phone.trim() || undefined,
                password,
                businessName: businessName.trim(),
                businessCategory,
                location: location.trim() || undefined,
                currency,
              }
            : {
                name: name.trim(),
                username: username.trim() || undefined,
                email: email.trim(),
                phone: phone.trim() || undefined,
                password,
              };

        const [data] = await Promise.all([
          apiRequest<{ token: string; user: User; business: Business | null }>(endpoint, {
            method: 'POST',
            body: JSON.stringify(body),
          }),
          new Promise((resolve) => setTimeout(resolve, 450)),
        ]);
        setSession(data);
        onNavigate(data.user.role === 'owner' ? 'owner-dashboard' : 'public-dashboard');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Registration failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Forgot / Reset password
    setSubmitting(true);
    try {
      if (!resetStepReady && !tokenVerified) {
        const res = await apiRequest<ForgotPasswordResponse>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ identifier: email.trim(), role: portal }),
        });
        setSuccessMsg(res.message);
        setResetStepReady(true);
        if (res.accountEmail) {
          setResetAccountEmail(res.accountEmail);
        }
        if (res.accountRole) {
          setResetAccountRole(res.accountRole);
        }
        if (res.previewResetCode) {
          setPreviewResetCode(res.previewResetCode);
          setResetCode(res.previewResetCode);
        }
        if (res.previewResetToken) {
          setResetToken(res.previewResetToken);
        }
        if (res.resetLink) {
          setPreviewResetLink(res.resetLink);
        }
        if (res.resetPath) {
          setPreviewResetPath(res.resetPath);
        }
      } else {
        if (!pwValid) {
          setError('New password must meet all strength rules below.');
          setSubmitting(false);
          return;
        }
        if (newPassword !== confirmNewPassword) {
          setError('New passwords do not match.');
          setSubmitting(false);
          return;
        }
        const res = await apiRequest<{
          message: string;
          accountRole?: UserRole;
          accountEmail?: string;
        }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            identifier: (resetAccountEmail || email).trim(),
            token: resetToken || undefined,
            code: resetCode.trim() || undefined,
            newPassword,
            role: resetAccountRole || portal,
          }),
        });

        const resolvedRole = res.accountRole || resetAccountRole || portal;
        const resolvedEmail = res.accountEmail || resetAccountEmail || email.trim();
        clearResetState();
        setPassword('');
        setEmail(resolvedEmail);
        setMode('login');
        setSuccessMsg(res.message);
        if (resolvedRole !== portal || window.location.pathname === '/reset-password') {
          window.history.replaceState(
            {},
            '',
            resolvedRole === 'owner' ? '/owner-login' : '/public-login'
          );
          if (resolvedRole !== portal) {
            onNavigate(resolvedRole === 'owner' ? 'owner-login' : 'public-login');
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const isOwner = portal === 'owner';
  const showResetInputFields = mode === 'forgot' && (resetStepReady || tokenVerified);

  return (
    <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-4 py-10 bg-slate-50">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {(submitting || verifyingToken) && (
          <div className="h-1.5 w-full bg-blue-100 overflow-hidden">
            <div className="h-full w-1/2 bg-blue-700 animate-pulse rounded-r-full" />
          </div>
        )}

        <div className="p-6 sm:p-8 space-y-6">
          {/* Portal Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
            <button
              type="button"
              disabled={submitting}
              onClick={() => onNavigate(mode === 'register' ? 'owner-register' : 'owner-login')}
              className={`py-2.5 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isOwner ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Business Owner
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => onNavigate(mode === 'register' ? 'public-register' : 'public-login')}
              className={`py-2.5 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                !isOwner ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Public User
            </button>
          </div>

          {/* Portal Banner */}
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
                {isOwner ? <Building2 className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                {isOwner ? 'Business Owner Portal' : 'Public User Portal'}
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                {mode === 'login'
                  ? isOwner
                    ? 'Business Owner Sign In'
                    : 'Public User Sign In'
                  : mode === 'register'
                    ? isOwner
                      ? 'Register Your Business'
                      : 'Create Public User Account'
                    : 'Reset Your Password'}
              </h1>
              <p className="text-xs text-slate-600">
                {mode === 'forgot'
                  ? 'Works for both Business Owner and Public User accounts using your email or username.'
                  : isOwner
                    ? 'Sign in to access ProfitLens Home, Demo Mode, Loss Checker, and Owner Dashboard.'
                    : 'Sign in to access ProfitLens Home, Loss Checker, Demo Mode, and Saved History.'}
              </p>
            </div>
          </div>

          {/* Mode Switch Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setSuccessMsg(null);
                clearResetState();
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setSuccessMsg(null);
                clearResetState();
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError(null);
                setSuccessMsg(null);
                clearResetState();
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'forgot' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Forgot Password
            </button>
          </div>

          {verifyingToken ? (
            <div className="p-5 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-3 text-sm text-blue-900">
              <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
              <span>Verifying your password reset link...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Username (Optional)
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alex_store"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Phone (Optional)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 0140"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              {mode !== 'register' && !tokenVerified && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email Address or Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com or your username"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {mode === 'register' && isOwner && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <p className="text-xs font-semibold text-slate-800">Business Details</p>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g., FreshMart Grocery"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Category
                      </label>
                      <select
                        value={businessCategory}
                        onChange={(e) => setBusinessCategory(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                        Currency
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="INR">INR (₹)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      City / Location (Optional)
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g., Downtown Market"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              {(mode === 'login' || mode === 'register') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Password *
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError(null);
                          setSuccessMsg(null);
                          clearResetState();
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      title={showPassword ? 'Hide password (dots)' : 'Show password characters'}
                      className={`absolute inset-y-0 right-0 z-10 px-3 flex items-center rounded-r-lg transition-colors cursor-pointer ${
                        showPassword
                          ? 'text-blue-700 hover:text-blue-800'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      aria-pressed={showConfirmPassword}
                      title={
                        showConfirmPassword
                          ? 'Hide confirm password (dots)'
                          : 'Show confirm password characters'
                      }
                      className={`absolute inset-y-0 right-0 z-10 px-3 flex items-center rounded-r-lg transition-colors cursor-pointer ${
                        showConfirmPassword
                          ? 'text-blue-700 hover:text-blue-800'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {showResetInputFields && (
                <>
                  {!tokenVerified && (previewResetLink || previewResetCode) && (
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-3 text-xs text-slate-800">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-blue-900">
                            Account Matched:{' '}
                            {resetAccountRole === 'owner' ? 'Business Owner' : 'Public User'} (
                            {resetAccountEmail})
                          </p>
                          <p className="text-blue-800 mt-0.5">
                            Click the Reset Password Link below, or use the pre-filled verification code.
                          </p>
                        </div>
                        <Mail className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                      </div>

                      {previewResetLink && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleOpenResetLink}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open Reset Password Link
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyResetLink()}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-medium rounded-lg transition-colors cursor-pointer"
                            >
                              {copiedLink ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  Copied Link
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copy Reset Link
                                </>
                              )}
                            </button>
                          </div>
                          <input
                            type="text"
                            readOnly
                            value={previewResetLink}
                            onClick={(e) => (e.target as HTMLInputElement).select()}
                            aria-label="Password reset link URL"
                            className="w-full px-2.5 py-1.5 text-[11px] font-mono-tabular bg-white border border-blue-200 rounded-md text-slate-600"
                          />
                        </div>
                      )}

                      {previewResetCode && (
                        <div className="pt-1 border-t border-blue-200/80 text-blue-900">
                          Verification Code:{' '}
                          <strong className="font-mono-tabular">{previewResetCode}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  {!tokenVerified && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Verification Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="Enter 8-character code"
                        className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new strong password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        aria-pressed={showNewPassword}
                        title={
                          showNewPassword
                            ? 'Hide new password (dots)'
                            : 'Show new password characters'
                        }
                        className={`absolute inset-y-0 right-0 z-10 px-3 flex items-center rounded-r-lg transition-colors cursor-pointer ${
                          showNewPassword
                            ? 'text-blue-700 hover:text-blue-800'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmNewPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                        aria-label={
                          showConfirmNewPassword
                            ? 'Hide confirm new password'
                            : 'Show confirm new password'
                        }
                        aria-pressed={showConfirmNewPassword}
                        title={
                          showConfirmNewPassword
                            ? 'Hide confirm new password (dots)'
                            : 'Show confirm new password characters'
                        }
                        className={`absolute inset-y-0 right-0 z-10 px-3 flex items-center rounded-r-lg transition-colors cursor-pointer ${
                          showConfirmNewPassword
                            ? 'text-blue-700 hover:text-blue-800'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {showConfirmNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {(mode === 'register' || showResetInputFields) && (
                <div className="grid grid-cols-2 gap-1.5 text-xs pt-1">
                  <span className={pwHasLength ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {pwHasLength ? '✓' : '·'} 8+ characters
                  </span>
                  <span className={pwHasUpper ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {pwHasUpper ? '✓' : '·'} 1 uppercase letter
                  </span>
                  <span className={pwHasLower ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {pwHasLower ? '✓' : '·'} 1 lowercase letter
                  </span>
                  <span className={pwHasNum ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {pwHasNum ? '✓' : '·'} 1 number
                  </span>
                </div>
              )}

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium space-y-2">
                  <p>{error}</p>
                  {mode === 'forgot' && (resetToken || tokenVerified) && (
                    <button
                      type="button"
                      onClick={() => {
                        clearResetState();
                        setError(null);
                        setSuccessMsg(null);
                        if (window.location.pathname === '/reset-password' && window.location.search) {
                          window.history.replaceState({}, '', '/reset-password');
                        }
                        setMode('forgot');
                      }}
                      className="font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Request a New Reset Link →
                    </button>
                  )}
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {submitting && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 font-medium flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                  <span>
                    {mode === 'login'
                      ? 'Signing in and loading ProfitLens...'
                      : mode === 'register'
                        ? 'Creating your account and preparing workspace...'
                        : 'Processing password reset request...'}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-70 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : mode === 'forgot' ? (
                  <KeyRound className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                {submitting
                  ? mode === 'login'
                    ? 'Signing In...'
                    : mode === 'register'
                      ? 'Creating Account...'
                      : 'Please wait...'
                  : mode === 'login'
                    ? isOwner
                      ? 'Sign In to Business Owner Account'
                      : 'Sign In to Public User Account'
                    : mode === 'register'
                      ? isOwner
                        ? 'Create Owner Account'
                        : 'Create Public Account'
                      : showResetInputFields
                        ? 'Update Password'
                        : 'Send Reset Link / Verification Code'}
              </button>

              {mode === 'forgot' && showResetInputFields && (
                <button
                  type="button"
                  onClick={() => {
                    clearResetState();
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  className="w-full py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Request a new reset link for another email or username
                </button>
              )}
            </form>
          )}

          {/* Quick Loss Check & Cross-portal switch */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5 text-xs text-slate-600">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Looking for quick loss checks only?</span>
              <button
                type="button"
                onClick={() => onNavigate('loss-checker')}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Open Quick Loss Checker →
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {isOwner ? 'Want to save your quick loss check history?' : 'Own a shop or retail business?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMsg(null);
                  onNavigate(isOwner ? 'public-login' : 'owner-login');
                }}
                className="font-semibold text-slate-800 hover:text-blue-700 hover:underline cursor-pointer"
              >
                {isOwner ? 'Go to Public User Login' : 'Go to Business Owner Login'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
