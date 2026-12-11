import type { ComposeState } from '../api/docker';
import { COMPOSE_PROJECT_LABEL, COMPOSE_SERVICE_LABEL, COMPOSE_DEPENDS_ON_LABEL, type ContainerInfo } from './types';

/** Compose stamps each container with a hash of its service's config; `compose config --hash` gives the file's. */
export const COMPOSE_CONFIG_HASH_LABEL = 'com.docker.compose.config-hash';

/**
 * How a canvas node differs from the compose files: `added` is in the files but has no container yet (a
 * placeholder node), `changed` has a container made from an older version, `removed` is no longer in the files.
 */
export type PendingKind = 'added' | 'changed' | 'removed';

export interface PendingChanges {
  added: string[];
  changed: string[];
  removed: string[];
  /** Kind per node id: container IDs, and `pending:<service>` for placeholders. */
  byNode: Map<string, PendingKind>;
  /** Stand-in containers for added services, so the canvas can draw them. */
  placeholders: ContainerInfo[];
}

export const PLACEHOLDER_PREFIX = 'pending:';
export const isPlaceholder = (id: string) => id.startsWith(PLACEHOLDER_PREFIX);

export const pendingCount = (p: PendingChanges) => p.added.length + p.changed.length + p.removed.length;

/** Compares the project's containers with what its compose files now define. */
export function pendingChanges(project: string, containers: ContainerInfo[], state: ComposeState): PendingChanges {
  const byNode = new Map<string, PendingKind>();
  const deployed = new Set<string>();
  const changed = new Set<string>();
  const removed = new Set<string>();
  for (const c of containers) {
    const service = c.Labels?.[COMPOSE_SERVICE_LABEL];
    if (!service) continue;
    deployed.add(service);
    const hash = state.hashes.get(service);
    if (hash === undefined) {
      removed.add(service);
      byNode.set(c.Id, 'removed');
    } else if (c.Labels?.[COMPOSE_CONFIG_HASH_LABEL] && c.Labels[COMPOSE_CONFIG_HASH_LABEL] !== hash) {
      changed.add(service);
      byNode.set(c.Id, 'changed');
    }
  }

  const added = [...state.hashes.keys()].filter((s) => !deployed.has(s));
  const placeholders = added.map((service): ContainerInfo => {
    const config = state.services[service] ?? {};
    const id = `${PLACEHOLDER_PREFIX}${service}`;
    byNode.set(id, 'added');
    return {
      Id: id,
      Image: config.image ?? '(built from a Dockerfile)',
      State: 'pending',
      Status: 'Not deployed',
      Ports: (config.ports ?? [])
        .filter((p) => p.published !== undefined && p.published !== '')
        .map((p) => ({ PrivatePort: p.target, PublicPort: Number(p.published), Type: p.protocol ?? 'tcp' })),
      // The name Compose will give the container, so a position dragged now is kept after deploying.
      Names: [`/${project}-${service}-1`],
      Labels: {
        [COMPOSE_PROJECT_LABEL]: project,
        [COMPOSE_SERVICE_LABEL]: service,
        [COMPOSE_DEPENDS_ON_LABEL]: Object.entries(config.depends_on ?? {})
          .map(([dep, d]) => `${dep}:${d.condition ?? 'service_started'}:${d.restart ?? false}`)
          .join(','),
      },
      Mounts: [],
    };
  });
  return { added, changed: [...changed], removed: [...removed], byNode, placeholders };
}
