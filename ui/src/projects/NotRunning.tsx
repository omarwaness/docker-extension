import { Box, Button, CircularProgress, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { ddClient, errorMessage } from '../api/docker';
import type { ProjectActionState } from '../hooks/useProjectAction';
import { configFileList, quote, type Project } from '../model/projects';

/** Command that starts a compose project again from the files it was last run with. */
export function upCommand(project: Project): string | null {
  const files = configFileList(project);
  if (files.length === 0) return null;
  return `docker compose -p ${quote(project.name)} ${files.map((f) => `-f ${quote(f)}`).join(' ')} up -d`;
}

interface NotRunningProps {
  project: Project;
  actions: ProjectActionState;
  /** A button that adds a service to the project, when that's possible. */
  addService?: JSX.Element;
}

/** Canvas empty state for a project with no containers. */
export function NotRunning({ project, actions, addService }: NotRunningProps) {
  const command = upCommand(project);
  const canStart = actions.actions.includes('up');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command ?? '');
      ddClient.desktopUI.toast.success('Copied to clipboard');
    } catch (err) {
      ddClient.desktopUI.toast.error(errorMessage(err));
    }
  };

  return (
    <Stack spacing={1.5} alignItems="center" sx={{ m: 'auto', maxWidth: '90%' }}>
      <Typography color="text.secondary">{project.name} is not running.</Typography>
      {canStart && (
        <>
          <Button
            variant="contained"
            startIcon={actions.busy ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
            disabled={actions.busy}
            onClick={() => actions.request('up')}
          >
            {actions.busy ? 'Starting…' : 'Start'}
          </Button>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: '100%', minHeight: '1.5em' }}>
            {actions.progress ?? ''}
          </Typography>
        </>
      )}
      {command && (
        <>
          <Typography variant="body2" color="text.secondary">
            {canStart ? 'Or run it yourself:' : 'Start it with:'}
          </Typography>
          <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: 0.5, py: 0.5, maxWidth: '100%' }}>
            <Box component="code" sx={{ overflowX: 'auto', whiteSpace: 'nowrap', fontSize: 'body2.fontSize' }}>
              {command}
            </Box>
            <Tooltip title="Copy">
              <IconButton size="small" onClick={copy} aria-label="Copy command">
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Paper>
        </>
      )}
      {addService}
    </Stack>
  );
}
