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
  Tab,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { parseDocument } from 'yaml';
import { composeConfigYaml, ddClient, errorMessage, saveComposeFile, streamProjectLogs } from '../api/docker';
import { readHostFile, type HostFile } from '../api/hostFiles';
import { HighlightedFileEditor } from '../run/HighlightedFileEditor';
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

type ComposeView = 'file' | 'resolved';

/**
 * The project's compose files: each as written, editable and saved in place (checked by Compose first), or the
 * whole project as Compose resolves it (variables filled in, defaults added). Saving doesn't deploy: the canvas
 * then shows what changed and offers to deploy it.
 */
export function ComposeFileDialog({ project, name, open, onClose, onSaved }: ProjectDialogProps & { onSaved?: () => void }) {
  const files = configFileList(project);
  const [view, setView] = useState<ComposeView>('file');
  const [file, setFile] = useState(files[0] ?? '');
  const [hostFile, setHostFile] = useState<HostFile | null>(null);
  const [resolved, setResolved] = useState<string | null>(null);
  /** The text being edited; null when not editing. */
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reads, setReads] = useState(0);
  const text = hostFile?.content.replace(/\r\n/g, '\n') ?? '';
  const dirty = draft !== null && draft !== text;

  useEffect(() => {
    if (!open) return;
    setView('file');
    setFile(files[0] ?? '');
    setDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    if (view === 'file') {
      setHostFile(null);
      readHostFile(file)
        .then((f) => !cancelled && setHostFile(f))
        .catch((err) => !cancelled && setError(errorMessage(err)));
    } else {
      setResolved(null);
      composeConfigYaml(name, files)
        .then((t) => !cancelled && setResolved(t))
        .catch((err) => !cancelled && setError(errorMessage(err)));
    }
    return () => {
      cancelled = true;
    };
    // Re-read when the dialog opens, the view or file changes, or after saving; `files` is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view, file, name, project.configFiles, reads]);

  const save = async () => {
    if (draft === null || !hostFile) return;
    const doc = parseDocument(draft);
    if (doc.errors.length) {
      setError(`The YAML is not valid: ${doc.errors[0].message}`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const content = hostFile.content.includes('\r\n') ? draft.replace(/\r?\n/g, '\r\n') : draft;
      await saveComposeFile(name, files, file, hostFile, content);
      ddClient.desktopUI.toast.success('Saved. Deploy the changes from the canvas when ready.');
      setDraft(null);
      setReads((n) => n + 1);
      onSaved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText((view === 'file' ? draft ?? text : resolved) ?? '');
      ddClient.desktopUI.toast.success('Copied to clipboard');
    } catch (err) {
      ddClient.desktopUI.toast.error(errorMessage(err));
    }
  };

  const editing = draft !== null;
  const loading = view === 'file' ? !hostFile : resolved === null;
  let body: JSX.Element;
  if (loading && !error) body = <CircularProgress size={24} />;
  else if (view === 'resolved') body = resolved !== null ? <YamlView yaml={resolved} /> : <></>;
  else if (editing) {
    body = <HighlightedFileEditor original={text} value={draft} onChange={setDraft} disabled={saving} height={440} />;
  } else body = hostFile ? <YamlView yaml={text} /> : <></>;

  return (
    <Dialog open={open} onClose={saving || dirty ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle component="div">
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
          <DescriptionOutlinedIcon fontSize="small" color="action" />
          <Typography variant="subtitle1" noWrap sx={{ flexGrow: 1 }}>
            {name} compose file
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={view}
            disabled={editing}
            onChange={(_e, v: ComposeView | null) => v && setView(v)}
          >
            <ToggleButton value="file">File</ToggleButton>
            <ToggleButton value="resolved">Resolved</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        {view === 'file' &&
          (files.length > 1 ? (
            <Tabs value={file} onChange={(_e, f: string) => !editing && setFile(f)} variant="scrollable" sx={{ mt: 1 }}>
              {files.map((f) => (
                <Tab key={f} value={f} label={f.split(/[\\/]/).pop()} title={f} disabled={editing && f !== file} />
              ))}
            </Tabs>
          ) : (
            <Typography variant="caption" color="text.secondary" noWrap title={file} sx={{ display: 'block', fontFamily: 'monospace' }}>
              {file}
            </Typography>
          ))}
        {view === 'resolved' && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            The whole project as Compose reads it: variables filled in, defaults added. Read only.
          </Typography>
        )}
      </DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {error}
          </Alert>
        )}
        {body}
      </DialogContent>
      <DialogActions>
        {saving && <CircularProgress size={16} sx={{ mr: 'auto', ml: 2 }} />}
        <Button onClick={copy} disabled={loading}>
          Copy
        </Button>
        {editing ? (
          <>
            <Button
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button variant="contained" onClick={save} disabled={saving || !dirty}>
              Save
            </Button>
          </>
        ) : (
          <>
            {view === 'file' && (
              <Button startIcon={<EditOutlinedIcon />} onClick={() => setDraft(text)} disabled={!hostFile}>
                Edit
              </Button>
            )}
            <Button variant="contained" onClick={onClose}>
              Close
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
