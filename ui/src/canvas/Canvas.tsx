import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Background,
  ReactFlow,
  useNodesState,
  type NodeMouseHandler,
  type NodeTypes,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTheme } from '@mui/material';
import type { ContainerInfo } from '../model/types';
import { buildGraph, FIT_VIEW_OPTIONS, GRID, positionKey, type CanvasNode, type SavedPositions } from './buildGraph';
import { CanvasControls } from './CanvasControls';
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
}

export function Canvas({ projectId, containers, selectedId, onSelect }: CanvasProps) {
  const theme = useTheme();
  const wrapper = useRef<HTMLDivElement>(null);
  // Initial nodes are built synchronously so `fitView` sees them on mount.
  const [initialNodes] = useState(() =>
    withSelection(buildGraph(projectId, containers, loadPositions()), selectedId),
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes);

  // Rebuild when containers change.
  useEffect(() => {
    setNodes(withSelection(buildGraph(projectId, containers, loadPositions()), selectedId));
    // selectedId is applied by the effect below; rebuilding on it would be wasted work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, containers, setNodes]);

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
      <ReactFlow
        nodes={nodes}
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
        <CanvasControls />
        <FocusOnSelect selectedId={selectedId} wrapper={wrapper} />
      </ReactFlow>
    </div>
  );
}
