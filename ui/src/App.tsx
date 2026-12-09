import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, CircularProgress, IconButton, Slide, Stack, Tooltip, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { Canvas } from './canvas/Canvas';
import { ErrorBoundary } from './ErrorBoundary';
import { useContainers } from './hooks/useContainers';
import { PANEL_CSS_WIDTH, ServicePanel } from './panel/ServicePanel';
import type { ContainerInfo } from './model/types';

export function App() {
  const { containers, loading, error, refresh } = useContainers();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = containers.find((c) => c.Id === selectedId);
  const closePanel = useCallback(() => setSelectedId(null), []);
  // Keeps the panel's content on screen while it slides out after closing.
  const lastSelected = useRef<ContainerInfo>();
  if (selected) lastSelected.current = selected;

  // The selected container was removed: close its panel.
  useEffect(() => {
    if (selectedId && !loading && !selected) setSelectedId(null);
  }, [selectedId, selected, loading]);

  let body: JSX.Element;
  if (loading) {
    body = <CircularProgress sx={{ m: 'auto' }} />;
  } else if (error && containers.length === 0) {
    body = <Alert severity="error" sx={{ m: 2 }}>Could not list containers: {error}</Alert>;
  } else if (containers.length === 0) {
    body = (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        No containers yet. Run one with <code>docker run</code> or <code>docker compose up</code>.
      </Typography>
    );
  } else {
    body = (
      <ErrorBoundary>
        <Canvas containers={containers} selectedId={selectedId} onSelect={setSelectedId} />
        {/* Overlays the canvas rather than shrinking it, so the canvas viewport never jumps. */}
        <Slide direction="left" in={!!selected} mountOnEnter unmountOnExit>
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              width: PANEL_CSS_WIDTH,
              boxShadow: 8,
              zIndex: 10,
            }}
          >
            {lastSelected.current && <ServicePanel container={lastSelected.current} onClose={closePanel} />}
          </Box>
        </Slide>
      </ErrorBoundary>
    );
  }

  return (
    // Fixed to the window so the spacing is ours, not whatever padding Docker's theme puts on <body>.
    <Box
      sx={{
        position: 'fixed',
        inset: 0,
        p: 1.5, // space around everything: 1 = 8px, so 1.5 = 12px
        display: 'flex',
        flexDirection: 'column',
        gap: 1, // space between the header and the canvas (8px)
        bgcolor: 'background.default',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1}>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          Infrastructure canvas
        </Typography>
        <Tooltip title="Refresh">
          <IconButton onClick={refresh} aria-label="Refresh">
            <RefreshIcon />
          </IconButton>
        </Tooltip>
      </Stack>
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
          display: 'flex',
          position: 'relative',
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
          overflow: 'clip', // unlike hidden, can't be scrolled programmatically either
        }}
      >
        {body}
      </Box>
    </Box>
  );
}
