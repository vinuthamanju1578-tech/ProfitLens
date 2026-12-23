# ProfitLens — Business Loss Detection & Intelligent Decision Support System

ProfitLens is a full-stack **MERN** (MongoDB, Express.js, React 19, Node.js) research-oriented web application designed to help small and medium retail businesses identify possible financial losses, monitor expenses and slow-moving inventory, track multi-year and historical monthly trends, detect early warning risk signals, and receive explainable decision-support recommendations.

---

## 1. Research Gap Addressed

> *Existing business analysis solutions often handle financial analysis, expense monitoring, inventory management, and business performance evaluation separately. Small retail businesses need an integrated, explainable, and accessible system that identifies possible financial losses early and connects operational records with clear corrective actions.*

ProfitLens addresses this gap practically by combining:
- Live **sales**, **expenses**, **inventory/product margins**, and **wastage** tracking in a single MongoDB-backed workspace.
- Transparent, **rule-based diagnostic logic** where every finding states its supporting values, comparison period, trigger rule, severity (`Low` / `Medium` / `High`), and suggested action.
- **Historical trend analysis, OLS linear regression forecasting (with strict data-sufficiency guardrails), and persisted early warning alerts** that automatically resolve when underlying business conditions improve.
- **CSV and text-based PDF report ingestion** with row-level validation reporting and strict rejection of scanned/image-only PDFs (no fabricated figures).

*Note on Scope & Rigor:* This software demonstrates a functional, explainable prototype implementation of an integrated retail decision-support system. It does not claim complete empirical or scientific proof of external business outcomes without longitudinal field evaluation with real retail stores.

---

## 2. Key Features

### Public & Guest Features
- **Public Loss Detector**: Instant rule-based financial diagnostic from manual inputs or uploaded `.csv` / text-based `.pdf` files. (Includes a sample loss scenario; `Sample Profit Data` / `Sample Profit Scenario` buttons were removed while preserving all profit calculations, KPIs, and charts.)
- **Demo Showcase**: Pre-seeded sample retail business view without modifying real owner accounts.
- **Contact & Feedback Form**: Persists submissions to MongoDB, sends owner email notifications as **"Business Loss Detector"** (with 5-minute deduplication), and displays honest email delivery status (`sent`, `failed`, `not_configured`, or `skipped_duplicate`).

### Business Owner Dashboard (JWT + Role-Based Access)
- **Financial Overview & Analytics**: Real-time revenue, expenses, net profit/loss, profit margins, expense distribution, and rule-based findings computed from MongoDB records.
- **Advanced Year-to-Year Business Analytics**: Interactive year selector comparing Annual Revenue, Annual Expenses, Annual Net Profit, and Annual Business Loss against the previous available year with percentage changes, expense variance, missing gap-year notices, and clear insufficient-data messaging.
- **Historical Loss Trend Analysis & Early Warning System**:
  - Monthly & yearly historical aggregation from actual MongoDB `sales`, `expenses`, `products`, and `inventorytransactions` records.
  - 8 explainable rule-based trend & warning detectors, each returning title, detected issue, supporting values, comparison period, trigger reason, severity (`Low` / `Medium` / `High`), and suggested action.
  - Interactive Recharts trend visualizations (revenue, expenses, profit/loss, profit margin).
  - Ordinary Least Squares (OLS) 3-month linear regression forecasting with **R² reliability notes** and strict enforcement of **≥ 4 distinct months** of historical data.
  - Persisted `EarlyWarning` records in MongoDB with manual status updates (`active` / `acknowledged` / `resolved`) and **automatic resolution (`conditionImproved: true`)** when issues clear.
- **Sales, Expenses, Products & Inventory Managers**: Full CRUD backed by MongoDB with automatic stock deduction, unit margin calculation, negative-margin flagging, and wastage tracking.
- **Business Reports & Authenticated CSV/PDF Upload**:
  - Generate and export Daily, Monthly, Yearly, Profit & Loss, Expense, Sales, Inventory, and Loss Detection reports (PDF via jsPDF / CSV).
  - Upload `.csv` or text-based `.pdf` reports (max 5 MB, in-memory processing), inspect row-level validation metrics (`totalRowsInspected`, `validRows`, `skippedRows`, `invalidNumericCells`, `invalidDates`, `warnings`), persist analysis results in MongoDB, browse upload history, and delete saved reports. Strict `{ businessId, ownerId }` isolation prevents cross-owner access.
- **Owner Feedback Inbox & Email Reply System**:
  - View, filter, open (`unread` → `read`), resolve, and delete submitted feedback messages.
  - Send email replies directly to the original sender with sender display name **"Business Loss Detector"**.
  - Saves full reply history and per-reply email delivery status in MongoDB (`unread`, `read`, `replied`, `resolved`).
