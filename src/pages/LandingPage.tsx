import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  PackageSearch,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import type { AppRoute } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import {
  FEEDBACK_CATEGORIES,
  type EmailDeliveryRecord,
  type FeedbackCategory,
} from '../types';

interface LandingPageProps {
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { user } = useAuth();
  const [contactName, setContactName] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactCategory, setContactCategory] = useState<FeedbackCategory>('Feedback');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactResultMsg, setContactResultMsg] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailDeliveryRecord | null>(null);

  useEffect(() => {
    if (user) {
      setContactName((prev) => prev || user.name || '');
      setContactEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);

    if (contactName.trim().length < 2) {
      setContactError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError('Please include a brief message (at least 10 characters).');
      return;
    }

    setContactSending(true);
    try {
      const res = await apiRequest<{
        message: string;
        emailNotification?: EmailDeliveryRecord;
      }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          category: contactCategory,
          message: contactMessage.trim(),
        }),
      });
      setContactResultMsg(res.message);
      setEmailStatus(res.emailNotification || null);
      setContactSent(true);
      setContactMessage('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Unable to send feedback right now.');
    } finally {
      setContactSending(false);
    }
  };

  return (
    <div className="bg-slate-50">
      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="text-xs font-medium text-blue-700">
                Business Loss Detection &amp; Decision Support System
              </div>

              <h1
                className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Find out why your business is losing money and how to fix it.
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Built for grocery stores, retail shops, and independent owners. Track daily sales,
                expenses, and stock in plain language—and pinpoint high purchasing costs, wasted
                inventory, or unprofitable products before losses grow.
              </p>

              {/* Primary CTA + Portal Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('loss-checker')}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Check My Business Loss
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      user
                        ? user.role === 'owner'
                          ? 'owner-dashboard'
                          : 'public-dashboard'
                        : 'owner-register'
                    )
                  }
                  className="px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {user
                    ? user.role === 'owner'
                      ? 'Open Owner Dashboard'
                      : 'Open Public Workspace'
                    : 'Get Started'}
                </button>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4 text-sm">
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'features')}
                  className="font-semibold text-blue-700 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Features
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'about')}
                  className="font-semibold text-slate-700 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  About &amp; How It Works
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('demo')}
                  className="font-semibold text-emerald-700 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Explore Live Demo Data
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'contact')}
                  className="font-semibold text-slate-700 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Contact
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/hero_retail_store_1796007540213.jpg"
                  alt="Independent shop owner reviewing daily sales and financial margins at store counter"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column summary strip below hero split */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-slate-500">Root-Cause Checks</p>
              <p className="text-lg font-bold text-slate-900 mt-1">8 Loss Rules</p>
              <p className="text-xs text-slate-600 mt-1">
                Checks purchasing, overheads, discounts, wastage, and slow stock.
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Access Modes</p>
              <p className="text-lg font-bold text-slate-900 mt-1">Public &amp; Owner Portals</p>
              <p className="text-xs text-slate-600 mt-1">
                Separate secure login for quick loss checks or full store management.
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Decision Support</p>
              <p className="text-lg font-bold text-slate-900 mt-1">AI + Rule Guidance</p>
              <p className="text-xs text-slate-600 mt-1">
                Plain-English advice grounded strictly in your actual recorded figures.
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Reporting</p>
              <p className="text-lg font-bold text-slate-900 mt-1">PDF &amp; CSV Exports</p>
              <p className="text-xs text-slate-600 mt-1">
                Generate daily, monthly, yearly, profit-loss, and inventory reports.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-slate-200 bg-white">
              <img
                src="/src/assets/images/feature_analytics_desk_1796007540130.jpg"
                alt="Small business ledger and expense tracking workspace"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
            <div className="text-xs font-semibold text-blue-700">About ProfitLens</div>
            <h2
              className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Numbers alone do not explain why cash is disappearing.
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Many small shop owners work hard every day, yet at the end of the month their bank
              balance is lower than expected. Traditional accounting tools show raw totals—but
              leave owners guessing what went wrong.
            </p>
            <p className="text-base text-slate-600 leading-relaxed">
              ProfitLens inspects your revenue against supplier purchasing costs, operating bills,
              discounts, product margins, and unsold stock to tell you exactly which business area
              is hurting profitability, how serious it is, and what to change next.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold text-blue-700">How It Works</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              From daily numbers to clear action in four steps
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">01. Enter Your Figures</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Use the Public Loss Checker right away, or register as a Business Owner to track
                daily sales, expenses, and inventory continuously.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">02. Automated Loss Audit</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Our rule-based engine checks purchasing ratios, operating expenses, discount erosion,
                slow-moving stock, and low-margin SKUs.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">03. Plain-Language Reasons</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Every detected problem shows its severity (Low, Medium, High), affected area,
                financial impact, and a concrete explanation.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <h3 className="text-base font-bold text-slate-900">04. Practical Suggestions</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Review targeted recommendations and ask the Business Assistant chatbot follow-up
                questions using your own authorized data.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features Asymmetric Grid */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold text-blue-700">Core Capabilities</div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Built for everyday shop owners and retail teams
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <TrendingDown className="w-6 h-6 text-rose-600" />
            <h3 className="text-lg font-bold text-slate-900">
              Transparent Loss Detection Engine
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Detects high purchasing costs, excessive operating bills, margin-killing discounts,
              unsold or wasted inventory, declining sales periods, and products priced below cost—only
              flagging causes backed by your real entered numbers.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <PackageSearch className="w-6 h-6 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">Product &amp; Stock Control</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Automatically calculates profit per unit, flags negative-margin items, tracks stock
              wastage, and highlights slow-moving products tying up cash.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <BarChart2 className="w-6 h-6 text-emerald-600" />
            <h3 className="text-lg font-bold text-slate-900">Live Analytics &amp; Filters</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Filter revenue, expenses, and net profit trends across Daily, Weekly, Monthly, Yearly,
              or Custom Date Ranges with interactive Recharts visuals.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <FileSpreadsheet className="w-6 h-6 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">PDF &amp; CSV Reports</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Generate Profit &amp; Loss, Sales, Expense, Inventory, and Loss Detection reports
              with one-click CSV and PDF downloads.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <ShieldCheck className="w-6 h-6 text-slate-800" />
            <h3 className="text-lg font-bold text-slate-900">Role-Isolated Security</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Public users and Business Owners authenticate on separate portals with encrypted
              passwords and strict server-side ownership checks.
            </p>
          </div>
        </div>
      </section>

      {/* Demo Proof Section */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <div className="text-xs font-semibold text-emerald-700">Interactive Demo Showcase</div>
              <h2
                className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                See how ProfitLens diagnoses a grocery shop, retail store, and small business
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Explore clearly labelled sample businesses stored in MongoDB before creating your
                own account. Inspect real revenue-vs-expense charts, negative-margin items, and
                step-by-step recommendations.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('demo')}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Open Demo Showcase
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('loss-checker')}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Open Loss Checker
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/case_grocery_shop_1796007541036.jpg"
                  alt="Neighborhood grocery store aisles with clearly priced produce and pantry shelves"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-4">
            <div className="text-xs font-semibold text-blue-700">Contact &amp; Feedback</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Questions about setting up your store?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Send us your store category or question, or start directly with the Public Loss
              Checker or Demo Showcase above.
            </p>
          </div>

          <form
            onSubmit={handleContactSubmit}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            {contactSent ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-emerald-900">
                    Message Saved to Owner Inbox
                  </p>
                  <p className="text-xs text-emerald-800">
                    {contactResultMsg ||
                      'Your message has been saved in MongoDB and is visible to the Business Owner under Feedback Details.'}
                  </p>
                  {emailStatus && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded-md border ${
                        emailStatus.status === 'sent'
                          ? 'bg-white border-emerald-200 text-emerald-800'
                          : emailStatus.status === 'skipped_duplicate'
                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      <strong>Email Notification Status:</strong>{' '}
                      {emailStatus.status === 'sent'
                        ? `Delivered via ${emailStatus.provider.toUpperCase()} (Sender: ${emailStatus.senderDisplayName || 'Business Loss Detector'})`
                        : emailStatus.status === 'skipped_duplicate'
                          ? 'Skipped duplicate notification (already emailed recently).'
                          : emailStatus.status === 'not_configured'
                            ? 'Not sent — email service is not configured yet. Your message is safely preserved in MongoDB.'
                            : `Failed — ${emailStatus.reason || 'delivery error'}. Your message is safely preserved in MongoDB.`}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setContactSent(false);
                      setContactResultMsg(null);
                      setEmailStatus(null);
                    }}
                    className="text-xs font-semibold text-emerald-800 underline pt-1 cursor-pointer"
                  >
                    Send another note
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Topic / Feedback Type
                  </label>
                  <select
                    value={contactCategory}
                    onChange={(e) => setContactCategory(e.target.value as FeedbackCategory)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {FEEDBACK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Message
                  </label>
                  <textarea
                    rows={3}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Tell us about your shop, feedback, or question..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {contactError && (
                  <p className="text-xs text-rose-700 font-medium">{contactError}</p>
                )}
                <button
                  type="submit"
                  disabled={contactSending}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {contactSending && <Loader2 className="w-4 h-4 animate-spin" />}
                  {contactSending ? 'Sending Message...' : 'Send Message'}
                </button>
              </>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}
