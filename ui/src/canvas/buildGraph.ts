import type { Node, XYPosition } from '@xyflow/react';
import { COMPOSE_PROJECT_LABEL, COMPOSE_SERVICE_LABEL, type ContainerInfo } from '../model/types';

export type ContainerNodeData = { container: ContainerInfo; title: string; name: string };
export type GroupNodeData = { project: string; count: number };
export type ContainerNode = Node<ContainerNodeData, 'container'>;
export type GroupNode = Node<GroupNodeData, 'projectGroup'>;
export type CanvasNode = ContainerNode | GroupNode;

/** Saved positions, keyed by `positionKey`. */
export type SavedPositions = Record<string, XYPosition>;

export const OTHER_PROJECT = 'Other containers';
// Every size is a multiple of GRID so nodes sit on the background dots.
export const GRID = 20;
export const CARD_WIDTH = 240; // 12 grid steps = 13 dots across
export const CARD_HEIGHT = 140;
export const GROUP_HEADER = 60;
const GAP = GRID;
const PADDING = GRID;
const HEADER = GROUP_HEADER;
const COLUMNS = 3;
const MAX_ROW_WIDTH = 1800;

export const groupId = (project: string) => `group:${project}`;
export const positionKey = (node: CanvasNode) =>
  node.type === 'projectGroup' ? groupId(node.data.project) : `${node.parentId}/${node.data.name}`;

const snap = (p: XYPosition): XYPosition => ({
  x: Math.round(p.x / GRID) * GRID,
  y: Math.round(p.y / GRID) * GRID,
});

export function containerName(c: ContainerInfo): string {
  return (c.Names?.[0] ?? c.Id.slice(0, 12)).replace(/^\//, '');
}

/** Groups containers by compose project; "Other containers" comes last. */
export function groupByProject(containers: ContainerInfo[]): [string, ContainerInfo[]][] {
  const groups = new Map<string, ContainerInfo[]>();
  for (const c of containers) {
    const project = c.Labels?.[COMPOSE_PROJECT_LABEL] || OTHER_PROJECT;
    groups.set(project, [...(groups.get(project) ?? []), c]);
  }
  return [...groups.entries()].sort(([a], [b]) =>
    a === OTHER_PROJECT ? 1 : b === OTHER_PROJECT ? -1 : a.localeCompare(b),
  );
}

/**
 * Builds React Flow nodes: one group node per project with its containers as children,
 * laid out in a grid. Saved positions (from user drags) override the computed layout.
 */
export function buildGraph(containers: ContainerInfo[], saved: SavedPositions): CanvasNode[] {
  const nodes: CanvasNode[] = [];
  let cursor = { x: 0, y: 0 };
  let rowHeight = 0;

  for (const [project, members] of groupByProject(containers)) {
    const gid = groupId(project);
    const children: ContainerNode[] = members
      .map((c) => {
        const name = containerName(c);
        return { c, name, title: c.Labels?.[COMPOSE_SERVICE_LABEL] || name };
      })
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(({ c, name, title }, i) => ({
        id: c.Id,
        type: 'container' as const,
        parentId: gid,
        extent: 'parent' as const,
        position: snap(
          saved[`${gid}/${name}`] ?? {
            x: PADDING + (i % COLUMNS) * (CARD_WIDTH + GAP),
            y: HEADER + Math.floor(i / COLUMNS) * (CARD_HEIGHT + GAP),
          },
        ),
        data: { container: c, title, name },
      }));

    // Big enough for the grid and for any card the user dragged further out.
    const columns = Math.min(members.length, COLUMNS);
    const rows = Math.ceil(members.length / COLUMNS);
    let width = PADDING * 2 + columns * CARD_WIDTH + (columns - 1) * GAP;
    let height = HEADER + PADDING + rows * CARD_HEIGHT + (rows - 1) * GAP;
    for (const child of children) {
      width = Math.max(width, child.position.x + CARD_WIDTH + PADDING);
      height = Math.max(height, child.position.y + CARD_HEIGHT + PADDING);
    }

    if (cursor.x > 0 && cursor.x + width > MAX_ROW_WIDTH) {
      cursor = { x: 0, y: cursor.y + rowHeight + GAP * 3 };
      rowHeight = 0;
    }
    nodes.push({
      id: gid,
      type: 'projectGroup',
      position: snap(saved[gid] ?? cursor),
      width,
      height,
      data: { project, count: members.length },
    });
    nodes.push(...children); // children must come after their parent
    cursor.x += width + GAP * 3;
    rowHeight = Math.max(rowHeight, height);
  }
  return nodes;
}