- **AI Business Assistant Panel**: Context-aware suggestions when `GEMINI_API_KEY` is configured, with deterministic rule-based fallback recommendations.

---

## 3. System Architecture & Folder Structure

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React, Motion, jsPDF.
- **Backend**: Node.js, Express 4, TypeScript (`tsx` in dev, `esbuild` bundle `server.js` in production).
- **Database**: MongoDB via Mongoose 9 (`MONGODB_URI` required in production unless `ALLOW_EMBEDDED_DB=true`; if `MONGODB_URI` is set in development or production and is invalid/unreachable, the server reports an error and never falls back to temporary in-memory storage).
- **Email Delivery**: Resend HTTPS API (preferred on Cloud Run) or Nodemailer SMTP, always formatting the sender as `Business Loss Detector <address>`.

```text
/
├── server.ts                          # Express app entry point + Vite dev middleware / static prod server
├── server/
│   ├── config/database.ts             # MongoDB connection with strict persistence safeguard
│   ├── controllers/                   # auth, business, sales, expense, product, inventory,
│   │                                  # analysis, report, feedback, chatbot, demo
│   ├── middleware/                    # JWT auth, RBAC role & business isolation, error handler
│   ├── models/                        # 11 Mongoose schemas (User, Business, Sale, Expense, Product,
│   │                                  # InventoryTransaction, LossAnalysis, Report, Feedback,
│   │                                  # EarlyWarning, ChatHistory)
│   ├── routes/                        # REST API route definitions + multer/rate-limit middleware
│   ├── services/                      # lossDetectionService, historicalTrendService,
│   │                                  # fileUploadParserService, financialAnalysisService,
│   │                                  # emailService, aiService, demoSeedService
│   ├── tests/profitlens.test.ts       # Automated backend integration & unit test suite (TC-01..TC-20)
│   └── utils/                         # jwt.ts, validation.ts
├── src/
│   ├── components/                    # Navbar, Footer, LossCheckerWidget, YearlyComparisonChart,
│   │   └── owner/                     # SalesManager, ExpenseManager, ProductInventoryManager,
│   │                                  # ReportsPanel, FeedbackInbox, HistoricalTrendsPanel
│   ├── context/AuthContext.tsx        # Client auth state & session handling
│   ├── hooks/                         # Custom React hooks (auth, dashboard, assistant, uploads, history)
│   ├── pages/                         # LandingPage, LossCheckerPage, DemoShowcasePage,
│   │                                  # AuthPages, PublicDashboard, OwnerDashboard
│   ├── services/api.ts                # Typed fetch wrapper with Bearer token handling
│   ├── types/index.ts                 # Shared TypeScript interfaces
│   └── utils/                         # format.ts, exportReports.ts, parseCsvLossData.ts
├── .env.example                       # Environment variable template (no secrets)
└── package.json
```

---

## 4. MongoDB Collections (Mongoose Models)

| Collection | Model File | Purpose |
|---|---|---|
| `users` | `User.ts` | Registered public & owner accounts (`bcryptjs` password hashes, role, reset tokens) |
| `businesses` | `Business.ts` | Business profiles linked to `ownerId` (currency, category, slow-moving threshold) |
| `sales` | `Sale.ts` | Sales transactions (item, quantity, unit price, cost price, discount, total, date) |
| `expenses` | `Expense.ts` | Operating & purchasing expenses (category, amount, recurring flag, date) |
| `products` | `Product.ts` | Retail catalog with purchase/selling price, stock quantity, and reorder levels |
| `inventorytransactions` | `InventoryTransaction.ts` | Stock adjustments, restocks, sales deductions, and wastage/spoilage logs |
| `lossanalyses` | `LossAnalysis.ts` | Saved public checker and owner audit diagnostic snapshots |
| `reports` | `Report.ts` | Generated business reports and uploaded CSV/PDF reports (`source`, `fileName`, `validationReport`, `analysisResult`) |
| `feedbacks` | `Feedback.ts` | Contact/feedback messages, lifecycle status (`unread`/`read`/`replied`/`resolved`), `dedupeKey`, `notificationEmail`, and `replies[]` |
| `earlywarnings` | `EarlyWarning.ts` | Persisted historical early warning alerts with severity, occurrence count, and auto-resolution metadata |
| `chathistories` | `ChatHistory.ts` | Conversation logs for the business assistant panel |

---

## 5. Key API Endpoints

