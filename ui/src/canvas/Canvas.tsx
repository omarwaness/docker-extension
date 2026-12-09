import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  Background,
  ReactFlow,
  useNodesState,
  type NodeTypes,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTheme } from '@mui/material';
import type { ContainerInfo } from '../model/types';
import { buildGraph, GRID, positionKey, type CanvasNode, type SavedPositions } from './buildGraph';
import { CanvasControls } from './CanvasControls';
import { ContainerNode } from './ContainerNode';
import { ProjectGroupNode } from './ProjectGroupNode';

// Defined outside the component so React Flow doesn't re-register node types on every render.
const nodeTypes: NodeTypes = { container: ContainerNode, projectGroup: ProjectGroupNode };

const STORAGE_KEY = 'canvas-positions-v1';
const DOT_SIZE = 1;

function loadPositions(): SavedPositions {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function Canvas({ containers }: { containers: ContainerInfo[] }) {
  const theme = useTheme();
  // Initial nodes are built synchronously so `fitView` sees them on mount.
  const [initialNodes] = useState(() => buildGraph(containers, loadPositions()));
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes);

  // Rebuild when containers change, keeping the current selection.
  useEffect(() => {
    setNodes((prev) => {
      const selected = new Set(prev.filter((n) => n.selected).map((n) => n.id));
      return buildGraph(containers, loadPositions()).map((n) =>
        selected.has(n.id) ? { ...n, selected: true } : n,
      );
    });
  }, [containers, setNodes]);

  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback((_event, _node, dragged) => {
    const positions = loadPositions();
    for (const n of dragged) positions[positionKey(n)] = n.position;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
  }, []);

  // Point React Flow's built-in colors at Docker Desktop's theme instead of its own grays.
  const themeVars = {
    '--xy-background-color': theme.palette.background.default,
    '--xy-background-pattern-dots-color': theme.palette.text.disabled,
  } as CSSProperties;

  return (
    <ReactFlow
      nodes={nodes}
      onNodesChange={onNodesChange}
      onNodeDragStop={onNodeDragStop}
      nodeTypes={nodeTypes}
      forceColorMode={theme.palette.mode}
      style={themeVars}
      snapToGrid
      snapGrid={[GRID, GRID]}
      nodesConnectable={false}
      deleteKeyCode={null}
      minZoom={0.2}
      fitView
      proOptions={{ hideAttribution: true }}
    >
      {/* React Flow draws dots half a gap off the grid; this offset puts them on multiples of GRID. */}
      <Background gap={GRID} size={DOT_SIZE} offset={DOT_SIZE / 2 - GRID / 2} />
      <CanvasControls />
    </ReactFlow>
  );
}
