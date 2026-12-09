import type { Node, XYPosition } from '@xyflow/react';
import { containerName } from '../model/projects';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo } from '../model/types';

export type ContainerNodeData = { container: ContainerInfo; title: string; name: string };
export type ContainerNode = Node<ContainerNodeData, 'container'>;
export type CanvasNode = ContainerNode;

/** Saved positions, keyed by `positionKey`. */
export type SavedPositions = Record<string, XYPosition>;

// Every size is a multiple of GRID so nodes sit on the background dots.
export const GRID = 20;
export const CARD_WIDTH = 240; // 12 grid steps = 13 dots across
export const CARD_HEIGHT = 140;
const GAP = GRID * 2;
/** Fitting never zooms past 100%, so a project with one or two containers isn't blown up. */
export const FIT_VIEW_OPTIONS = { maxZoom: 1, padding: 0.2 };
const COLUMNS = 3;
const MANY = 12; // above this, lay out roughly square instead of 3 columns

export const positionKey = (projectId: string, node: CanvasNode) => `${projectId}/${node.data.name}`;

const snap = (p: XYPosition): XYPosition => ({
  x: Math.round(p.x / GRID) * GRID,
  y: Math.round(p.y / GRID) * GRID,
});

/**
 * Builds React Flow nodes for one project's containers, laid out in a grid.
 * Saved positions (from user drags) override the computed layout.
 */
export function buildGraph(projectId: string, containers: ContainerInfo[], saved: SavedPositions): CanvasNode[] {
  const columns = containers.length > MANY ? Math.ceil(Math.sqrt(containers.length)) : COLUMNS;
  return containers
    .map((c) => {
      const name = containerName(c);
      return { c, name, title: c.Labels?.[COMPOSE_SERVICE_LABEL] || name };
    })
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(({ c, name, title }, i) => ({
      id: c.Id,
      type: 'container' as const,
      position: snap(
        saved[`${projectId}/${name}`] ?? {
          x: (i % columns) * (CARD_WIDTH + GAP),
          y: Math.floor(i / columns) * (CARD_HEIGHT + GAP),
        },
      ),
      data: { container: c, title, name },
    }));
}
