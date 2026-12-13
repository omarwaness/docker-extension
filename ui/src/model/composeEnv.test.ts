import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { dollarHint, editServiceEnv, envChanges, pickEnvFile, rebaseDraft, serviceEnv, type EnvChange } from './composeEnv';

const FILE = `# Shop stack
services:
  web:
    image: nginx
    environment:
      PORT: 8080 # public port
      DEBUG: true
      DB_PASS: \${DB_PASS}
      FROM_SHELL:

  db:
    image: postgres:16
    environment:
      - POSTGRES_USER=shop
      - POSTGRES_PASSWORD=x=y
      - PGDATA

  cache:
    image: redis:7
`;

/** The file's other lines must be untouched: every line of `before` not in `changed` is still in `after`. */
const linesKept = (before: string, after: string, changed: string[]) => {
  const remaining = after.split('\n');
  for (const line of before.split('\n')) {
    if (changed.some((c) => line.includes(c))) continue;
    expect(remaining).toContain(line);
  }
};

const env = (content: string, service: string) => (parse(content) as { services: Record<string, { environment?: unknown }> }).services[service].environment;

describe('serviceEnv', () => {
  it('reads a map, values as written', () => {
    expect(serviceEnv(FILE, 'web')).toEqual({
      style: 'map',
      entries: [
        { key: 'PORT', value: '8080' },
        { key: 'DEBUG', value: 'true' },
        { key: 'DB_PASS', value: '${DB_PASS}' },
        { key: 'FROM_SHELL', value: null },
      ],
    });
  });

  it('reads a list, splitting at the first =', () => {
    expect(serviceEnv(FILE, 'db')).toEqual({
      style: 'list',
      entries: [
        { key: 'POSTGRES_USER', value: 'shop' },
        { key: 'POSTGRES_PASSWORD', value: 'x=y' },
        { key: 'PGDATA', value: null },
      ],
    });
  });

  it('has no style when the service has no environment, and is null for an unknown service', () => {
    expect(serviceEnv(FILE, 'cache')).toEqual({ style: null, entries: [] });
    expect(serviceEnv(FILE, 'nope')).toBeNull();
  });

  it('refuses what it cannot edit', () => {
    const dup = 'services:\n  a:\n    environment:\n      - A=1\n      - A=2\n';
    expect(serviceEnv(dup, 'a')?.unsupported).toMatch(/A is listed twice/);
    const block = 'services:\n  a:\n    environment:\n      CERT: |\n        line1\n        line2\n';
    expect(serviceEnv(block, 'a')?.unsupported).toMatch(/multi-line/);
    const nested = 'services:\n  a:\n    environment:\n      A:\n        b: 1\n';
    expect(serviceEnv(nested, 'a')?.unsupported).toMatch(/not plain text/);
  });

  it('throws on invalid YAML', () => {
    expect(() => serviceEnv('services: [', 'a')).toThrow(/not valid YAML/);
  });
});

