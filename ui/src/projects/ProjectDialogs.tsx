import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import { composeConfigYaml, ddClient, errorMessage, streamProjectLogs } from '../api/docker';
import { configFileList, runningCount, type Project } from '../model/projects';
import { LogView } from '../panel/LogView';
import { YamlView } from './YamlView';

interface ProjectDialogProps {
  project: Project;
  /** The Compose project name. */
  name: string;
  open: boolean;
  onClose: () => void;
}

/** Logs of every service in the project, interleaved, each line prefixed with its service. */
export function ProjectLogsDialog({ project, name, open, onClose }: ProjectDialogProps) {
  // `compose logs -f` exits once every container has stopped, so follow again when one starts.
  const anyRunning = runningCount(project) > 0;
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg" slotProps={{ paper: { sx: { height: '80vh' } } }}>
      <DialogTitle>{name} logs</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', p: 0 }}>
        {open && (
          <LogView
            streamKey={`${name}/${anyRunning}`}
            start={(onLine, onEnd) => streamProjectLogs(name, onLine, onEnd)}
            endedReason="no containers running"
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/** The project's compose file as Compose resolves it: variables filled in, defaults added. */
export function ComposeFileDialog({ project, name, open, onClose }: ProjectDialogProps) {
  const [yaml, setYaml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const files = configFileList(project);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setYaml(null);
    setError(null);
    composeConfigYaml(name, files)
      .then((text) => !cancelled && setYaml(text))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
    // Re-read when the dialog opens or the files change; `files` is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, name, project.configFiles]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(yaml ?? '');
      ddClient.desktopUI.toast.success('Copied to clipboard');
    } catch (err) {
      ddClient.desktopUI.toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle component="div">
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
          <DescriptionOutlinedIcon fontSize="small" color="action" />
          <Typography variant="subtitle1" noWrap title={files.join(', ')} sx={{ fontFamily: 'monospace' }}>
            {files.join(', ')}
          </Typography>
        </Stack>
      </DialogTitle>
      <DialogContent>
        {error ? (
          <Alert severity="error">Could not read the compose file: {error}</Alert>
        ) : yaml === null ? (
          <CircularProgress size={24} />
        ) : (
          <YamlView yaml={yaml} />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={copy} disabled={!yaml}>
          Copy
        </Button>
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
