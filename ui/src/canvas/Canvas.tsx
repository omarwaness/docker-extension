import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Background,
  MarkerType,
  Panel,
  ReactFlow,
  useNodesState,
  type NodeMouseHandler,
  type NodeTypes,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTheme } from '@mui/material';
import { useCanvasMetrics } from '../hooks/useCanvasMetrics';
import type { PendingKind } from '../model/pending';
import type { ContainerInfo } from '../model/types';
import {
  buildGraph,
  FIT_VIEW_OPTIONS,
  GRID,
  positionKey,
  type CanvasEdge,
  type CanvasNode,
  type SavedPositions,
} from './buildGraph';
import { CanvasControls } from './CanvasControls';
import { CanvasMetricsContext } from './CanvasMetrics';
import { ContainerNode } from './ContainerNode';
import { FocusOnSelect } from './FocusOnSelect';

// Defined outside the component so React Flow doesn't re-register node types on every render.
const nodeTypes: NodeTypes = { container: ContainerNode };

const STORAGE_KEY = 'canvas-positions-v2';
const DOT_SIZE = 1;

function loadPositions(): SavedPositions {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

const withSelection = (nodes: CanvasNode[], selectedId: string | null) =>
  nodes.map((n) => (n.selected === (n.id === selectedId) ? n : { ...n, selected: n.id === selectedId }));

interface CanvasProps {
  /** Positions are saved per project. Remount (key) when it changes so the view is fitted again. */
  projectId: string;
  containers: ContainerInfo[];
  /** The container whose details panel is open; its card is highlighted. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Shown in the canvas's top right corner, e.g. the Run container button. */
  topRight?: ReactNode;
  /** Stand-ins for services in the compose files that have no container yet, drawn faded. */
  placeholders?: ContainerInfo[];
  /** Nodes (by ID) that differ from the compose files. */
  pending?: Map<string, PendingKind>;
}

const NO_PLACEHOLDERS: ContainerInfo[] = [];

export function Canvas({
  projectId,
  containers,
  selectedId,
  onSelect,
  topRight,
  placeholders = NO_PLACEHOLDERS,
  pending,
}: CanvasProps) {
  const theme = useTheme();
  const wrapper = useRef<HTMLDivElement>(null);
  // Initial nodes are built synchronously so `fitView` sees them on mount.
  const [initial] = useState(() => buildGraph(projectId, [...containers, ...placeholders], loadPositions(), pending));
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(withSelection(initial.nodes, selectedId));
  // Edges only change when containers do: they can't be selected, dragged or deleted.
  const [edges, setEdges] = useState<CanvasEdge[]>(initial.edges);
  const metrics = useCanvasMetrics(containers);

  const rebuild = useCallback(
    (saved: SavedPositions) => {
      const graph = buildGraph(projectId, [...containers, ...placeholders], saved, pending);
      setNodes(withSelection(graph.nodes, selectedId));
      setEdges(graph.edges);
    },
    [projectId, containers, placeholders, pending, selectedId, setNodes],
  );

  // Rebuild when containers or pending changes do.
  useEffect(() => {
    rebuild(loadPositions());
    // selectedId is applied by the effect below; rebuilding on it would be wasted work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, containers, placeholders, pending]);

  /** Forgets this project's dragged positions and lays it out again. */
  const tidy = useCallback(() => {
    const positions = loadPositions();
    for (const key of Object.keys(positions)) if (key.startsWith(`${projectId}/`)) delete positions[key];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
    rebuild(positions);
  }, [projectId, rebuild]);

  // Edges of the selected container are drawn in the primary color, above the others.
  const styledEdges = useMemo(
    () =>
      edges.map((e) => {
        const highlighted = !!selectedId && (e.source === selectedId || e.target === selectedId);
        const color = highlighted ? theme.palette.primary.main : theme.palette.text.disabled;
        return {
          ...e,
          type: 'step', // right angles with sharp corners, not curves
          zIndex: highlighted ? 1 : 0,
          style: { stroke: color, strokeWidth: highlighted ? 2 : 1.5, strokeDasharray: '6 4' },
          markerEnd: { type: MarkerType.ArrowClosed, color },
        };
      }),
    [edges, selectedId, theme],
  );

  // Selection is owned by the parent, so closing the panel also unhighlights the card.
  useEffect(() => {
    setNodes((prev) => withSelection(prev, selectedId));
  }, [selectedId, setNodes]);

  const onNodeClick: NodeMouseHandler<CanvasNode> = useCallback(
    (_event, node) => onSelect(node.id),
    [onSelect],
  );
  const onPaneClick = useCallback(() => onSelect(null), [onSelect]);

  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback((_event, _node, dragged) => {
    const positions = loadPositions();
    for (const n of dragged) positions[positionKey(projectId, n)] = n.position;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
  }, [projectId]);

  // Point React Flow's built-in colors at Docker Desktop's theme instead of its own grays.
  const themeVars = {
    '--xy-background-color': theme.palette.background.default,
    '--xy-background-pattern-dots-color': theme.palette.text.disabled,
  } as CSSProperties;

  return (
    <div ref={wrapper} style={{ flex: 1, minWidth: 0 }}>
      <CanvasMetricsContext.Provider value={metrics}>
        <ReactFlow
          nodes={nodes}
          edges={styledEdges}
          edgesFocusable={false}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          // Selection comes from `selectedId`; don't let React Flow select on its own.
          elementsSelectable={false}
          nodeTypes={nodeTypes}
          forceColorMode={theme.palette.mode}
          style={themeVars}
          snapToGrid
          snapGrid={[GRID, GRID]}
          nodesConnectable={false}
          deleteKeyCode={null}
          minZoom={0.2}
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          proOptions={{ hideAttribution: true }}
        >
          {/* React Flow draws dots half a gap off the grid; this offset puts them on multiples of GRID. */}
          <Background gap={GRID} size={DOT_SIZE} offset={DOT_SIZE / 2 - GRID / 2} />
          <CanvasControls onTidy={tidy} />
          <FocusOnSelect selectedId={selectedId} wrapper={wrapper} />
          {topRight && <Panel position="top-right">{topRight}</Panel>}
        </ReactFlow>
      </CanvasMetricsContext.Provider>
    </div>
  );
}
