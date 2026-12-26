'use client';

import { useState } from 'react';
import type { FounderNote, FounderNoteKind, FounderNoteSearchResult } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { DataTable, IdentityCell, type Column } from '@/components/ui/DataTable';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import type { PhoneRow } from '@/components/ui/PhoneList';
import records from '@/components/ui/Records.module.css';
import { RowMenu } from '@/components/ui/RowMenu';
import { TableCard } from '@/components/ui/TableCard';
import { RecordsTile } from '@/components/ui/TableIcons';
import { errorMessage } from '@/lib/api/client';
import { createFounderNote, deleteFounderNote, listFounderNotes, searchFounderNotes, updateFounderNote } from '@/lib/api/founder-notes';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from './FounderNotes.module.css';

export const NOTE_KINDS: Record<FounderNoteKind, { label: string; tone: BadgeTone; hint: string }> = {
  core: { label: 'Always read', tone: 'success', hint: 'Read before every reply' },
  advice: { label: 'Advice', tone: 'info', hint: 'Read when it fits the question' },
  example: { label: 'Example', tone: 'neutral', hint: 'How you answered a customer' },
};

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

/** The founder's notes: what the WhatsApp assistant knows of how the founder advises buyers. */
export function FounderNotesView() {
  const { can } = useAuth();
  if (!can('ai:write')) {
    return (
      <div className={records.stack}>
        <EmptyState art="people" title="Only administrators can see the founder's notes" />
      </div>
    );
  }
  return <Notes />;
}

function Notes() {
  const confirm = useConfirm();
  const { can } = useAuth();
  const canDelete = can('users:delete');
  const { state, reload } = useApiQuery(listFounderNotes, [], { keepData: true });
  const [editing, setEditing] = useState<FounderNote | 'new'>();
  const [notice, setNotice] = useState<Notice>();

  const saved = (text: string) => {
    setEditing(undefined);
    setNotice({ tone: 'success', text });
    reload();
  };

  const remove = async (note: FounderNote) => {
    if (!(await confirm({ title: `Delete "${note.title}"?`, message: 'The assistant stops using it.', confirmLabel: 'Delete note', tone: 'danger' }))) return;
    try {
      await deleteFounderNote(note.id);
      saved('Note deleted.');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    }
  };

  const rowActions = (note: FounderNote) => [
    { label: 'Edit', ariaLabel: `Edit ${note.title}`, onSelect: () => (setNotice(undefined), setEditing(note)) },
    canDelete && { label: 'Delete', ariaLabel: `Delete ${note.title}`, onSelect: () => void remove(note), danger: true },
  ];

  const phone: PhoneRow<FounderNote> = {
    icon: () => <RecordsTile />,
    title: (n) => n.title,
    detail: (n) => (n.kind === 'example' ? `"${n.question}"` : n.text),
    value: (n) => <Badge tone={NOTE_KINDS[n.kind].tone}>{NOTE_KINDS[n.kind].label}</Badge>,
    actions: rowActions,
  };

  const columns: Column<FounderNote>[] = [
    {
      key: 'note',
      header: 'Note',
      render: (n) => <IdentityCell primary={n.title} secondary={n.kind === 'example' ? `Customer: "${n.question}"` : n.id} />,
    },
    { key: 'text', header: 'What you said', render: (n) => <span className={styles.text}>{n.text}</span> },
    { key: 'kind', header: 'Type', render: (n) => <Badge tone={NOTE_KINDS[n.kind].tone}>{NOTE_KINDS[n.kind].label}</Badge> },
    { key: 'actions', header: 'Actions', align: 'right', render: (n) => <RowMenu label={`Actions for ${n.title}`} items={rowActions(n)} /> },
  ];

  return (
    <div className={records.stack}>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {editing && (
        <Modal onClose={() => setEditing(undefined)} title={editing === 'new' ? 'Add a note' : `Edit "${editing.title}"`}>
          <NoteForm key={editing === 'new' ? 'new' : editing.id} note={editing === 'new' ? undefined : editing} onCancel={() => setEditing(undefined)} onSaved={saved} />
        </Modal>
      )}
      <TryQuestion />
      <TableCard
        page
        title="Founder's notes"
        count={state.status === 'success' ? state.data.length : undefined}
        one="note"
        action={<Button variant="add" onClick={() => (setNotice(undefined), setEditing('new'))}>Add note</Button>}
      >
        <AsyncContent
          state={state}
          onRetry={reload}
          loadingLabel="Loading notes…"
          isEmpty={(rows) => rows.length === 0}
          empty={<EmptyState art="people" title="No notes yet" />}
        >
          {(rows) => <DataTable columns={columns} phone={phone} rows={rows} getRowKey={(n) => n.id} caption="Founder's notes" />}
        </AsyncContent>
      </TableCard>
    </div>
  );
}

