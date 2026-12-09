import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Breadcrumbs,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Link,
  Slide,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import RefreshIcon from '@mui/icons-material/Refresh';
import { Canvas } from './canvas/Canvas';
import { ErrorBoundary } from './ErrorBoundary';
import { useProjects } from './hooks/useProjects';
import { KIND_LABELS, type Project } from './model/projects';
import type { ContainerInfo } from './model/types';
import { PANEL_CSS_WIDTH, ServicePanel } from './panel/ServicePanel';
import { NotRunning } from './projects/NotRunning';
import { ProjectsPage } from './projects/ProjectsPage';

type View = { page: 'projects' } | { page: 'canvas'; projectId: string };

const SHOW_SYSTEM_KEY = 'show-system-v1';

export function App() {
  const { projects, containers, loading, error, refresh, forget } = useProjects();
  const [view, setView] = useState<View>({ page: 'projects' });
  const [showSystem, setShowSystem] = useState(() => localStorage.getItem(SHOW_SYSTEM_KEY) === 'true');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const closePanel = useCallback(() => setSelectedId(null), []);

  const openProject = useCallback((projectId: string) => {
    setSelectedId(null);
    setView({ page: 'canvas', projectId });
  }, []);
  const goProjects = useCallback(() => {
    setSelectedId(null);
    setView({ page: 'projects' });
  }, []);
  const toggleSystem = (on: boolean) => {
    localStorage.setItem(SHOW_SYSTEM_KEY, String(on));
    setShowSystem(on);
  };

  // The open project keeps its last known name/kind if all its containers vanish (and it isn't remembered).
  const lastProject = useRef<Project>();
  const liveProject = view.page === 'canvas' ? projects.find((p) => p.id === view.projectId) : undefined;
  if (liveProject) lastProject.current = liveProject;
  const project: Project | undefined =
    view.page !== 'canvas'
      ? undefined
      : (liveProject ??
        (lastProject.current?.id === view.projectId ? { ...lastProject.current, containers: [] } : undefined));

  const selected = containers.find((c) => c.Id === selectedId);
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
  } else if (view.page === 'projects') {
    body = (
      <ProjectsPage
        projects={projects.filter((p) => showSystem || !p.system)}
        onOpen={openProject}
        onForget={forget}
      />
    );
  } else if (!project || project.containers.length === 0) {
    body = project ? (
      <NotRunning project={project} />
    ) : (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        This project no longer exists.
      </Typography>
    );
  } else {
    body = (
      <ErrorBoundary>
        <Canvas
          key={project.id}
          projectId={project.id}
          containers={project.containers}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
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

  const header =
    view.page === 'projects' ? (
      <Stack direction="row" alignItems="flex-start" spacing={2}>
        <Stack spacing={1} sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h3">Projects</Typography>
          <Typography variant="body1" color="text.secondary">
            Compose projects, dev containers and standalone containers on this machine. Select a project to see
            its containers on a canvas and manage them.
          </Typography>
        </Stack>
        <Tooltip title="Also show containers Docker Desktop hides by default, such as extension backends">
          <FormControlLabel
            control={<Switch size="small" checked={showSystem} onChange={(e) => toggleSystem(e.target.checked)} />}
            label="Show system containers"
            slotProps={{ typography: { variant: 'body2' } }}
          />
        </Tooltip>
        <Tooltip title="Refresh">
          <IconButton onClick={refresh} aria-label="Refresh">
            <RefreshIcon />
          </IconButton>
        </Tooltip>
      </Stack>
    ) : (
      <Stack direction="row" alignItems="center" spacing={1}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ flexGrow: 1, minWidth: 0 }}>
          <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} sx={{ minWidth: 0 }}>
            <Link component="button" variant="h6" underline="hover" color="inherit" onClick={goProjects}>
              Projects
            </Link>
            <Typography variant="h6" color="text.primary" noWrap>
              {project?.name ?? 'Unknown project'}
            </Typography>
          </Breadcrumbs>
          {project && <Chip size="small" label={KIND_LABELS[project.kind]} />}
        </Stack>
        <Tooltip title="Refresh">
          <IconButton onClick={refresh} aria-label="Refresh">
            <RefreshIcon />
          </IconButton>
        </Tooltip>
      </Stack>
    );

  return (
    // Fixed to the window so the spacing is ours, not whatever padding Docker's theme puts on <body>.
    <Stack
      spacing={view.page === 'projects' ? 2 : 1}
      sx={{ position: 'fixed', inset: 0, p: 1.5, bgcolor: 'background.default' }}
    >
      {header}
      {view.page === 'projects' ? (
        <>
          <Divider />
          <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex' }}>{body}</Box>
        </>
      ) : (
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
      )}
    </Stack>
  );
}
