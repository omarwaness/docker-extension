import { Box, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { ddClient, errorMessage } from '../api/docker';
import type { Project } from '../model/projects';

/** Shell-quotes a path only when it needs it. */
const quote = (s: string) => (/^[\w./:\\-]+$/.test(s) ? s : `"${s}"`);

/** Command that starts a compose project again from the files it was last run with. */
export function upCommand(project: Project): string | null {
  if (!project.configFiles) return null;
  const files = project.configFiles.split(',').map((f) => `-f ${quote(f.trim())}`).join(' ');
  return `docker compose -p ${quote(project.name)} ${files} up -d`;
}

/** Canvas empty state for a project with no containers. */
export function NotRunning({ project }: { project: Project }) {
  const command = upCommand(project);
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
      <Typography color="text.secondary">
        {project.name} is not running{command ? '. Start it with:' : '.'}
      </Typography>
      {command && (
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
      )}
    </Stack>
  );
}
