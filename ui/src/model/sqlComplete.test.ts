import { describe, expect, it } from 'vitest';
import { applySuggestion, MONGO_DIALECT, REDIS_DIALECT, suggest, wordAt, type CompletionContext } from './sqlComplete';

const ctx: CompletionContext = {
  tables: ['users', 'orders'],
  columns: [
    { name: 'id', table: 'users' },
    { name: 'id', table: 'orders' },
    { name: 'email', table: 'users' },
  ],
};
const at = (text: string) => suggest(text, text.length, ctx);
const labels = (text: string) => at(text).map((s) => s.label);

describe('wordAt', () => {
  it('finds the partial word before the cursor', () => {
    expect(wordAt('SELECT * FROM us', 16)).toEqual({ start: 14, prefix: 'us' });
  });
});

describe('suggest (SQL)', () => {
  it('suggests nothing for an empty word outside a table position', () => {
    expect(at('SELECT ')).toEqual([]);
  });

  it('lists tables right after FROM, even before typing', () => {
    expect(labels('SELECT * FROM ')).toEqual(['users', 'orders']);
    expect(labels('select * from o')).toEqual(['orders']);
  });

  it('offers snippets only at the start of a statement', () => {
    expect(at('SEL').some((s) => s.kind === 'snippet')).toBe(true);
    expect(at('SELECT 1; sel').some((s) => s.kind === 'snippet')).toBe(true);
    expect(at('SELECT id, sel').some((s) => s.kind === 'snippet')).toBe(false);
  });

  it('dedupes columns and labels their table', () => {
    const cols = at('SELECT i').filter((s) => s.kind === 'column');
    expect(cols).toEqual([{ kind: 'column', label: 'id', insert: 'id', detail: 'users' }]);
  });

  it('drops a suggestion that is already fully typed', () => {
    expect(at('SELECT email').some((s) => s.insert === 'email')).toBe(false);
  });

  it('caps the list at 8', () => {
    expect(at('S').length).toBeLessThanOrEqual(8);
  });
});

describe('suggest (Redis, Mongo)', () => {
  it('offers Redis commands only at the start of a line, then keys', () => {
    const redisCtx = { tables: ['user:1', 'session:abc'], columns: [] };
    expect(suggest('hg', 2, redisCtx, REDIS_DIALECT).map((s) => s.label)).toContain('HGETALL');
    expect(suggest('GET ', 4, redisCtx, REDIS_DIALECT).map((s) => s.label)).toEqual(['user:1', 'session:abc']);
    expect(suggest('GET user:1 hg', 13, redisCtx, REDIS_DIALECT)).toEqual([]);
  });

  it('offers Mongo collection methods after db.<collection>.', () => {
    const mongoCtx = { tables: ['db.users'], columns: [] };
    const text = 'db.users.fi';
    expect(suggest(text, text.length, mongoCtx, MONGO_DIALECT).map((s) => s.insert)).toEqual([
      'db.users.find({})',
      'db.users.findOne({})',
    ]);
  });
});

describe('applySuggestion', () => {
  it('replaces the partial word and moves the cursor after it', () => {
    const text = 'SELECT * FROM us WHERE 1';
    const result = applySuggestion(text, 16, { kind: 'table', label: 'users', insert: 'users' });
    expect(result).toEqual({ text: 'SELECT * FROM users WHERE 1', cursor: 19 });
  });
});
