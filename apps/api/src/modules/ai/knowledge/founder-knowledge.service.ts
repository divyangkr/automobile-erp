import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CreateFounderNoteRequest, FounderNote, FounderNoteMatch, NoteUsed, UpdateFounderNoteRequest } from '@erp/shared-types';
import { JsonFileStore } from '../../../common/data/json-file-store';
import { ValidationException } from '../../../common/validation/validation.exception';
import { AI_PROVIDER, type AiProvider } from '../providers/ai-provider';
import { briefing, FALLBACK_CHARACTERS, rankNotes, searchTextOf } from './founder-notes.calculations';
import { FounderNotesRepository } from './founder-notes.repository';

/** A note's embedding, kept apart from the notes (it is long) and remade when the note's text changes. */
interface NoteVector {
  /** The note's ID. */
  id: string;
  hash: string;
  vector: number[];
}

const VECTORS = 'founder-note-vectors';

/**
 * The founder's notes: kept and edited by the founder (FounderNotesController), and read by the agents on customer
 * channels. For each answer the core notes always go in; the rest are searched by meaning (embeddings) against what
 * the customer said, and the best few go in. Without embeddings (Claude, no key, a failure) notes are sent in order up
 * to a limit instead.
 */
@Injectable()
export class FounderKnowledge {
  private readonly logger = new Logger(FounderKnowledge.name);

  constructor(
    private readonly notes: FounderNotesRepository,
    private readonly store: JsonFileStore,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
  ) {}

  async list(): Promise<FounderNote[]> {
    const order = { core: 0, advice: 1, example: 2 };
    return (await this.notes.findAll()).sort((a, b) => order[a.kind] - order[b.kind] || a.id.localeCompare(b.id));
  }

  async create(request: CreateFounderNoteRequest): Promise<FounderNote> {
    if (request.kind === 'example' && !request.question?.trim()) throw ValidationException.forField('question', 'Write what the customer said');
    return this.notes.create({ ...request, title: request.title.trim(), text: request.text.trim(), question: request.question?.trim() || undefined });
  }

  async update(id: string, changes: UpdateFounderNoteRequest): Promise<FounderNote> {
    const note = await this.notes.findById(id);
    if (!note) throw new NotFoundException(`Note ${id} was not found`);
    if (note.kind === 'example' && 'question' in changes && !changes.question) throw ValidationException.forField('question', 'Write what the customer said');
    return (await this.notes.update(id, changes))!;
  }

  async remove(id: string): Promise<void> {
    if (!(await this.notes.delete(id))) throw new NotFoundException(`Note ${id} was not found`);
  }

  /** For "Try a question": how every note matches, and which would be picked. Empty scores when search is not available. */
  async search(text: string): Promise<{ searched: boolean; matches: FounderNoteMatch[]; core: NoteUsed[] }> {
    const all = await this.notes.findAll();
    const ranked = await this.rank(all, text);
    const core = all.filter((n) => n.kind === 'core').map(used);
    if (!ranked) return { searched: false, matches: [], core };
    return { searched: true, matches: ranked.map((r) => ({ note: used(r.note), kind: r.note.kind, score: Math.round(r.score * 100) / 100, picked: r.picked })), core };
  }

  /** What the agent reads before answering `said` (the customer's latest messages), and which notes those were. */
  async briefFor(said: string): Promise<{ instructions?: string; used: NoteUsed[] }> {
    const all = await this.notes.findAll();
    const core = all.filter((n) => n.kind === 'core');
    const ranked = await this.rank(all, said).catch((error: unknown) => {
      this.logger.warn(`Notes not searched: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    });
    const picked = ranked ? ranked.filter((r) => r.picked).map((r) => r.note) : this.inOrder(all.filter((n) => n.kind !== 'core'));
    return { instructions: briefing(core, picked), used: [...core, ...picked].map(used) };
  }

  /** Notes ranked against the text, or undefined when there is no search (the provider has no embeddings). */
  private async rank(all: FounderNote[], text: string) {
    const embed = this.provider.embed?.bind(this.provider);
    if (!embed || !this.provider.isConfigured() || !text.trim()) return undefined;
    const vectors = await this.vectors(all, embed);
    const [query] = await embed([text]);
    return rankNotes(all, vectors, query);
  }

  /** Each note's embedding, making the missing and outdated ones in one call. */
  private async vectors(all: FounderNote[], embed: NonNullable<AiProvider['embed']>): Promise<Map<string, number[]>> {
    const others = all.filter((n) => n.kind !== 'core');
    const saved = new Map((await this.store.read<NoteVector>(VECTORS)).map((v) => [v.id, v]));
    const stale = others.filter((n) => saved.get(n.id)?.hash !== hashOf(n));
    if (stale.length > 0) {
      const made = await embed(stale.map(searchTextOf));
      const fresh: NoteVector[] = stale.map((n, i) => ({ id: n.id, hash: hashOf(n), vector: made[i] }));
      const keep = new Set(others.map((n) => n.id));
      await this.store.mutate<NoteVector, void>(VECTORS, (records) => ({
        records: [...records.filter((r) => keep.has(r.id) && !fresh.some((f) => f.id === r.id)), ...fresh],
        result: undefined,
      }));
      for (const f of fresh) saved.set(f.id, f);
    }
    return new Map([...saved].map(([id, v]) => [id, v.vector]));
  }

  private inOrder(notes: FounderNote[]): FounderNote[] {
    const out: FounderNote[] = [];
    let size = 0;
    for (const note of notes) {
      size += searchTextOf(note).length;
      if (size > FALLBACK_CHARACTERS) break;
      out.push(note);
    }
    return out;
  }
}

const hashOf = (note: FounderNote) => createHash('sha1').update(searchTextOf(note)).digest('hex');
const used = (note: FounderNote): NoteUsed => ({ id: note.id, title: note.title });
