import type { ReactNode } from 'react';
import { Box, Slide } from '@mui/material';
import { ErrorBoundary } from '../ErrorBoundary';
import type { PendingState } from '../hooks/usePendingChanges';
import type { useSelection } from '../hooks/useSelection';
import type { Project } from '../model/projects';
import { PANEL_CSS_WIDTH, ServicePanel } from '../panel/ServicePanel';
import { Canvas } from './Canvas';

interface CanvasViewProps {
  project: Project;
  selection: ReturnType<typeof useSelection>;
  pendingState: PendingState;
  /** Buttons in the canvas's top right corner. */
  topRight?: ReactNode;
}

/** A running project's canvas, with the selected container's details panel sliding in over it. */
export function CanvasView({ project, selection, pendingState, topRight }: CanvasViewProps) {
  return (
    <ErrorBoundary>
      <Canvas
        key={project.id}
        projectId={project.id}
        containers={project.containers}
        selectedId={selection.selectedId}
        onSelect={selection.selectNode}
        placeholders={pendingState.pending?.placeholders}
        pending={pendingState.pending?.byNode}
        topRight={topRight}
      />
      {/* Overlays the canvas rather than shrinking it, so the canvas viewport never jumps. */}
      <Slide direction="left" in={selection.open} mountOnEnter unmountOnExit>
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: PANEL_CSS_WIDTH,
            boxShadow: 2,
            zIndex: 10,
          }}
        >
          {selection.shown && (
            <ServicePanel
              container={selection.shown}
              onClose={selection.clearSelection}
              onReplaced={selection.onReplaced}
              replacing={selection.replacing}
              compose={
                pendingState.pending
                  ? {
                      pending: pendingState.pending.byNode.get(selection.shown.Id),
                      deploying: pendingState.deploying,
                      onSaved: pendingState.reload,
                      onDeploy: () => void pendingState.deploy(),
                    }
                  : undefined
              }
            />
          )}
        </Box>
      </Slide>
    </ErrorBoundary>
  );
}
