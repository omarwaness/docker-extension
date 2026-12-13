import { useCallback, useRef, useState } from 'react';
import { Alert, Box, CircularProgress, Divider, Stack, Typography } from '@mui/material';
import { CanvasHeader } from './canvas/CanvasHeader';
import { CanvasView } from './canvas/CanvasView';
import { DeployButton } from './canvas/DeployButton';
import { useProjectAction } from './hooks/useProjectAction';
import { usePendingChanges } from './hooks/usePendingChanges';
import { useProjects } from './hooks/useProjects';
import { useSelection } from './hooks/useSelection';
import type { Project } from './model/projects';
import { deployFollowing } from './model/follow';
import { AddProjectButton } from './projects/AddProjectButton';
import { NotRunning } from './projects/NotRunning';
import { ProjectsHeader, useShowSystem } from './projects/ProjectsHeader';
import { ProjectsPage } from './projects/ProjectsPage';
import { canAddService, RunContainerButton } from './run/RunContainerButton';

type View = { page: 'projects' } | { page: 'canvas'; projectId: string };

export function App() {
  const { projects, containers, loading, error, refresh, forget, remove, add } = useProjects();
  const [view, setView] = useState<View>({ page: 'projects' });
  const [showSystem, setShowSystem] = useShowSystem();

  // The open project keeps its last known name/kind if all its containers vanish (and it isn't remembered).
  const lastProject = useRef<Project>();
  const liveProject = view.page === 'canvas' ? projects.find((p) => p.id === view.projectId) : undefined;
  if (liveProject) lastProject.current = liveProject;
  const project: Project | undefined =
    view.page !== 'canvas'
      ? undefined
      : (liveProject ??
        (lastProject.current?.id === view.projectId ? { ...lastProject.current, containers: [] } : undefined));

  const navigate = useCallback((projectId: string) => setView({ page: 'canvas', projectId }), []);
  const selection = useSelection({ containers, project, loading, refresh, navigate });
  const { clearSelection } = selection;
  const openProject = useCallback(
    (projectId: string) => {
      clearSelection();
      navigate(projectId);
    },
    [clearSelection, navigate],
  );
  const goProjects = useCallback(() => {
    clearSelection();
    setView({ page: 'projects' });
  }, [clearSelection]);

  // What the compose files define that isn't deployed yet: faded nodes and a Deploy button on the canvas.
  const basePending = usePendingChanges(project);
  // A deploy that recreates the selected container keeps its panel open on the new one.
  const pendingState = {
    ...basePending,
    deploy: async () => {
      let ok = false;
      await deployFollowing({
        selected: selection.selected,
        containers: project?.containers ?? [],
        pending: basePending.pending,
        deploying: basePending.deploying,
        deploy: async () => (ok = await basePending.deploy()),
        follow: selection.follow,
        unfollow: selection.unfollow,
      });
      return ok;
    },
  };
  const projectActions = useProjectAction(project, {
    onDeleted: (id) => {
      remove(id);
      goProjects();
    },
    onComposeSaved: pendingState.reload,
  });

  const runButton = (variant: 'contained' | 'outlined') => (
    <RunContainerButton containers={containers} onRun={selection.onRun} variant={variant} />
  );
  const addServiceButton = (p: Project, variant: 'contained' | 'outlined') => (
    <RunContainerButton containers={containers} project={p} onAdded={selection.onAdded} variant={variant} />
  );
  const addButton = (
    <Stack direction="row" spacing={1}>
      {runButton('outlined')}
      <AddProjectButton projects={projects} onAdd={add} onOpen={openProject} variant="contained" />
    </Stack>
  );
  const visibleProjects = projects.filter((p) => showSystem || !p.system);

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
      <NotRunning
        project={project}
        actions={projectActions}
        addService={canAddService(project) ? addServiceButton(project, 'outlined') : undefined}
      />
    ) : (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        This project no longer exists.
      </Typography>
    );
  } else {
    body = (
      <CanvasView
        project={project}
        selection={selection}
        pendingState={pendingState}
        topRight={
          project.kind === 'other' ? (
            runButton('contained')
          ) : canAddService(project) ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <DeployButton pendingState={pendingState} />
              {addServiceButton(project, 'contained')}
            </Stack>
          ) : undefined
        }
      />
    );
  }

  return (
    // Fixed to the window so the spacing is ours, not whatever padding Docker's theme puts on <body>.
    <Stack
      spacing={view.page === 'projects' ? 2 : 1}
      sx={{ position: 'fixed', inset: 0, p: 1.5, bgcolor: 'background.default' }}
    >
      {view.page === 'projects' ? (
        <>
          <ProjectsHeader showSystem={showSystem} onShowSystemChange={setShowSystem} onRefresh={refresh} />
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
        <>
          <CanvasHeader project={project} projectActions={projectActions} onBack={goProjects} onRefresh={refresh} />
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
        </>
      )}
    </Stack>
  );
}