| Method | Endpoint | Auth / Role | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & DB health (`mode`, `persistent`) |
| `POST` | `/api/auth/public/register`, `/api/auth/owner/register` | Public | Register `public` or `owner` user (bcrypt cost 12) |
| `POST` | `/api/auth/public/login`, `/api/auth/owner/login` | Public | Authenticate user & issue 7-day JWT |
| `GET` | `/api/auth/me` | JWT | Fetch current user & business profile |
| `POST` | `/api/analysis/public/check` | Optional JWT | Run manual rule-based loss analysis |
| `POST` | `/api/analysis/upload` | Optional JWT | Upload CSV/PDF/ZIP (max 5 MB) to Loss Detector |
| `GET` | `/api/analysis/owner/dashboard` | Owner JWT | Full owner financial snapshot, charts, yearly comparison & findings |
| `GET` | `/api/analysis/owner/trends` | Owner JWT | Fetch historical monthly/yearly series, OLS forecast & persisted warnings |
| `POST` | `/api/analysis/owner/trends/sync` | Owner JWT | Re-evaluate trends, upsert active warnings, auto-resolve improved warnings |
| `PATCH` | `/api/analysis/owner/warnings/:id` | Owner JWT | Update warning status (`active` / `acknowledged` / `resolved`) |
| `POST` | `/api/reports/generate` | Owner JWT | Generate & save structured business report |
| `POST` | `/api/reports/upload` | Owner JWT | Upload, validate & analyze `.csv` or `.pdf` business report (max 5 MB) |
| `GET` | `/api/reports/saved` | Owner JWT | List saved/uploaded reports (`?source=uploaded\|generated`) |
| `GET` | `/api/reports/saved/:id` | Owner JWT | Retrieve single report strictly scoped to owner's business |
| `DELETE` | `/api/reports/saved/:id` | Owner JWT | Delete single report strictly scoped to owner's business |
| `POST` | `/api/feedback` | Optional JWT | Submit public contact/feedback message + trigger owner email alert |
| `GET` | `/api/feedback` | Owner JWT | List feedback messages & status counts (`unread`, `read`, `replied`, `resolved`) |
| `GET` | `/api/feedback/:id` | Owner JWT | Open individual message (`?markRead=true` transitions `unread` → `read`) |
| `POST` | `/api/feedback/:id/reply` | Owner JWT | Send email reply to sender, persist reply & delivery status |
| `PATCH` | `/api/feedback/:id` | Owner JWT | Update message status or internal owner note |
| `DELETE` | `/api/feedback/:id` | Owner JWT | Delete feedback message |
| `CRUD` | `/api/sales`, `/api/expenses`, `/api/products`, `/api/inventory` | Owner JWT | Manage owner business operational records |

---

## 6. Automated Methodology & Formulas

1. **Financial Metrics**:
   - `Net Profit = Total Revenue − Total Expenses`
   - `Annual Business Loss = |Net Profit|` when `Net Profit < 0`, else `0`
   - `Profit Margin (%) = (Net Profit / Total Revenue) × 100` (when revenue > 0)
   - `Year-over-Year Change (%) = ((Current − Previous) / |Previous|) × 100` (reports gap years explicitly when intermediate years have no records)
2. **8 Early Warning Detectors** (`historicalTrendService.ts`):
   - `TREND_INCREASING_EXPENSES` — Rising monthly expenses over recent periods
   - `TREND_DECLINING_REVENUE` — Declining monthly sales revenue trend
   - `TREND_EXPENSES_OUTPACING_REVENUE` — Expense growth exceeding revenue growth
   - `TREND_DECREASING_MARGIN` — Sustained profit margin compression
   - `TREND_INCREASING_WASTAGE` — Rising stock spoilage/wastage costs
   - `TREND_REPEATED_LOSSES` — Repeated consecutive or recent loss months
   - `TREND_NEGATIVE_MARGIN_PRODUCTS` — Active products priced below purchase cost
   - `TREND_MULTI_YEAR_DETERIORATION` — Year-over-year annual profit decline
3. **OLS Linear Regression Forecast**:
   - Fits `y = a + b·x` over indexed monthly totals (`x = 0, 1, ..., n − 1`) for revenue and expenses, computing coefficient of determination `R²`.
   - **Guardrail**: Strictly disabled when fewer than **4 distinct historical months** exist (`available: false`, explicit explanation returned).

---

## 7. Automated Testing & Actual Results

Run the automated backend suite with:

```bash
npm test
```

### Executed Test Results (`tsx --test server/tests/profitlens.test.ts`)
- **Total Suites**: 6 | **Total Test Cases**: 16 (covering TC-01 through TC-20)
- **Passed**: **16** | **Failed**: **0** | **Skipped**: **0**
- **Duration**: ~6.98s (against an isolated `mongodb-memory-server` instance)

