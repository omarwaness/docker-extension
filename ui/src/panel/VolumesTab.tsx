import { Chip, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import type { TabProps } from './ServicePanel';

export function VolumesTab({ inspect }: TabProps) {
  const mounts = inspect.Mounts ?? [];
  if (mounts.length === 0) {
    return (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        No volumes or bind mounts.
      </Typography>
    );
  }

  return (
    <Stack sx={{ p: 2 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Type</TableCell>
            <TableCell>Source</TableCell>
            <TableCell>Mounted at</TableCell>
            <TableCell>Mode</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {mounts.map((m) => (
            <TableRow key={m.Destination}>
              <TableCell>{m.Type}</TableCell>
              {/* Named volumes show their name; bind mounts their host path. */}
              <TableCell sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                {m.Type === 'volume' && m.Name ? m.Name : m.Source}
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{m.Destination}</TableCell>
              <TableCell>
                <Chip size="small" label={m.RW ? 'rw' : 'ro'} variant="outlined" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
  );
}
