import JSZip from 'jszip';
import {
  computeYearlyComparison,
  type YearlyComparisonPoint,
} from './lossDetectionService.ts';

export interface UploadValidationReport {
  totalRowsInspected: number;
  validRows: number;
  skippedRows: number;
  invalidNumericCells: number;
  invalidDates: number;
  detectedColumns: string[];
  warnings: string[];
}

export interface ParsedUploadedFinancialData {
  fileName: string;
  fileType: 'csv' | 'pdf' | 'zip';
  rowCount: number;
  pageCount?: number;
  extractedFiles?: string[];
  businessName?: string;
  periodLabel?: 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
  totalRevenue: number;
  purchasingCost: number;
  operatingExpenses: number;
  inventoryCost: number;
  discounts: number;
  otherExpenses: number;
  summaryNote: string;
  yearlyComparison: YearlyComparisonPoint[];
  validationReport: UploadValidationReport;
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ZIP_ENTRIES = 100;
export const MAX_ZIP_DATA_FILES = 25;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB total uncompressed cap

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectPeriodLabel(
  text: string
): ParsedUploadedFinancialData['periodLabel'] | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('week')) return 'Weekly';
  if (lower.includes('quarter')) return 'Quarterly';
  if (lower.includes('year') || lower.includes('annual')) return 'Yearly';
  if (lower.includes('month')) return 'Monthly';
  return undefined;
}

function extractYear(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/\b(19\d{2}|20\d{2}|2100)\b/);
  return match ? match[1] : null;
}

function parseAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('%')) return null;
  const normalized = trimmed.replace(/[(),$\s€£₹]/g, '');
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return Math.abs(num);
}

function parseSignedAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('%')) return null;
  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const normalized = trimmed.replace(/[(),$\s€£₹]/g, '');
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return isParenNeg ? -Math.abs(num) : num;
}

function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }

  return rows;
}

function addYearMetric(
  yearMap: Map<string, { year: string; revenue: number; expenses: number }>,
  year: string | null,
  revenueDelta: number,
  expenseDelta: number
): void {
  if (!year) return;
  const existing = yearMap.get(year) || { year, revenue: 0, expenses: 0 };
  existing.revenue = round2(existing.revenue + revenueDelta);
  existing.expenses = round2(existing.expenses + expenseDelta);
  yearMap.set(year, existing);
}

