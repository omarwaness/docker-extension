import type { PendingChanges } from './pending';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo } from './types';

/**
 * A deploy recreating the selected container (`replaced`): the details panel follows its replacement. `existing`
 * are the service's containers when the deploy started (other replicas, one-off `compose run` containers), which
 * are not the replacement.
 */
export interface Follow {
  service: string;
  replaced: string;
  existing: string[];
}

/** The container that replaced the followed one, once it exists. */
export function followTarget(containers: ContainerInfo[], follow: Follow): ContainerInfo | undefined {
  return containers.find((c) => c.Labels?.[COMPOSE_SERVICE_LABEL] === follow.service && !follow.existing.includes(c.Id));
}

/**
 * The details panel while following: it stays `open` on the selected container, and is `replacing` once that
 * container is gone and its replacement isn't there yet (its tabs would show a container that no longer exists).
 */
export function followState(follow: Follow | null, selectedId: string | null, selectedExists: boolean) {
  const following = !!follow && follow.replaced === selectedId;
  return { following, open: selectedExists || following, replacing: following && !selectedExists };
}

interface DeployFollowing {
  selected: ContainerInfo | undefined;
  /** The project's containers. */
  containers: ContainerInfo[];
  pending: PendingChanges | null;
  /** A deploy is already running (so this one does nothing). */
  deploying: boolean;
  /** Resolves to whether the deploy succeeded. */
  deploy: () => Promise<boolean>;
  follow: (f: Follow) => void;
  unfollow: () => void;
}

/** Deploys, following the selected container if the deploy recreates it; stops following if the deploy fails. */
export async function deployFollowing({ selected, containers, pending, deploying, deploy, follow, unfollow }: DeployFollowing): Promise<void> {
  const service = selected?.Labels?.[COMPOSE_SERVICE_LABEL];
  const following = !deploying && !!selected && !!service && !!pending?.changed.includes(service);
  if (following) {
    const existing = containers.filter((c) => c.Labels?.[COMPOSE_SERVICE_LABEL] === service).map((c) => c.Id);
    follow({ service: service!, replaced: selected!.Id, existing });
  }
  const ok = await deploy();
  if (following && !ok) unfollow();
}
