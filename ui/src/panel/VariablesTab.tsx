import { useState } from 'react';
import {
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { ddClient } from '../api/docker';
import type { TabProps } from './ServicePanel';

const MASK = '••••••••';
const cellSx = { fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;

export function VariablesTab({ inspect }: TabProps) {
  // Values are hidden by default: env vars often hold passwords and tokens.
  const [reveal, setReveal] = useState(false);
  const vars = (inspect.Config.Env ?? [])
    .map((entry) => {
      const i = entry.indexOf('=');
      return i < 0 ? { key: entry, value: '' } : { key: entry.slice(0, i), value: entry.slice(i + 1) };
    })
    .sort((a, b) => a.key.localeCompare(b.key));

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    ddClient.desktopUI.toast.success('Copied to clipboard');
  };

  if (vars.length === 0) {
    return (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        No environment variables.
      </Typography>
    );
  }

  return (
    <Stack sx={{ p: 2 }} spacing={1}>
      <FormControlLabel
        control={<Switch size="small" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />}
        label="Show values"
      />
      {/* Fixed layout + one-line cells: revealing values must not resize columns or rows. */}
      <Table size="small" sx={{ tableLayout: 'fixed' }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: '40%' }}>Name</TableCell>
            <TableCell>Value</TableCell>
            <TableCell padding="checkbox" sx={{ width: 48 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {vars.map(({ key, value }) => (
            <TableRow key={key} hover>
              <TableCell sx={cellSx} title={key}>
                {key}
              </TableCell>
              <TableCell sx={cellSx} title={reveal ? value : undefined}>
                {reveal ? value : MASK}
              </TableCell>
              <TableCell padding="checkbox">
                <Tooltip title="Copy value">
                  <IconButton size="small" aria-label={`Copy ${key}`} onClick={() => copy(value)}>
                    <ContentCopyIcon fontSize="inherit" />
                  </IconButton>
                </Tooltip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Typography variant="caption" color="text.secondary">
        Read-only. Includes variables set by the image.
      </Typography>
    </Stack>
  );
}
