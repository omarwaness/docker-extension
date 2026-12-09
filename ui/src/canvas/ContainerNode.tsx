import { memo, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { containerAction, ddClient, errorMessage } from '../api/docker';
import type { ContainerAction, ContainerInfo } from '../model/types';
import { CARD_HEIGHT, CARD_WIDTH, type ContainerNode as ContainerNodeType } from './buildGraph';

function publishedPorts(c: ContainerInfo): string {
  const ports = new Set(
    (c.Ports ?? []).filter((p) => p.PublicPort).map((p) => `${p.PublicPort}→${p.PrivatePort}`),
  );
  return [...ports].join(', ');
}

function ContainerNodeComponent({ data, selected }: NodeProps<ContainerNodeType>) {
  const { container, title, name } = data;
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const running = container.State === 'running';
  const statusColor = running
    ? theme.palette.success.main
    : container.State === 'paused' || container.State === 'restarting'
      ? theme.palette.warning.main
      : theme.palette.grey[500];
  const ports = publishedPorts(container);

  // The card is re-rendered with new data by `docker events`; no manual refresh needed.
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

  const actionButton = (action: ContainerAction, label: string, icon: JSX.Element) => (
    <Tooltip title={label}>
      <span>
        <IconButton
          className="nodrag"
          size="small"
          aria-label={label}
          disabled={busy}
          onClick={() => (action === 'delete' ? setConfirmDelete(true) : run(action))}
        >
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  );

  return (
    <>
      <Paper
        variant="outlined"
        sx={{
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          p: 1.5,
          display: 'flex',
          flexDirection: 'column',
          borderColor: selected ? 'primary.main' : undefined,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <Tooltip title={container.Status}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: statusColor, flexShrink: 0 }} />
          </Tooltip>
          <Typography variant="subtitle2" noWrap title={name}>
            {title}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap title={container.Image} sx={{ mt: 0.5 }}>
          {container.Image}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {ports || container.Status}
        </Typography>
        <Stack direction="row" alignItems="center" sx={{ mt: 'auto' }}>
          {busy && <CircularProgress size={16} sx={{ mr: 1 }} />}
          <Box sx={{ flexGrow: 1 }} />
          {!running && actionButton('start', 'Start', <PlayArrowIcon fontSize="small" />)}
          {running && actionButton('stop', 'Stop', <StopIcon fontSize="small" />)}
          {running && actionButton('restart', 'Restart', <RestartAltIcon fontSize="small" />)}
          {actionButton('delete', 'Delete', <DeleteOutlineIcon fontSize="small" />)}
        </Stack>
      </Paper>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Delete container?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This will force-remove <strong>{name}</strong>
            {running ? ' (it is currently running)' : ''}. Volumes are kept.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => run('delete')}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export const ContainerNode = memo(ContainerNodeComponent);
