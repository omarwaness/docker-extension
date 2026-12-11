import { Graph, layout } from '@dagrejs/dagre';
import { MarkerType, type Edge, type Node, type XYPosition } from '@xyflow/react';
import type { PendingKind } from '../model/pending';
import { containerName } from '../model/projects';
import {
  COMPOSE_DEPENDS_ON_LABEL,
  COMPOSE_PROJECT_LABEL,
  COMPOSE_SERVICE_LABEL,
  parseDependsOn,
  type ContainerInfo,
} from '../model/types';

/** A named volume mounted into a container, as shown in the strip under its card. */
export type NodeVolume = {
  /** Docker's volume name, used to look up its size. */
  name: string;
  /** What the card shows: the Compose volume name without the project prefix, or the mount path if anonymous. */
  label: string;
  destination: string;
};

export type ContainerNodeData = {
  container: ContainerInfo;
  title: string;
  name: string;
  volumes: NodeVolume[];
  /** Set when the node differs from the compose files (see `pendingChanges`). */
  pending?: PendingKind;
};
export type ContainerNode = Node<ContainerNodeData, 'container'>;
export type CanvasNode = ContainerNode;
export type CanvasEdge = Edge;

/** Saved positions, keyed by `positionKey`. */
export type SavedPositions = Record<string, XYPosition>;

// Every size is a multiple of GRID so nodes sit on the background dots.
export const GRID = 20;
export const CARD_WIDTH = 240; // 12 grid steps = 13 dots across
export const CARD_HEIGHT = 140;
export const VOLUME_ROW = GRID * 2;
const GAP = GRID * 2;
/** Fitting never zooms past 100%, so a project with one or two containers isn't blown up. */
export const FIT_VIEW_OPTIONS = { maxZoom: 1, padding: 0.2 };
const COLUMNS = 3;
const MANY = 12; // above this, lay out roughly square instead of 3 columns

export const positionKey = (projectId: string, node: CanvasNode) => `${projectId}/${node.data.name}`;
export const nodeHeight = (volumes: NodeVolume[]) => CARD_HEIGHT + volumes.length * VOLUME_ROW;

const snap = (p: XYPosition): XYPosition => ({
  x: Math.round(p.x / GRID) * GRID,
  y: Math.round(p.y / GRID) * GRID,
});

const ANONYMOUS = /^[0-9a-f]{64}$/;

function nodeVolumes(c: ContainerInfo): NodeVolume[] {
  const prefix = `${c.Labels?.[COMPOSE_PROJECT_LABEL] ?? ''}_`;
  return (c.Mounts ?? [])
    .filter((m) => m.Type === 'volume' && m.Name)
    .map((m) => {
      const name = m.Name!;
      const label = ANONYMOUS.test(name)
        ? m.Destination
        : prefix !== '_' && name.startsWith(prefix)
          ? name.slice(prefix.length)
          : name;
      return { name, label, destination: m.Destination };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** One arrow per depends_on pair, from the dependency to the container that needs it (every replica). */
function buildEdges(containers: ContainerInfo[]): CanvasEdge[] {
  const byService = new Map<string, ContainerInfo[]>();
  for (const c of containers) {
    const service = c.Labels?.[COMPOSE_SERVICE_LABEL];
    if (service) byService.set(service, [...(byService.get(service) ?? []), c]);
  }
  const edges: CanvasEdge[] = [];
  for (const c of containers) {
    for (const service of parseDependsOn(c.Labels?.[COMPOSE_DEPENDS_ON_LABEL])) {
      for (const dep of byService.get(service) ?? []) {
        if (dep.Id === c.Id) continue;
        edges.push({
          id: `${dep.Id}->${c.Id}`,
          source: dep.Id,
          target: c.Id,
          markerEnd: { type: MarkerType.ArrowClosed },
        });
      }
    }
  }
  return edges;
}

/** Top-left positions from dagre, flowing left to right. */
function dagrePositions(nodes: { id: string; height: number }[], edges: CanvasEdge[]): Map<string, XYPosition> {
  const g = new Graph();
  g.setGraph({ rankdir: 'LR', nodesep: GRID * 2, ranksep: GRID * 4 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: CARD_WIDTH, height: n.height });
  for (const e of edges) g.setEdge(e.source, e.target);
  layout(g);
  return new Map(
    nodes.map((n) => {
      const { x, y } = g.node(n.id);
      return [n.id, { x: x - CARD_WIDTH / 2, y: y - n.height / 2 }];
    }),
  );
}

/**
 * Builds React Flow nodes and dependency edges for one project's containers. With dependencies the
 * layout comes from dagre; without any it is a plain grid. Saved positions (from user drags) win.
 * `pending` marks nodes (by container ID) that differ from the compose files.
 */
export function buildGraph(
  projectId: string,
  containers: ContainerInfo[],
  saved: SavedPositions,
  pending?: Map<string, PendingKind>,
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const edges = buildEdges(containers);
  const items = containers
    .map((c) => {
      const name = containerName(c);
      const volumes = nodeVolumes(c);
      return { c, name, title: c.Labels?.[COMPOSE_SERVICE_LABEL] || name, volumes, height: nodeHeight(volumes) };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  const auto = edges.length > 0 ? dagrePositions(items.map((i) => ({ id: i.c.Id, height: i.height })), edges) : null;
  const columns = items.length > MANY ? Math.ceil(Math.sqrt(items.length)) : COLUMNS;
  // Grid rows are as tall as their tallest card.
  const rowTops: number[] = [0];
  items.forEach((item, i) => {
    const row = Math.floor(i / columns);
    rowTops[row + 1] = Math.max(rowTops[row + 1] ?? 0, rowTops[row] + item.height + GAP);
  });

  const nodes = items.map(({ c, name, title, volumes }, i) => ({
    id: c.Id,
    type: 'container' as const,
    position: snap(
      saved[`${projectId}/${name}`] ??
        auto?.get(c.Id) ?? { x: (i % columns) * (CARD_WIDTH + GAP), y: rowTops[Math.floor(i / columns)] },
    ),
    data: { container: c, title, name, volumes, pending: pending?.get(c.Id) },
  }));
  return { nodes, edges };
}