describe('editServiceEnv in a map', () => {
  it('changes one value and nothing else', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'set', key: 'PORT', value: '9090', from: 'PORT' }]);
    expect(out).toContain('      PORT: "9090" # public port\n');
    linesKept(FILE, out, ['PORT: 8080']);
    expect(env(out, 'web')).toMatchObject({ PORT: '9090', DB_PASS: '${DB_PASS}' });
  });

  it('adds at the keys’ indentation, after the last one', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'set', key: 'TZ', value: 'UTC' }]);
    expect(out).toContain('      FROM_SHELL:\n      TZ: UTC\n');
    linesKept(FILE, out, []);
  });

  it('removes one entry', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'remove', key: 'DEBUG' }]);
    expect(out).not.toContain('DEBUG');
    linesKept(FILE, out, ['DEBUG']);
  });

  it('drops environment: when the last entry goes', () => {
    const file = 'services:\n  a:\n    image: x\n    environment:\n      A: 1\n  b:\n    image: y\n';
    expect(editServiceEnv(file, 'a', [{ op: 'remove', key: 'A' }])).toBe('services:\n  a:\n    image: x\n  b:\n    image: y\n');
  });

  it('renames a key in place', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'set', key: 'HTTP_PORT', value: '8080', from: 'PORT' }]);
    expect(out).toContain('      HTTP_PORT: 8080 # public port\n');
    linesKept(FILE, out, ['PORT: 8080']);
    expect(Object.keys(env(out, 'web') as object)).toEqual(['HTTP_PORT', 'DEBUG', 'DB_PASS', 'FROM_SHELL']);
  });

  it('chains and swaps renames without mixing up values', () => {
    const file = 'services:\n  a:\n    environment:\n      A: "1"\n      B: "2"\n';
    const chain = envChanges(
      [{ key: 'A', value: '1' }, { key: 'B', value: '2' }],
      [{ key: 'B', value: '1', from: 'A' }, { key: 'C', value: '2', from: 'B' }],
    );
    expect(editServiceEnv(file, 'a', chain)).toBe('services:\n  a:\n    environment:\n      B: "1"\n      C: "2"\n');
    const swap = envChanges(
      [{ key: 'A', value: '1' }, { key: 'B', value: '2' }],
      [{ key: 'B', value: '1', from: 'A' }, { key: 'A', value: '2', from: 'B' }],
    );
    expect(editServiceEnv(file, 'a', swap)).toBe('services:\n  a:\n    environment:\n      B: "1"\n      A: "2"\n');
  });

  it('gives a bare key a value, and takes it away', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'set', key: 'FROM_SHELL', value: 'set', from: 'FROM_SHELL' }]);
    expect(out).toContain('      FROM_SHELL: set\n');
    const back = editServiceEnv(out, 'web', [{ op: 'set', key: 'FROM_SHELL', value: null, from: 'FROM_SHELL' }]);
    expect(back).toBe(FILE);
  });

  it('leaves ${...} values as written and writes new ones raw', () => {
    const out = editServiceEnv(FILE, 'web', [{ op: 'set', key: 'OTHER', value: '${HOME:-/root}' }]);
    expect(out).toContain('      DB_PASS: ${DB_PASS}\n');
    expect(env(out, 'web')).toMatchObject({ OTHER: '${HOME:-/root}' });
  });

  it('quotes values YAML would read as something else', () => {
    const values = ['yes', 'on', '0123', '', 'a: b', ' x', '#tag', 'null', '1.5'];
    const changes: EnvChange[] = values.map((value, i) => ({ op: 'set', key: `V${i}`, value }));
    const out = editServiceEnv(FILE, 'web', changes);
    const result = env(out, 'web') as Record<string, unknown>;
    values.forEach((value, i) => expect(result[`V${i}`]).toBe(value));
  });

  it('keeps CRLF line endings', () => {
    const crlf = FILE.replace(/\n/g, '\r\n');
    const out = editServiceEnv(crlf, 'web', [{ op: 'set', key: 'TZ', value: 'UTC' }, { op: 'remove', key: 'DEBUG' }]);
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
    expect(env(out, 'web')).toMatchObject({ TZ: 'UTC' });
  });

  it('reformats a flow-style environment but keeps the data', () => {
    const file = 'services:\n  a:\n    image: x\n    environment: {A: 1, B: two}\n';
    const out = editServiceEnv(file, 'a', [{ op: 'set', key: 'B', value: 'three', from: 'B' }]);
    expect(env(out, 'a')).toEqual({ A: 1, B: 'three' });
  });
});

describe('editServiceEnv in a list', () => {
  it('changes an item and keeps list style', () => {
    const out = editServiceEnv(FILE, 'db', [{ op: 'set', key: 'POSTGRES_USER', value: 'admin', from: 'POSTGRES_USER' }]);
    expect(out).toContain('      - POSTGRES_USER=admin\n');
    linesKept(FILE, out, ['POSTGRES_USER']);
  });

  it('adds at the dash column, both indent styles', () => {
    const out = editServiceEnv(FILE, 'db', [{ op: 'set', key: 'TZ', value: 'UTC' }]);
    expect(out).toContain('      - PGDATA\n      - TZ=UTC\n');
    const flush = 'services:\n  a:\n    environment:\n    - A=1\n';
    expect(editServiceEnv(flush, 'a', [{ op: 'set', key: 'B', value: '2' }])).toBe('services:\n  a:\n    environment:\n    - A=1\n    - B=2\n');
  });

  it('removes an item, and renames one', () => {
    const out = editServiceEnv(FILE, 'db', [
      { op: 'remove', key: 'PGDATA' },
      { op: 'set', key: 'PG_USER', value: 'shop', from: 'POSTGRES_USER' },
    ]);
    expect(env(out, 'db')).toEqual(['PG_USER=shop', 'POSTGRES_PASSWORD=x=y']);
    linesKept(FILE, out, ['PGDATA', 'POSTGRES_USER']);
  });
});

