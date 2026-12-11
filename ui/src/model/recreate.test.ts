import { describe, expect, it } from 'vitest';
import { parseEnv, recreateBody } from './recreate';
import type { ContainerInspect } from './types';

describe('parseEnv', () => {
  it('splits on the first = and keeps keys without one', () => {
    expect(parseEnv(['A=1', 'B=x=y', 'C', 'D='])).toEqual([
      { key: 'A', value: '1' },
      { key: 'B', value: 'x=y' },
      { key: 'C', value: '' },
      { key: 'D', value: '' },
    ]);
    expect(parseEnv(null)).toEqual([]);
  });
});

describe('recreateBody', () => {
  const inspect = {
    Image: 'sha256:abc',
    Config: {
      Hostname: 'abc123',
      Domainname: '',
      Image: 'postgres:16',
      Cmd: ['postgres'],
      Labels: { 'com.docker.compose.project': 'shop', 'com.docker.desktop.extension.api.version': '1', mine: 'yes' },
    },
    HostConfig: {
      NetworkMode: 'shop_default',
      Binds: ['/x:/y'],
      Mounts: [{ Type: 'tmpfs', Target: '/tmp' }],
      RestartPolicy: { Name: 'always' },
    },
    Mounts: [
      { Type: 'volume', Name: 'pgdata', Source: '/var/lib/docker/volumes/pgdata/_data', Destination: '/data', RW: true },
      { Type: 'bind', Source: '/host/init', Destination: '/init', RW: false },
    ],
    NetworkSettings: { Networks: { shop_default: {}, other: {} } },
  } as unknown as ContainerInspect;

  const body = recreateBody(
    inspect,
    [
      { key: 'PATH', value: '/usr/bin' },
      { key: 'POSTGRES_PASSWORD', value: 'secret' },
      { key: '', value: 'ignored' },
    ],
    ['PATH=/usr/bin'],
  ) as Record<string, any>;

  it('pins the image by ID and drops the old hostname', () => {
    expect(body.Image).toBe('sha256:abc');
    expect(body).not.toHaveProperty('Hostname');
    expect(body.Cmd).toEqual(['postgres']);
  });

  it('passes only variables that differ from the image', () => {
    expect(body.Env).toEqual(['POSTGRES_PASSWORD=secret']);
  });

  it('drops labels Compose and Docker Desktop manage', () => {
    expect(body.Labels).toEqual({ mine: 'yes' });
  });

  it('re-mounts volumes by name, binds, and tmpfs', () => {
    expect(body.HostConfig.Binds).toBeNull();
    expect(body.HostConfig.RestartPolicy).toEqual({ Name: 'always' });
    expect(body.HostConfig.Mounts).toEqual([
      { Type: 'tmpfs', Target: '/tmp' },
      { Type: 'volume', Source: 'pgdata', Target: '/data', ReadOnly: false },
      { Type: 'bind', Source: '/host/init', Target: '/init', ReadOnly: true },
    ]);
  });

  it('reconnects all networks, except in host network mode', () => {
    expect(Object.keys(body.NetworkingConfig.EndpointsConfig)).toEqual(['shop_default', 'other']);
    const host = recreateBody(
      { ...inspect, HostConfig: { ...inspect.HostConfig, NetworkMode: 'host' } } as ContainerInspect,
      [],
      [],
    ) as Record<string, any>;
    expect(host.NetworkingConfig).toEqual({ EndpointsConfig: {} });
  });
});