function parseProfitLensMultiSectionCsv(
  fileName: string,
  rows: string[][]
): ParsedUploadedFinancialData | null {
  const hasSummarySection = rows.some(
    (r) => (r[0] || '').trim().toLowerCase() === 'financial summary'
  );
  const hasSalesSection = rows.some(
    (r) => (r[0] || '').trim().toLowerCase() === 'sales records'
  );
  const hasExpenseSection = rows.some(
    (r) => (r[0] || '').trim().toLowerCase() === 'expense records'
  );

  if (!hasSummarySection && !hasSalesSection && !hasExpenseSection) {
    return null;
  }

  let businessName: string | undefined;
  let periodLabel: ParsedUploadedFinancialData['periodLabel'] | undefined;
  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let summaryRevenue = 0;
  let summaryExpenses = 0;
  let matchedRows = 0;

  const yearMap = new Map<string, { year: string; revenue: number; expenses: number }>();

  type Section = 'meta' | 'summary' | 'findings' | 'sales' | 'expenses' | 'products';
  let section: Section = 'meta';
  let expectSubHeader = false;
  let subHeaders: string[] = [];

  for (const r of rows) {
    const first = (r[0] || '').trim();
    const firstLower = first.toLowerCase();

    if (firstLower === 'financial summary') {
      section = 'summary';
      expectSubHeader = true;
      continue;
    }
    if (firstLower === 'detected loss drivers') {
      section = 'findings';
      expectSubHeader = true;
      continue;
    }
    if (firstLower === 'sales records') {
      section = 'sales';
      expectSubHeader = true;
      continue;
    }
    if (firstLower === 'expense records') {
      section = 'expenses';
      expectSubHeader = true;
      continue;
    }
    if (firstLower === 'products & inventory') {
      section = 'products';
      expectSubHeader = true;
      continue;
    }

    if (expectSubHeader) {
      subHeaders = r.map(normalizeHeader);
      expectSubHeader = false;
      continue;
    }

    if (section === 'meta') {
      if (firstLower === 'business' && r[1]) {
        businessName = r[1].replace(/\s*\([^)]*\)\s*$/, '').slice(0, 120);
      } else if (firstLower === 'period' && r[1]) {
        periodLabel = detectPeriodLabel(r[1]);
      }
      continue;
    }

    if (section === 'summary') {
      const val = parseAmount(r[1]);
      if (val !== null) {
        if (firstLower.includes('total revenue')) summaryRevenue = val;
        if (firstLower.includes('total expenses')) summaryExpenses = val;
      }
      continue;
    }

    if (section === 'sales') {
      const dateIdx = subHeaders.indexOf('date');
      const discIdx = subHeaders.indexOf('discount');
      const amtIdx = subHeaders.indexOf('totalamount');
      const amt = parseAmount(r[amtIdx !== -1 ? amtIdx : 5]);
      const disc = parseAmount(r[discIdx !== -1 ? discIdx : 4]) ?? 0;
      const yr = extractYear(r[dateIdx !== -1 ? dateIdx : 0]);
      if (amt !== null) {
        totalRevenue = round2(totalRevenue + amt);
        if (disc > 0) discounts = round2(discounts + disc);
        addYearMetric(yearMap, yr, amt, 0);
        matchedRows++;
      }
      continue;
    }

    if (section === 'expenses') {
      const dateIdx = subHeaders.indexOf('date');
      const catIdx = subHeaders.indexOf('category');
      const amtIdx = subHeaders.indexOf('amount');
      const cat = (r[catIdx !== -1 ? catIdx : 2] || '').toLowerCase();
      const amt = parseAmount(r[amtIdx !== -1 ? amtIdx : 3]);
      const yr = extractYear(r[dateIdx !== -1 ? dateIdx : 0]);
      if (amt !== null) {
        if (cat.includes('purchasing')) {
          purchasingCost = round2(purchasingCost + amt);
        } else if (cat.includes('wastage') || cat.includes('inventory')) {
          inventoryCost = round2(inventoryCost + amt);
        } else if (cat === 'other' || cat.includes('misc')) {
          otherExpenses = round2(otherExpenses + amt);
        } else {
          operatingExpenses = round2(operatingExpenses + amt);
        }
        addYearMetric(yearMap, yr, 0, amt);
        matchedRows++;
      }
    }
  }

  // Fallback to Financial Summary if Sales/Expense tables were empty
  if (matchedRows === 0 && (summaryRevenue > 0 || summaryExpenses > 0)) {
    totalRevenue = summaryRevenue;
    operatingExpenses = summaryExpenses;
    matchedRows = 1;
  }

  if (
    matchedRows === 0 ||
    (totalRevenue === 0 &&
      purchasingCost === 0 &&
      operatingExpenses === 0 &&
      inventoryCost === 0 &&
      otherExpenses === 0)
  ) {
    return null;
  }

  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));

  return {
    fileName,
    fileType: 'csv',
    rowCount: matchedRows,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? 'Yearly' : undefined),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted ${matchedRows} record(s) from ${fileName}${
      yearlyComparison.length >= 2
        ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}–${yearlyComparison[yearlyComparison.length - 1].year})`
        : ''
    }.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: rows.length,
      validRows: matchedRows,
      skippedRows: Math.max(0, rows.length - matchedRows),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: ['Multi-Section ProfitLens Export'],
      warnings: [],
    },
  };
}

export function parseCsvBufferForLossDetector(
  fileName: string,
  buffer: Buffer
): ParsedUploadedFinancialData {
  if (buffer.length === 0) {
    throw new Error('The uploaded CSV file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('CSV file is too large. Maximum allowed size is 5 MB.');
  }

  const text = buffer.toString('utf8');
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const multiSectionResult = parseProfitLensMultiSectionCsv(fileName, rows);
  if (multiSectionResult) {
    return multiSectionResult;
  }

  const headers = rows[0].map(normalizeHeader);
  const findCol = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const yearCol = findCol(['year', 'fiscalyear', 'fy']);
  const dateCol = findCol(['date', 'saledate', 'expensedate', 'transactiondate']);
  const revCol = findCol(['totalrevenue', 'revenue', 'salesrevenue', 'totalsales', 'sales']);
  const purCol = findCol(['purchasingcost', 'purchasing', 'cogs', 'costofgoods', 'suppliercost']);
  const opCol = findCol(['operatingexpenses', 'operatingcost', 'operating', 'overheads']);
  const invCol = findCol(['inventorycost', 'wastagecost', 'wastage', 'spoilage', 'unsoldinventory']);
  const discCol = findCol(['discounts', 'discountgiven', 'discount']);
  const otherCol = findCol(['otherexpenses', 'miscellaneous', 'misc']);
  const totalExpCol = findCol(['totalexpenses', 'totalexpense', 'expenses', 'totalcost', 'costs']);

  const yearMap = new Map<string, { year: string; revenue: number; expenses: number }>();

  // Case 1: Wide summary columns in CSV
  if (
    revCol !== -1 &&
    (purCol !== -1 || opCol !== -1 || invCol !== -1 || otherCol !== -1 || totalExpCol !== -1)
  ) {
    let totalRevenue = 0;
    let purchasingCost = 0;
    let operatingExpenses = 0;
    let inventoryCost = 0;
    let discounts = 0;
    let otherExpenses = 0;
    let validRows = 0;
    let skippedRows = 0;
    let invalidNumericCells = 0;
    let invalidDates = 0;
    const warnings: string[] = [];

    const bizCol = findCol(['businessname', 'business', 'store']);
    const periodCol = findCol(['periodlabel', 'period']);
    let businessName: string | undefined;
    let periodLabel: ParsedUploadedFinancialData['periodLabel'] | undefined;

    const hasDetailedExpenses =
      purCol !== -1 || opCol !== -1 || invCol !== -1 || otherCol !== -1;

    const readNumericCell = (raw: string | undefined, colLabel: string, rowNum: number): number => {
      if (!raw || !raw.trim()) return 0;
      const parsed = parseAmount(raw);
      if (parsed === null) {
        invalidNumericCells++;
        if (warnings.length < 10) {
          warnings.push(`Row ${rowNum}: invalid numeric value "${raw.trim()}" in column "${colLabel}".`);
        }
        return 0;
      }
      return parsed;
    };

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 1;
      const rev = readNumericCell(r[revCol], rows[0][revCol] || 'Revenue', rowNum);
      const pur = purCol !== -1 ? readNumericCell(r[purCol], rows[0][purCol] || 'Purchasing', rowNum) : 0;
      const op = opCol !== -1 ? readNumericCell(r[opCol], rows[0][opCol] || 'Operating', rowNum) : 0;
      const inv = invCol !== -1 ? readNumericCell(r[invCol], rows[0][invCol] || 'Inventory', rowNum) : 0;
      const disc = discCol !== -1 ? readNumericCell(r[discCol], rows[0][discCol] || 'Discounts', rowNum) : 0;
      const oth = otherCol !== -1 ? readNumericCell(r[otherCol], rows[0][otherCol] || 'Other', rowNum) : 0;
      const fallbackExp =
        !hasDetailedExpenses && totalExpCol !== -1
          ? readNumericCell(r[totalExpCol], rows[0][totalExpCol] || 'Expenses', rowNum)
          : 0;

      const rawYearOrDate =
        (yearCol !== -1 ? r[yearCol] : undefined) ||
        (dateCol !== -1 ? r[dateCol] : undefined);
      const rowYear =
        (yearCol !== -1 ? extractYear(r[yearCol]) : null) ||
        (dateCol !== -1 ? extractYear(r[dateCol]) : null) ||
        (periodCol !== -1 ? extractYear(r[periodCol]) : null);

      if (rawYearOrDate && rawYearOrDate.trim() && !rowYear) {
        invalidDates++;
        if (warnings.length < 10) {
          warnings.push(`Row ${rowNum}: unrecognized year/date value "${rawYearOrDate.trim()}".`);
        }
      }

      const rowExpenseSum = pur + op + inv + oth + fallbackExp;

      if (rev > 0 || rowExpenseSum > 0 || disc > 0) {
        totalRevenue = round2(totalRevenue + rev);
        purchasingCost = round2(purchasingCost + pur);
        operatingExpenses = round2(operatingExpenses + op + fallbackExp);
        inventoryCost = round2(inventoryCost + inv);
        discounts = round2(discounts + disc);
        otherExpenses = round2(otherExpenses + oth);
        validRows++;

        addYearMetric(yearMap, rowYear, rev, rowExpenseSum);
      } else {
        skippedRows++;
      }

      if (!businessName && bizCol !== -1 && r[bizCol]) {
        businessName = r[bizCol].slice(0, 120);
      }
      if (!periodLabel && periodCol !== -1 && r[periodCol]) {
        periodLabel = detectPeriodLabel(r[periodCol]);
      }
    }

    if (validRows === 0) {
      throw new Error('No valid numeric financial figures were found in the CSV rows.');
    }

    const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));

    return {
      fileName,
      fileType: 'csv',
      rowCount: validRows,
      businessName,
      periodLabel: periodLabel || (yearlyComparison.length >= 2 ? 'Yearly' : undefined),
      totalRevenue,
      purchasingCost,
      operatingExpenses,
      inventoryCost,
      discounts,
      otherExpenses,
      summaryNote: `Extracted financial totals from ${validRows} summary row(s) in ${fileName}${
        yearlyComparison.length >= 2
          ? ` covering ${yearlyComparison.length} years (${yearlyComparison[0].year}–${yearlyComparison[yearlyComparison.length - 1].year})`
          : ''
      }.`,
      yearlyComparison,
      validationReport: {
        totalRowsInspected: rows.length - 1,
        validRows,
        skippedRows,
        invalidNumericCells,
        invalidDates,
        detectedColumns: rows[0].filter(Boolean),
        warnings,
      },
    };
  }

  // Case 2: Transaction rows or key-value metric CSV
  const typeCol = findCol(['type', 'recordtype', 'entrytype', 'kind']);
  const catCol = findCol(['category', 'metric', 'account', 'item', 'title', 'label', 'description']);
  const amountCol = findCol(['totalamount', 'amount', 'value', 'total', 'price', 'cost']);
  const qtyCol = findCol(['quantity', 'qty']);
  const unitPriceCol = findCol(['unitprice']);

  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let matchedRows = 0;
  let businessName: string | undefined;
  let periodLabel: ParsedUploadedFinancialData['periodLabel'] | undefined;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i === 0 && (amountCol !== -1 || typeCol !== -1 || catCol !== -1)) continue;

    const firstCell = (r[0] || '').toLowerCase();
    if (firstCell === 'business' && r[1]) {
      businessName = r[1].replace(/\s*\([^)]*\)\s*$/, '').slice(0, 120);
      continue;
    }
    if (firstCell === 'period' && r[1]) {
      periodLabel = detectPeriodLabel(r[1]);
      continue;
    }

    const rowType = typeCol !== -1 ? (r[typeCol] || '').toLowerCase() : '';
    const rowCat = catCol !== -1 ? (r[catCol] || '').toLowerCase() : firstCell;
    const combinedLabel = `${rowType} ${rowCat} ${r.join(' ')}`.toLowerCase();

    let amt = amountCol !== -1 ? parseAmount(r[amountCol]) : null;
    if (amt === null && unitPriceCol !== -1) {
      const unitP = parseAmount(r[unitPriceCol]);
      const qty = qtyCol !== -1 ? (parseAmount(r[qtyCol]) ?? 1) : 1;
      if (unitP !== null) amt = round2(unitP * qty);
    }
    if (amt === null && r.length >= 2) {
      amt = parseAmount(r[1]);
    }

    if (amt === null) continue;

    if (
      firstCell.includes('net profit') ||
      firstCell.includes('profit margin') ||
      firstCell.includes('total expenses') ||
      firstCell.includes('expense ratio')
    ) {
      continue;
    }

    const rowDisc = discCol !== -1 ? (parseAmount(r[discCol]) ?? 0) : 0;
    const rowYear =
      (yearCol !== -1 ? extractYear(r[yearCol]) : null) ||
      (dateCol !== -1 ? extractYear(r[dateCol]) : null) ||
      extractYear(r[0]);

    if (
      rowType.includes('sale') ||
      rowType.includes('revenue') ||
      rowType.includes('income') ||
      (typeCol === -1 && (rowCat.includes('revenue') || rowCat.includes('sales')))
    ) {
      totalRevenue = round2(totalRevenue + amt);
      if (rowDisc > 0) discounts = round2(discounts + rowDisc);
      addYearMetric(yearMap, rowYear, amt, 0);
      matchedRows++;
    } else if (
      rowCat.includes('purchasing') ||
      rowCat.includes('cogs') ||
      rowCat.includes('supplier') ||
      rowCat.includes('wholesale') ||
      combinedLabel.includes('purchasing')
    ) {
      purchasingCost = round2(purchasingCost + amt);
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (
      rowCat.includes('wastage') ||
      rowCat.includes('inventory') ||
      rowCat.includes('spoilage') ||
      rowCat.includes('damaged') ||
      rowCat.includes('expired')
    ) {
      inventoryCost = round2(inventoryCost + amt);
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (rowCat.includes('discount') || rowCat.includes('promo')) {
      discounts = round2(discounts + amt);
      matchedRows++;
    } else if (
      rowType.includes('expense') ||
      rowType.includes('cost') ||
      rowCat.includes('rent') ||
      rowCat.includes('electric') ||
      rowCat.includes('utilit') ||
      rowCat.includes('salar') ||
      rowCat.includes('wage') ||
      rowCat.includes('transport') ||
      rowCat.includes('marketing') ||
      rowCat.includes('mainten') ||
      rowCat.includes('operating') ||
      rowCat.includes('overhead')
    ) {
      if (rowCat === 'other' || rowCat.includes('misc') || rowCat.includes('other expense')) {
        otherExpenses = round2(otherExpenses + amt);
      } else {
        operatingExpenses = round2(operatingExpenses + amt);
      }
      addYearMetric(yearMap, rowYear, 0, amt);
      matchedRows++;
    } else if (typeCol === -1 && unitPriceCol !== -1) {
      totalRevenue = round2(totalRevenue + amt);
      if (rowDisc > 0) discounts = round2(discounts + rowDisc);
      addYearMetric(yearMap, rowYear, amt, 0);
      matchedRows++;
    } else if (typeCol === -1 && amountCol !== -1 && (dateCol !== -1 || catCol !== -1)) {
      const lowerFileName = fileName.toLowerCase();
      const hasExpenseHint =
        headers.some((h) => h.includes('expense') || h === 'cost') ||
        /\bexpenses?\b|\bcosts?\b/i.test(lowerFileName);
      const hasSalesHint =
        headers.some((h) => h.includes('sale') || h.includes('revenue')) ||
        /\bsales?\b|\brevenue\b/i.test(lowerFileName);

      if (hasExpenseHint && !hasSalesHint) {
        if (rowCat === 'other' || rowCat.includes('misc')) {
          otherExpenses = round2(otherExpenses + amt);
        } else {
          operatingExpenses = round2(operatingExpenses + amt);
        }
        addYearMetric(yearMap, rowYear, 0, amt);
        matchedRows++;
      } else if (hasSalesHint && !hasExpenseHint) {
        totalRevenue = round2(totalRevenue + amt);
        if (rowDisc > 0) discounts = round2(discounts + rowDisc);
        addYearMetric(yearMap, rowYear, amt, 0);
        matchedRows++;
      }
    }
  }

  if (
    matchedRows === 0 ||
    (totalRevenue === 0 &&
      purchasingCost === 0 &&
      operatingExpenses === 0 &&
      inventoryCost === 0 &&
      discounts === 0 &&
      otherExpenses === 0)
  ) {
    throw new Error(
      'Could not find recognizable financial columns in this CSV. Include columns like Revenue/Sales, Purchasing, Operating, Inventory, Discounts, or transaction rows with Date, Type, Category, and Amount.'
    );
  }

  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));

  const totalInspected = amountCol !== -1 || typeCol !== -1 || catCol !== -1 ? rows.length - 1 : rows.length;

  return {
    fileName,
    fileType: 'csv',
    rowCount: matchedRows,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? 'Yearly' : undefined),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted figures from ${matchedRows} record(s) in ${fileName}${
      yearlyComparison.length >= 2
        ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}–${yearlyComparison[yearlyComparison.length - 1].year})`
        : ''
    }.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: Math.max(0, totalInspected),
      validRows: matchedRows,
      skippedRows: Math.max(0, totalInspected - matchedRows),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: rows[0].filter(Boolean),
      warnings:
        totalInspected > matchedRows
          ? [`${totalInspected - matchedRows} non-financial or summary row(s) were skipped during extraction.`]
          : [],
    },
  };
}

