import type { ContainerInspect } from '../model/types';
import { parseCsv, parseMysqlBatch, PSQL_NULL, type QueryResult } from '../model/csv';
import { execScript, sq } from './dbShell';
import { redisListKeys, redisPageCommand, redisPassword, redisReadPage, redisRunCommands } from './redis';
import { mongoListCollections, mongoPageQuery, mongoReadPage, mongoRunQuery } from './mongo';

export type { QueryResult } from '../model/csv';

export type DbEngine = 'postgres' | 'mysql' | 'redis' | 'mongo';

/** A database container and how to log into it, read from its image and environment. */
export interface DbInfo {
  engine: DbEngine;
  /** What to call it in the UI, e.g. "PostgreSQL" or "MariaDB". */
  label: string;
  /** May be empty (Redis without ACL user, MongoDB without auth). */
  user: string;
  password: string;
  /**
   * Default database: may be empty for MySQL (then tables of every user schema are listed);
   * the database number for Redis; the database `db` refers to for MongoDB.
   */
  database: string;
}

/**
 * A table, Redis key or MongoDB collection. `schema` is the SQL schema or MongoDB database
 * (empty for Redis); `kind` is the Redis key type.
 */
export interface DbTable {
  schema: string;
  name: string;
  kind?: string;
}

/** What the engine's "tables" are called. */
export const tablesNoun = (db: DbInfo) =>
  db.engine === 'redis' ? 'Keys' : db.engine === 'mongo' ? 'Collections' : 'Tables';

const isSql = (db: DbInfo) => db.engine === 'postgres' || db.engine === 'mysql';

/** Detects a supported database from the container's image; null if it isn't one. */
export function detectDb(inspect: ContainerInspect): DbInfo | null {
  const image = (inspect.Config.Image || '').toLowerCase();
  // The repository name without registry, namespace or tag: "bitnami/postgresql:16" -> "postgresql".
  const repo = image.split('@')[0].split('/').pop()!.split(':')[0];
  const env: Record<string, string> = {};
  for (const entry of inspect.Config.Env ?? []) {
    const eq = entry.indexOf('=');
    if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1);
  }

  if (repo.includes('postgres') || repo === 'postgis' || repo.includes('timescaledb')) {
    const user = env.POSTGRES_USER || env.POSTGRESQL_USERNAME || 'postgres';
    return {
      engine: 'postgres',
      label: 'PostgreSQL',
      user,
      password: env.POSTGRES_PASSWORD || env.POSTGRESQL_PASSWORD || '',
      database: env.POSTGRES_DB || env.POSTGRESQL_DATABASE || user,
    };
  }

  const maria = repo.includes('mariadb');
  if (maria || repo.includes('mysql') || repo.includes('percona')) {
    const get = (key: string) => env[`MARIADB_${key}`] || env[`MYSQL_${key}`] || '';
    const rootPassword = get('ROOT_PASSWORD');
    const randomRoot = !!get('RANDOM_ROOT_PASSWORD');
    const asUser = !rootPassword && (randomRoot || !get('ALLOW_EMPTY_PASSWORD')) && !!get('USER');
    return {
      engine: 'mysql',
      label: maria ? 'MariaDB' : 'MySQL',
      user: asUser ? get('USER') : 'root',
      password: asUser ? get('PASSWORD') : rootPassword,
      database: get('DATABASE'),
    };
  }

  if (repo.includes('redis') || repo.includes('valkey') || repo.includes('keydb')) {
    const cmd = [...(inspect.Config.Entrypoint ?? []), ...(inspect.Config.Cmd ?? [])];
    return {
      engine: 'redis',
      label: repo.includes('valkey') ? 'Valkey' : 'Redis',
      user: env.REDIS_USERNAME || '',
      password: redisPassword(env, cmd),
      database: '0',
    };
  }

  if (repo.includes('mongo')) {
    return {
      engine: 'mongo',
      label: 'MongoDB',
      user: env.MONGO_INITDB_ROOT_USERNAME || env.MONGODB_ROOT_USER || '',
      password: env.MONGO_INITDB_ROOT_PASSWORD || env.MONGODB_ROOT_PASSWORD || '',
      database: env.MONGO_INITDB_DATABASE || env.MONGODB_DATABASE || 'test',
    };
  }
  return null;
}

