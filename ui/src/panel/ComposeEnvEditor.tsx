import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import { ddClient, errorMessage, saveComposeFile } from '../api/docker';
import { isChangedOnDiskError, readHostFile, type HostFile } from '../api/hostFiles';
import {
  dollarHint,
  editServiceEnv,
  envChanges,
  pickEnvFile,
  rebaseDraft,
  serviceEnv,
  type ComposeEnvEntry,
  type EnvDraftRow,
} from '../model/composeEnv';
import type { EnvVar } from '../model/recreate';
import { HighlightedFileEditor } from '../run/HighlightedFileEditor';

const ENV_KEY = /^[^=\s]+$/;

export interface ComposeTarget {
  project: string;
  service: string;
  configFiles: string[];
}

/** An editor row. `bare` rows came from the file as `KEY` / `KEY:` (no value): left empty, they stay that way. */
interface Row {
  key: string;
  value: string;
  bare: boolean;
  from?: string;
}

type Loaded =
  | { state: 'loading' }
  | { state: 'unavailable'; reason: string }
  | { state: 'ready'; file: string; host: HostFile; entries: ComposeEnvEntry[] };

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

const toRows = (rows: EnvDraftRow[]): Row[] =>
  rows.map((r) => ({ key: r.key, value: r.value ?? '', bare: r.value === null, from: r.from }));
const toDraft = (rows: Row[]): EnvDraftRow[] =>
  rows.map((r) => ({ key: r.key, value: r.bare && r.value === '' ? null : r.value, from: r.from }));

/** Reads the project's compose files and picks the one to edit the service's `environment:` in. */
async function load({ service, configFiles }: ComposeTarget): Promise<Loaded> {
  const files: { path: string; host: HostFile }[] = [];
  for (const path of configFiles) {
    try {
      files.push({ path, host: await readHostFile(path) });
    } catch (err) {
      return { state: 'unavailable', reason: `Can't open ${path} on this machine: ${errorMessage(err)}` };
    }
  }
  const pick = pickEnvFile(files.map((f) => ({ path: f.path, source: f.host.content })), service);
  if ('reason' in pick) return { state: 'unavailable', reason: pick.reason };
  const { host } = files.find((f) => f.path === pick.path)!;
  try {
    const env = serviceEnv(host.content, service);
    if (!env) return { state: 'unavailable', reason: `${baseName(pick.path)} doesn't define ${service}.` };
    if (env.unsupported) return { state: 'unavailable', reason: `Can't edit the variables here: ${env.unsupported}.` };
    return { state: 'ready', file: pick.path, host, entries: env.entries };
  } catch (err) {
    return { state: 'unavailable', reason: errorMessage(err) };
  }
}

/** Errors per row index; fully empty rows are ignored (they're dropped on save). */
function rowErrors(rows: Row[]): Record<number, string> {
  const errors: Record<number, string> = {};
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    if (!r.key && !r.value) return;
    if (!ENV_KEY.test(r.key)) errors[i] = 'No spaces or =';
    else if (seen.has(r.key)) errors[i] = 'Duplicate name';
    seen.add(r.key);
  });
  return errors;
}

interface ComposeEnvEditorProps {
  target: ComposeTarget;
  /** The container's variables, to list the ones that don't come from the file being edited. */
  running: EnvVar[];
  onCancel: () => void;
  /** The file was saved; `file` is its path. */
  onSaved: (file: string) => void;
}

/**
 * Edits a compose service's `environment:` in its compose file. Saving changes the file only: the container
 * keeps its variables until the project is deployed.
 */
