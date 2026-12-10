/** Basic query autocomplete: keywords, common query templates, table and column names. */

export type SuggestionKind = 'snippet' | 'keyword' | 'table' | 'column';

export interface Suggestion {
  kind: SuggestionKind;
  /** Shown in the list. */
  label: string;
  /** Replaces the word being typed. */
  insert: string;
  /** Extra text shown dimmed, e.g. the table a column belongs to. */
  detail?: string;
}

export interface CompletionContext {
  /** Table names (Redis keys, `db.<collection>`) as they should be inserted. */
  tables: string[];
  /** Column names, with the table they belong to. */
  columns: { name: string; table: string }[];
}

/** What to suggest for one query language. */
export interface Dialect {
  /** Templates, offered only at the start of a statement. */
  snippets: { label: string; insert: string }[];
  /** Keywords, inserted with a trailing space unless they end in `(` or `.`. */
  keywords: string[];
  /** Text before the cursor after which a table name comes next. */
  tableContext: RegExp;
  /** Text before the cursor that means a new statement starts here. */
  statementStart: RegExp;
  /** Characters that belong to the word being typed. */
  wordChar: RegExp;
  /** Keywords are only offered at the start of a statement (Redis commands). */
  keywordsAtStartOnly?: boolean;
  /** For each table, methods offered after `<table>.` (MongoDB). */
  tableMethods?: string[];
}