/** Add or edit a note. A new note can be any type; an existing note keeps its type. */
export function NoteForm({ note, preset, onSaved, onCancel }: {
  note?: FounderNote;
  /** A new example from a WhatsApp chat. */
  preset?: { question: string; text: string; conversationId: string };
  onSaved: (text: string) => void;
  onCancel: () => void;
}) {
  const [initialValues] = useState({
    kind: note?.kind ?? (preset ? 'example' : 'advice'),
    title: note?.title ?? (preset ? preset.question.slice(0, 60) : ''),
    question: note?.question ?? preset?.question ?? '',
    text: note?.text ?? preset?.text ?? '',
  });
  const form = useForm({
    initialValues,
    rules: {
      title: [rules.required('Title'), rules.minLength('Title', 2)],
      text: [rules.required('Note'), rules.minLength('Note', 2)],
    },
    onSubmit: async (values) => {
      const example = values.kind === 'example';
      if (note) {
        await updateFounderNote(note.id, { title: values.title.trim(), text: values.text.trim(), ...(example ? { question: values.question.trim() } : {}) });
        onSaved('Note saved.');
      } else {
        await createFounderNote({
          kind: values.kind as FounderNoteKind,
          title: values.title.trim(),
          text: values.text.trim(),
          ...(example ? { question: values.question.trim() } : {}),
          ...(preset ? { conversationId: preset.conversationId } : {}),
        });
        onSaved(preset ? 'Saved. The assistant will answer like that next time.' : 'Note added.');
      }
    },
  });
  const example = form.values.kind === 'example';
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        {!note && !preset && (
          <SelectField
            label="Type"
            hint={NOTE_KINDS[form.values.kind as FounderNoteKind].hint}
            options={(Object.keys(NOTE_KINDS) as FounderNoteKind[]).map((k) => ({ value: k, label: NOTE_KINDS[k].label }))}
            {...form.field('kind')}
          />
        )}
        <TextField label="Title" required maxLength={100} {...form.field('title')} />
        {example && <div className={records.full}><TextAreaField label="What the customer said" required rows={2} maxLength={500} {...form.field('question')} /></div>}
        <div className={records.full}><TextAreaField label={example ? 'How you would answer' : 'Note'} hint="In your own words" required rows={6} maxLength={3000} {...form.field('text')} /></div>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {note ? 'Save note' : preset ? 'Save my version' : 'Add note'}
        </Button>
      </div>
    </form>
  );
}

/** "Try a question": which notes a customer's message would bring in. */
function TryQuestion() {
  const [result, setResult] = useState<FounderNoteSearchResult>();
  const form = useForm({
    initialValues: { text: '' },
    rules: { text: [rules.required('Question'), rules.minLength('Question', 2)] },
    onSubmit: async (values) => setResult(await searchFounderNotes(values.text.trim())),
  });
  const picked = result?.matches.filter((m) => m.picked) ?? [];
  return (
    <Card title="Try a question">
      <form className={styles.try} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={styles.tryRow}>
          <TextField label="A customer writes" placeholder="We are five, mostly city driving" maxLength={1000} {...form.field('text')} />
          <Button type="submit" variant="secondary" loading={form.submitting}>
            Check
          </Button>
        </div>
        {result && (
          <ul className={styles.matches} aria-label="Notes the assistant would read">
            {result.core.map((n) => (
              <li key={n.id} className={styles.match}>
                <span>{n.title}</span>
                <Badge tone="success">Always read</Badge>
              </li>
            ))}
            {!result.searched && <li className={styles.none}>Search by meaning needs OpenAI. Notes are read in order instead.</li>}
            {result.searched && picked.length === 0 && <li className={styles.none}>No other note fits this question.</li>}
            {result.matches.map((m) => (
              <li key={m.note.id} className={`${styles.match} ${m.picked ? '' : styles.skipped}`}>
                <span>{m.note.title}</span>
                <span className={styles.score}>
                  {Math.round(m.score * 100)}% match
                  {m.picked && <Badge tone="info">Read</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </form>
    </Card>
  );
}
