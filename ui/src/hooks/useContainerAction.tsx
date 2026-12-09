import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { containerAction, ddClient, errorMessage } from '../api/docker';
import type { ContainerAction, ContainerInfo } from '../model/types';

/**
 * Runs start/stop/restart/delete on a container, toasting failures. Delete goes through a
 * confirmation dialog: call `request('delete')` and render `dialog`.
 * New state arrives through `docker events`, so callers don't refresh anything themselves.
 */
export function useContainerAction(container: ContainerInfo, name: string) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const running = container.State === 'running';

  const run = async (action: ContainerAction) => {
    setConfirmDelete(false);
    setBusy(true);
    try {
      await containerAction(container.Id, action);
    } catch (err) {
      ddClient.desktopUI.toast.error(`Failed to ${action} ${name}: ${errorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const request = (action: ContainerAction) =>
    action === 'delete' ? setConfirmDelete(true) : run(action);

  const dialog = (
    <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
      <DialogTitle>Delete container?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          This will force-remove <strong>{name}</strong>
          {running ? ' (it is currently running)' : ''}. Volumes are kept.
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={() => setConfirmDelete(false)}>
          Cancel
        </Button>
        <Button color="error" variant="contained" onClick={() => run('delete')}>
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  );

  return { busy, request, dialog };
}
