/** A report as tables, written out as an Excel workbook (xlsx.ts) or a printable page (printReport.ts). */

export type ReportColumnType = 'text' | 'money' | 'date' | 'number' | 'rate';

export interface ReportColumn {
  header: string;
  type?: ReportColumnType;
  /** Excel column width in characters. */
  width?: number;
  /** Keep on one line in the printable page, e.g. invoice numbers. */
  nowrap?: boolean;
}

/** Text, whole rupees or a count; dates as YYYY-MM-DD; null for an empty cell. */
export type ReportValue = string | number | null;

export interface ReportTable {
  /** Excel sheet name (31 characters at most). */
  name: string;
  title: string;
  /** e.g. "Demo Motors · 1 Nov 2026 to 30 Nov 2026". */
  subtitle: string;
  columns: ReportColumn[];
  rows: ReportValue[][];
  /** A bold last row. */
  totals?: ReportValue[];
  /** Shown when there are no rows. */
  empty?: string;
}

export interface Report {
  /** File name without extension. */
  fileName: string;
  title: string;
  subtitle: string;
  tables: ReportTable[];
}
