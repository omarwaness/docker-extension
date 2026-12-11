import { describe, expect, it } from 'vitest';
import { createBody, emptySpec, enginePath, splitCommand, validate, type RunSpec } from './runSpec';

const spec = (over: Partial<RunSpec>): RunSpec => ({ ...emptySpec('nginx:latest'), ...over });

describe('splitCommand', () => {
  it('splits on spaces and keeps quoted parts together', () => {
    expect(splitCommand(`sh -c "echo hi there" 'a b'`)).toEqual(['sh', '-c', 'echo hi there', 'a b']);
  });
  it('returns nothing for a blank command', () => {
    expect(splitCommand('   ')).toEqual([]);
  });
});

describe('validate', () => {
  it('requires an image', () => {
    expect(validate(emptySpec(), new Set())).toHaveProperty('image');
  });

  it('accepts a minimal spec', () => {
    expect(validate(spec({}), new Set())).toEqual({});
  });

  it('rejects bad and taken names', () => {
    expect(validate(spec({ name: '-bad' }), new Set())).toHaveProperty('name');
    expect(validate(spec({ name: 'web' }), new Set(['web'])).name).toMatch(/already exists/);
  });

  it('checks ports, env keys and volumes but ignores empty rows', () => {
    const errors = validate(
      spec({
        ports: [
          { host: '', container: '' },
          { host: '70000', container: '80' },
          { host: '8080', container: '53/xyz' },
          { host: '', container: '53/udp' },
        ],
        env: [{ key: 'A B', value: '1' }, { key: '', value: '' }],
        volumes: [{ source: 'data', target: 'relative' }, { source: '', target: '/x' }],
      }),
      new Set(),
    );
    expect(Object.keys(errors).sort()).toEqual(
      ['env.0.key', 'ports.1.host', 'ports.2.container', 'volumes.0.target', 'volumes.1.source'].sort(),
    );
  });
});

describe('enginePath', () => {
  it('maps Windows paths into the Docker Desktop VM', () => {
    expect(enginePath('C:\\Users\\me\\data', true)).toBe('/run/desktop/mnt/host/c/Users/me/data');
    expect(enginePath('D:/code', true)).toBe('/run/desktop/mnt/host/d/code');
  });
  it('leaves other paths and volume names alone', () => {
    expect(enginePath('/home/me', true)).toBe('/home/me');
    expect(enginePath('data', true)).toBe('data');
    expect(enginePath('C:\\data', false)).toBe('C:\\data');
  });
});

describe('createBody', () => {
  it('builds an Engine API create body', () => {
    const body = createBody(
      spec({
        image: ' redis:7 ',
        ports: [{ host: '6380', container: '6379' }, { host: '', container: '53/udp' }],
        env: [{ key: 'A', value: '1' }, { key: '', value: 'ignored' }],
        volumes: [{ source: 'C:\\data', target: '/data' }, { source: 'cache', target: '/cache' }],
        restart: 'always',
        command: 'redis-server --appendonly yes',
      }),
      true,
    );
    expect(body).toEqual({
      Image: 'redis:7',
      Env: ['A=1'],
      Cmd: ['redis-server', '--appendonly', 'yes'],
      ExposedPorts: { '6379/tcp': {}, '53/udp': {} },
      HostConfig: {
        PortBindings: { '6379/tcp': [{ HostPort: '6380' }], '53/udp': [{ HostPort: '' }] },
        Binds: ['/run/desktop/mnt/host/c/data:/data', 'cache:/cache'],
        RestartPolicy: { Name: 'always' },
      },
    });
  });

  it('leaves Cmd out when there is no command', () => {
    expect(createBody(spec({}), false)).not.toHaveProperty('Cmd');
  });
});
