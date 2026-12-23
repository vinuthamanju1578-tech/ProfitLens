export interface ParsedCsvFinancialData {
  fileName: string;
  rowCount: number;
  businessName?: string;
  periodLabel?: 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
  totalRevenue: number;
  purchasingCost: number;
  operatingExpenses: number;
  inventoryCost: number;
  discounts: number;
  otherExpenses: number;
  summaryNote: string;
}

const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

function parseAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const normalized = trimmed.replace(/[(),$\s€£₹]/g, '');
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return isParenNeg ? Math.abs(num) : Math.abs(num);
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectPeriodLabel(text: string): ParsedCsvFinancialData['periodLabel'] | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('week')) return 'Weekly';
  if (lower.includes('quarter')) return 'Quarterly';
  if (lower.includes('year') || lower.includes('annual')) return 'Yearly';
  if (lower.includes('month')) return 'Monthly';
  return undefined;
}

export async function parseCsvFileForLossDetector(
  file: File
): Promise<ParsedCsvFinancialData> {
  const nameLower = (file.name || '').toLowerCase();
  if (!nameLower.endsWith('.csv')) {
    throw new Error('Please choose a valid .csv file.');
  }
  if (file.size === 0) {
    throw new Error('The selected CSV file is empty.');
  }
  if (file.size > MAX_CSV_BYTES) {
    throw new Error('CSV file is too large. Maximum allowed size is 5 MB.');
  }

  const text = await file.text();
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const headers = rows[0].map(normalizeHeader);

  const findCol = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const revCol = findCol(['totalrevenue', 'revenue', 'salesrevenue', 'totalsales']);
  const purCol = findCol(['purchasingcost', 'purchasing', 'cogs', 'costofgoods', 'suppliercost']);
  const opCol = findCol(['operatingexpenses', 'operatingcost', 'operating', 'overheads']);
  const invCol = findCol(['inventorycost', 'wastagecost', 'wastage', 'spoilage', 'unsoldinventory']);
  const discCol = findCol(['discounts', 'discountgiven', 'discount']);
  const otherCol = findCol(['otherexpenses', 'miscellaneous', 'misc']);

  // Case 1: Wide summary columns in CSV (e.g. revenue,purchasingCost,operatingExpenses,...)
  if (revCol !== -1 && (purCol !== -1 || opCol !== -1 || invCol !== -1 || otherCol !== -1)) {
    let totalRevenue = 0;
    let purchasingCost = 0;
    let operatingExpenses = 0;
    let inventoryCost = 0;
    let discounts = 0;
    let otherExpenses = 0;
    let validRows = 0;

    const bizCol = findCol(['businessname', 'business', 'store']);
    const periodCol = findCol(['periodlabel', 'period']);
    let businessName: string | undefined;
    let periodLabel: ParsedCsvFinancialData['periodLabel'] | undefined;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const rev = parseAmount(r[revCol]) ?? 0;
      const pur = purCol !== -1 ? (parseAmount(r[purCol]) ?? 0) : 0;
      const op = opCol !== -1 ? (parseAmount(r[opCol]) ?? 0) : 0;
      const inv = invCol !== -1 ? (parseAmount(r[invCol]) ?? 0) : 0;
      const disc = discCol !== -1 ? (parseAmount(r[discCol]) ?? 0) : 0;
      const oth = otherCol !== -1 ? (parseAmount(r[otherCol]) ?? 0) : 0;

      if (rev > 0 || pur > 0 || op > 0 || inv > 0 || disc > 0 || oth > 0) {
        totalRevenue = round2(totalRevenue + rev);
        purchasingCost = round2(purchasingCost + pur);
        operatingExpenses = round2(operatingExpenses + op);
        inventoryCost = round2(inventoryCost + inv);
        discounts = round2(discounts + disc);
        otherExpenses = round2(otherExpenses + oth);
        validRows++;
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

    return {
      fileName: file.name,
      rowCount: validRows,
      businessName,
      periodLabel,
      totalRevenue,
      purchasingCost,
      operatingExpenses,
      inventoryCost,
      discounts,
      otherExpenses,
      summaryNote: `Extracted financial totals from ${validRows} summary row(s) in ${file.name}.`,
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
  let periodLabel: ParsedCsvFinancialData['periodLabel'] | undefined;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i === 0 && amountCol !== -1) continue; // skip header row when structured table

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
      // Fallback for 2-column metric,value rows
      amt = parseAmount(r[1]);
    }

    if (amt === null) continue;

    // Skip summary rows that would double-count if Net Profit or Total Expenses appears alongside revenue
    if (
      firstCell.includes('net profit') ||
      firstCell.includes('profit margin') ||
      firstCell.includes('total expenses') ||
      firstCell.includes('expense ratio')
    ) {
      continue;
    }

    const rowDisc = discCol !== -1 ? (parseAmount(r[discCol]) ?? 0) : 0;

    if (
      rowType.includes('sale') ||
      rowType.includes('revenue') ||
      rowType.includes('income') ||
      (typeCol === -1 && (rowCat.includes('revenue') || rowCat.includes('sales')))
    ) {
      totalRevenue = round2(totalRevenue + amt);
      if (rowDisc > 0) discounts = round2(discounts + rowDisc);
      matchedRows++;
    } else if (
      rowCat.includes('purchasing') ||
      rowCat.includes('cogs') ||
      rowCat.includes('supplier') ||
      rowCat.includes('wholesale') ||
      combinedLabel.includes('purchasing')
    ) {
      purchasingCost = round2(purchasingCost + amt);
      matchedRows++;
    } else if (
      rowCat.includes('wastage') ||
      rowCat.includes('inventory') ||
      rowCat.includes('spoilage') ||
      rowCat.includes('damaged') ||
      rowCat.includes('expired')
    ) {
      inventoryCost = round2(inventoryCost + amt);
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
      matchedRows++;
    } else if (typeCol === -1 && unitPriceCol !== -1) {
      // Sales export CSV where rows don't have a 'type' column (e.g. Date,Item,Quantity,Unit Price,Discount,Total Amount)
      totalRevenue = round2(totalRevenue + amt);
      if (rowDisc > 0) discounts = round2(discounts + rowDisc);
      matchedRows++;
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
      'Could not find recognizable financial columns in this CSV. Include columns like revenue/sales, purchasing, operating, inventory, discounts, or transaction rows with type, category, and amount.'
    );
  }

  return {
    fileName: file.name,
    rowCount: matchedRows,
    businessName,
    periodLabel,
    totalRevenue,
    purchasingCost,
    operatingExpenses,
    inventoryCost,
    discounts,
    otherExpenses,
    summaryNote: `Extracted figures from ${matchedRows} record(s) in ${file.name}.`,
  };
}
