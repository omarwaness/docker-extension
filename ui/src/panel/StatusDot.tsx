import { Box, Tooltip, useTheme } from '@mui/material';

/** Coloured dot for a container state: green running, amber paused/restarting, grey otherwise. */
export function StatusDot({ state, tooltip }: { state: string; tooltip?: string }) {
  const theme = useTheme();
  const color =
    state === 'running'
      ? theme.palette.success.main
      : state === 'paused' || state === 'restarting'
        ? theme.palette.warning.main
        : theme.palette.grey[500];
  return (
    <Tooltip title={tooltip ?? state}>
      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
    </Tooltip>
  );
}
