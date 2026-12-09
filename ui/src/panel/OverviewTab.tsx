import {
  Box,
  Button,
  ButtonGroup,
  CircularProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TerminalIcon from '@mui/icons-material/Terminal';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { ddClient, errorMessage, openInDocker, openTerminal } from '../api/docker';
import { useContainerAction } from '../hooks/useContainerAction';
import { COMPOSE_PROJECT_LABEL, COMPOSE_SERVICE_LABEL } from '../model/types';
import type { TabProps } from './ServicePanel';

// Docker uses this for "never" in StartedAt/FinishedAt.
const ZERO_TIME = '0001-01-01T00:00:00Z';

function formatTime(iso: string): string {
  if (!iso || iso === ZERO_TIME) return '—';
  return new Date(iso).toLocaleString();
}

function sinceText(iso: string): string {
  if (!iso || iso === ZERO_TIME) return '';
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const units: [number, string][] = [
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, unit] of units) {
    const n = Math.floor(seconds / size);
    if (n >= 1) return `${n} ${unit}${n > 1 ? 's' : ''}`;
  }
  return `${seconds} seconds`;
}

export function OverviewTab({ container, inspect, name }: TabProps) {
  const { busy, request, dialog } = useContainerAction(container, name);
  const running = container.State === 'running';
  const { State, Config, HostConfig } = inspect;
  const labels = Config.Labels ?? {};

  const navigate = (fn: (id: string) => Promise<void>) =>
    fn(container.Id).catch((err) => ddClient.desktopUI.toast.error(errorMessage(err)));

  // Icon-only button; the label lives in the tooltip and aria-label.
  const iconButton = (
    label: string,
    icon: JSX.Element,
    onClick: () => void,
    disabled: boolean,
    color: 'primary' | 'error' = 'primary',
  ) => (
    <Tooltip title={label}>
      {/* span so the tooltip still works when the button is disabled */}
      <span style={{ display: 'inline-flex' }}>
        <Button
          variant="contained"
          color={color}
          disabled={disabled}
          aria-label={label}
          onClick={onClick}
          sx={{ minWidth: 44, px: 1.5 }}
        >
          {icon}
        </Button>
      </span>
    </Tooltip>
  );

  const command = [...(Config.Entrypoint ?? []), ...(Config.Cmd ?? [])].join(' ');
  const restart = HostConfig.RestartPolicy?.Name || 'no';

  const rows: [string, string][] = [
    [
      'State',
      running
        ? `Running for ${sinceText(State.StartedAt)}`
        : State.Status === 'exited'
          ? `Exited (${State.ExitCode}) ${sinceText(State.FinishedAt)} ago`
          : State.Status,
    ],
    ...(State.Health ? ([['Health', State.Health.Status]] as [string, string][]) : []),
    ...(State.Error ? ([['Error', State.Error]] as [string, string][]) : []),
    ['Container ID', container.Id.slice(0, 12)],
    ['Name', name],
    ['Image', Config.Image],
    ['Command', command || '—'],
    ['Working dir', Config.WorkingDir || '/'],
    ['Restart policy', restart],
    ['Created', formatTime(inspect.Created)],
    ['Started', formatTime(State.StartedAt)],
    ...(labels[COMPOSE_PROJECT_LABEL]
      ? ([
          ['Compose project', labels[COMPOSE_PROJECT_LABEL]],
          ['Compose service', labels[COMPOSE_SERVICE_LABEL] ?? '—'],
        ] as [string, string][])
      : []),
  ];

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Button
          size="small"
          variant="outlined"
          startIcon={<TerminalIcon />}
          disabled={!running}
          onClick={() => navigate(openTerminal)}
        >
          Terminal
        </Button>
        <Button size="small" variant="outlined" startIcon={<OpenInNewIcon />} onClick={() => navigate(openInDocker)}>
          Inspect
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        {busy && <CircularProgress size={18} />}
        <ButtonGroup variant="contained" aria-label="Container lifecycle">
          {iconButton('Stop', <StopIcon />, () => request('stop'), busy || !running)}
          {iconButton('Start', <PlayArrowIcon />, () => request('start'), busy || running)}
          {iconButton('Restart', <RestartAltIcon />, () => request('restart'), busy || !running)}
        </ButtonGroup>
        {iconButton('Delete', <DeleteOutlineIcon />, () => request('delete'), busy, 'error')}
      </Stack>
      <Table size="small">
        <TableBody>
          {rows.map(([label, value]) => (
            <TableRow key={label}>
              <TableCell sx={{ color: 'text.secondary', width: 140, verticalAlign: 'top' }}>{label}</TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                  {value}
                </Typography>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {dialog}
    </Stack>
  );
}
