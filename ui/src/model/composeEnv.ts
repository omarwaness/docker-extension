import { isMap, isScalar, isSeq, parseDocument, Document, Scalar, type Pair } from 'yaml';
import { appendToMap, lineStart, pairLines, styleOf, wholeLines, type AnyNode } from './composeEdit';

/** One entry of a service's `environment:`; `value` is null for a bare `KEY` / `KEY:` (taken from the shell or .env). */
export interface ComposeEnvEntry {
  key: string;
  value: string | null;
}

/** A service's `environment:` as written in one compose file: values exactly as in the file, never interpolated. */
export interface ServiceEnv {
  /** How the file writes it; null when the service has no `environment:`. */
  style: 'map' | 'list' | null;
  entries: ComposeEnvEntry[];
  /** Why it can't be edited here, if it can't (e.g. a multi-line value). */
  unsupported?: string;
}

/** A row of the editor: `from` is the key it had in the file, for rows that were already there. */
export interface EnvDraftRow {
  key: string;
  value: string | null;
  from?: string;
}

export type EnvChange =
  | { op: 'set'; key: string; value: string | null; from?: string }
  | { op: 'remove'; key: string };

function parsed(source: string) {
  const doc = parseDocument(source);
  if (doc.errors.length) throw new Error(`The compose file is not valid YAML: ${doc.errors[0].message}`);
  return doc;
}

const isBlock = (node: Scalar) => node.type === Scalar.BLOCK_LITERAL || node.type === Scalar.BLOCK_FOLDED;
const unsupported = (reason: string): ServiceEnv => ({ style: null, entries: [], unsupported: reason });

/** `KEY=value` → key and value; a bare `KEY` has no value. */
function splitItem(text: string): ComposeEnvEntry {
  const eq = text.indexOf('=');
  return eq === -1 ? { key: text, value: null } : { key: text.slice(0, eq), value: text.slice(eq + 1) };
}

function readEnv(env: unknown): ServiceEnv {
  if (env === undefined || env === null || (isScalar(env) && env.value === null)) return { style: null, entries: [] };
  const entries: ComposeEnvEntry[] = [];
  if (isMap(env)) {
    for (const pair of env.items) {
      if (!isScalar(pair.key)) return unsupported('a variable name is not plain text');
      const key = String(pair.key.value);
      const value = pair.value;
      if (value !== null && !isScalar(value)) return unsupported(`${key} has a value that is not plain text`);
      if (value && isBlock(value)) return unsupported(`${key} has a multi-line value`);
      entries.push({ key, value: value === null || value.value === null ? null : String(value.value) });
    }
    return { style: 'map', entries };
  }
  if (isSeq(env)) {
    for (const item of env.items) {
      if (!isScalar(item) || item.value === null || typeof item.value === 'object') {
        return unsupported('an entry is not KEY=value text');
      }
      if (isBlock(item)) return unsupported('an entry has a multi-line value');
      entries.push(splitItem(String(item.value)));
    }
    const seen = new Set<string>();
    for (const { key } of entries) {
      if (seen.has(key)) return unsupported(`${key} is listed twice`);
      seen.add(key);
    }
    return { style: 'list', entries };
  }
  return unsupported('environment: is neither a list nor a map');
}

/** The service's `environment:` in `source`. Null when the file doesn't define the service. Throws on invalid YAML. */
export function serviceEnv(source: string, service: string): ServiceEnv | null {
  const svc = parsed(source).getIn(['services', service], true);
  return isMap(svc) ? readEnv(svc.get('environment', true)) : null;
}

/**
 * Which of the project's compose files (in `-f` order) to edit the service's variables in: the last one that
 * sets `environment:` for it, so no later file overrides what is written there; else the one that defines it
 * (image, build or extends); else any that mentions it. A reason when none of them defines the service.
 */
export function pickEnvFile(files: { path: string; source: string }[], service: string): { path: string } | { reason: string } {
  const services = files.map((f) => {
    const doc = parseDocument(f.source);
    return doc.errors.length ? undefined : doc.getIn(['services', service], true);
  });
  for (let i = files.length - 1; i >= 0; i--) {
    const svc = services[i];
    if (isMap(svc) && svc.has('environment')) return { path: files[i].path };
  }
  const base = services.findIndex((s) => isMap(s) && (s.has('image') || s.has('build') || s.has('extends')));
  if (base !== -1) return { path: files[base].path };
  const any = services.findIndex((s) => isMap(s));
  if (any !== -1) return { path: files[any].path };
  return {
    reason: `${service} isn't defined in ${files.length > 1 ? "any of the project's compose files" : 'the compose file'} itself; it may come from an included file.`,
  };
}

