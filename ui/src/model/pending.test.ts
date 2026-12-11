import { describe, expect, it } from 'vitest';
import type { ComposeState } from '../api/docker';
import { COMPOSE_CONFIG_HASH_LABEL, isPlaceholder, pendingChanges, pendingCount } from './pending';
import { COMPOSE_DEPENDS_ON_LABEL, COMPOSE_SERVICE_LABEL, type ContainerInfo } from './types';

const container = (id: string, service: string, hash: string): ContainerInfo => ({
  Id: id,
  Image: `${service}:latest`,
  State: 'running',
  Status: 'Up',
  Ports: null,
  Names: [`/shop-${service}-1`],
  Labels: { [COMPOSE_SERVICE_LABEL]: service, [COMPOSE_CONFIG_HASH_LABEL]: hash },
});

describe('pendingChanges', () => {
  const state: ComposeState = {
    hashes: new Map([
      ['web', 'h-web'],
      ['db', 'h-db-new'],
      ['cache', 'h-cache'],
    ]),
    services: {
      cache: {
        image: 'redis:7',
        ports: [{ target: 6379, published: '6380' }, { target: 9000 }],
        depends_on: { db: { condition: 'service_healthy' } },
      },
    },
  } as ComposeState;
  const containers = [container('c1', 'web', 'h-web'), container('c2', 'db', 'h-db-old'), container('c3', 'old', 'h')];
  const result = pendingChanges('shop', containers, state);

  it('sorts services into added, changed and removed', () => {
    expect(result.added).toEqual(['cache']);
    expect(result.changed).toEqual(['db']);
    expect(result.removed).toEqual(['old']);
    expect(pendingCount(result)).toBe(3);
  });

  it('marks nodes by container ID and placeholder ID', () => {
    expect(result.byNode.get('c1')).toBeUndefined();
    expect(result.byNode.get('c2')).toBe('changed');
    expect(result.byNode.get('c3')).toBe('removed');
    expect(result.byNode.get('pending:cache')).toBe('added');
  });

  it('builds a placeholder container for an added service', () => {
    const [p] = result.placeholders;
    expect(isPlaceholder(p.Id)).toBe(true);
    expect(p.Image).toBe('redis:7');
    expect(p.Names).toEqual(['/shop-cache-1']);
    expect(p.Ports).toEqual([{ PrivatePort: 6379, PublicPort: 6380, Type: 'tcp' }]);
    expect(p.Labels?.[COMPOSE_DEPENDS_ON_LABEL]).toBe('db:service_healthy:false');
  });

  it('finds nothing when everything matches', () => {
    const same = pendingChanges('shop', [container('c1', 'web', 'h-web')], {
      hashes: new Map([['web', 'h-web']]),
      services: {},
    });
    expect(pendingCount(same)).toBe(0);
  });
});
