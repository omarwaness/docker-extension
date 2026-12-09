import { useEffect, useRef, type RefObject } from 'react';
import { useReactFlow, type Viewport } from '@xyflow/react';
import { panelWidthFor } from '../panel/ServicePanel';
import { CARD_HEIGHT, CARD_WIDTH, type CanvasNode } from './buildGraph';

const DURATION = 400; // ms; roughly matches the panel's slide-in

/**
 * When a node is selected, pans it to the middle of the canvas area the details panel leaves
 * uncovered; when the selection is cleared, pans back to where the user was. Switching between
 * nodes while the panel is open keeps the original viewport to return to.
 * Must be rendered inside <ReactFlow>.
 */
export function FocusOnSelect({ selectedId, wrapper }: { selectedId: string | null; wrapper: RefObject<HTMLElement> }) {
  const { getViewport, setViewport, getInternalNode } = useReactFlow<CanvasNode>();
  const saved = useRef<Viewport | null>(null);

  useEffect(() => {
    if (!selectedId) {
      if (saved.current) setViewport(saved.current, { duration: DURATION });
      saved.current = null;
      return;
    }
    const node = getInternalNode(selectedId);
    const el = wrapper.current;
    if (!node || !el) return;

    const current = getViewport();
    if (!saved.current) saved.current = current;
    const { zoom } = current;
    const centerX = node.internals.positionAbsolute.x + (node.measured.width ?? CARD_WIDTH) / 2;
    const centerY = node.internals.positionAbsolute.y + (node.measured.height ?? CARD_HEIGHT) / 2;
    const visibleWidth = el.clientWidth - panelWidthFor(el.clientWidth);
    setViewport(
      { x: visibleWidth / 2 - centerX * zoom, y: el.clientHeight / 2 - centerY * zoom, zoom },
      { duration: DURATION },
    );
    // Only react to selection changes; the helpers from useReactFlow are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return null;
}