export const SQL_DIALECT: Dialect = {
  snippets: [
    { label: 'SELECT * FROM …', insert: 'SELECT * FROM ' },
    { label: 'SELECT COUNT(*) FROM …', insert: 'SELECT COUNT(*) FROM ' },
    { label: 'INSERT INTO … VALUES …', insert: 'INSERT INTO ' },
    { label: 'UPDATE … SET … WHERE …', insert: 'UPDATE ' },
    { label: 'DELETE FROM … WHERE …', insert: 'DELETE FROM ' },
    { label: 'CREATE TABLE …', insert: 'CREATE TABLE ' },
  ],
  keywords: [
    'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'NULL', 'IS NULL', 'IS NOT NULL', 'IN', 'LIKE', 'BETWEEN',
    'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT', 'OFFSET', 'ASC', 'DESC', 'DISTINCT', 'AS',
    'JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'ON', 'UNION',
    'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'RETURNING',
    'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE', 'PRIMARY KEY', 'DEFAULT',
    'COUNT(*)', 'SUM(', 'AVG(', 'MIN(', 'MAX(',
  ],
  tableContext: /\b(from|join|into|update|table)\s+$/i,
  statementStart: /(^|;)\s*$/,
  wordChar: /[\w."`]/,
};

export const REDIS_DIALECT: Dialect = {
  snippets: [],
  keywords: [
    'GET', 'SET', 'DEL', 'EXISTS', 'TYPE', 'TTL', 'EXPIRE', 'PERSIST', 'RENAME', 'KEYS', 'SCAN', 'DBSIZE', 'INFO',
    'INCR', 'DECR', 'APPEND', 'STRLEN', 'MGET', 'MSET',
    'HGET', 'HSET', 'HGETALL', 'HDEL', 'HKEYS', 'HLEN',
    'LPUSH', 'RPUSH', 'LPOP', 'RPOP', 'LRANGE', 'LLEN',
    'SADD', 'SREM', 'SMEMBERS', 'SCARD', 'SISMEMBER',
    'ZADD', 'ZREM', 'ZRANGE', 'ZSCORE', 'ZCARD',
    'XADD', 'XRANGE', 'XLEN',
  ],
  // A command followed by a space: its first argument is usually a key.
  tableContext: /(^|\n)\s*[A-Za-z]+\s+$/,
  statementStart: /(^|\n)\s*$/,
  wordChar: /[\w:.\-/@#"]/,
  keywordsAtStartOnly: true,
};

export const MONGO_DIALECT: Dialect = {
  snippets: [],
  keywords: ['db.getCollectionNames()', 'db.stats()', 'db.createCollection('],
  tableContext: /(?!)/, // never: collections are matched by their `db.` prefix instead
  statementStart: /(^|[;\n])\s*$/,
  wordChar: /[\w.$]/,
  tableMethods: [
    'find({})', 'findOne({})', 'countDocuments({})', 'insertOne({})', 'insertMany([])',
    'updateOne({}, { $set: {} })', 'deleteOne({})', 'deleteMany({})', 'aggregate([])', 'drop()',
  ],
};

/** The partial word ending at `cursor`: where it starts and what has been typed. */
export function wordAt(text: string, cursor: number, wordChar = SQL_DIALECT.wordChar): { start: number; prefix: string } {
  let start = cursor;
  while (start > 0 && wordChar.test(text[start - 1])) start--;
  return { start, prefix: text.slice(start, cursor) };
}

const MAX_SUGGESTIONS = 8;

/**
 * Suggestions for the word ending at `cursor`, or [] when there is nothing useful to show.
 * Right where a table name is expected (after FROM, after a Redis command), tables are listed
 * even before anything is typed.
 */
export function suggest(text: string, cursor: number, ctx: CompletionContext, dialect = SQL_DIALECT): Suggestion[] {
  const { start, prefix } = wordAt(text, cursor, dialect.wordChar);
  const before = text.slice(0, start);
  const wantsTable = dialect.tableContext.test(before);
  if (!prefix && !wantsTable) return [];

  const p = prefix.replace(/["`]/g, '').toLowerCase();
  const matches = (s: string) => s.replace(/["`]/g, '').toLowerCase().startsWith(p);

  const tables: Suggestion[] = ctx.tables.filter(matches).map((t) => ({ kind: 'table', label: t, insert: t }));
  if (wantsTable) return tables.slice(0, MAX_SUGGESTIONS);

  const atStatementStart = dialect.statementStart.test(before);
  const snippets: Suggestion[] = atStatementStart
    ? dialect.snippets.filter((s) => matches(s.insert)).map((s) => ({ kind: 'snippet', ...s }))
    : [];
  const keywords: Suggestion[] =
    dialect.keywordsAtStartOnly && !atStatementStart
      ? []
      : dialect.keywords
          .filter(matches)
          .map((k) => ({ kind: 'keyword', label: k, insert: /[(.]$/.test(k) || k.endsWith(')') ? k : `${k} ` }));
  // `db.users.f` -> `db.users.find({})`: only once the table name and its dot are typed.
  const methods: Suggestion[] = (dialect.tableMethods ?? []).length
    ? ctx.tables
        .filter((t) => p.startsWith(`${t.toLowerCase()}.`))
        .flatMap((t) =>
          dialect.tableMethods!.map((m) => ({ kind: 'snippet' as const, label: `${t}.${m}`, insert: `${t}.${m}` })),
        )
        .filter((s) => matches(s.insert))
    : [];
  const seen = new Set<string>();
  const columns: Suggestion[] = ctx.columns
    .filter((c) => matches(c.name) && !seen.has(c.name) && seen.add(c.name))
    .map((c) => ({ kind: 'column', label: c.name, insert: c.name, detail: c.table }));

  return [...methods, ...snippets, ...keywords, ...tables, ...columns]
    .filter((s) => s.insert.trim().toLowerCase() !== prefix.toLowerCase()) // already fully typed
    .slice(0, MAX_SUGGESTIONS);
}

/** Applies a suggestion: the new text and where the cursor goes. */
export function applySuggestion(
  text: string,
  cursor: number,
  s: Suggestion,
  dialect = SQL_DIALECT,
): { text: string; cursor: number } {
  const { start } = wordAt(text, cursor, dialect.wordChar);
  const next = text.slice(0, start) + s.insert + text.slice(cursor);
  return { text: next, cursor: start + s.insert.length };
}
