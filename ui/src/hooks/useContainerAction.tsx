import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import { containerAction, ddClient, errorMessage, removeComposeService, type ServiceFileEdit } from '../api/docker';
import { readHostFile } from '../api/hostFiles';
import { removeService } from '../model/composeEdit';
import {
  COMPOSE_CONFIG_FILES_LABEL,
  COMPOSE_PROJECT_LABEL,
  COMPOSE_SERVICE_LABEL,
  type ContainerAction,
  type ContainerInfo,
} from '../model/types';

/** The compose service a container runs, when its project's files are known (so it can be removed from them). */
function composeService(container: ContainerInfo) {
  const labels = container.Labels ?? {};
  const project = labels[COMPOSE_PROJECT_LABEL];
  const service = labels[COMPOSE_SERVICE_LABEL];
  const configFiles = (labels[COMPOSE_CONFIG_FILES_LABEL] ?? '').split(',').map((f) => f.trim()).filter(Boolean);
  // Extensions' own backends are compose projects too, but not the user's to edit.
  if (!project || !service || configFiles.length === 0 || project.endsWith('-desktop-extension')) return null;
  return { project, service, configFiles };
}

/** What removing the service from the compose files would change, worked out when the dialog opens. */
type Plan =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; edits: ServiceFileEdit[]; dependants: string[] };

/**
 * Runs start/stop/restart/delete on a container, toasting failures. Delete goes through a
 * confirmation dialog: call `request('delete')` and render `dialog`. For a compose service, the dialog
 * also offers to remove the service from the project's compose file (on by default).
 * New state arrives through `docker events`, so callers don't refresh anything themselves.
 */
export function useContainerAction(container: ContainerInfo, name: string) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fromFile, setFromFile] = useState(true);
  const [plan, setPlan] = useState<Plan>({ state: 'loading' });
  const running = container.State === 'running';
  const compose = composeService(container);
  const configKey = compose ? `${compose.project}/${compose.service}/${compose.configFiles.join(',')}` : '';

  // Read the compose files when the dialog opens, to show what would be removed.
  useEffect(() => {
    if (!confirmDelete || !compose) return;
    let cancelled = false;
    setPlan({ state: 'loading' });
    setFromFile(true);
    (async () => {
      const edits: ServiceFileEdit[] = [];
      const dependants = new Set<string>();
      for (const file of compose.configFiles) {
        const original = await readHostFile(file);
        const removed = removeService(original.content, compose.service);
        if (!removed) continue;
        removed.dependants.forEach((d) => dependants.add(d));
        edits.push({ file, original, content: removed.content });
      }
      return { edits, dependants: [...dependants] };
    })()
      .then(({ edits, dependants }) => !cancelled && setPlan({ state: 'ready', edits, dependants }))
      .catch((err) => !cancelled && setPlan({ state: 'error', message: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
    // configKey stands for `compose`, which is a new object every render.
  }, [confirmDelete, configKey]);

  const canEditFile = !!compose && plan.state === 'ready' && plan.edits.length > 0;
  const removeFromFile = canEditFile && fromFile;

  const run = async (action: ContainerAction) => {
    setConfirmDelete(false);
    setBusy(true);
    try {
      if (action === 'delete' && removeFromFile && compose && plan.state === 'ready') {
        await removeComposeService(compose.project, compose.configFiles, compose.service, plan.edits);
        ddClient.desktopUI.toast.success(`Removed ${compose.service} from the compose file`);
      } else {
        await containerAction(container.Id, action);
      }
    } catch (err) {
      ddClient.desktopUI.toast.error(`Failed to ${action} ${name}: ${errorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const request = (action: ContainerAction) =>
    action === 'delete' ? setConfirmDelete(true) : run(action);

  const files = plan.state === 'ready' ? plan.edits.map((e) => e.file) : [];
  const dialog = (
    <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth="sm" fullWidth>
      <DialogTitle>{removeFromFile ? 'Delete service?' : 'Delete container?'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText>
            {removeFromFile && compose ? (
              <>
                This will remove the <strong>{compose.service}</strong> service from the compose file and force-remove
                its containers{running ? ' (it is currently running)' : ''}. Volumes are kept.
              </>
            ) : (
              <>
                This will force-remove <strong>{name}</strong>
                {running ? ' (it is currently running)' : ''}. Volumes are kept.
              </>
            )}
          </DialogContentText>
          {compose && plan.state === 'loading' && (
            <Stack direction="row" spacing={1} alignItems="center">
              <CircularProgress size={16} />
              <Typography variant="body2" color="text.secondary">
                Reading the compose file…
              </Typography>
            </Stack>
          )}
          {compose && plan.state === 'error' && (
            <Alert severity="warning">
              Could not read the compose file, so only the container can be deleted: {plan.message}
            </Alert>
          )}
          {compose && plan.state === 'ready' && plan.edits.length === 0 && (
            <Alert severity="info">
              {compose.service} isn't defined in the project's compose file any more, so only the container is deleted.
            </Alert>
          )}
          {canEditFile && (
            <Stack spacing={1}>
              <FormControlLabel
                control={<Checkbox checked={fromFile} onChange={(e) => setFromFile(e.target.checked)} />}
                label={
                  <>
                    Also remove <strong>{compose!.service}</strong> from the compose file
                  </>
                }
              />
              {fromFile && (
                <Typography variant="body2" color="text.secondary" sx={{ pl: 4 }}>
                  {files.map((f) => (
                    <code key={f} style={{ display: 'block', wordBreak: 'break-all' }}>
                      {f}
                    </code>
                  ))}
                  {plan.state === 'ready' && plan.dependants.length > 0 && (
                    <>
                      {plan.dependants.join(', ')} depend{plan.dependants.length === 1 ? 's' : ''} on it: those{' '}
                      <code>depends_on</code> entries are removed too.{' '}
                    </>
                  )}
                  The previous version is saved next to it as <code>.bak</code>.
                </Typography>
              )}
              {!fromFile && (
                <Typography variant="body2" color="text.secondary" sx={{ pl: 4 }}>
                  The service stays in the file, so the next <code>up</code> creates its container again.
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={() => setConfirmDelete(false)}>
          Cancel
        </Button>
        <Button
          color="error"
          variant="contained"
          disabled={!!compose && plan.state === 'loading'}
          onClick={() => run('delete')}
        >
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  );

  return { busy, request, dialog };
}
