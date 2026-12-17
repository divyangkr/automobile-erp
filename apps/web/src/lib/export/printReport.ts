import { formatDate } from '@/lib/format';
import type { Report, ReportColumn, ReportColumnType, ReportValue } from './report';

/*
 * PDF without a library: the report as a print-ready A4 page in its own tab, then the browser's print dialog,
 * where "Save as PDF" is the destination. The tab must be opened straight from the click (before any data is
 * fetched), or the browser blocks it; when it is blocked anyway, the page prints from a hidden frame instead.
 */

function escapeHtml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function show(value: ReportValue, type: ReportColumnType): string {
  if (value === null || value === '') return '';
  if (typeof value === 'number') {
    if (type === 'money') return `₹${value.toLocaleString('en-IN')}`;
    if (type === 'rate') return `${value}%`;
    return value.toLocaleString('en-IN');
  }
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  return value;
}

const CSS = `
@page { size: A4 __ORIENT__; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 11px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #101828; }
.page { max-width: 1000px; margin: 0 auto; padding: 24px; }
.bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px; padding: 10px 14px; border: 1px solid #d0d5dd; border-radius: 10px; background: #f9fafb; font-size: 13px; }
.bar button { padding: 8px 16px; border: 0; border-radius: 8px; background: #1f4fd1; color: #fff; font: 600 13px system-ui, sans-serif; cursor: pointer; }
header { margin-bottom: 18px; padding-bottom: 10px; border-bottom: 2px solid #101828; }
h1 { margin: 0; font-size: 18px; }
.sub { margin: 2px 0 0; color: #667085; }
section { margin-bottom: 22px; }
h2 { margin: 0 0 2px; font-size: 13px; }
table { width: 100%; border-collapse: collapse; margin-top: 6px; }
th, td { padding: 4px 6px; border-bottom: 1px solid #eaecf0; text-align: left; vertical-align: top; }
th { background: #eef3ff; font-weight: 600; }
td:first-child { white-space: pre-wrap; }
td.nw, th.nw { white-space: nowrap; }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
tfoot td { border-top: 1.5px solid #101828; border-bottom: 0; font-weight: 650; }
tr { break-inside: avoid; }
thead { display: table-header-group; }
.empty { color: #667085; font-style: italic; }
footer { margin-top: 16px; color: #667085; font-size: 10px; }
@media print { .bar { display: none; } .page { padding: 0; max-width: none; } }
@media (max-width: 640px) { .page { padding: 12px; } .table-wrap { overflow-x: auto; } }
`;

export function reportHtml(report: Report, generatedOn: string): string {
  const sections = report.tables
    .map((t) => {
      const numeric = (type?: ReportColumnType) => type === 'money' || type === 'number' || type === 'rate';
      const cls = (c: ReportColumn) => [numeric(c.type) && 'n', (c.nowrap || c.type === 'date') && 'nw'].filter(Boolean).join(' ');
      const head = t.columns.map((c) => `<th class="${cls(c)}">${escapeHtml(c.header)}</th>`).join('');
      const row = (values: ReportValue[]) =>
        t.columns.map((c, i) => `<td class="${cls(c)}">${escapeHtml(show(values[i] ?? null, c.type ?? 'text'))}</td>`).join('');
      const body =
        t.rows.length === 0
          ? `<tr><td class="empty" colspan="${t.columns.length}">${escapeHtml(t.empty ?? 'Nothing in this period')}</td></tr>`
          : t.rows.map((r) => `<tr>${row(r)}</tr>`).join('');
      const foot = t.totals && t.rows.length > 0 ? `<tfoot><tr>${row(t.totals)}</tr></tfoot>` : '';
      return `<section><h2>${escapeHtml(t.title)}</h2><div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div></section>`;
    })
    .join('');
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(report.fileName)}</title><style>${CSS.replace('__ORIENT__', report.tables.some((t) => t.columns.length > 9) ? 'landscape' : 'portrait')}</style></head><body><div class="page">
<div class="bar"><span>Choose <strong>Save as PDF</strong> as the printer.</span><button type="button" id="print">Save as PDF</button></div>
<header><h1>${escapeHtml(report.title)}</h1><p class="sub">${escapeHtml(report.subtitle)}</p></header>
${sections}
<footer>Generated on ${escapeHtml(formatDate(generatedOn))}. Amounts in whole rupees.</footer>
</div></body></html>`;
}

/** Open from the click handler, before awaiting anything. Null when the browser blocks the new tab. */
export function openReportWindow(): Window | null {
  const win = window.open('', '_blank');
  if (win) {
    win.document.write('<!DOCTYPE html><title>Preparing report…</title><p style="font:14px system-ui;padding:24px">Preparing report…</p>');
    win.document.close();
  }
  return win;
}

/** Writes the report into the tab from openReportWindow and opens the print dialog; prints from a hidden frame when there is no tab. */
export function printReport(report: Report, generatedOn: string, win: Window | null): void {
  const html = reportHtml(report, generatedOn);
  if (win && !win.closed) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.document.getElementById('print')?.addEventListener('click', () => win.print());
    win.focus();
    setTimeout(() => win.print(), 300);
    return;
  }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  if (!doc || !view) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  view.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500));
  setTimeout(() => view.print(), 300);
}