// ---- SQL (PostgreSQL, MySQL/MariaDB) -------------------------------------------------------

/** The shell script that runs `sql` with the database's own client inside the container. */
function sqlScript(db: DbInfo, sql: string): string {
  if (db.engine === 'postgres') {
    return [
      `PGPASSWORD=${sq(db.password)}`,
      'psql -X -q -v ON_ERROR_STOP=1 --csv',
      `-P ${sq(`null=${PSQL_NULL}`)}`,
      `-U ${sq(db.user)}`,
      `-d ${sq(db.database)}`,
      `-c ${sq(sql)}`,
    ].join(' ');
  }
  // MariaDB 11 images ship only `mariadb`; MySQL images only `mysql`.
  return [
    `MYSQL_PWD=${sq(db.password)}`,
    '"$(command -v mariadb || command -v mysql)" --batch --default-character-set=utf8mb4',
    `-u ${sq(db.user)}`,
    db.database ? sq(db.database) : '',
    `-e ${sq(sql)}`,
  ].join(' ');
}

async function runSql(db: DbInfo, containerId: string, sql: string): Promise<QueryResult> {
  const out = await execScript(containerId, sqlScript(db, sql));
  return db.engine === 'postgres' ? parseCsv(out) : parseMysqlBatch(out);
}

/** Quotes an identifier for the engine's SQL dialect. */
const quoteIdent = (db: DbInfo, name: string) =>
  db.engine === 'postgres' ? `"${name.replace(/"/g, '""')}"` : `\`${name.replace(/`/g, '``')}\``;

/** `schema.table`, quoted. */
const tableRef = (db: DbInfo, t: DbTable) => `${quoteIdent(db, t.schema)}.${quoteIdent(db, t.name)}`;

const SQL_SYSTEM_SCHEMAS: Partial<Record<DbEngine, string[]>> = {
  postgres: ['pg_catalog', 'information_schema', 'pg_toast'],
  mysql: ['mysql', 'information_schema', 'performance_schema', 'sys'],
};

/** WHERE clause on information_schema: every user schema, or only the default database for MySQL. */
function userSchemasWhere(db: DbInfo): string {
  if (db.engine === 'mysql' && db.database) return 'table_schema = DATABASE()';
  const excluded = (SQL_SYSTEM_SCHEMAS[db.engine] ?? []).map((s) => `'${s}'`).join(', ');
  return `table_schema NOT IN (${excluded})`;
}

/** Quotes an identifier only when it would not work bare (Postgres folds bare names to lower case). */
const identForSql = (db: DbInfo, name: string) =>
  (db.engine === 'postgres' ? /^[a-z_][a-z0-9_]*$/ : /^[A-Za-z_][A-Za-z0-9_]*$/).test(name)
    ? name
    : quoteIdent(db, name);

// ---- Engine-independent API used by the Database tab ------------------------------------------

/** The schema/database whose tables are shown without a prefix. */
const defaultSchema = (db: DbInfo) => (db.engine === 'postgres' ? 'public' : db.database);

/** The table's name as shown in the UI: prefixed with its schema/database unless it's the default. */
export const tableLabel = (db: DbInfo, t: DbTable) =>
  !t.schema || t.schema === defaultSchema(db) ? t.name : `${t.schema}.${t.name}`;