| Test ID | Area Covered | Result |
|---|---|---|
| `TC-01` | Public user registration, weak password rejection & duplicate email rejection | PASS |
| `TC-02` | Dual business owner registration with isolated business records | PASS |
| `TC-03` | `bcryptjs` password hashing verification in MongoDB & login validation | PASS |
| `TC-04` | JWT signing, verification & tampered token rejection | PASS |
| `TC-05 & TC-06` | Role-based access control (RBAC) & owner-only API protection | PASS |
| `TC-07 to TC-10` | Exact public financial metrics (loss, profit & breakeven states) | PASS |
| `TC-11` | Transparent rule-based loss findings triggered on known loss dataset | PASS |
| `TC-12` | Product margin calculations, stock deduction & live owner dashboard totals | PASS |
| `TC-13` | CSV validation, invalid numeric/date cell counts, gap-year detection & malformed CSV rejection | PASS |
| `TC-14` | Text-based PDF extraction & fake/scanned/blank PDF rejection | PASS |
| `TC-14B` | Authenticated owner report upload persistence & cross-owner isolation (`404`) | PASS |
| `TC-15` | All 8 trend/warning detectors (7 required fields each), OLS forecast (≥ 4 months) & guardrail (< 4 months) | PASS |
| `TC-16` | MongoDB `EarlyWarning` persistence, cross-owner update block & auto-resolution on improvement | PASS |
| `TC-17 & TC-18` | `"Business Loss Detector"` sender formatting, feedback validation, DB preservation & honest `not_configured` status | PASS |
| `TC-19` | Owner message open (`unread` → `read`), reply (`replied`), resolve (`resolved`) & public user block (`403`) | PASS |
| `TC-20` | Persistence safeguard: refuses fallback when `MONGODB_URI` is missing in prod or invalid/unreachable in prod or dev; warns when using embedded DB | PASS |

---

## 8. Install, Setup, Run & Test

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values (never commit real secrets):

```bash
cp .env.example .env
```

| Variable | Required? | Purpose |
|---|---|---|
| `MONGODB_URI` | Required in production | Persistent MongoDB Atlas or self-hosted MongoDB URI. If set and invalid/unreachable (in dev or prod), the server reports an error and refuses in-memory fallback. |
| `ALLOW_EMBEDDED_DB` | Optional (`false`) | Set to `true` only if you intentionally want temporary in-memory MongoDB in production when `MONGODB_URI` is unset. |
| `JWT_SECRET` | Recommended (required for persistent sessions) | Random secret (16+ chars; 32+ recommended) for signing/verifying 7-day JWTs. |
| `OWNER_NOTIFICATION_EMAIL` | Optional | Recipient email for public contact/feedback notifications (falls back to primary non-demo owner email in MongoDB). |
| `RESEND_API_KEY` / `RESEND_FROM` | Optional (Email) | HTTPS email delivery via Resend (recommended on Cloud Run where SMTP ports may be blocked). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional (Email) | Standard SMTP transport via Nodemailer. |
| `GEMINI_API_KEY` | Optional (AI) | Enables Gemini AI recommendations & assistant panel (`gemini-4-hydrogen` / `gemini-3.5-flash-lite`); deterministic rule-based fallback works without it. |
| `APP_URL` | Optional | Public URL used in password reset links. |

### 3. Run Locally (Development)
```bash
npm run dev      # Starts Express + Vite on http://localhost:3000
```
If `MONGODB_URI` is omitted in development, ProfitLens logs a clear warning and starts a temporary embedded MongoDB instance (data is lost on restart). Configure `MONGODB_URI` for permanent storage.

### 4. Type Check, Test, Build & Run Production
```bash
npm run lint     # TypeScript type-check (tsc --noEmit)
npm test         # Automated backend test suite (isolated in-memory MongoDB)
npm run build    # Vite frontend build + esbuild server.js bundle
npm start        # Run production server (requires valid, reachable MONGODB_URI unless ALLOW_EMBEDDED_DB=true)
```

---

## 9. Known Limitations & Future Work

- **Scanned PDFs**: Image-only / scanned PDFs without embedded text cannot be parsed because OCR is intentionally not bundled; users are shown a clear message to upload a text-based PDF or CSV.
- **External Email Delivery**: Outbound email requires configuring either `RESEND_API_KEY` or valid `SMTP_*` credentials. Without them, all feedback messages and owner replies are safely stored in MongoDB and marked `not_configured`.
- **Linear Forecasting Simplicity**: OLS linear regression captures straight-line trend direction and does not model seasonal retail spikes (e.g., holiday quarters). It should be interpreted alongside the displayed `R²` reliability score.
- **Empirical Evaluation**: Future work could add seasonal decomposition (e.g., Holt-Winters), automated OCR via a dedicated service, and longitudinal field studies with real small retail businesses.
