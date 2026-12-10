import type { QueryResult } from '../model/csv';
import type { DbInfo, DbTable } from './db';
import { execScript, sq } from './dbShell';

/** Most keys listed as cards; search narrows the scan on the server. */
export const REDIS_KEY_LIMIT = 500;

// Scripts run with EVAL and return JSON through cjson, so values with newlines, quotes or binary
// bytes come back intact (redis-cli's own output can't tell those apart).

const SCAN_SCRIPT = `
local pattern, limit = ARGV[1], tonumber(ARGV[2])
local cursor, out = '0', {}
repeat
  local r = redis.call('SCAN', cursor, 'MATCH', pattern, 'COUNT', 1000)
  cursor = r[1]
  for _, k in ipairs(r[2]) do
    if #out < limit then out[#out + 1] = {k, redis.call('TYPE', k)['ok']} end
  end
until cursor == '0' or #out >= limit
return cjson.encode(out)`;

const PAGE_SCRIPT = `
local k, off, lim = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TYPE', k)['ok']
local cols, rows, total = {'value'}, {}, 0
if t == 'string' then
  rows = {{redis.call('GET', k)}}; total = 1
elseif t == 'list' then
  cols = {'index', 'value'}; total = redis.call('LLEN', k)
  for i, v in ipairs(redis.call('LRANGE', k, off, off + lim - 1)) do rows[i] = {tostring(off + i - 1), v} end
elseif t == 'hash' then
  cols = {'field', 'value'}; total = redis.call('HLEN', k)
  local v, n = redis.call('HGETALL', k), 0
  for i = 1, #v, 2 do
    n = n + 1
    if n > off and n <= off + lim then rows[#rows + 1] = {v[i], v[i + 1]} end
  end
elseif t == 'set' then
  cols = {'member'}; total = redis.call('SCARD', k)
  local v = redis.call('SMEMBERS', k); table.sort(v)
  for i = off + 1, math.min(#v, off + lim) do rows[#rows + 1] = {v[i]} end
elseif t == 'zset' then
  cols = {'member', 'score'}; total = redis.call('ZCARD', k)
  local v = redis.call('ZRANGE', k, off, off + lim - 1, 'WITHSCORES')
  for i = 1, #v, 2 do rows[#rows + 1] = {v[i], v[i + 1]} end
elseif t == 'stream' then
  cols = {'id', 'fields'}; total = redis.call('XLEN', k)
  local v = redis.call('XRANGE', k, '-', '+', 'COUNT', off + lim)
  for i = off + 1, #v do
    local f, o = v[i][2], {}
    for j = 1, #f, 2 do o[f[j]] = f[j + 1] end
    rows[#rows + 1] = {v[i][1], cjson.encode(o)}
  end
elseif t ~= 'none' then
  cols = {'type'}; rows = {{t .. ' (not supported)'}}; total = 1
end
return cjson.encode({cols = cols, rows = rows, total = total})`;

/** `redis-cli` with the container's password and database; extra args follow. */
function cli(db: DbInfo, args: string): string {
  return [
    db.password ? `REDISCLI_AUTH=${sq(db.password)}` : '',
    'redis-cli --no-auth-warning',
    db.user ? `--user ${sq(db.user)}` : '',
    `-n ${sq(db.database || '0')}`,
    args,
  ].join(' ');
}

/** Runs a Lua script and parses the JSON it returns. Error replies are printed, not exit codes. */
async function evalJson<T>(db: DbInfo, containerId: string, script: string, keys: string[], args: string[]): Promise<T> {
  const argv = [...keys, ...args].map(sq).join(' ');
  const out = (await execScript(containerId, cli(db, `EVAL ${sq(script)} ${keys.length} ${argv}`))).trim();
  try {
    return JSON.parse(out) as T;
  } catch {
    throw { stderr: out || 'No reply from redis-cli' };
  }
}

// cjson encodes an empty Lua table as {} rather than [].
const arr = <T>(v: T[] | Record<string, never>): T[] => (Array.isArray(v) ? v : []);

/** Escapes glob characters so a search matches them literally. */
const globEscape = (s: string) => s.replace(/[*?[\]\\]/g, '\\$&');

/** Keys (with their type as `kind`), sorted; `search` matches anywhere in the name. */
export async function redisListKeys(db: DbInfo, containerId: string, search = ''): Promise<DbTable[]> {
  const pattern = search ? `*${globEscape(search)}*` : '*';
  const keys = arr(await evalJson<[string, string][]>(db, containerId, SCAN_SCRIPT, [], [pattern, String(REDIS_KEY_LIMIT)]));
  return keys.map(([name, kind]) => ({ schema: '', name, kind })).sort((a, b) => a.name.localeCompare(b.name));
}

/** One page of a key's value as rows, and its length (elements, fields, members…). */
export async function redisReadPage(
  db: DbInfo,
  containerId: string,
  key: DbTable,
  limit: number,
  offset: number,
): Promise<{ result: QueryResult; total: number }> {
  const r = await evalJson<{ cols: string[]; rows: string[][] | Record<string, never>; total: number }>(
    db,
    containerId,
    PAGE_SCRIPT,
    [key.name],
    [String(offset), String(limit)],
  );
  return { result: { columns: arr(r.cols), rows: arr(r.rows) }, total: r.total };
}

/** Quotes an argument for redis-cli's own parser, only when needed. */
const cliArg = (s: string) => (/^[\w:.\-/@#]+$/.test(s) ? s : `"${s.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n')}"`);

/** The redis-cli command equivalent to opening a key, shown in the query box. */
export function redisPageCommand(key: DbTable, limit: number, offset: number): string {
  const k = cliArg(key.name);
  const end = offset + limit - 1;
  switch (key.kind) {
    case 'string':
      return `GET ${k}`;
    case 'list':
      return `LRANGE ${k} ${offset} ${end}`;
    case 'hash':
      return `HGETALL ${k}`;
    case 'set':
      return `SMEMBERS ${k}`;
    case 'zset':
      return `ZRANGE ${k} ${offset} ${end} WITHSCORES`;
    case 'stream':
      return `XRANGE ${k} - + COUNT ${offset + limit}`;
    default:
      return `TYPE ${k}`;
  }
}

/**
 * Runs redis-cli commands, one per line (quoted arguments allowed), and returns the formatted
 * replies one line per row.
 */
export async function redisRunCommands(db: DbInfo, containerId: string, text: string): Promise<QueryResult> {
  const out = await execScript(containerId, `printf '%s\\n' ${sq(text)} | ${cli(db, '--no-raw')}`);
  const lines = out.replace(/\n$/, '').split('\n');
  if (lines.length === 1 && lines[0].startsWith('(error)')) throw { stderr: lines[0] };
  return { columns: ['reply'], rows: lines.map((l) => [l]) };
}

/** Redis passwords aren't in a standard env var: also look for `--requirepass` in the command. */
export function redisPassword(env: Record<string, string>, cmd: string[]): string {
  if (env.REDIS_PASSWORD) return env.REDIS_PASSWORD;
  const args = [...cmd, env.REDIS_ARGS ?? ''];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--requirepass') return args[i + 1] ?? '';
    // `command: sh -c "redis-server --requirepass x"` or REDIS_ARGS: one string holding several words.
    const m = args[i].match(/--requirepass\s+(?:"([^"]*)"|'([^']*)'|(\S+))/);
    if (m) return m[1] ?? m[2] ?? m[3];
  }
  return '';
}