describe('editServiceEnv without environment', () => {
  it('creates it as a map in the file’s indentation', () => {
    const out = editServiceEnv(FILE.replace(/\n      - /g, '\n      DB_'), 'cache', [{ op: 'set', key: 'FOO', value: 'bar' }]);
    expect(out).toContain('  cache:\n    image: redis:7\n    environment:\n      FOO: bar\n');
  });

  it('creates it as a list when the file uses lists, with 4-space indentation', () => {
    const file = 'services:\n    a:\n        image: x\n        environment:\n            - A=1\n    b:\n        image: y\n';
    const out = editServiceEnv(file, 'b', [{ op: 'set', key: 'B', value: '2' }]);
    expect(out).toBe(`${file}        environment:\n            - B=2\n`);
  });

  it('throws for a missing service or an environment it cannot edit', () => {
    expect(() => editServiceEnv(FILE, 'nope', [])).toThrow(/doesn't define the service "nope"/);
    const dup = 'services:\n  a:\n    environment:\n      - A=1\n      - A=2\n';
    expect(() => editServiceEnv(dup, 'a', [{ op: 'remove', key: 'A' }])).toThrow(/can't be edited here/);
  });
});

describe('pickEnvFile', () => {
  const base = { path: 'compose.yaml', source: 'services:\n  web:\n    image: nginx\n' };
  it('takes the only file', () => {
    expect(pickEnvFile([base], 'web')).toEqual({ path: 'compose.yaml' });
  });
  it('takes the last file that sets environment for the service', () => {
    const override = { path: 'override.yaml', source: 'services:\n  web:\n    environment:\n      A: 1\n' };
    expect(pickEnvFile([base, override], 'web')).toEqual({ path: 'override.yaml' });
  });
  it('takes the defining file when no file sets environment', () => {
    const override = { path: 'override.yaml', source: 'services:\n  web:\n    ports: ["80:80"]\n' };
    expect(pickEnvFile([base, override], 'web')).toEqual({ path: 'compose.yaml' });
  });
  it('gives a reason when no file defines the service', () => {
    expect(pickEnvFile([base], 'db')).toHaveProperty('reason', expect.stringMatching(/included file/));
  });
});

describe('envChanges and rebaseDraft', () => {
  const before = [
    { key: 'A', value: '1' },
    { key: 'B', value: null },
    { key: 'C', value: '3' },
  ];
  const rows = before.map((e) => ({ ...e, from: e.key }));

  it('finds no changes in an untouched draft, ignoring empty rows', () => {
    expect(envChanges(before, [...rows, { key: '', value: '' }])).toEqual([]);
  });

  it('finds edits, renames, removals and additions', () => {
    const draft = [
      { key: 'A', value: '2', from: 'A' },
      { key: 'BB', value: null, from: 'B' },
      { key: 'D', value: '4' },
    ];
    expect(envChanges(before, draft)).toEqual([
      { op: 'remove', key: 'C' },
      { op: 'set', key: 'A', value: '2', from: 'A' },
      { op: 'set', key: 'BB', value: null, from: 'B' },
      { op: 'set', key: 'D', value: '4' },
    ]);
  });

  it('treats a removed and re-added name as an edit', () => {
    const draft = [rows[1], rows[2], { key: 'A', value: '9' }];
    expect(envChanges(before, draft)).toEqual([{ op: 'set', key: 'A', value: '9', from: 'A' }]);
  });

  it('re-applies changes to a file that changed meanwhile', () => {
    const changes = envChanges(before, [{ key: 'A', value: '2', from: 'A' }, rows[1], { key: 'D', value: '4' }]);
    const changedOnDisk = [{ key: 'A', value: '1' }, { key: 'B', value: null }, { key: 'C', value: '3' }, { key: 'E', value: '5' }];
    expect(rebaseDraft(changedOnDisk, changes)).toEqual([
      { key: 'A', value: '2', from: 'A' },
      { key: 'B', value: null, from: 'B' },
      { key: 'E', value: '5', from: 'E' },
      { key: 'D', value: '4' },
    ]);
  });

  it('re-applies chained renames to the right entries', () => {
    const entries = [{ key: 'A', value: '1' }, { key: 'B', value: '2' }];
    const changes = envChanges(entries, [{ key: 'B', value: '1', from: 'A' }, { key: 'C', value: '2', from: 'B' }]);
    expect(rebaseDraft(entries, changes)).toEqual([
      { key: 'B', value: '1', from: 'A' },
      { key: 'C', value: '2', from: 'B' },
    ]);
  });

  it('adds an edit whose entry is gone from the file', () => {
    expect(rebaseDraft([], [{ op: 'set', key: 'AA', value: '1', from: 'A' }])).toEqual([{ key: 'AA', value: '1' }]);
  });
});

describe('dollarHint', () => {
  it('hints only for a $ Compose would substitute', () => {
    expect(dollarHint('pa$word')).toBeDefined();
    expect(dollarHint('${X}')).toBeDefined();
    expect(dollarHint('pa$$word')).toBeUndefined();
    expect(dollarHint('plain')).toBeUndefined();
    expect(dollarHint(null)).toBeUndefined();
  });
});
