import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import type {
  GeneratedReportData,
  LossAnalysisRecord,
  SavedReportItem,
  UploadValidationReport,
} from '../../types';
import { downloadReportCsv, downloadReportPdf } from '../../utils/exportReports';
import { formatCurrency, formatDate, formatPercent } from '../../utils/format';
import { YearlyComparisonChart } from '../YearlyComparisonChart';

const REPORT_TYPES = [
  { id: 'daily', label: 'Daily Business Report' },
  { id: 'monthly', label: 'Monthly Business Report' },
  { id: 'yearly', label: 'Yearly Business Report' },
  { id: 'profit_loss', label: 'Profit and Loss Report' },
  { id: 'expense', label: 'Expense Report' },
  { id: 'sales', label: 'Sales Report' },
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'loss_detection', label: 'Loss Detection Report' },
];

export function ReportsPanel({ currency = 'USD' }: { currency?: string }) {
  const [reportType, setReportType] = useState('monthly');
  const [period, setPeriod] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState<GeneratedReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Upload CSV/PDF state
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [selectedUploaded, setSelectedUploaded] = useState<{
    title: string;
    fileName?: string;
    createdAt?: string;
    validationReport?: UploadValidationReport;
    analysis: LossAnalysisRecord;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Saved Report History state
  const [history, setHistory] = useState<SavedReportItem[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'uploaded' | 'generated'>('all');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const qs = historyFilter === 'all' ? '' : `?source=${historyFilter}`;
      const res = await apiRequest<{ reports: SavedReportItem[] }>(`/api/reports/saved${qs}`);
      setHistory(res.reports || []);
    } catch {
      // keep existing state on transient error
    } finally {
      setHistoryLoading(false);
    }
  }, [historyFilter]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ report: GeneratedReportData }>('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({
          reportType,
          period,
          startDate: period === 'custom' ? startDate : undefined,
          endDate: period === 'custom' ? endDate : undefined,
        }),
      });
      setReport(data.report);
      setSelectedUploaded(null);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = (file.name || '').toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.pdf') && !lower.endsWith('.zip')) {
      setUploadError('Unsupported file format. Please choose a .csv, .pdf, or .zip file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size === 0) {
      setUploadError('The selected file is empty.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('File is too large. Maximum allowed size is 5 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadNotice(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await apiRequest<{
        message: string;
        report: SavedReportItem;
        analysis: LossAnalysisRecord;
        validationReport: UploadValidationReport;
      }>('/api/reports/upload', {
        method: 'POST',
        body: formData,
      });

      setUploadNotice(res.message);
      setReport(null);
      setSelectedUploaded({
        title: res.report.title,
        fileName: res.report.fileName,
        createdAt: res.report.createdAt,
        validationReport: res.validationReport,
        analysis: res.analysis,
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadHistory();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to process the uploaded CSV, PDF, or ZIP report.'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setUploading(false);
    }
  };

  const handleViewSavedReport = async (item: SavedReportItem) => {
    setBusyReportId(item._id);
    setError(null);
    setUploadError(null);
    try {
      const res = await apiRequest<{ report: SavedReportItem }>(`/api/reports/saved/${item._id}`);
      const full = res.report;
      if (full.source === 'uploaded' && full.analysisResult) {
        setReport(null);
        setSelectedUploaded({
          title: full.title,
          fileName: full.fileName,
          createdAt: full.createdAt,
          validationReport: full.validationReport,
          analysis: full.analysisResult as unknown as LossAnalysisRecord,
        });
      } else if (full.source === 'generated' && full.analysisResult) {
        setSelectedUploaded(null);
        setReport(full.analysisResult as unknown as GeneratedReportData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load saved report.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleDeleteSavedReport = async (id: string) => {
    setBusyReportId(id);
    setError(null);
    try {
      await apiRequest(`/api/reports/saved/${id}`, { method: 'DELETE' });
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete saved report.');
    } finally {
      setBusyReportId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Generate Business Report */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Generate Business Report</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Date Filter</label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="all">All Time</option>
              <option value="daily">Today</option>
              <option value="weekly">Last 7 Days</option>
              <option value="monthly">This Month</option>
              <option value="yearly">This Year</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {period === 'custom' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </>
          )}
        </div>

        {error && <p className="text-xs text-rose-700 font-medium">{error}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={loading}
            className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            {loading ? 'Generating Report...' : 'Generate Report'}
          </button>

          {report && (
            <>
              <button
                type="button"
                onClick={() => downloadReportCsv(report)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => downloadReportPdf(report)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Upload & Save CSV / PDF / ZIP Business Report */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Upload CSV, PDF, or ZIP Financial Report
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Validates financial columns, numeric cells, and dates (including CSV/PDF files packed inside
              .zip archives), rejects scanned/image-only PDFs without fabricating figures, and saves
              analysis strictly to your business history.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer shrink-0">
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            ) : (
              <Upload className="w-4 h-4 text-blue-700" />
            )}
            <span>{uploading ? 'Processing & Saving...' : 'Upload CSV / PDF / ZIP (Max 5 MB)'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.pdf,.zip,text/csv,application/pdf,application/zip,application/x-zip-compressed"
              disabled={uploading}
              onChange={(e) => void handleFileUpload(e)}
              className="sr-only"
            />
          </label>
        </div>

        {uploadError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
            {uploadError}
          </div>
        )}

        {uploadNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
            {uploadNotice}
          </div>
        )}
      </div>

      {/* Uploaded Report Analysis Preview */}
      {selectedUploaded && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
                <FileSpreadsheet className="w-4 h-4" />
                Uploaded Report Analysis
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1">{selectedUploaded.title}</h3>
              {selectedUploaded.createdAt && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Saved {formatDate(selectedUploaded.createdAt)} · Period:{' '}
                  {selectedUploaded.analysis.periodLabel}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedUploaded(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close Preview
            </button>
          </div>

          {selectedUploaded.validationReport && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-700">
                <span>
                  <strong>Rows/Lines Inspected:</strong>{' '}
                  {selectedUploaded.validationReport.totalRowsInspected}
                </span>
                <span>
                  <strong>Valid:</strong> {selectedUploaded.validationReport.validRows}
                </span>
                <span>
                  <strong>Skipped:</strong> {selectedUploaded.validationReport.skippedRows}
                </span>
                {selectedUploaded.validationReport.invalidNumericCells > 0 && (
                  <span className="text-amber-700 font-medium">
                    Invalid numeric cells: {selectedUploaded.validationReport.invalidNumericCells}
                  </span>
                )}
                {selectedUploaded.validationReport.invalidDates > 0 && (
                  <span className="text-amber-700 font-medium">
                    Invalid dates: {selectedUploaded.validationReport.invalidDates}
                  </span>
                )}
              </div>
              {selectedUploaded.validationReport.warnings.length > 0 && (
                <ul className="space-y-1 text-amber-800">
                  {selectedUploaded.validationReport.warnings.map((w, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            {selectedUploaded.analysis.summaryExplanation}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Extracted Revenue</p>
              <p className="text-sm font-bold font-mono-tabular text-blue-700 mt-1">
                {formatCurrency(selectedUploaded.analysis.metrics.totalRevenue, currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Extracted Expenses</p>
              <p className="text-sm font-bold font-mono-tabular text-slate-900 mt-1">
                {formatCurrency(selectedUploaded.analysis.metrics.totalExpenses, currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Net Profit / Loss</p>
              <p
                className={`text-sm font-bold font-mono-tabular mt-1 ${
                  selectedUploaded.analysis.metrics.netProfit >= 0
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {formatCurrency(selectedUploaded.analysis.metrics.netProfit, currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Profit Margin</p>
              <p className="text-sm font-bold font-mono-tabular mt-1">
                {formatPercent(selectedUploaded.analysis.metrics.profitMargin)}
              </p>
            </div>
          </div>

          {selectedUploaded.analysis.yearlyComparison &&
            selectedUploaded.analysis.yearlyComparison.length > 0 && (
              <YearlyComparisonChart
                data={selectedUploaded.analysis.yearlyComparison}
                currency={currency}
                title="Uploaded Report Year-to-Year Comparison"
              />
            )}

          {selectedUploaded.analysis.findings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-900">
                Detected Loss Indicators ({selectedUploaded.analysis.findings.length})
              </h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-4">
                {selectedUploaded.analysis.findings.map((f, idx) => (
                  <div key={idx} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{f.problemName}</span>
                      <span
                        className={
                          f.severity === 'High'
                            ? 'font-semibold text-rose-700'
                            : f.severity === 'Medium'
                              ? 'font-semibold text-amber-700'
                              : 'font-semibold text-blue-700'
                        }
                      >
                        {f.severity} Severity
                      </span>
                    </div>
                    <p className="text-slate-600">{f.explanation}</p>
                    <p className="text-blue-800">Action: {f.recommendedAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Generated Report Preview */}
      {report && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
                <FileText className="w-4 h-4" />
                {report.businessName} · {report.businessCategory}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-1">{report.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Generated {new Date(report.generatedAt).toLocaleString()}
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4">
            {report.summaryExplanation}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Revenue</p>
              <p className="text-sm font-bold font-mono-tabular text-blue-700 mt-1">
                {formatCurrency(report.overview.totalRevenue, report.currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Expenses</p>
              <p className="text-sm font-bold font-mono-tabular text-slate-900 mt-1">
                {formatCurrency(report.overview.totalExpenses, report.currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Net Profit/Loss</p>
              <p
                className={`text-sm font-bold font-mono-tabular mt-1 ${
                  report.overview.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(report.overview.netProfit, report.currency)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Profit Margin</p>
              <p className="text-sm font-bold font-mono-tabular mt-1">
                {formatPercent(report.overview.profitMargin)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Expense Ratio</p>
              <p className="text-sm font-bold font-mono-tabular mt-1">
                {formatPercent(report.overview.expenseRatio)}
              </p>
            </div>
            <div className="p-3 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Inventory Value</p>
              <p className="text-sm font-bold font-mono-tabular mt-1">
                {formatCurrency(report.overview.unsoldInventoryValue, report.currency)}
              </p>
            </div>
          </div>

          {report.findings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-900">Loss Detection Findings</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-4">
                {report.findings.map((f, idx) => (
                  <div key={idx} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{f.problemName}</span>
                      <span className="font-semibold text-rose-700">{f.severity}</span>
                    </div>
                    <p className="text-slate-600">{f.explanation}</p>
                    <p className="text-blue-800">Action: {f.recommendedAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Saved & Uploaded Reports History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Saved &amp; Uploaded Reports History
            </h3>
            <p className="text-xs text-slate-500">
              Private to your authenticated business account in MongoDB.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'uploaded', 'generated'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setHistoryFilter(tab)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border capitalize cursor-pointer ${
                  historyFilter === tab
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={historyLoading}
              className="p-1.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              aria-label="Refresh reports history"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {historyLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            Loading saved reports...
          </div>
        ) : history.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-5 text-center">
            No saved reports found yet. Generate a report or upload a CSV/PDF file above to build
            your persistent history.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Report</th>
                  <th className="py-2 px-3 font-semibold">Source</th>
                  <th className="py-2 px-3 font-semibold text-right">Revenue</th>
                  <th className="py-2 px-3 font-semibold text-right">Net Profit/Loss</th>
                  <th className="py-2 px-3 font-semibold">Issues</th>
                  <th className="py-2 px-3 font-semibold">Saved</th>
                  <th className="py-2 pl-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => {
                  const net = item.summary?.netProfit ?? 0;
                  const busy = busyReportId === item._id;
                  return (
                    <tr key={item._id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        {item.fileName && (
                          <p className="text-[11px] text-slate-500">
                            {item.fileName}
                            {item.fileSizeBytes
                              ? ` · ${(item.fileSizeBytes / 1024).toFixed(1)} KB`
                              : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-md ${
                            item.source === 'uploaded'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.source === 'uploaded'
                            ? `Uploaded ${(item.fileType || '').toUpperCase()}`
                            : 'Generated'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-800">
                        {formatCurrency(item.summary?.totalRevenue ?? 0, currency)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                          net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(net, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {item.summary?.findingsCount ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleViewSavedReport(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteSavedReport(item._id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                            aria-label="Delete report"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