export async function parsePdfBufferForLossDetector(
  fileName: string,
  buffer: Buffer
): Promise<ParsedUploadedFinancialData> {
  if (buffer.length === 0) {
    throw new Error('The uploaded PDF file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('PDF file is too large. Maximum allowed size is 5 MB.');
  }

  const headerSig = buffer.subarray(0, 16).toString('ascii');
  if (!headerSig.includes('%PDF-')) {
    throw new Error('The selected file does not have a valid PDF signature (%PDF-).');
  }

  const { extractText } = await import('unpdf');
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
  const rawText = typeof extracted.text === 'string' ? extracted.text : String(extracted.text || '');
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const alphaNumChars = rawText.replace(/[^a-zA-Z0-9]/g, '').length;
  if (lines.length === 0 || alphaNumChars < 12) {
    throw new Error(
      'No readable text was found inside this PDF. Scanned image-only or empty PDFs are not supported; please upload a text-based PDF report or a CSV file.'
    );
  }

  let businessName: string | undefined;
  let periodLabel: ParsedUploadedFinancialData['periodLabel'] | undefined;

  let kvRevenue = 0;
  let kvPurchasing = 0;
  let kvOperating = 0;
  let kvInventory = 0;
  let kvDiscounts = 0;
  let kvOther = 0;
  let kvFallbackTotalExpenses = 0;
  let kvMatches = 0;

  const yearMap = new Map<string, { year: string; revenue: number; expenses: number }>();
  let yearlyRowMatches = 0;

  let txRevenue = 0;
  let txPurchasing = 0;
  let txOperating = 0;
  let txInventory = 0;
  let txDiscounts = 0;
  let txOther = 0;
  let txMatches = 0;

  let pdfSection: 'unknown' | 'sales' | 'expenses' = 'unknown';

  const numberTokenRegex = /\(?[$€£₹]?\s*-?\d[\d,]*(?:\.\d{1,2})?\)?(?!%)/g;

  const extractLastNumberFromSegment = (segment: string): number | null => {
    const matches = segment.match(numberTokenRegex);
    if (!matches || matches.length === 0) return null;
    for (let i = matches.length - 1; i >= 0; i--) {
      const candidate = matches[i];
      // Avoid picking standalone 4-digit years like 2024 as currency amounts unless formatted or decimal
      if (/^(19\d{2}|20\d{2})$/.test(candidate.trim()) && matches.length > 1) continue;
      const val = parseAmount(candidate);
      if (val !== null) return val;
    }
    return null;
  };

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (!businessName) {
      const bizMatch = line.match(/^(?:business\s*name|business|store|company)\s*[:\-]\s*(.+)$/i);
      if (bizMatch?.[1]) {
        businessName = bizMatch[1].replace(/\s*[·|].*$/, '').trim().slice(0, 120);
      } else if (line.includes('· Period:')) {
        businessName = line.split('·')[0].trim().slice(0, 120);
        periodLabel = detectPeriodLabel(line);
      }
    }

    if (!periodLabel && lower.includes('period:')) {
      periodLabel = detectPeriodLabel(line);
    }

    // Track ProfitLens PDF table section headers
    if (/^date\s+item\s+qty/i.test(line)) {
      pdfSection = 'sales';
      continue;
    }
    if (/^date\s+title\s+category\s+amount/i.test(line)) {
      pdfSection = 'expenses';
      continue;
    }
    if (/^product\s+purchase\s+selling/i.test(line) || /^detected issue/i.test(line)) {
      pdfSection = 'unknown';
      continue;
    }

    // 1. Check dated transaction rows (e.g. "2024-05-12 Organic Milk 10 $3.10 $0.00 $31.00")
    const datedMatch = line.match(/^(\d{4}[-/]\d{2}[-/]\d{2})\s+(.+)$/);
    if (datedMatch) {
      const rowYear = extractYear(datedMatch[1]);
      const rest = datedMatch[2];
      const tokens = rest.match(numberTokenRegex) || [];
      const numericVals = tokens
        .map((t) => parseSignedAmount(t))
        .filter((v): v is number => v !== null);

      if (numericVals.length >= 1) {
        const lastAmt = Math.abs(numericVals[numericVals.length - 1]);
        const restLower = rest.toLowerCase();
        const looksExpense =
          pdfSection === 'expenses' ||
          /\b(purchasing|rent|electricity|utilities|salaries|wages|transportation|marketing|maintenance|wastage|spoilage)\b/i.test(
            restLower
          );
        const looksSale =
          pdfSection === 'sales' ||
          /\b(sale|revenue|cash|card|upi|transfer)\b/i.test(restLower) ||
          numericVals.length >= 3;

        if (looksExpense && pdfSection !== 'sales') {
          if (restLower.includes('purchasing') || restLower.includes('cogs')) {
            txPurchasing = round2(txPurchasing + lastAmt);
          } else if (restLower.includes('wastage') || restLower.includes('spoilage')) {
            txInventory = round2(txInventory + lastAmt);
          } else if (/\bother\b/i.test(restLower)) {
            txOther = round2(txOther + lastAmt);
          } else {
            txOperating = round2(txOperating + lastAmt);
          }
          addYearMetric(yearMap, rowYear, 0, lastAmt);
          txMatches++;
          continue;
        }

        if (looksSale) {
          txRevenue = round2(txRevenue + lastAmt);
          if (numericVals.length >= 2) {
            const possibleDisc = Math.abs(numericVals[numericVals.length - 2]);
            if (possibleDisc > 0 && possibleDisc < lastAmt) {
              txDiscounts = round2(txDiscounts + possibleDisc);
            }
          }
          addYearMetric(yearMap, rowYear, lastAmt, 0);
          txMatches++;
          continue;
        }
      }
    }

    // 2. Check Year-by-Year summary lines (e.g. "2023  $48,000.00  $39,500.00" or "2023 | Revenue: 48000 | Expenses: 39500")
    const yearLeadMatch = line.match(/^(?:fy\s*)?(20\d{2}|19\d{2})\b[\s:|,-]+(.+)$/i);
    if (yearLeadMatch && !/generated|report|date/i.test(lower)) {
      const yr = yearLeadMatch[1];
      const rest = yearLeadMatch[2];

      const revLabeled = rest.match(/(?:revenue|sales)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const purLabeled = rest.match(/(?:purchasing(?:\s*cost)?|cogs)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const opLabeled = rest.match(/(?:operating(?:\s*(?:expenses?|costs?))?|overheads?)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const invLabeled = rest.match(/(?:inventory(?:\s*cost)?|wastage)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
      const expLabeled = rest.match(/(?:total\s*)?(?:expenses?|costs?)\s*[:=]?\s*[$€£₹]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);

      if (revLabeled && (purLabeled || opLabeled || invLabeled || expLabeled)) {
        const revVal = parseAmount(revLabeled[1]) ?? 0;
        const purVal = purLabeled ? (parseAmount(purLabeled[1]) ?? 0) : 0;
        const opVal = opLabeled ? (parseAmount(opLabeled[1]) ?? 0) : 0;
        const invVal = invLabeled ? (parseAmount(invLabeled[1]) ?? 0) : 0;
        const hasGranular = purVal > 0 || opVal > 0 || invVal > 0;
        const expVal = hasGranular
          ? round2(purVal + opVal + invVal)
          : (expLabeled ? (parseAmount(expLabeled[1]) ?? 0) : 0);

        addYearMetric(yearMap, yr, revVal, expVal);
        if (hasGranular) {
          kvRevenue = round2(kvRevenue + revVal);
          kvPurchasing = round2(kvPurchasing + purVal);
          kvOperating = round2(kvOperating + opVal);
          kvInventory = round2(kvInventory + invVal);
          kvMatches++;
        }
        yearlyRowMatches++;
        continue;
      }

      // Columnar year line: "2023  48,000  39,500  8,500"
      const colNums = (rest.match(numberTokenRegex) || [])
        .map((t) => parseAmount(t))
        .filter((v): v is number => v !== null);
      if (colNums.length >= 2) {
        addYearMetric(yearMap, yr, colNums[0], colNums[1]);
        yearlyRowMatches++;
        continue;
      }
    }

    // 3. Key-value financial lines in PDF
    if (
      lower.includes('net profit') ||
      lower.includes('net loss') ||
      lower.includes('profit margin') ||
      lower.includes('expense ratio') ||
      lower.includes('unsold inventory value')
    ) {
      continue;
    }

    // Support multiple metrics on one line split by | or ;
    const segments = line.split(/[|;]/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const segLower = seg.toLowerCase();
      const val = extractLastNumberFromSegment(seg);
      if (val === null) continue;

      if (
        /\b(total revenue|sales revenue|total sales|gross sales|annual revenue|monthly revenue)\b/i.test(
          segLower
        ) ||
        /^revenue\b/i.test(segLower)
      ) {
        kvRevenue = round2(kvRevenue + val);
        kvMatches++;
      } else if (
        /\b(purchasing cost|total purchasing|cost of goods|cogs|supplier cost|wholesale cost|purchases)\b/i.test(
          segLower
        )
      ) {
        kvPurchasing = round2(kvPurchasing + val);
        kvMatches++;
      } else if (
        /\b(operating expenses|operating cost|operating overheads|overheads|rent|electricity|utilities|salaries|wages|transportation|marketing|maintenance)\b/i.test(
          segLower
        )
      ) {
        kvOperating = round2(kvOperating + val);
        kvMatches++;
      } else if (
        /\b(inventory cost|wastage cost|wastage|spoilage|damaged stock|inventory loss)\b/i.test(
          segLower
        )
      ) {
        kvInventory = round2(kvInventory + val);
        kvMatches++;
      } else if (/\b(discounts given|total discounts|discounts?)\b/i.test(segLower)) {
        kvDiscounts = round2(kvDiscounts + val);
        kvMatches++;
      } else if (/\b(other expenses|miscellaneous expenses|misc expenses)\b/i.test(segLower)) {
        kvOther = round2(kvOther + val);
        kvMatches++;
      } else if (/\b(total expenses|total costs?)\b/i.test(segLower)) {
        kvFallbackTotalExpenses = round2(kvFallbackTotalExpenses + val);
        kvMatches++;
      }
    }
  }

  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let rowCount = 0;

  const kvExpenseDetailedSum = kvPurchasing + kvOperating + kvInventory + kvOther;
  const kvHasSummary = kvRevenue > 0 || kvExpenseDetailedSum > 0 || kvFallbackTotalExpenses > 0;

  if (yearlyRowMatches >= 2 && !kvHasSummary) {
    // Pure multi-year summary PDF
    for (const yrEntry of yearMap.values()) {
      totalRevenue = round2(totalRevenue + yrEntry.revenue);
      operatingExpenses = round2(operatingExpenses + yrEntry.expenses);
    }
    rowCount = yearlyRowMatches;
  } else if (kvHasSummary) {
    totalRevenue = kvRevenue;
    purchasingCost = kvPurchasing;
    operatingExpenses =
      kvExpenseDetailedSum > 0 ? kvOperating : kvFallbackTotalExpenses;
    inventoryCost = kvInventory;
    discounts = kvDiscounts;
    otherExpenses = kvOther;
    rowCount = Math.max(kvMatches, txMatches, yearlyRowMatches);
  } else if (txMatches > 0) {
    totalRevenue = txRevenue;
    purchasingCost = txPurchasing;
    operatingExpenses = txOperating;
    inventoryCost = txInventory;
    discounts = txDiscounts;
    otherExpenses = txOther;
    rowCount = txMatches;
  }

  if (
    rowCount === 0 ||
    (totalRevenue === 0 &&
      purchasingCost === 0 &&
      operatingExpenses === 0 &&
      inventoryCost === 0 &&
      discounts === 0 &&
      otherExpenses === 0)
  ) {
    throw new Error(
      'Could not find recognizable financial figures in this PDF. Include labeled metrics (e.g., Total Revenue, Purchasing Cost, Operating Expenses, Inventory Cost, Discounts) or a multi-year Revenue/Expenses table.'
    );
  }

  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));

  return {
    fileName,
    fileType: 'pdf',
    rowCount,
    pageCount: extracted.totalPages || 1,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? 'Yearly' : undefined),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted financial figures from ${extracted.totalPages || 1} PDF page(s) in ${fileName}${
      yearlyComparison.length >= 2
        ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}–${yearlyComparison[yearlyComparison.length - 1].year})`
        : ''
    }.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected: lines.length,
      validRows: rowCount,
      skippedRows: Math.max(0, lines.length - rowCount),
      invalidNumericCells: 0,
      invalidDates: 0,
      detectedColumns: ['Text-Based PDF Extraction'],
      warnings: [],
    },
  };
}

function isSystemMetadataEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.startsWith('__MACOSX/') || normalized.includes('/__MACOSX/')) {
    return true;
  }
  const baseName = normalized.split('/').pop() || '';
  return (
    baseName === '.DS_Store' ||
    baseName === 'Thumbs.db' ||
    baseName === 'desktop.ini' ||
    baseName.startsWith('._')
  );
}

function isUnsafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes('\0')) return true;
  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return true;
  if (/^[a-zA-Z]:/.test(normalized)) return true;
  return normalized.split('/').some((seg) => seg === '..');
}

export async function parseZipBufferForLossDetector(
  fileName: string,
  buffer: Buffer
): Promise<ParsedUploadedFinancialData> {
  if (buffer.length === 0) {
    throw new Error('The uploaded ZIP file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('ZIP file is too large. Maximum allowed size is 5 MB.');
  }

  const hasZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);

  if (!hasZipMagic) {
    throw new Error('The selected file does not have a valid ZIP archive signature.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Unable to open this ZIP archive. Please ensure it is a valid, unencrypted .zip file.');
  }

  const allEntries = Object.values(zip.files);
  if (allEntries.length === 0) {
    throw new Error(`The uploaded ZIP archive "${fileName}" does not contain any files.`);
  }
  if (allEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error(
      `ZIP archive contains too many entries (${allEntries.length}). Maximum allowed is ${MAX_ZIP_ENTRIES} entries.`
    );
  }

  const warnings: string[] = [];
  const skippedUnsupported: string[] = [];
  const parseErrors: string[] = [];
  const extractedFiles: string[] = [];
  const detectedColumnsSet = new Set<string>(['ZIP Archive']);

  let totalRevenue = 0;
  let purchasingCost = 0;
  let operatingExpenses = 0;
  let inventoryCost = 0;
  let discounts = 0;
  let otherExpenses = 0;
  let totalRowCount = 0;
  let totalPageCount = 0;
  let totalRowsInspected = 0;
  let validRows = 0;
  let skippedRows = 0;
  let invalidNumericCells = 0;
  let invalidDates = 0;
  let totalUncompressedBytes = 0;
  let processedDataFiles = 0;

  let businessName: string | undefined;
  let periodLabel: ParsedUploadedFinancialData['periodLabel'] | undefined;
  const yearMap = new Map<string, { year: string; revenue: number; expenses: number }>();

  for (const entry of allEntries) {
    if (entry.dir) continue;
    const entryName = entry.name;

    if (isSystemMetadataEntry(entryName)) continue;

    if (isUnsafeZipEntryPath(entryName)) {
      if (warnings.length < 20) {
        warnings.push(`Skipped "${entryName}": unsafe archive path.`);
      }
      continue;
    }

    const baseName = entryName.replace(/\\/g, '/').split('/').pop() || entryName;
    const lowerBase = baseName.toLowerCase();

    if (lowerBase.endsWith('.zip')) {
      if (warnings.length < 20) {
        warnings.push(`Skipped nested archive "${baseName}".`);
      }
      skippedUnsupported.push(baseName);
      continue;
    }

    const isCsv = lowerBase.endsWith('.csv');
    const isPdf = lowerBase.endsWith('.pdf');
    if (!isCsv && !isPdf) {
      skippedUnsupported.push(baseName);
      if (warnings.length < 20) {
        warnings.push(`Skipped "${baseName}": only .csv and .pdf files inside ZIP archives are analyzed.`);
      }
      continue;
    }

    if (processedDataFiles >= MAX_ZIP_DATA_FILES) {
      if (warnings.length < 20) {
        warnings.push(
          `Stopped after ${MAX_ZIP_DATA_FILES} supported files inside the ZIP archive.`
        );
      }
      break;
    }

    const internalData = (entry as unknown as {
      _data?: { uncompressedSize?: number; encrypted?: boolean };
    })._data;

    if (internalData?.encrypted) {
      throw new Error(
        `Entry "${baseName}" is password-protected. Please upload an unencrypted ZIP archive.`
      );
    }

    if (
      typeof internalData?.uncompressedSize === 'number' &&
      internalData.uncompressedSize > MAX_UPLOAD_BYTES
    ) {
      const msg = `"${baseName}" exceeds the 5 MB per-file uncompressed limit.`;
      parseErrors.push(msg);
      if (warnings.length < 20) warnings.push(`Skipped ${msg}`);
      continue;
    }

    let entryBuffer: Buffer;
    try {
      entryBuffer = await entry.async('nodebuffer');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to decompress entry.';
      if (/encrypt|password/i.test(msg)) {
        throw new Error(
          `Entry "${baseName}" is password-protected. Please upload an unencrypted ZIP archive.`
        );
      }
      parseErrors.push(`"${baseName}": ${msg}`);
      if (warnings.length < 20) warnings.push(`Skipped "${baseName}": ${msg}`);
      continue;
    }

    if (entryBuffer.length > MAX_UPLOAD_BYTES) {
      const msg = `"${baseName}" exceeds the 5 MB per-file uncompressed limit.`;
      parseErrors.push(msg);
      if (warnings.length < 20) warnings.push(`Skipped ${msg}`);
      continue;
    }

    totalUncompressedBytes += entryBuffer.length;
    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error(
        'Uncompressed contents of the ZIP archive exceed the 20 MB safety limit.'
      );
    }

    processedDataFiles++;

    try {
      const parsed = isPdf
        ? await parsePdfBufferForLossDetector(baseName, entryBuffer)
        : parseCsvBufferForLossDetector(baseName, entryBuffer);

      extractedFiles.push(baseName);
      totalRevenue = round2(totalRevenue + parsed.totalRevenue);
      purchasingCost = round2(purchasingCost + parsed.purchasingCost);
      operatingExpenses = round2(operatingExpenses + parsed.operatingExpenses);
      inventoryCost = round2(inventoryCost + parsed.inventoryCost);
      discounts = round2(discounts + parsed.discounts);
      otherExpenses = round2(otherExpenses + parsed.otherExpenses);

      totalRowCount += parsed.rowCount;
      totalPageCount += parsed.pageCount || 0;
      totalRowsInspected += parsed.validationReport.totalRowsInspected;
      validRows += parsed.validationReport.validRows;
      skippedRows += parsed.validationReport.skippedRows;
      invalidNumericCells += parsed.validationReport.invalidNumericCells;
      invalidDates += parsed.validationReport.invalidDates;

      for (const col of parsed.validationReport.detectedColumns) {
        detectedColumnsSet.add(col);
      }
      for (const w of parsed.validationReport.warnings) {
        if (warnings.length < 20) {
          warnings.push(`[${baseName}] ${w}`);
        }
      }

      if (!businessName && parsed.businessName) {
        businessName = parsed.businessName;
      }
      if (!periodLabel && parsed.periodLabel) {
        periodLabel = parsed.periodLabel;
      }

      if (parsed.yearlyComparison.length > 0) {
        for (const yr of parsed.yearlyComparison) {
          addYearMetric(yearMap, yr.year, yr.revenue, yr.expenses);
        }
      } else {
        const fileYear = extractYear(entryName);
        if (fileYear) {
          const entryExpenses = round2(
            parsed.purchasingCost +
              parsed.operatingExpenses +
              parsed.inventoryCost +
              parsed.otherExpenses
          );
          addYearMetric(yearMap, fileYear, parsed.totalRevenue, entryExpenses);
        }
      }
    } catch (entryErr) {
      const reason =
        entryErr instanceof Error ? entryErr.message : 'Unable to extract financial figures.';
      parseErrors.push(`${baseName}: ${reason}`);
      if (warnings.length < 20) {
        warnings.push(`Skipped "${baseName}": ${reason}`);
      }
    }
  }

  if (extractedFiles.length === 0) {
    if (parseErrors.length > 0) {
      throw new Error(
        `Unable to analyze "${fileName}". Could not extract valid financial figures from any CSV/PDF inside the ZIP (${parseErrors[0]}).`
      );
    }
    if (skippedUnsupported.length > 0) {
      throw new Error(
        `No supported .csv or .pdf files were found in "${fileName}". Found unsupported file(s): ${skippedUnsupported
          .slice(0, 5)
          .join(', ')}.`
      );
    }
    throw new Error(`The uploaded ZIP archive "${fileName}" does not contain any readable files.`);
  }

  if (
    totalRevenue === 0 &&
    purchasingCost === 0 &&
    operatingExpenses === 0 &&
    inventoryCost === 0 &&
    discounts === 0 &&
    otherExpenses === 0
  ) {
    throw new Error(
      `No non-zero financial figures could be extracted from the files inside "${fileName}".`
    );
  }

  const yearlyComparison = computeYearlyComparison(Array.from(yearMap.values()));
  const previewNames = extractedFiles.slice(0, 3).join(', ');
  const extraCount = extractedFiles.length > 3 ? ` +${extractedFiles.length - 3} more` : '';

  return {
    fileName,
    fileType: 'zip',
    rowCount: totalRowCount,
    pageCount: totalPageCount > 0 ? totalPageCount : undefined,
    extractedFiles,
    businessName,
    periodLabel: periodLabel || (yearlyComparison.length >= 2 ? 'Yearly' : undefined),
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted financial figures from ${extractedFiles.length} file(s) (${previewNames}${extraCount}) in ${fileName}${
      yearlyComparison.length >= 2
        ? ` spanning ${yearlyComparison.length} years (${yearlyComparison[0].year}–${yearlyComparison[yearlyComparison.length - 1].year})`
        : ''
    }.`,
    yearlyComparison,
    validationReport: {
      totalRowsInspected,
      validRows,
      skippedRows,
      invalidNumericCells,
      invalidDates,
      detectedColumns: Array.from(detectedColumnsSet).slice(0, 20),
      warnings,
    },
  };
}
