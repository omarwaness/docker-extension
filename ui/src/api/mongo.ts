import type { QueryResult } from '../model/csv';
import type { DbInfo, DbTable } from './db';
import { execScript, sq, type ScriptError } from './dbShell';

const SYSTEM_DBS = ['admin', 'config', 'local'];

/** The connection string for the server inside the container, authenticated against `admin`. */
function uri(db: DbInfo): string {
  const auth = db.user ? `${encodeURIComponent(db.user)}:${encodeURIComponent(db.password)}@` : '';
  const params = db.user ? '?authSource=admin' : '';
  return `mongodb://${auth}127.0.0.1:27017/${encodeURIComponent(db.database)}${params}`;
}

/**
 * Evaluates mongosh JavaScript and parses the result, printed by `--json=relaxed` as Extended JSON
 * (ObjectId -> {"$oid": …}, dates -> {"$date": …}). Errors are printed the same way.
 */
async function evalJson<T>(db: DbInfo, containerId: string, js: string): Promise<T> {
  const script =
    'command -v mongosh >/dev/null || { echo "mongosh is not in this image (MongoDB 6+ images include it)" >&2; exit 1; }; ' +
    `mongosh ${sq(uri(db))} --quiet --norc --json=relaxed --eval ${sq(js)}`;
  let out: string;
  try {
    out = await execScript(containerId, script);
  } catch (err) {
    const e = err as ScriptError;
    throw { stderr: jsonErrorMessage(e.stdout) ?? e.stderr };
  }
  out = out.trim();
  if (!out) return undefined as T;
  try {
    return JSON.parse(out) as T;
  } catch {
    // Not JSON (e.g. a `print()` in the user's code): show it as text.
    return out as T;
  }
}

/** The message of an error that `--json` printed on stdout. */
function jsonErrorMessage(stdout: string): string | undefined {
  try {
    const e = JSON.parse(stdout.trim());
    return e?.message ? `${e.name ?? 'Error'}: ${e.message}` : undefined;
  } catch {
    return undefined;
  }
}

/** Collections of every user database, as `schema` (database) + `name` (collection). */
export async function mongoListCollections(db: DbInfo, containerId: string): Promise<DbTable[]> {
  const js = `
    const names = db.adminCommand({ listDatabases: 1, nameOnly: true }).databases.map((d) => d.name);
    if (!names.includes(db.getName())) names.push(db.getName());
    names.filter((n) => !${JSON.stringify(SYSTEM_DBS)}.includes(n)).flatMap((n) =>
      db.getSiblingDB(n).getCollectionInfos({}, { nameOnly: true })
        .map((c) => ({ schema: n, name: c.name }))
        .filter((c) => !c.name.startsWith('system.')));`;
  const list = (await evalJson<DbTable[]>(db, containerId, js)) ?? [];
  return list.sort((a, b) => a.schema.localeCompare(b.schema) || a.name.localeCompare(b.name));
}

/** `db.<name>` when the name is a plain identifier, else `db.getCollection("<name>")`. */
function collectionExpr(db: DbInfo, t: DbTable): string {
  const base = t.schema === db.database ? 'db' : `db.getSiblingDB(${JSON.stringify(t.schema)})`;
  return /^[A-Za-z_$][\w$]*$/.test(t.name) ? `${base}.${t.name}` : `${base}.getCollection(${JSON.stringify(t.name)})`;
}

/** The mongosh query equivalent to opening a collection, shown in the query box. */
export const mongoPageQuery = (db: DbInfo, t: DbTable, limit: number, offset: number) =>
  `${collectionExpr(db, t)}.find({}).skip(${offset}).limit(${limit})`;

/** One page of documents and the collection's document count. */
export async function mongoReadPage(
  db: DbInfo,
  containerId: string,
  t: DbTable,
  limit: number,
  offset: number,
): Promise<{ result: QueryResult; total: number }> {
  const c = collectionExpr(db, t);
  const r = await evalJson<{ docs: unknown[]; total: number }>(
    db,
    containerId,
    `({ docs: ${c}.find({}).skip(${offset}).limit(${limit}).toArray(), total: ${c}.estimatedDocumentCount() })`,
  );
  return { result: documentsToResult(r.docs), total: r.total };
}

/** Runs the user's mongosh code against the default database and shows its result as rows. */
export async function mongoRunQuery(db: DbInfo, containerId: string, js: string): Promise<QueryResult> {
  // A cursor (e.g. from find()) is turned into its documents.
  const expr = js.trim().replace(/;+$/, '');
  // The newline lets a trailing // comment end before the closing parenthesis.
  const wrapped = `(async () => { const __r = await (async () => (${expr}\n))();
    return __r && typeof __r.toArray === 'function' ? __r.toArray() : __r; })()`;
  let value: unknown;
  try {
    value = await evalJson(db, containerId, wrapped);
  } catch (err) {
    // Not a single expression (e.g. several statements): run it as written.
    if (!/SyntaxError/.test((err as ScriptError).stderr ?? '')) throw err;
    value = await evalJson(db, containerId, js);
  }
  return valueToResult(value);
}

/** Shows Extended JSON wrappers as their plain value: {"$oid": "…"} -> "…". */
function cell(v: unknown): string | null {
  if (v === null) return null;
  if (v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object') {
    const keys = Object.keys(v as object);
    if (keys.length === 1 && ['$oid', '$date', '$numberDecimal', '$numberLong'].includes(keys[0])) {
      return cell((v as Record<string, unknown>)[keys[0]]);
    }
    return JSON.stringify(v);
  }
  return String(v);
}

/** Documents as a grid: one column per top-level field, `_id` first. Missing fields are empty. */
export function documentsToResult(docs: unknown[]): QueryResult {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const d of docs) {
    if (!d || typeof d !== 'object') continue;
    for (const k of Object.keys(d)) if (!seen.has(k)) seen.add(k) && columns.push(k);
  }
  const id = columns.indexOf('_id');
  if (id > 0) columns.unshift(...columns.splice(id, 1));
  const rows = docs.map((d) =>
    d && typeof d === 'object' ? columns.map((c) => cell((d as Record<string, unknown>)[c])) : [cell(d)],
  );
  return { columns: columns.length ? columns : ['value'], rows };
}

function valueToResult(value: unknown): QueryResult {
  if (value === undefined) return { columns: [], rows: [] }; // "Query OK"
  if (Array.isArray(value)) {
    return value.every((v) => v && typeof v === 'object' && !Array.isArray(v))
      ? documentsToResult(value)
      : { columns: ['value'], rows: value.map((v) => [cell(v)]) };
  }
  if (value && typeof value === 'object') return documentsToResult([value]);
  return { columns: ['result'], rows: [[cell(value)]] };
}
