import { useState, type ReactElement } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Stack,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import CloudDownloadOutlinedIcon from '@mui/icons-material/CloudDownloadOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { composeAction, ddClient, errorMessage } from '../api/docker';
import { availableProjectActions, composeProjectName, configFileList, type Project } from '../model/projects';
import type { ProjectAction } from '../model/types';
import { ComposeFileDialog, ProjectLogsDialog } from '../projects/ProjectDialogs';

export const PROJECT_ACTION_LABELS: Record<ProjectAction, string> = {
  up: 'Start',
  start: 'Start',
  stop: 'Stop',
  restart: 'Restart',
  down: 'Down',
  recreate: 'Pull & recreate',
  delete: 'Delete project',
};

/** Actions that open a confirmation first; menus show them with an ellipsis. */
export const CONFIRMED_ACTIONS: ProjectAction[] = ['down', 'delete'];

export const PROJECT_ACTION_ICONS: Record<ProjectAction, ReactElement> = {
  up: <PlayArrowIcon fontSize="small" />,
  start: <PlayArrowIcon fontSize="small" />,
  stop: <StopIcon fontSize="small" />,
  restart: <RestartAltIcon fontSize="small" />,
  down: <ArrowDownwardIcon fontSize="small" />,
  recreate: <CloudDownloadOutlinedIcon fontSize="small" />,
  delete: <DeleteOutlineIcon fontSize="small" />,
};

export interface ProjectActionState {
  /** What can be done to the project now; empty for projects Compose doesn't manage. */
  actions: ProjectAction[];
  busy: boolean;
  /** The latest line Compose printed while an action runs. */
  progress: string | null;
  request: (action: ProjectAction) => void;
  /** Logs need containers; the compose file needs its path. */
  canShowLogs: boolean;
  canShowComposeFile: boolean;
  openLogs: () => void;
  openComposeFile: () => void;
}

type OpenDialog = 'down' | 'delete' | 'logs' | 'compose' | null;

/**
 * Runs Compose actions on a whole project, showing progress and toasting failures. Down and Delete go
 * through a confirmation dialog, and logs and the compose file open in dialogs: render `dialog`.
 * New state arrives through `docker events`, so callers don't refresh anything themselves.
 */
export function useProjectAction(
  project: Project | undefined,
  { onDeleted, onComposeSaved }: { onDeleted?: (id: string) => void; onComposeSaved?: () => void } = {},
): ProjectActionState & { dialog: ReactElement } {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenDialog>(null);
  const [removeVolumes, setRemoveVolumes] = useState(false);
  const name = project && composeProjectName(project);
  const actions = project ? availableProjectActions(project) : [];
  const hasContainers = !!project && project.containers.length > 0;
  const close = () => setOpen(null);

  const run = async (action: ProjectAction) => {
    close();
    if (!project || !name) return;
    setBusy(true);
    setProgress(null);
    try {
      // A project that isn't running has nothing to take down unless its volumes go too.
      if (action !== 'delete' || hasContainers || removeVolumes) {
        await composeAction(name, action, {
          configFiles: configFileList(project),
          removeVolumes: action === 'delete' && removeVolumes,
          onProgress: setProgress,
        });
      }
      if (action === 'delete') onDeleted?.(project.id);
    } catch (err) {
      ddClient.desktopUI.toast.error(
        `Failed to ${PROJECT_ACTION_LABELS[action].toLowerCase()} ${name}: ${errorMessage(err)}`,
      );
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const request = (action: ProjectAction) => {
    if (action === 'delete') setRemoveVolumes(false);
    if (CONFIRMED_ACTIONS.includes(action)) setOpen(action as OpenDialog);
    else run(action);
  };

  const dialog = (
    <>
      <Dialog open={open === 'down'} onClose={close}>
        <DialogTitle>Take down {name}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This removes the containers and networks of <strong>{name}</strong>. Volumes and images are kept.
            {project?.configFiles ? ' You can bring it back with Start.' : ''}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={close}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={() => run('down')}>
            Down
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={open === 'delete'} onClose={close}>
        <DialogTitle>Delete {name}?</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <DialogContentText>
              {hasContainers
                ? `This removes the containers and networks of ${name} and takes it off the list.`
                : `This takes ${name} off the list.`}{' '}
              Its compose files on disk are not touched.
            </DialogContentText>
            <FormControlLabel
              control={<Checkbox checked={removeVolumes} onChange={(e) => setRemoveVolumes(e.target.checked)} />}
              label="Also delete its volumes"
            />
            {removeVolumes && (
              <Alert severity="warning">The data in the project's volumes, such as databases, is lost for good.</Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={close}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={() => run('delete')}>
            {removeVolumes ? 'Delete with volumes' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {project && name && (
        <>
          <ProjectLogsDialog project={project} name={name} open={open === 'logs'} onClose={close} />
          <ComposeFileDialog
            project={project}
            name={name}
            open={open === 'compose'}
            onClose={close}
            onSaved={onComposeSaved}
          />
        </>
      )}
    </>
  );

  return {
    actions,
    busy,
    progress,
    request,
    canShowLogs: !!name && hasContainers,
    canShowComposeFile: !!name && !!project?.configFiles,
    openLogs: () => setOpen('logs'),
    openComposeFile: () => setOpen('compose'),
    dialog,
  };
}