/** What the editor's rows change compared with the file's entries. Empty rows are ignored. */
export function envChanges(before: ComposeEnvEntry[], draft: EnvDraftRow[]): EnvChange[] {
  const byKey = new Map(before.map((e) => [e.key, e]));
  const claimed = new Set<string>();
  const rows = draft.filter((r) => r.key);
  // Rows that were already in the file, then new rows whose name matches an entry nothing else kept (re-added).
  const origin = rows.map((r) => {
    const from = r.from !== undefined && byKey.has(r.from) && !claimed.has(r.from) ? r.from : undefined;
    if (from !== undefined) claimed.add(from);
    return from;
  });
  rows.forEach((r, i) => {
    if (origin[i] === undefined && byKey.has(r.key) && !claimed.has(r.key)) {
      origin[i] = r.key;
      claimed.add(r.key);
    }
  });
  const changes: EnvChange[] = before.filter((e) => !claimed.has(e.key)).map((e) => ({ op: 'remove', key: e.key }));
  rows.forEach((r, i) => {
    const from = origin[i];
    if (from === undefined) changes.push({ op: 'set', key: r.key, value: r.value });
    else if (from !== r.key || byKey.get(from)!.value !== r.value) changes.push({ op: 'set', key: r.key, value: r.value, from });
  });
  return changes;
}

/**
 * `entries` with `changes` made to them, as editor rows. Used to keep the user's edits when the file changed on
 * disk meanwhile: a change to an entry that is gone from the file is added instead.
 */
export function rebaseDraft(entries: ComposeEnvEntry[], changes: EnvChange[]): EnvDraftRow[] {
  // Changes name entries by their key in the file (`from`), not by what earlier renames made of them.
  let rows: EnvDraftRow[] = entries.map((e) => ({ key: e.key, value: e.value, from: e.key }));
  for (const c of changes) {
    if (c.op === 'remove') {
      rows = rows.filter((r) => r.from !== c.key);
      continue;
    }
    const i = c.from === undefined ? -1 : rows.findIndex((r) => r.from === c.from);
    if (i !== -1) rows[i] = { ...rows[i], key: c.key, value: c.value };
    else rows.push({ key: c.key, value: c.value });
  }
  return rows;
}

/** A hint when `value` has a `$` Compose would substitute (`$$` is a literal `$`). */
export function dollarHint(value: string | null): string | undefined {
  if (!value || !value.replace(/\$\$/g, '').includes('$')) return undefined;
  return 'Compose fills in $NAME and ${NAME}; write $$ for a literal $';
}

/** `value` as one YAML scalar, quoted where YAML 1.1 readers would take it for something else (`yes`, `0123`). */
function yamlScalar(value: string): string {
  const doc = new Document(value, { version: '1.1' });
  if (value.includes('\n') && isScalar(doc.contents)) doc.contents.type = Scalar.QUOTE_DOUBLE;
  return doc.toString({ lineWidth: 0 }).replace(/\r?\n$/, '');
}

const mapLine = (key: string, value: string | null) => (value === null ? `${yamlScalar(key)}:` : `${yamlScalar(key)}: ${yamlScalar(value)}`);
const listItem = (key: string, value: string | null) => yamlScalar(value === null ? key : `${key}=${value}`);

/** `src` with `items` added after the last item of the block sequence `seq`, at its dash column. */
function appendToSeq(src: string, seq: unknown, items: string[]): string | null {
  if (!isSeq(seq) || seq.flow || seq.items.length === 0) return null;
  const first = seq.items[0] as AnyNode;
  const last = seq.items[seq.items.length - 1] as AnyNode;
  if (!first?.range || !last?.range) return null;
  const dash = /^([ \t]*)- +$/.exec(src.slice(lineStart(src, first.range[0]), first.range[0]));
  if (!dash) return null;
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const end = last.range[1];
  const nl = src.indexOf('\n', end > 0 && src[end - 1] === '\n' ? end - 1 : end);
  const pos = nl === -1 ? src.length : nl + 1;
  const before = pos === src.length && src.length > 0 && !src.endsWith('\n') ? eol : '';
  return src.slice(0, pos) + before + items.map((i) => `${dash[1]}- ${i}`).join(eol) + eol + src.slice(pos);
}

