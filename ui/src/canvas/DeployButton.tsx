import { Box, Button, Chip, CircularProgress, Stack, Tooltip, Typography } from '@mui/material';
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import type { PendingState } from '../hooks/usePendingChanges';
import type { PendingChanges } from '../model/pending';

/** What a deploy would do, for the Deploy button's tooltip. */
function deploySummary(p: PendingChanges): string {
  const parts = [
    p.added.length ? `create ${p.added.join(', ')}` : '',
    p.changed.length ? `recreate ${p.changed.join(', ')}` : '',
    p.removed.length ? `remove ${p.removed.join(', ')}` : '',
  ].filter(Boolean);
  return `Runs docker compose up -d${p.removed.length ? ' --remove-orphans' : ''}: ${parts.join('; ')}. Volumes are kept.`;
}

/** "Deploy changes (n)" when the compose files differ from what runs; a warning chip when they don't parse. */
export function DeployButton({ pendingState }: { pendingState: PendingState }) {
  const { pending, count, deploying, progress, error } = pendingState;
  if (error) {
    return (
      <Tooltip title={<Box sx={{ whiteSpace: 'pre-wrap' }}>{error}</Box>}>
        <Chip size="small" color="warning" variant="outlined" icon={<WarningAmberIcon />} label="Compose file has errors" />
      </Tooltip>
    );
  }
  if (!pending || (count === 0 && !deploying)) return null;
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
      {deploying && (
        <Typography variant="caption" color="text.secondary" noWrap title={progress ?? undefined} sx={{ maxWidth: 260 }}>
          {progress ?? 'Deploying…'}
        </Typography>
      )}
      <Tooltip title={deploySummary(pending)}>
        <span>
          <Button
            variant="outlined"
            color="warning"
            size="small"
            startIcon={deploying ? <CircularProgress size={14} color="inherit" /> : <RocketLaunchOutlinedIcon />}
            disabled={deploying}
            onClick={pendingState.deploy}
            sx={{ flexShrink: 0 }}
          >
            {deploying ? 'Deploying…' : `Deploy changes (${count})`}
          </Button>
        </span>
      </Tooltip>
    </Stack>
  );
}
