// CPU/RAM badges are turned off for now: on a running container the memory badge ran into the action
// buttons. The code is commented out, not deleted, so it can come back. To restore it, uncomment every
// block marked "Metric badges" in this file and the stats poll in hooks/useCanvasMetrics.ts.
import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  Box,
  // Chip, // Metric badges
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
// Metric badges
// import SpeedIcon from '@mui/icons-material/Speed';
// import MemoryIcon from '@mui/icons-material/Memory';
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined';
import { useContainerAction } from '../hooks/useContainerAction';
import type { ContainerAction, ContainerInfo /* , ContainerStats // Metric badges */ } from '../model/types';
import { StatusDot } from '../panel/StatusDot';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  VOLUME_ROW,
  nodeHeight,
  type ContainerNode as ContainerNodeType,
  type NodeVolume,
} from './buildGraph';
import { useCanvasMetricsContext } from './CanvasMetrics';

function publishedPorts(c: ContainerInfo): string {
  const ports = new Set(
    (c.Ports ?? []).filter((p) => p.PublicPort).map((p) => `${p.PublicPort}→${p.PrivatePort}`),
  );
  return [...ports].join(', ');
}

// Metric badges
// /** "41.23MiB / 7.6GiB" → "41MiB"; one decimal below 10 ("1.5GiB"). */
// function shortBytes(s: string): string {
//   const m = /^([\d.]+)\s*([A-Za-z]+)/.exec(s.trim());
//   if (!m) return s;
//   const n = parseFloat(m[1]);
//   return `${n < 10 ? Number(n.toFixed(1)) : Math.round(n)}${m[2]}`;
// }

// Edges attach at the middle of the card itself, not of the card plus its volume strip.
const handleStyle = { opacity: 0, top: CARD_HEIGHT / 2 };

// Metric badges
// function StatsBadges({ stats }: { stats: ContainerStats }) {
//   const chip = { height: 22, '& .MuiChip-label': { px: 0.75 }, '& .MuiChip-icon': { ml: 0.5, mr: -0.25 } };
//   return (
//     <Stack direction="row" spacing={0.5} sx={{ minWidth: 0 }}>
//       <Tooltip title={`CPU ${stats.cpu.toFixed(1)}%`}>
//         <Chip size="small" variant="outlined" icon={<SpeedIcon />} label={`${stats.cpu.toFixed(1)}%`} sx={chip} />
//       </Tooltip>
//       <Tooltip title={`Memory ${stats.memUsage} (${stats.memPct.toFixed(1)}%)`}>
//         <Chip
//           size="small"
//           variant="outlined"
//           icon={<MemoryIcon />}
//           label={shortBytes(stats.memUsage.split('/')[0])}
//           sx={chip}
//         />
//       </Tooltip>
//     </Stack>
//   );
// }

function VolumeRow({ volume, size }: { volume: NodeVolume; size?: string }) {
  return (
    <Tooltip title={`${volume.name} → ${volume.destination}`} placement="bottom">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ height: VOLUME_ROW, px: 1.5 }}>
        <StorageOutlinedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
        <Typography variant="body2" color="text.secondary" noWrap sx={{ flexGrow: 1, minWidth: 0 }}>
          {volume.label}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
          {size ?? '…'}
        </Typography>
      </Stack>
    </Tooltip>
  );
}

function ContainerNodeComponent({ data, selected }: NodeProps<ContainerNodeType>) {
  const { container, title, name, volumes } = data;
  const { busy, request, dialog } = useContainerAction(container, name);
  const metrics = useCanvasMetricsContext();
  // const stats = metrics.stats.get(container.Id); // Metric badges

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
      <Handle type="target" position={Position.Left} isConnectable={false} style={handleStyle} />
      <Paper
        variant="outlined"
        sx={{
          width: CARD_WIDTH,
          height: nodeHeight(volumes),
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          cursor: 'pointer',
          borderColor: selected ? 'primary.main' : undefined,
        }}
      >
        <Box sx={{ height: CARD_HEIGHT, p: 1.5, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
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
            {/* Metric badges: {running && stats && <StatsBadges stats={stats} />} */}
            <Box sx={{ flexGrow: 1 }} />
            {!running && actionButton('start', 'Start', <PlayArrowIcon fontSize="small" />)}
            {running && actionButton('stop', 'Stop', <StopIcon fontSize="small" />)}
            {running && actionButton('restart', 'Restart', <RestartAltIcon fontSize="small" />)}
            {actionButton('delete', 'Delete', <DeleteOutlineIcon fontSize="small" />)}
          </Stack>
        </Box>
        {volumes.length > 0 && (
          <Box sx={{ bgcolor: 'action.hover', flexGrow: 1, borderTop: 1, borderColor: 'divider' }}>
            {volumes.map((v) => (
              <VolumeRow key={v.name} volume={v} size={metrics.volumeSizes.get(v.name)} />
            ))}
          </Box>
        )}
      </Paper>
      <Handle type="source" position={Position.Right} isConnectable={false} style={handleStyle} />
      {dialog}
    </>
  );
}

export const ContainerNode = memo(ContainerNodeComponent);
