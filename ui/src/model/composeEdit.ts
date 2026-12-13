import { isMap, isScalar, isSeq, parseDocument, Document, Scalar, type ToStringOptions } from 'yaml';
import { splitCommand, type RunSpec } from './runSpec';

/** Compose service names; lowercase so the container name (`<project>-<service>-1`) is valid too. */
const SERVICE_NAME = /^[a-z0-9][a-z0-9_.-]*$/;

export function validateServiceName(name: string, taken: Set<string>): string | undefined {
  if (!name) return 'Required';
  if (!SERVICE_NAME.test(name)) return 'Lowercase letters, digits, _ . - only; must start with a letter or digit';
  if (taken.has(name)) return 'The project already has a service with this name';
  return undefined;
}

/** `bitnami/redis:7` → `redis`; something valid even for odd references. */
export function defaultServiceName(image: string): string {
  const last = image.trim().split('@')[0].split('/').pop() ?? '';
  const name = last.split(':')[0].toLowerCase().replace(/[^a-z0-9_.-]/g, '-').replace(/^[^a-z0-9]+/, '');
  return name || 'service';
}

const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '');

/** A host path inside the project folder as `./relative`, so the compose file keeps working if moved. */
function relativeToProject(source: string, projectDir: string | undefined): string {
  if (!projectDir) return source;
  const dir = normalize(projectDir);
  const path = normalize(source);
  const windows = /^[a-zA-Z]:/.test(dir);
  const same = (a: string, b: string) => (windows ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (same(path, dir)) return '.';
  if (same(path.slice(0, dir.length + 1), `${dir}/`)) return `./${path.slice(dir.length + 1)}`;
  return source;
}

/** A volume source that names a volume rather than a host path (`data`, not `./data`, `/data`, `C:\data`). */
export const isNamedVolume = (source: string) => /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(source);

/** The compose service for what the Run dialog collected. Empty rows and defaults are left out. */
export function serviceFromSpec(spec: RunSpec, projectDir?: string): Record<string, unknown> {
  const service: Record<string, unknown> = { image: spec.image.trim() };
  const ports = spec.ports
    .filter((p) => p.container)
    .map((p) => (p.host ? `${p.host}:${p.container}` : p.container));
  if (ports.length) service.ports = ports;
  const env = spec.env.filter((e) => e.key);
  if (env.length) service.environment = Object.fromEntries(env.map((e) => [e.key, e.value]));
  const volumes = spec.volumes
    .filter((v) => v.source.trim() && v.target)
    .map((v) => `${relativeToProject(v.source.trim(), projectDir)}:${v.target}`);
  if (volumes.length) service.volumes = volumes;
  if (spec.restart !== 'no') service.restart = spec.restart;
  const command = splitCommand(spec.command);
  if (command.length) service.command = command;
  if (spec.dependsOn.length) service.depends_on = [...spec.dependsOn];
  return service;
}

/** Ports read like `8080:80`, which YAML 1.1 parsers take for a number in base 60; compose's docs quote them. */
function quotePorts(service: unknown) {
  if (!isMap(service)) return;
  const ports = service.get('ports', true);
  if (!isSeq(ports)) return;
  for (const item of ports.items) if (isScalar(item) && typeof item.value === 'string') item.type = Scalar.QUOTE_DOUBLE;
}

/** The YAML shown (and editable) in the dialog's review step: a map with the service name as its only key. */
export function serviceYaml(name: string, service: Record<string, unknown>): string {
  // YAML 1.1 rules, so strings such as `yes` or `60:30` that older parsers would misread get quoted.
  const doc = new Document({ [name]: service }, { version: '1.1' });
  quotePorts(doc.get(name, true));
  return doc.toString({ lineWidth: 0 });
}

/** Parses what the review step holds back into a service name and its YAML node. Throws a readable error. */
export function parseServiceYaml(text: string): { name: string; doc: Document } {
  const doc = parseDocument(text);
  if (doc.errors.length) throw new Error(`The YAML is not valid: ${doc.errors[0].message}`);
  if (!isMap(doc.contents) || doc.contents.items.length !== 1) {
    throw new Error('Write exactly one service: its name, then its settings indented below it.');
  }
  const pair = doc.contents.items[0];
  const name = isScalar(pair.key) ? String(pair.key.value) : '';
  if (!isMap(pair.value)) throw new Error(`"${name}" needs settings, e.g. an image.`);
  if (!pair.value.has('image') && !pair.value.has('build')) throw new Error(`"${name}" needs an image.`);
  return { name, doc };
}

/** Indentation the file already uses, so adding a service doesn't reformat the rest of it. */
export function styleOf(source: string): ToStringOptions {
  const indent = /^[^\s#][^\n]*:[ \t]*(?:#[^\n]*)?\n(?:[ \t]*(?:#[^\n]*)?\n)*( +)[^\s-]/m.exec(source)?.[1].length ?? 2;
  // `key:\n- item` (sequence at the key's own indentation) rather than `key:\n  - item`.
  const indentSeq = !/^( *)[^\s#-][^\n]*:[ \t]*\n\1- /m.test(source);
  // `[a, b]` rather than `[ a, b ]`, unless the file pads them.
  const flowCollectionPadding = /[[{] [^\s\]}]/.test(source);
  return { indent, indentSeq, flowCollectionPadding, lineWidth: 0 };
}

/** Named volumes a service mounts, from short (`data:/var/lib`) or long (`{type: volume, source: data}`) syntax. */
function namedVolumes(service: unknown): string[] {
  const volumes = (service as { volumes?: unknown } | null)?.volumes;
  const names = (Array.isArray(volumes) ? volumes : []).map((v) => {
    if (typeof v === 'string') return v.split(':')[0];
    const long = v as { type?: string; source?: string } | null;
    return long?.type === 'volume' ? (long.source ?? '') : '';
  });
  return [...new Set(names.filter(isNamedVolume))];
}

export const lineStart = (src: string, pos: number) => src.lastIndexOf('\n', pos - 1) + 1;

/**
 * `src` with `block` (YAML lines at indentation 0, `\n`-separated) appended as the last entries of the block
 * map `map`, at the indentation of its existing keys. Null when `map` isn't a block map with entries.
 */
export function appendToMap(src: string, map: unknown, block: string): string | null {
  if (!isMap(map) || map.flow || map.items.length === 0 || !map.range) return null;
  const firstKey = map.items[0].key as { range?: [number, number, number] } | null;
  if (!firstKey?.range) return null;
  const column = firstKey.range[0] - lineStart(src, firstKey.range[0]);
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  // Services separated by blank lines get one before the new one too.
  const gap = map.items.slice(1).some((p) => (p.key as { spaceBefore?: boolean } | null)?.spaceBefore) ? eol : '';
  // Just after the map's last line (past a comment that ends it), before blank lines and what follows.
  const end = map.range[1];
  const nl = src.indexOf('\n', end > 0 && src[end - 1] === '\n' ? end - 1 : end);
  const pos = nl === -1 ? src.length : nl + 1;
  const text = block
    .trimEnd()
    .split('\n')
    .map((line) => (line ? ' '.repeat(column) + line : line))
    .join(eol);
  const before = pos === src.length && src.length > 0 && !src.endsWith('\n') ? eol : '';
  return src.slice(0, pos) + before + gap + text + eol + src.slice(pos);
}

/**
 * The edit made by inserting text into the file, so nothing already there changes at all. Null when the file's
 * layout is one this doesn't handle (e.g. `services: {}` in flow style); `addService` then reformats instead.
 */
function spliceService(
  source: string,
  snippet: Document,
  volumes: string[],
  style: ToStringOptions,
  bare: boolean,
): string | null {
  let src = appendToMap(source, parseDocument(source).get('services', true), snippet.toString(style));
  if (src === null || volumes.length === 0) return src;
  const value = bare ? '' : ' {}';
  const block = volumes.map((v) => `${v}:${value}`).join('\n');
  const doc = parseDocument(src);
  if (doc.has('volumes')) return appendToMap(src, doc.get('volumes', true), block);
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const indent = ' '.repeat(style.indent ?? 2);
  const gap = isMap(doc.contents) && doc.contents.items.slice(1).some((p) => (p.key as { spaceBefore?: boolean } | null)?.spaceBefore);
  src = src.endsWith('\n') ? src : src + eol;
  return `${src}${gap ? eol : ''}volumes:${eol}${volumes.map((v) => `${indent}${v}:${value}`).join(eol)}${eol}`;
}

/**
 * `source` (a compose file) with the service from `serviceText` (as `parseServiceYaml` reads it) added under
 * `services:`, and any named volumes it uses declared under the top-level `volumes:`. The new text is inserted
 * in the file's own indentation, leaving everything already there untouched; files laid out in ways that
 * can't be done for are reformatted instead (comments and order are still kept). Throws a readable error.
 */
export function addService(source: string, serviceText: string): { content: string; name: string } {
  const { name, doc: snippet } = parseServiceYaml(serviceText);
  const doc = parseDocument(source);
  if (doc.errors.length) throw new Error(`The compose file is not valid YAML: ${doc.errors[0].message}`);
  if (doc.contents !== null && !isMap(doc.contents)) throw new Error('The compose file does not hold a map of settings.');
  if (doc.hasIn(['services', name])) throw new Error(`The compose file already has a service named "${name}".`);
  const service = snippet.get(name, true);
  quotePorts(service);
  const volumes = namedVolumes((snippet.toJS() as Record<string, unknown>)[name]).filter((v) => !doc.hasIn(['volumes', v]));
  const style = styleOf(source);
  // New volumes are declared like the file's own: `data:` if it writes them bare, else `data: {}`.
  const declared = doc.get('volumes', true);
  const bare =
    isMap(declared) && declared.items.some((p) => p.value === null || (isScalar(p.value) && p.value.value === null));

  // The whole document edited and reformatted: the fallback, and what the inserted text must amount to.
  if (!isMap(doc.get('services', true))) doc.set('services', doc.createNode({}));
  doc.setIn(['services', name], service);
  if (volumes.length && !isMap(doc.get('volumes', true))) doc.set('volumes', doc.createNode({}));
  for (const v of volumes) doc.setIn(['volumes', v], bare ? null : doc.createNode({}));
  const expected = JSON.stringify(doc.toJS());

  try {
    const spliced = spliceService(source, snippet, volumes, style, bare);
    if (spliced !== null) {
      const check = parseDocument(spliced);
      if (check.errors.length === 0 && JSON.stringify(check.toJS()) === expected) return { content: spliced, name };
    }
  } catch {
    // Fall back to reformatting.
  }
  const content = doc.toString(style);
  return { content: source.includes('\r\n') ? content.replace(/\r?\n/g, '\r\n') : content, name };
}

/** The services a compose file defines, in order. Empty when it isn't valid YAML or has none. */
export function serviceNames(source: string): string[] {
  const doc = parseDocument(source);
  const services = doc.errors.length ? null : doc.get('services', true);
  return isMap(services) ? services.items.map((p) => (isScalar(p.key) ? String(p.key.value) : '')).filter(Boolean) : [];
}

export type Range = [number, number];
export type AnyNode = { range?: [number, number, number] | null } | null | undefined;

/** Other services that list `name` under `depends_on`. */
export function dependantsOf(source: string, name: string): string[] {
  const services = parseDocument(source).toJS() as { services?: Record<string, { depends_on?: unknown } | null> } | null;
  return Object.entries(services?.services ?? {})
    .filter(([other, s]) => {
      if (other === name) return false;
      const deps = s?.depends_on;
      return Array.isArray(deps) ? deps.includes(name) : !!deps && typeof deps === 'object' && name in deps;
    })
    .map(([other]) => other);
}

/**
 * The whole lines from `start` to `end` (plus comment lines right above at the same indentation), when nothing
 * else shares them: only whitespace or `- ` before `start` on its line, only whitespace or a comment after `end`.
 */
export function wholeLines(src: string, start: number, end: number): Range | null {
  const first = lineStart(src, start);
  if (!/^[ \t]*(- )?$/.test(src.slice(first, start))) return null;
  const nl = src.indexOf('\n', end > 0 && src[end - 1] === '\n' ? end - 1 : end);
  const last = nl === -1 ? src.length : nl + 1;
  if (!/^[ \t]*(#[^\n]*)?\r?\n?$/.test(src.slice(end, last))) return null;
  const indent = src.slice(first, start).match(/^[ \t]*/)![0];
  let from = first;
  while (from > 0) {
    const prev = lineStart(src, from - 1);
    if (!new RegExp(`^${indent}#[^\\n]*\\r?\\n$`).test(src.slice(prev, from))) break;
    from = prev;
  }
  return [from, last];
}

/** Lines of a map entry (key through value). */
export function pairLines(src: string, key: AnyNode, value: AnyNode): Range | null {
  if (!key?.range) return null;
  const end = value?.range ? value.range[1] : key.range[1];
  return wholeLines(src, key.range[0], end);
}

/**
 * `source` without the service `name`, and without `depends_on` entries pointing at it in other services
 * (`dependants`). Lines are cut out of the file so everything else stays as it was; layouts that can't be
 * done for (flow style) are reformatted instead. A file with only `depends_on` entries pointing at it (e.g. an
 * override file) loses just those. Null when the file neither defines nor depends on the service.
 */
export function removeService(source: string, name: string): { content: string; dependants: string[] } | null {
  const doc = parseDocument(source);
  if (doc.errors.length) throw new Error(`The compose file is not valid YAML: ${doc.errors[0].message}`);
  const services = doc.get('services', true);
  if (!isMap(services)) return null;
  const defined = services.has(name);
  const dependants = dependantsOf(source, name);
  if (!defined && dependants.length === 0) return null;

  // Text ranges to cut, worked out on the untouched document.
  const cuts: (Range | null)[] = [];
  const pair = services.items.find((p) => isScalar(p.key) && p.key.value === name);
  if (pair) cuts.push(pairLines(source, pair.key as AnyNode, pair.value as AnyNode));
  for (const other of dependants) {
    const svc = services.get(other, true);
    const depsPair = isMap(svc) ? svc.items.find((p) => isScalar(p.key) && p.key.value === 'depends_on') : undefined;
    const deps = depsPair?.value;
    const matching = isSeq(deps)
      ? deps.items.filter((i) => isScalar(i) && i.value === name)
      : isMap(deps)
        ? deps.items.filter((p) => isScalar(p.key) && p.key.value === name)
        : [];
    const total = isSeq(deps) || isMap(deps) ? deps.items.length : 0;
    if (!depsPair || matching.length === 0) continue;
    if (matching.length === total) {
      cuts.push(pairLines(source, depsPair.key as AnyNode, deps as AnyNode)); // Nothing left: drop depends_on.
    } else if (isSeq(deps) && !deps.flow) {
      for (const item of matching) cuts.push((item as AnyNode)?.range ? wholeLines(source, (item as AnyNode)!.range![0], (item as AnyNode)!.range![1]) : null);
    } else if (isMap(deps) && !deps.flow) {
      for (const p of matching) cuts.push(pairLines(source, (p as { key: AnyNode }).key, (p as { value: AnyNode }).value));
    } else {
      cuts.push(null);
    }
  }

  // The same edit on the document: the fallback, and what the cut text must amount to.
  if (defined) doc.deleteIn(['services', name]);
  for (const other of dependants) {
    const deps = doc.getIn(['services', other, 'depends_on'], true);
    if (isSeq(deps)) deps.items = deps.items.filter((i) => !(isScalar(i) && i.value === name));
    if (isMap(deps)) deps.delete(name);
    if ((isSeq(deps) || isMap(deps)) && deps.items.length === 0) doc.deleteIn(['services', other, 'depends_on']);
  }
  const expected = JSON.stringify(doc.toJS());

  if (cuts.every((c): c is Range => c !== null)) {
    let src = source;
    for (const [from, to] of [...cuts].sort((a, b) => b[0] - a[0])) {
      src = src.slice(0, from) + src.slice(to);
      // Don't leave two blank lines (or a blank line at the end) where the cut was.
      // Also right after the key that opens the block (`services:`), where the first entry was cut.
      const prevBlank = from === 0 || /(^|\n)([ \t]*|[^\n#]*:[ \t]*(#[^\n]*)?)\r?\n$/.test(src.slice(0, from));
      const next = /^[ \t]*\r?\n/.exec(src.slice(from));
      if (prevBlank && next) src = src.slice(0, from) + src.slice(from + next[0].length);
      else if (prevBlank && from === src.length && from > 0) src = src.replace(/[ \t]*\r?\n$/, '');
    }
    const check = parseDocument(src);
    if (check.errors.length === 0 && JSON.stringify(check.toJS()) === expected) return { content: src, dependants };
  }
  const content = doc.toString(styleOf(source));
  return { content: source.includes('\r\n') ? content.replace(/\r?\n/g, '\r\n') : content, dependants };
}

/** Services `edited` defines that `original` doesn't. Throws a readable error if `edited` isn't valid YAML. */
export function newServices(original: string, edited: string): string[] {
  const doc = parseDocument(edited);
  if (doc.errors.length) throw new Error(`The compose file is not valid YAML: ${doc.errors[0].message}`);
  const before = new Set(serviceNames(original));
  return serviceNames(edited).filter((s) => !before.has(s));
}
