import { describe, expect, it, vi } from 'vitest';
import { deployFollowing, followState, followTarget } from './follow';
import type { PendingChanges } from './pending';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo } from './types';

const container = (Id: string, service: string): ContainerInfo =>
  ({ Id, State: 'running', Labels: { [COMPOSE_SERVICE_LABEL]: service } }) as unknown as ContainerInfo;

const pending = (changed: string[]): PendingChanges => ({ added: [], changed, removed: [], byNode: new Map(), placeholders: [] });

const web1 = container('web-1', 'web');
const web2 = container('web-2', 'web');
const db = container('db-1', 'db');

describe('followTarget', () => {
  it('waits for the new container, not another replica that was already there', async () => {
    const containers = [web1, web2, db];
    let follow: Parameters<typeof followTarget>[1] | undefined;
    await deployFollowing({
      selected: web1,
      containers,
      pending: pending(['web']),
      deploying: false,
      deploy: async () => true,
      follow: (f) => (follow = f),
      unfollow: () => undefined,
    });
    expect(follow).toBeDefined();
    expect(followTarget(containers, follow!)).toBeUndefined();
    const recreated = container('web-1b', 'web');
    expect(followTarget([web2, db, recreated], follow!)).toBe(recreated);
  });
});

describe('deployFollowing', () => {
  const base = { selected: web1, containers: [web1, db], pending: pending(['web']) };

  it('follows the selected container when the deploy recreates it', async () => {
    const follow = vi.fn();
    await deployFollowing({ ...base, deploying: false, deploy: async () => true, follow, unfollow: vi.fn() });
    expect(follow).toHaveBeenCalledTimes(1);
  });

  it('does not follow when its service is unchanged', async () => {
    const follow = vi.fn();
    await deployFollowing({ ...base, pending: pending(['db']), deploying: false, deploy: async () => true, follow, unfollow: vi.fn() });
    expect(follow).not.toHaveBeenCalled();
  });

  it('does not follow while another deploy is running (this one does nothing)', async () => {
    const follow = vi.fn();
    await deployFollowing({ ...base, deploying: true, deploy: async () => false, follow, unfollow: vi.fn() });
    expect(follow).not.toHaveBeenCalled();
  });

  it('stops following when the deploy fails', async () => {
    const unfollow = vi.fn();
    await deployFollowing({ ...base, deploying: false, deploy: async () => false, follow: vi.fn(), unfollow });
    expect(unfollow).toHaveBeenCalledTimes(1);
  });
});

describe('followState', () => {
  const follow = { service: 'web', replaced: 'web-1', existing: ['web-1'] };

  it('keeps the panel open on the selected container while following', () => {
    expect(followState(follow, 'web-1', true)).toEqual({ following: true, open: true, replacing: false });
  });

  it('marks it as replacing once the old container is gone, instead of showing its tabs', () => {
    expect(followState(follow, 'web-1', false)).toEqual({ following: true, open: true, replacing: true });
  });

  it('closes normally when not following', () => {
    expect(followState(null, 'web-1', false)).toEqual({ following: false, open: false, replacing: false });
    expect(followState(follow, 'db-1', false)).toEqual({ following: false, open: false, replacing: false });
  });
});
