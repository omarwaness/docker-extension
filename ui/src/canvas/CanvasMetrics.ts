import { createContext, useContext } from 'react';
import type { CanvasMetrics } from '../hooks/useCanvasMetrics';

/**
 * Live stats and volume sizes for the nodes. Kept out of node data so a new sample re-renders the
 * cards without rebuilding the graph.
 */
export const CanvasMetricsContext = createContext<CanvasMetrics>({ stats: new Map(), volumeSizes: new Map() });

export const useCanvasMetricsContext = () => useContext(CanvasMetricsContext);