/** The environment value Compose would read after `changes`, as `toJS` gives it, or undefined when nothing is left. */
function expectedEnv(env: unknown, style: 'map' | 'list', changes: EnvChange[]): unknown {
  // [key in the file (undefined for new entries), key, value]: changes name entries by their key in the file.
  type Entry = [string | undefined, string, unknown];
  let entries: Entry[];
  if (style === 'map') {
    entries = (env && typeof env === 'object' && !Array.isArray(env) ? Object.entries(env) : []).map(([k, v]) => [k, k, v]);
  } else {
    entries = (Array.isArray(env) ? env : []).map((item) => {
      const key = splitItem(String(item)).key;
      return [key, key, item];
    });
  }
  const value = (key: string, v: string | null) => (style === 'map' ? v : v === null ? key : `${key}=${v}`);
  for (const c of changes) {
    if (c.op === 'remove') {
      entries = entries.filter(([origin]) => origin !== c.key);
      continue;
    }
    const i = c.from === undefined ? -1 : entries.findIndex(([origin]) => origin === c.from);
    if (i === -1) {
      entries.push([undefined, c.key, value(c.key, c.value)]);
      continue;
    }
    // A renamed entry whose value is unchanged keeps it as written (`8080` stays a number).
    const old = entries[i][2];
    const same = style === 'map' && (old === null ? c.value === null : String(old) === c.value);
    entries[i] = [entries[i][0], c.key, same ? old : value(c.key, c.value)];
  }
  if (entries.length === 0) return undefined;
  return style === 'map' ? Object.fromEntries(entries.map(([, k, v]) => [k, v])) : entries.map(([, , v]) => v);
}

/** The text edits for removed and changed entries, worked out on `src`; null when one can't be made in place. */
function inPlaceEdits(src: string, env: unknown, changes: EnvChange[]): { from: number; to: number; text: string }[] | null {
  const edits: { from: number; to: number; text: string }[] = [];
  const range = (node: unknown) => (node as AnyNode)?.range ?? null;
  if (isMap(env)) {
    const pairOf = (key: string) => env.items.find((p) => isScalar(p.key) && String(p.key.value) === key) as Pair | undefined;
    for (const c of changes) {
      if (c.op === 'set' && c.from === undefined) continue;
      const pair = pairOf(c.op === 'remove' ? c.key : c.from!);
      const keyRange = range(pair?.key);
      if (!pair || !keyRange) return null;
      if (c.op === 'remove') {
        const lines = pairLines(src, pair.key as AnyNode, pair.value as AnyNode);
        if (!lines) return null;
        edits.push({ from: lines[0], to: lines[1], text: '' });
        continue;
      }
      if (c.key !== c.from) edits.push({ from: keyRange[0], to: keyRange[1], text: yamlScalar(c.key) });
      const old = isScalar(pair.value) ? (pair.value.value === null ? null : String(pair.value.value)) : null;
      if (old === c.value) continue;
      const colon = /^[ \t]*:/.exec(src.slice(keyRange[1]));
      if (!colon) return null;
      const afterColon = keyRange[1] + colon[0].length;
      const valueRange = range(pair.value);
      // Up to the end of the value, if it has one written on the key's line (`~`, `null`, `x`); else just the colon.
      const valueEnd = valueRange && valueRange[1] > valueRange[0] ? valueRange[1] : afterColon;
      if (src.slice(afterColon, valueEnd).includes('\n')) return null;
      edits.push({ from: afterColon, to: valueEnd, text: c.value === null ? '' : ` ${yamlScalar(c.value)}` });
    }
    return edits;
  }
  if (isSeq(env)) {
    const itemOf = (key: string) => env.items.find((i) => isScalar(i) && splitItem(String(i.value)).key === key);
    for (const c of changes) {
      if (c.op === 'set' && c.from === undefined) continue;
      const itemRange = range(itemOf(c.op === 'remove' ? c.key : c.from!));
      if (!itemRange) return null;
      if (c.op === 'remove') {
        const lines = wholeLines(src, itemRange[0], itemRange[1]);
        if (!lines) return null;
        edits.push({ from: lines[0], to: lines[1], text: '' });
      } else {
        edits.push({ from: itemRange[0], to: itemRange[1], text: listItem(c.key, c.value) });
      }
    }
    return edits;
  }
  return null;
}

