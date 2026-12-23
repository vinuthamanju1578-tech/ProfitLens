import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { GeneratedReportData } from '../types';
import { formatCurrency, formatPercent } from './format';

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadReportCsv(report: GeneratedReportData): void {
  const lines: string[] = [];
  lines.push(`Report Title,${escapeCsvCell(report.title)}`);
  lines.push(`Business,${escapeCsvCell(report.businessName)} (${escapeCsvCell(report.businessCategory)})`);
  lines.push(`Period,${escapeCsvCell(report.periodLabel)}`);
  lines.push(`Generated At,${escapeCsvCell(report.generatedAt)}`);
  lines.push('');

  lines.push('Financial Summary');
  lines.push('Metric,Value');
  lines.push(`Total Revenue,${report.overview.totalRevenue.toFixed(2)}`);
  lines.push(`Total Expenses,${report.overview.totalExpenses.toFixed(2)}`);
  lines.push(`Net Profit/Loss,${report.overview.netProfit.toFixed(2)}`);
  lines.push(`Profit Margin,${formatPercent(report.overview.profitMargin)}`);
  lines.push(`Expense Ratio,${formatPercent(report.overview.expenseRatio)}`);
  lines.push(`Unsold Inventory Value,${report.overview.unsoldInventoryValue.toFixed(2)}`);
  lines.push('');

  if (report.findings.length > 0) {
    lines.push('Detected Loss Drivers');
    lines.push('Problem,Severity,Area,Financial Impact,Recommended Action');
    for (const f of report.findings) {
      lines.push(
        [
          escapeCsvCell(f.problemName),
          escapeCsvCell(f.severity),
          escapeCsvCell(f.area),
          escapeCsvCell(f.financialImpact !== null ? f.financialImpact.toFixed(2) : 'N/A'),
          escapeCsvCell(f.recommendedAction),
        ].join(',')
      );
    }
    lines.push('');
  }

  if (report.sales.length > 0) {
    lines.push('Sales Records');
    lines.push('Date,Item,Quantity,Unit Price,Discount,Total Amount,Payment Method');
    for (const s of report.sales) {
      lines.push(
        [
          escapeCsvCell(s.date),
          escapeCsvCell(s.itemName),
          s.quantity,
          s.unitPrice.toFixed(2),
          s.discount.toFixed(2),
          s.totalAmount.toFixed(2),
          escapeCsvCell(s.paymentMethod),
        ].join(',')
      );
    }
    lines.push('');
  }

  if (report.expenses.length > 0) {
    lines.push('Expense Records');
    lines.push('Date,Title,Category,Amount,Recurring');
    for (const e of report.expenses) {
      lines.push(
        [
          escapeCsvCell(e.date),
          escapeCsvCell(e.title),
          escapeCsvCell(e.category),
          e.amount.toFixed(2),
          e.isRecurring ? 'Yes' : 'No',
        ].join(',')
      );
    }
    lines.push('');
  }

  if (report.products.length > 0) {
    lines.push('Products & Inventory');
    lines.push('Product,Category,Purchase Price,Selling Price,Unit Profit,Stock,Units Sold,Status');
    for (const p of report.products) {
      lines.push(
        [
          escapeCsvCell(p.name),
          escapeCsvCell(p.category),
          p.purchasePrice.toFixed(2),
          p.sellingPrice.toFixed(2),
          p.unitProfit.toFixed(2),
          p.stockQuantity,
          p.unitsSold,
          escapeCsvCell(p.profitStatus),
        ].join(',')
      );
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.reportType}_report_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadReportPdf(report: GeneratedReportData): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const cur = report.currency || 'USD';

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(report.title, 40, 44);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`${report.businessName} · ${report.businessCategory} · Period: ${report.periodLabel}`, 40, 62);
  doc.text(`Generated: ${new Date(report.generatedAt).toLocaleString()}`, 40, 76);

  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  const splitSummary = doc.splitTextToSize(report.summaryExplanation, 515);
  doc.text(splitSummary, 40, 98);

  let nextY = 98 + splitSummary.length * 14 + 10;

  autoTable(doc, {
    startY: nextY,
    head: [['Metric', 'Calculated Value']],
    body: [
      ['Total Revenue', formatCurrency(report.overview.totalRevenue, cur)],
      ['Total Expenses', formatCurrency(report.overview.totalExpenses, cur)],
      ['Net Profit / Loss', formatCurrency(report.overview.netProfit, cur)],
      ['Profit Margin', formatPercent(report.overview.profitMargin)],
      ['Expense Ratio', formatPercent(report.overview.expenseRatio)],
      ['Unsold Inventory Value', formatCurrency(report.overview.unsoldInventoryValue, cur)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216] },
    styles: { fontSize: 9 },
  });

  nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY) + 18;

  if (report.findings.length > 0) {
    autoTable(doc, {
      startY: nextY,
      head: [['Detected Issue', 'Severity', 'Explanation', 'Recommended Action']],
      body: report.findings.map((f) => [
        f.problemName,
        f.severity,
        f.explanation,
        f.recommendedAction,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [185, 28, 28] },
      styles: { fontSize: 8.5, cellPadding: 4 },
    });
    nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY) + 18;
  }

  if (report.sales.length > 0 && (report.reportType === 'sales' || report.reportType === 'daily' || report.reportType === 'monthly' || report.reportType === 'yearly')) {
    autoTable(doc, {
      startY: nextY,
      head: [['Date', 'Item', 'Qty', 'Unit Price', 'Discount', 'Total']],
      body: report.sales.slice(0, 40).map((s) => [
        s.date,
        s.itemName,
        String(s.quantity),
        formatCurrency(s.unitPrice, cur),
        formatCurrency(s.discount, cur),
        formatCurrency(s.totalAmount, cur),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 8.5 },
    });
    nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY) + 18;
  }

  if (report.expenses.length > 0 && (report.reportType === 'expense' || report.reportType === 'profit_loss' || report.reportType === 'monthly')) {
    autoTable(doc, {
      startY: nextY,
      head: [['Date', 'Title', 'Category', 'Amount']],
      body: report.expenses.slice(0, 40).map((e) => [
        e.date,
        e.title,
        e.category,
        formatCurrency(e.amount, cur),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85] },
      styles: { fontSize: 8.5 },
    });
  }

  if (report.products.length > 0 && report.reportType === 'inventory') {
    autoTable(doc, {
      startY: nextY,
      head: [['Product', 'Purchase', 'Selling', 'Unit Profit', 'Stock', 'Status']],
      body: report.products.map((p) => [
        p.name,
        formatCurrency(p.purchasePrice, cur),
        formatCurrency(p.sellingPrice, cur),
        formatCurrency(p.unitProfit, cur),
        String(p.stockQuantity),
        p.profitStatus.toUpperCase(),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 8.5 },
    });
  }

  doc.save(`${report.reportType}_report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
