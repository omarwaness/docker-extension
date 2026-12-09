import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import {
  Box,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useContainerAction } from '../hooks/useContainerAction';
import type { ContainerAction, ContainerInfo } from '../model/types';
import { StatusDot } from '../panel/StatusDot';
import { CARD_HEIGHT, CARD_WIDTH, type ContainerNode as ContainerNodeType } from './buildGraph';

function publishedPorts(c: ContainerInfo): string {
  const ports = new Set(
    (c.Ports ?? []).filter((p) => p.PublicPort).map((p) => `${p.PublicPort}→${p.PrivatePort}`),
  );
  return [...ports].join(', ');
}

function ContainerNodeComponent({ data, selected }: NodeProps<ContainerNodeType>) {
  const { container, title, name } = data;
  const { busy, request, dialog } = useContainerAction(container, name);

  const running = container.State === 'running';
  const ports = publishedPorts(container);

  const actionButton = (action: ContainerAction, label: string, icon: JSX.Element) => (
    <Tooltip title={label}>
      <span>
        <IconButton
          className="nodrag"
          size="small"
          aria-label={label}
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation(); // don't open the details panel
            request(action);
          }}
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
          cursor: 'pointer',
          borderColor: selected ? 'primary.main' : undefined,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <StatusDot state={container.State} tooltip={container.Status} />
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
      {dialog}
    </>
  );
}

export const ContainerNode = memo(ContainerNodeComponent);