export function ComposeEnvEditor({ target, running, onCancel, onSaved }: ComposeEnvEditorProps) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [rows, setRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<string | null>(null); // the edited file, while confirming
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    load(target).then((result) => {
      if (cancelled) return;
      setLoaded(result);
      if (result.state === 'ready') setRows(toRows(result.entries.map((e) => ({ ...e, from: e.key }))));
    });
    return () => {
      cancelled = true;
    };
  }, [target.project, target.service, target.configFiles.join(',')]);

  if (loaded.state === 'loading') {
    return (
      <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 2 }}>
        <CircularProgress size={16} />
        <Typography variant="body2" color="text.secondary">
          Reading the compose file…
        </Typography>
      </Stack>
    );
  }
  if (loaded.state === 'unavailable') {
    return (
      <Stack sx={{ p: 2 }} spacing={1.5}>
        <Alert severity="info" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {loaded.reason} Edit the compose file directly, then deploy the changes.
        </Alert>
        <Stack direction="row" justifyContent="flex-end">
          <Button size="small" onClick={onCancel}>
            Back
          </Button>
        </Stack>
      </Stack>
    );
  }

  const { file, host, entries } = loaded;
  const fileName = baseName(file);
  const errors = rowErrors(rows);
  const changes = envChanges(entries, toDraft(rows));
  const valid = Object.keys(errors).length === 0;
  const update = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const fileKeys = new Set(entries.map((e) => e.key));
  const others = running.map((v) => v.key).filter((k) => !fileKeys.has(k));

  const review = () => {
    setError(null);
    try {
      setPreview(editServiceEnv(host.content, target.service, changes));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const save = async () => {
    if (preview === null) return;
    setSaving(true);
    setError(null);
    setConflict(false);
    setNotice(null);
    try {
      await saveComposeFile(target.project, target.configFiles, file, host, preview);
      setPreview(null);
      ddClient.desktopUI.toast.success(`Saved to ${fileName}. Deploy the changes to update the container.`);
      onSaved(file);
    } catch (err) {
      setPreview(null);
      if (isChangedOnDiskError(err)) setConflict(true);
      else setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // The file changed on disk while editing: read it again and redo the user's changes on top of it.
  const reapply = async () => {
    setSaving(true);
    setError(null);
    try {
      const fresh = await readHostFile(file);
      const env = serviceEnv(fresh.content, target.service);
      if (!env) throw new Error(`${fileName} no longer defines ${target.service}.`);
      if (env.unsupported) throw new Error(`Can't edit the variables here: ${env.unsupported}.`);
      setLoaded({ state: 'ready', file, host: fresh, entries: env.entries });
      setRows(toRows(rebaseDraft(env.entries, changes)));
      setConflict(false);
      setNotice(`Your changes were applied to the new version of ${fileName}. Check them, then save again.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack sx={{ p: 2 }} spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        <code>environment:</code> of <b>{target.service}</b> in{' '}
        <span title={file} style={{ fontFamily: 'monospace' }}>
          {fileName}
        </span>
      </Typography>
      {rows.map((row, i) => (
        <Stack key={i} direction="row" spacing={1} alignItems="flex-start">
          <TextField
            size="small"
            label="Name"
            value={row.key}
            disabled={saving}
            error={!!errors[i]}
            helperText={errors[i]}
            onChange={(e) => update(i, { key: e.target.value })}
            sx={{ width: '40%', flexShrink: 0 }}
            slotProps={{ htmlInput: { style: { fontFamily: 'monospace' } } }}
          />
          <TextField
            size="small"
            label="Value"
            value={row.value}
            placeholder={row.bare ? 'From the shell or .env' : undefined}
            disabled={saving}
            helperText={dollarHint(row.value)}
            onChange={(e) => update(i, { value: e.target.value })}
            sx={{ flexGrow: 1 }}
            slotProps={{ htmlInput: { style: { fontFamily: 'monospace' } }, inputLabel: row.bare ? { shrink: true } : undefined }}
          />
          <IconButton
            aria-label={`Remove ${row.key}`}
            disabled={saving}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}
            sx={{ mt: 0.5 }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      ))}
      <Stack direction="row">
        <Button
          size="small"
          variant="outlined"
          startIcon={<AddIcon />}
          disabled={saving}
          onClick={() => setRows([...rows, { key: '', value: '', bare: false }])}
        >
          Add variable
        </Button>
      </Stack>
      {notice && <Alert severity="info">{notice}</Alert>}
      {conflict && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" disabled={saving} onClick={reapply}>
              Reload and re-apply
            </Button>
          }
        >
          {fileName} was changed on disk since you started editing.
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          Could not save: {error}
        </Alert>
      )}
      <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
        {saving && (
          <>
            <CircularProgress size={16} />
            <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }} noWrap>
              {conflict ? `Reading ${fileName}…` : `Saving ${fileName}…`}
            </Typography>
          </>
        )}
        <Button size="small" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="small"
          variant="contained"
          disabled={saving || conflict || !valid || changes.length === 0}
          onClick={review}
        >
          Save
        </Button>
      </Stack>
      {others.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-word' }}>
          Not editable here, because they come from the image, an env_file or another compose file:{' '}
          <span style={{ fontFamily: 'monospace' }}>{others.join(', ')}</span>. A variable added here with the same
          name overrides them.
        </Typography>
      )}

      <Dialog open={preview !== null} onClose={() => !saving && setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle>Save to {fileName}?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            The highlighted lines change. The container keeps its current variables until you deploy the changes. The
            previous version is kept as {fileName}.bak.
          </DialogContentText>
          {preview !== null && <HighlightedFileEditor original={host.content} value={preview} onChange={() => undefined} disabled height={300} />}
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setPreview(null)}>
            Cancel
          </Button>
          <Button variant="contained" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