/** How to refer to the table in the query box (for autocomplete). */
export function tableForQuery(db: DbInfo, t: DbTable): string {
  if (db.engine === 'redis') return /^[\w:.\-/@#]+$/.test(t.name) ? t.name : JSON.stringify(t.name);
  if (db.engine === 'mongo') return mongoPageQuery(db, t, 0, 0).replace(/\.find\(.*$/, '');
  return t.schema === defaultSchema(db)
    ? identForSql(db, t.name)
    : `${identForSql(db, t.schema)}.${identForSql(db, t.name)}`;
}

/**
 * Lists the tables / keys / collections. `search` is only used by Redis, where it narrows the
 * key scan on the server (the others are filtered in the UI).
 */
export async function listTables(db: DbInfo, containerId: string, search = ''): Promise<DbTable[]> {
  if (db.engine === 'redis') return redisListKeys(db, containerId, search);
  if (db.engine === 'mongo') return mongoListCollections(db, containerId);
  const res = await runSql(
    db,
    containerId,
    `SELECT table_schema, table_name FROM information_schema.tables WHERE ${userSchemasWhere(db)} ORDER BY table_schema, table_name`,
  );
  return res.rows.map(([schema, name]) => ({ schema: schema ?? '', name: name ?? '' }));
}

/** A column of a table, for autocomplete. */
export interface DbColumn {
  table: DbTable;
  name: string;
}

/** Lists the columns of the SQL tables `listTables` returns (none for Redis and MongoDB). */
export async function listColumns(db: DbInfo, containerId: string): Promise<DbColumn[]> {
  if (!isSql(db)) return [];
  const res = await runSql(
    db,
    containerId,
    `SELECT table_schema, table_name, column_name FROM information_schema.columns WHERE ${userSchemasWhere(db)} ORDER BY table_schema, table_name, ordinal_position`,
  );
  return res.rows.map(([schema, table, name]) => ({ table: { schema: schema ?? '', name: table ?? '' }, name: name ?? '' }));
}

/** The query shown in the query box when a table is opened at this page. */
export function pageQueryText(db: DbInfo, t: DbTable, limit: number, offset: number): string {
  if (db.engine === 'redis') return redisPageCommand(t, limit, offset);
  if (db.engine === 'mongo') return mongoPageQuery(db, t, limit, offset);
  return `SELECT * FROM ${tableRef(db, t)} LIMIT ${limit} OFFSET ${offset}`;
}

/**
 * One page of a table's rows (a key's elements, a collection's documents). `total` is its row
 * count, fetched only when `withTotal` is set for SQL (counting can be slow); Redis and MongoDB
 * always return it.
 */
export async function readPage(
  db: DbInfo,
  containerId: string,
  t: DbTable,
  limit: number,
  offset: number,
  withTotal: boolean,
): Promise<{ result: QueryResult; total?: number }> {
  if (db.engine === 'redis') return redisReadPage(db, containerId, t, limit, offset);
  if (db.engine === 'mongo') return mongoReadPage(db, containerId, t, limit, offset);
  const [result, total] = await Promise.all([
    runSql(db, containerId, pageQueryText(db, t, limit, offset)),
    withTotal
      ? runSql(db, containerId, `SELECT COUNT(*) FROM ${tableRef(db, t)}`).then((r) => Number(r.rows[0]?.[0] ?? 0))
      : undefined,
  ]);
  return { result, total };
}

/**
 * Runs what was typed in the query box: SQL, redis-cli commands (one per line) or mongosh
 * JavaScript. Statements that return nothing give an empty result ("Query OK").
 */
export async function runQuery(db: DbInfo, containerId: string, text: string): Promise<QueryResult> {
  if (db.engine === 'redis') return redisRunCommands(db, containerId, text);
  if (db.engine === 'mongo') return mongoRunQuery(db, containerId, text);
  return runSql(db, containerId, text);
}

/** Whether a typed query may have created or dropped tables, so the list should be reloaded. */
export function changesTables(db: DbInfo, text: string): boolean {
  if (db.engine === 'redis') return /^\s*(set|del|unlink|rename|hset|lpush|rpush|sadd|zadd|xadd|flushdb|expire|mset|copy)\b/im.test(text);
  if (db.engine === 'mongo') return /\b(insert|drop|createCollection|renameCollection|delete)/.test(text);
  return /^\s*(create|drop|alter|rename)\b/i.test(text);
}