/**
 * `source` with `changes` made to the service's `environment:`, edited as text so the rest of the file (comments,
 * quoting, `${...}` values) stays exactly as it was, in the style the file uses (map or list). A service without
 * `environment:` gets one, as a list if the file's other services use lists. Layouts this can't edit in place
 * (flow style) are reformatted instead. Throws a readable error.
 */
export function editServiceEnv(source: string, service: string, changes: EnvChange[]): string {
  const doc = parsed(source);
  const svc = doc.getIn(['services', service], true);
  if (!isMap(svc)) throw new Error(`The compose file doesn't define the service "${service}".`);
  const current = readEnv(svc.get('environment', true));
  if (current.unsupported) throw new Error(`The variables of ${service} can't be edited here: ${current.unsupported}.`);
  if (changes.length === 0) return source;

  const usesLists = () => {
    const services = doc.get('services', true);
    return isMap(services) && services.items.some((p) => isMap(p.value) && isSeq(p.value.get('environment', true)));
  };
  const style = current.style ?? (usesLists() ? 'list' : 'map');

  // What the file must amount to afterwards.
  const js = doc.toJS() as { services: Record<string, Record<string, unknown>> };
  const env = expectedEnv(js.services[service].environment, style, changes);
  if (env === undefined) delete js.services[service].environment;
  else js.services[service].environment = env;
  const expected = JSON.stringify(js);

  try {
    const spliced = spliceEnv(source, service, style, changes, current.entries.length);
    if (spliced !== null) {
      const check = parseDocument(spliced);
      if (check.errors.length === 0 && JSON.stringify(check.toJS()) === expected) return spliced;
    }
  } catch {
    // Fall back to reformatting.
  }
  if (env === undefined) doc.deleteIn(['services', service, 'environment']);
  else doc.setIn(['services', service, 'environment'], doc.createNode(env));
  const content = doc.toString(styleOf(source));
  return source.includes('\r\n') ? content.replace(/\r?\n/g, '\r\n') : content;
}

function spliceEnv(source: string, service: string, style: 'map' | 'list', changes: EnvChange[], existing: number): string | null {
  const adds = changes.filter((c): c is Extract<EnvChange, { op: 'set' }> => c.op === 'set' && c.from === undefined);
  const removes = changes.filter((c) => c.op === 'remove').length;
  let src = source;

  // New entries first: appended after the existing ones, which keep their place in the text.
  if (adds.length) {
    const svc = parseDocument(src).getIn(['services', service], true);
    const env = isMap(svc) ? svc.get('environment', true) : undefined;
    if (existing > 0 && style === 'map') {
      src = appendToMap(src, env, adds.map((c) => mapLine(c.key, c.value)).join('\n')) ?? '';
    } else if (existing > 0) {
      src = appendToSeq(src, env, adds.map((c) => listItem(c.key, c.value))) ?? '';
    } else if (env === undefined) {
      const indent = ' '.repeat(styleOf(source).indent ?? 2);
      const dash = styleOf(source).indentSeq === false ? '' : indent;
      const lines = adds.map((c) => (style === 'map' ? `${indent}${mapLine(c.key, c.value)}` : `${dash}- ${listItem(c.key, c.value)}`));
      src = appendToMap(src, svc, ['environment:', ...lines].join('\n')) ?? '';
    } else {
      return null; // `environment: {}` / `environment:` with nothing in it.
    }
    if (!src) return null;
  }

  const svc = parseDocument(src).getIn(['services', service], true);
  if (!isMap(svc)) return null;
  const envPair = svc.items.find((p) => isScalar(p.key) && p.key.value === 'environment');
  if (removes === existing && adds.length === 0 && existing > 0) {
    // Nothing left: drop `environment:` altogether.
    const lines = envPair ? pairLines(src, envPair.key as AnyNode, envPair.value as AnyNode) : null;
    return lines ? src.slice(0, lines[0]) + src.slice(lines[1]) : null;
  }
  const env = envPair?.value;
  if ((isMap(env) || isSeq(env)) && env.flow) return null;
  const edits = inPlaceEdits(src, env, changes);
  if (!edits) return null;
  for (const e of [...edits].sort((a, b) => b.from - a.from)) src = src.slice(0, e.from) + e.text + src.slice(e.to);
  return src;
}
