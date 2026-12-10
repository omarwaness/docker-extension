import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  ButtonGroup,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Slide,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import RefreshIcon from '@mui/icons-material/Refresh';
import { Canvas } from './canvas/Canvas';
import { ErrorBoundary } from './ErrorBoundary';
import {
  CONFIRMED_ACTIONS,
  PROJECT_ACTION_ICONS,
  PROJECT_ACTION_LABELS,
  useProjectAction,
} from './hooks/useProjectAction';
import { useProjects } from './hooks/useProjects';
import { KIND_LABELS, OTHER_PROJECT_ID, PRIMARY_PROJECT_ACTIONS, type Project } from './model/projects';
import type { ContainerInfo } from './model/types';
import { PANEL_CSS_WIDTH, ServicePanel } from './panel/ServicePanel';
import { AddProjectButton } from './projects/AddProjectButton';
import { NotRunning } from './projects/NotRunning';
import { ProjectsPage } from './projects/ProjectsPage';
import { RunContainerButton } from './run/RunContainerButton';

type View = { page: 'projects' } | { page: 'canvas'; projectId: string };

const SHOW_SYSTEM_KEY = 'show-system-v1';
/** How long to wait for a just-started container to show up in the list before giving up on selecting it. */
const PENDING_SELECT_MS = 10000;

export function App() {
  const { projects, containers, loading, error, refresh, forget, remove, add } = useProjects();
  const [view, setView] = useState<View>({ page: 'projects' });
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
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

  const projectActions = useProjectAction(project, {
    onDeleted: (id) => {
      remove(id);
      goProjects();
    },
  });
  const headerActions = projectActions.actions.filter((a) => PRIMARY_PROJECT_ACTIONS.includes(a));
  const moreActions = projectActions.actions.filter((a) => !PRIMARY_PROJECT_ACTIONS.includes(a));
  const pickMore = (fn: () => void) => () => {
    setMoreAnchor(null);
    fn();
  };

  // A container started from the Run dialog: open its canvas and select it once it shows up in the list.
  // It may arrive after the ID does, and selecting it earlier would make the effect below close the panel.
  const [pendingSelect, setPendingSelect] = useState<string | null>(null);
  const onRun = useCallback(
    (id: string) => {
      openProject(OTHER_PROJECT_ID);
      setPendingSelect(id);
      refresh();
    },
    [openProject, refresh],
  );
  useEffect(() => {
    if (!pendingSelect) return;
    const found = containers.find((c) => c.Id.startsWith(pendingSelect));
    if (found) {
      setSelectedId(found.Id);
      setPendingSelect(null);
      return;
    }
    const timer = setTimeout(() => setPendingSelect(null), PENDING_SELECT_MS);
    return () => clearTimeout(timer);
  }, [pendingSelect, containers]);

  const runButton = (variant: 'contained' | 'outlined') => (
    <RunContainerButton containers={containers} onRun={onRun} variant={variant} />
  );
  const addButton = (
    <Stack direction="row" spacing={1}>
      {runButton('outlined')}
      <AddProjectButton projects={projects} onAdd={add} onOpen={openProject} variant="contained" />
    </Stack>
  );
  const visibleProjects = projects.filter((p) => showSystem || !p.system);

  const selected = containers.find((c) => c.Id === selectedId);
  // Keeps the panel's content on screen while it slides out after closing.
  const lastSelected = useRef<ContainerInfo>();
  if (selected) lastSelected.current = selected;

  // The selected container was removed: close its panel.
  useEffect(() => {
    // Not while a replacement is pending: the old container vanishing first is expected then.
    if (selectedId && !loading && !selected && !pendingSelect) setSelectedId(null);
  }, [selectedId, selected, loading, pendingSelect]);

  let body: JSX.Element;
  if (loading) {
    body = <CircularProgress sx={{ m: 'auto' }} />;
  } else if (error && containers.length === 0) {
    body = <Alert severity="error" sx={{ m: 2 }}>Could not list containers: {error}</Alert>;
  } else if (view.page === 'projects') {
    body = (
      <ProjectsPage
        projects={visibleProjects}
        onOpen={openProject}
        onForget={forget}
        onDeleted={remove}
        addButton={addButton}
      />
    );
  } else if (!project || project.containers.length === 0) {
    body = project ? (
      <NotRunning project={project} actions={projectActions} />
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
          topRight={project.kind === 'other' ? runButton('contained') : undefined}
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
            {lastSelected.current && <ServicePanel container={lastSelected.current} onClose={closePanel} onReplaced={setPendingSelect} />}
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
        {projectActions.busy && (
          <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0, maxWidth: '40%' }}>
            <CircularProgress size={16} />
            <Typography variant="caption" color="text.secondary" noWrap title={projectActions.progress ?? undefined}>
              {projectActions.progress ?? 'Working…'}
            </Typography>
          </Stack>
        )}
        {projectActions.canShowLogs && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<ArticleOutlinedIcon fontSize="small" />}
            onClick={projectActions.openLogs}
            sx={{ flexShrink: 0 }}
          >
            Logs
          </Button>
        )}
        {headerActions.length > 0 && (
          <ButtonGroup variant="outlined" size="small" disabled={projectActions.busy} sx={{ flexShrink: 0 }}>
            {headerActions.map((action) => (
              <Button
                key={action}
                startIcon={PROJECT_ACTION_ICONS[action]}
                color={action === 'down' ? 'error' : 'primary'}
                onClick={() => projectActions.request(action)}
              >
                {PROJECT_ACTION_LABELS[action]}
              </Button>
            ))}
          </ButtonGroup>
        )}
        {(moreActions.length > 0 || projectActions.canShowComposeFile) && (
          <>
            <Tooltip title="More project actions">
              <IconButton aria-label="More project actions" onClick={(e) => setMoreAnchor(e.currentTarget)}>
                <MoreVertIcon />
              </IconButton>
            </Tooltip>
            <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)}>
              {projectActions.canShowComposeFile && (
                <MenuItem onClick={pickMore(projectActions.openComposeFile)}>
                  <ListItemIcon>
                    <DescriptionOutlinedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText>View compose file</ListItemText>
                </MenuItem>
              )}
              {moreActions.map((action) => (
                <MenuItem
                  key={action}
                  disabled={projectActions.busy}
                  onClick={pickMore(() => projectActions.request(action))}
                  sx={action === 'delete' ? { color: 'error.main' } : undefined}
                >
                  <ListItemIcon sx={{ color: 'inherit' }}>{PROJECT_ACTION_ICONS[action]}</ListItemIcon>
                  <ListItemText>
                    {PROJECT_ACTION_LABELS[action]}
                    {CONFIRMED_ACTIONS.includes(action) ? '…' : ''}
                  </ListItemText>
                </MenuItem>
              ))}
            </Menu>
          </>
        )}
        {projectActions.dialog}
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
          {!loading && (
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Typography variant="body2" color="text.secondary">
                {visibleProjects.length} {visibleProjects.length === 1 ? 'project' : 'projects'}
              </Typography>
              {addButton}
            </Stack>
          )}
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
