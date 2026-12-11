import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  addService,
  defaultServiceName,
  dependantsOf,
  newServices,
  parseServiceYaml,
  removeService,
  serviceFromSpec,
  serviceNames,
  serviceYaml,
  validateServiceName,
} from './composeEdit';
import { emptySpec } from './runSpec';

const FILE = `# Shop stack
services:
  web:
    image: nginx # front door
    depends_on:
      - db
      - cache

  db:
    image: postgres:16
    volumes:
      - pgdata:/var/lib/postgresql/data

  cache:
    image: redis:7
    depends_on:
      db:
        condition: service_started

volumes:
  pgdata:
`;

describe('service names', () => {
  it('validates', () => {
    expect(validateServiceName('', new Set())).toBe('Required');
    expect(validateServiceName('Web', new Set())).toMatch(/Lowercase/);
    expect(validateServiceName('web', new Set(['web']))).toMatch(/already/);
    expect(validateServiceName('web-2', new Set())).toBeUndefined();
  });

  it('derives a default from the image', () => {
    expect(defaultServiceName('bitnami/redis:7')).toBe('redis');
    expect(defaultServiceName('ghcr.io/Org/My_App@sha256:abc')).toBe('my_app');
    expect(defaultServiceName('---')).toBe('service');
  });
});

describe('serviceFromSpec / serviceYaml / parseServiceYaml', () => {
  const spec = {
    ...emptySpec(' postgres:16 '),
    ports: [{ host: '5433', container: '5432' }, { host: '', container: '' }],
    env: [{ key: 'POSTGRES_PASSWORD', value: 'yes' }],
    volumes: [
      { source: 'C:\\code\\shop\\init', target: '/docker-entrypoint-initdb.d' },
      { source: 'pgdata', target: '/var/lib/postgresql/data' },
    ],
    restart: 'unless-stopped' as const,
    dependsOn: ['cache'],
  };

  it('leaves out empty rows and defaults, and makes host paths relative to the project', () => {
    expect(serviceFromSpec(spec, 'c:\\code\\shop')).toEqual({
      image: 'postgres:16',
      ports: ['5433:5432'],
      environment: { POSTGRES_PASSWORD: 'yes' },
      volumes: ['./init:/docker-entrypoint-initdb.d', 'pgdata:/var/lib/postgresql/data'],
      restart: 'unless-stopped',
      depends_on: ['cache'],
    });
  });

  it('quotes ports and YAML 1.1 booleans, and round-trips', () => {
    const text = serviceYaml('db', serviceFromSpec(spec));
    expect(text).toContain('"5433:5432"');
    expect(text).toContain('POSTGRES_PASSWORD: "yes"');
    const { name, doc } = parseServiceYaml(text);
    expect(name).toBe('db');
    expect((doc.toJS() as Record<string, { image: string }>).db.image).toBe('postgres:16');
  });

  it('rejects text that is not exactly one service with an image', () => {
    expect(() => parseServiceYaml('a: [')).toThrow(/not valid/);
    expect(() => parseServiceYaml('a: {image: x}\nb: {image: y}')).toThrow(/exactly one/);
    expect(() => parseServiceYaml('a: x')).toThrow(/needs settings/);
    expect(() => parseServiceYaml('a:\n  ports: ["80"]')).toThrow(/needs an image/);
  });
});

describe('addService', () => {
  it('inserts the service without touching the rest of the file', () => {
    const { content, name } = addService(FILE, 'adminer:\n  image: adminer\n  ports:\n    - "8080:8080"\n');
    expect(name).toBe('adminer');
    // Everything that was there is still there, byte for byte.
    expect(content.startsWith(FILE.slice(0, FILE.indexOf('volumes:\n  pgdata')))).toBe(true);
    expect(content).toContain('# front door');
    expect(parse(content).services.adminer).toEqual({ image: 'adminer', ports: ['8080:8080'] });
    expect(serviceNames(content)).toEqual(['web', 'db', 'cache', 'adminer']);
  });

  it('declares new named volumes in the file’s own style', () => {
    const { content } = addService(FILE, 'mongo:\n  image: mongo\n  volumes:\n    - mongodata:/data/db\n');
    const doc = parse(content);
    expect(Object.keys(doc.volumes)).toEqual(['pgdata', 'mongodata']);
    expect(content).toMatch(/\n {2}mongodata:\n?$/); // bare, like `pgdata:`
  });

  it('creates services: and volumes: in an empty file', () => {
    const { content } = addService('', 'db:\n  image: postgres\n  volumes:\n    - data:/var/lib\n');
    expect(parse(content)).toEqual({ services: { db: { image: 'postgres', volumes: ['data:/var/lib'] } }, volumes: { data: {} } });
  });

  it('keeps CRLF line endings', () => {
    const { content } = addService(FILE.replace(/\n/g, '\r\n'), 'x:\n  image: x\n');
    expect(content).not.toMatch(/[^\r]\n/);
  });

  it('falls back to reformatting flow-style files', () => {
    const { content } = addService('services: {web: {image: nginx}}\n', 'db:\n  image: postgres\n');
    expect(parse(content).services).toEqual({ web: { image: 'nginx' }, db: { image: 'postgres' } });
  });

  it('refuses a duplicate service or invalid file', () => {
    expect(() => addService(FILE, 'web:\n  image: x\n')).toThrow(/already has a service/);
    expect(() => addService('services: [', 'x:\n  image: x\n')).toThrow(/not valid YAML/);
  });
});

describe('dependantsOf / removeService', () => {
  it('finds dependants in list and map syntax', () => {
    expect(dependantsOf(FILE, 'db').sort()).toEqual(['cache', 'web']);
    expect(dependantsOf(FILE, 'web')).toEqual([]);
  });

  it('cuts the service and the depends_on entries that point at it', () => {
    const result = removeService(FILE, 'db');
    expect(result?.dependants.sort()).toEqual(['cache', 'web']);
    const doc = parse(result!.content);
    expect(Object.keys(doc.services)).toEqual(['web', 'cache']);
    expect(doc.services.web.depends_on).toEqual(['cache']);
    expect(doc.services.cache.depends_on).toBeUndefined();
    // Untouched parts keep their comments.
    expect(result!.content).toContain('# Shop stack');
    expect(result!.content).toContain('# front door');
    expect(result!.content).not.toMatch(/\n\n\n/);
  });

  it('returns null when the file neither defines nor depends on the service', () => {
    expect(removeService(FILE, 'nope')).toBeNull();
  });

  it('removes only depends_on entries from a file that does not define the service', () => {
    const override = 'services:\n  web:\n    depends_on:\n      - db\n      - cache\n';
    const result = removeService(override, 'db');
    expect(parse(result!.content).services.web.depends_on).toEqual(['cache']);
  });
});

describe('newServices', () => {
  it('lists services added by an edit', () => {
    expect(newServices(FILE, FILE.replace('volumes:\n  pgdata', '  queue:\n    image: rabbitmq\n\nvolumes:\n  pgdata'))).toEqual([
      'queue',
    ]);
  });
  it('throws on invalid YAML', () => {
    expect(() => newServices(FILE, 'services: [')).toThrow(/not valid YAML/);
  });
});
