'use client';

import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { openReportWindow, printReport } from '@/lib/export/printReport';
import { downloadXlsx } from '@/lib/export/xlsx';
import { formatDateRange } from '@/lib/format';
import { usePhone } from '@/lib/hooks/usePhone';
import { REPORTS, TIMEFRAMES, buildReport, timeframeRange, type ReportKey, type Timeframe } from './reports';
import records from '@/components/ui/Records.module.css';
import styles from './Finance.module.css';

type Format = 'xlsx' | 'pdf';

interface Errors {
  reports?: string;
  from?: string;
  to?: string;
}

/**
 * "Download reports" box: pick reports, Excel or PDF, and a timeframe. Excel saves a workbook with a sheet per
 * report; PDF opens a print-ready page in a new tab (the print dialog's "Save as PDF"). Not on useForm, so the
 * PDF tab opens straight from the click, before the data loads.
 */
export function DownloadReports({ onClose }: { onClose: () => void }) {
  const { can } = useAuth();
  const phone = usePhone();
  const allowed = REPORTS.filter((r) => can(r.permission));
  const today = localToday();
  const [keys, setKeys] = useState<ReportKey[]>(() => allowed.slice(0, 1).map((r) => r.key));
  const [format, setFormat] = useState<Format>('xlsx');
  const [timeframe, setTimeframe] = useState<Timeframe>('this_month');
  const [custom, setCustom] = useState(() => timeframeRange('this_month'));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const range = timeframe === 'custom' ? custom : timeframeRange(timeframe);

  const validate = (): Errors => {
    const next: Errors = {};
    if (keys.length === 0) next.reports = 'Choose at least one report';
    if (timeframe === 'custom') {
      if (!custom.from) next.from = 'From is required';
      else if (custom.from > today) next.from = 'From cannot be in the future';
      if (!custom.to) next.to = 'To is required';
      else if (custom.from && custom.to < custom.from) next.to = 'To must be on or after From';
    }
    return next;
  };

  const toggle = (key: ReportKey, on: boolean) => {
    setKeys((current) => (on ? [...current, key] : current.filter((k) => k !== key)));
    setErrors((e) => ({ ...e, reports: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError(undefined);
    if (Object.values(found).some(Boolean)) return;
    // Opened now, while the click still counts, or the browser blocks the tab.
    const win = format === 'pdf' ? openReportWindow() : null;
    setBusy(true);
    try {
      const report = await buildReport(keys, range, can);
      if (format === 'xlsx') downloadXlsx(report);
      else printReport(report, today, win);
      onClose();
    } catch (error) {
      win?.close();
      setFormError(error instanceof Error ? error.message : 'The report could not be prepared. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Download reports" description={range.from && range.to ? formatDateRange(range.from, range.to) : undefined} sheet={phone} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void submit(event)} noValidate>
        {formError && <Alert tone="error">{formError}</Alert>}

        <fieldset className={styles.choices} aria-describedby={errors.reports ? 'reports-error' : undefined}>
          <legend>Reports</legend>
          <div className={styles.reportGrid}>
          {allowed.map((r) => (
            <label key={r.key} className={styles.choice}>
              <input type="checkbox" checked={keys.includes(r.key)} onChange={(e) => toggle(r.key, e.target.checked)} />
              <span className={styles.choiceText}>
                {r.label}
                <span className={styles.choiceHint}>{r.hint}</span>
              </span>
            </label>
          ))}
          </div>
          {errors.reports && (
            <span id="reports-error" className={styles.error} role="alert">
              {errors.reports}
            </span>
          )}
        </fieldset>

        <fieldset className={styles.choices}>
          <legend>Format</legend>
          <div className={styles.formats}>
            {(
              [
                { value: 'xlsx', label: 'Excel', hint: 'A sheet per report' },
                { value: 'pdf', label: 'PDF', hint: 'Print or save' },
              ] as const
            ).map((f) => (
              <label key={f.value} className={styles.choice}>
                <input type="radio" name="format" value={f.value} checked={format === f.value} onChange={() => setFormat(f.value)} />
                <span className={styles.choiceText}>
                  {f.label}
                  <span className={styles.choiceHint}>{f.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <SelectField
          label="Timeframe"
          options={TIMEFRAMES.map((t) => ({ value: t.value, label: t.label }))}
          value={timeframe}
          onChange={(e) => {
            setTimeframe(e.target.value as Timeframe);
            setErrors((x) => ({ ...x, from: undefined, to: undefined }));
          }}
        />
        {timeframe === 'custom' && (
          <div className={records.formGrid}>
            <TextField
              label="From"
              type="date"
              required
              max={today}
              value={custom.from}
              error={errors.from}
              onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
            />
            <TextField
              label="To"
              type="date"
              required
              min={custom.from || undefined}
              value={custom.to}
              error={errors.to}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
            />
          </div>
        )}

        <div className={records.formActions}>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {format === 'xlsx' ? 'Download Excel' : 'Open PDF'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
