import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FounderNote } from '@erp/shared-types';
import { briefing, cosine, PICK, rankNotes, searchTextOf } from '../src/modules/ai/knowledge/founder-notes.calculations';

const note = (id: string, kind: FounderNote['kind'], title: string, extra: Partial<FounderNote> = {}): FounderNote => ({
  id,
  kind,
  title,
  text: `${title} text`,
  createdAt: '2026-12-08T09:00:00.000Z',
  updatedAt: '2026-12-08T09:00:00.000Z',
  ...extra,
});

describe("founder's notes: picking by meaning", () => {
  it('cosine: same direction 1, opposite -1, unrelated 0, empty 0', () => {
    assert.equal(cosine([1, 2], [2, 4]), 1);
    assert.equal(cosine([1, 0], [-1, 0]), -1);
    assert.equal(cosine([1, 0], [0, 1]), 0);
    assert.equal(cosine([0, 0], [1, 1]), 0);
  });

  it('ranks the best match first, leaves out core notes, picks only good matches and at most a few', () => {
    const notes = [note('FN-0001', 'core', 'Voice'), ...Array.from({ length: 8 }, (_, i) => note(`FN-01${i}`, 'advice', `Advice ${i}`))];
    const vectors = new Map(notes.map((n, i) => [n.id, [1, i / 10]]));
    vectors.set('FN-017', [0, 1]); // unrelated to the question
    const ranked = rankNotes(notes, vectors, [1, 0]);
    assert.equal(ranked.length, 8);
    assert.ok(!ranked.some((r) => r.note.kind === 'core'));
    assert.equal(ranked[0].note.id, 'FN-010');
    assert.equal(ranked.filter((r) => r.picked).length, PICK.most);
    const unrelated = ranked.find((r) => r.note.id === 'FN-017')!;
    assert.ok(unrelated.score < PICK.minScore && !unrelated.picked);
  });

  it('a note without a vector scores 0', () => {
    const [r] = rankNotes([note('FN-0002', 'advice', 'New')], new Map(), [1, 0]);
    assert.equal(r.score, 0);
    assert.equal(r.picked, false);
  });

  it('search text includes the title, the customer question and the note', () => {
    assert.equal(searchTextOf({ title: 'Cheapest', question: 'what is cheapest', text: 'Ask how they drive' }), 'Cheapest\nwhat is cheapest\nAsk how they drive');
  });

  it('the briefing has core notes, advice and examples, and says to use its own words', () => {
    const text = briefing([note('FN-0001', 'core', 'Voice')], [note('FN-0002', 'advice', 'Highway'), note('FN-0003', 'example', 'Cheap', { question: 'cheapest car?' })])!;
    assert.match(text, /own words/);
    assert.match(text, /How the founder works \(Voice\)/);
    assert.match(text, /Founder's advice: Highway/);
    assert.match(text, /customer who said "cheapest car\?"/);
    assert.equal(briefing([], []), undefined);
  });
});
