import { useState } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { ddClient, errorMessage, recreateContainer } from '../api/docker';
import { parseEnv, type EnvVar } from '../model/recreate';
import { composeServiceOf } from '../model/projects';
import { COMPOSE_SERVICE_LABEL } from '../model/types';
import { ComposeEnvEditor } from './ComposeEnvEditor';
import type { TabProps } from './ServicePanel';

const MASK = '••••••••';
const cellSx = { fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
const ENV_KEY = /^[^=\s]+$/;

const sortByKey = (vars: EnvVar[]) => [...vars].sort((a, b) => a.key.localeCompare(b.key));

/** Errors per row index; fully empty rows are ignored (they're dropped on save). */
function rowErrors(rows: EnvVar[]): Record<number, string> {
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

export function VariablesTab({ container, inspect, onReplaced, compose }: TabProps) {
  // Values are hidden by default: env vars often hold passwords and tokens.
  const [reveal, setReveal] = useState(false);
  const [draft, setDraft] = useState<EnvVar[] | null>(null); // non-null while editing
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [composeEditing, setComposeEditing] = useState(false);

  const vars = sortByKey(parseEnv(inspect.Config.Env));
  // A compose service gets its variables from the compose file: edits go there (the next `up` would undo an edit
  // to the container), and reach the container when the project is deployed.
  const composeService = !!container.Labels?.[COMPOSE_SERVICE_LABEL];
  const target = composeService ? composeServiceOf(container) : null;
  const editable = !composeService || !!target;

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    ddClient.desktopUI.toast.success('Copied to clipboard');
  };

  const startEditing = () => {
    setError(null);
    if (composeService) setComposeEditing(true);
    else setDraft(vars);
  };

  const save = async () => {
    if (!draft) return;
    setConfirming(false);
    setSaving(true);
    setError(null);
    try {
      const newId = await recreateContainer(
        inspect,
        draft.filter((r) => r.key),
        setProgress,
      );
      ddClient.desktopUI.toast.success('Variables saved; the container was recreated');
      setDraft(null);
      onReplaced(newId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  // ── Editing a compose service's file ─────────────────────────────────────────
  if (composeEditing && target) {
    return (
      <ComposeEnvEditor
        target={target}
        running={vars}
        onCancel={() => setComposeEditing(false)}
        onSaved={() => {
          setComposeEditing(false);
          compose?.onSaved();
        }}
      />
    );
  }

  // ── Editing ──────────────────────────────────────────────────────────────────
  if (draft) {
    const errors = rowErrors(draft);
    const valid = Object.keys(errors).length === 0;
    const update = (i: number, patch: Partial<EnvVar>) =>
      setDraft(draft.map((r, j) => (j === i ? { ...r, ...patch } : r)));

    return (
      <Stack sx={{ p: 2 }} spacing={1.5}>
        {draft.map((row, i) => (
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
              disabled={saving}
              onChange={(e) => update(i, { value: e.target.value })}
              sx={{ flexGrow: 1 }}
              slotProps={{ htmlInput: { style: { fontFamily: 'monospace' } } }}
            />
            <IconButton
              aria-label={`Remove ${row.key}`}
              disabled={saving}
              onClick={() => setDraft(draft.filter((_, j) => j !== i))}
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
            onClick={() => setDraft([...draft, { key: '', value: '' }])}
          >
            Add variable
          </Button>
        </Stack>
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
                {progress ?? 'Working…'}
              </Typography>
            </>
          )}
          <Button size="small" disabled={saving} onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" disabled={saving || !valid} onClick={() => setConfirming(true)}>
            Save
          </Button>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          Removing a variable the image sets only drops your override; the image's value comes back.
        </Typography>

        <Dialog open={confirming} onClose={() => setConfirming(false)}>
          <DialogTitle>Recreate the container?</DialogTitle>
          <DialogContent>
            <DialogContentText>
              Docker can't change variables in place, so the container is replaced with a copy that has the new
              variables. It keeps its name, image, volumes and data, ports, networks and all other settings.
              {inspect.State.Status === 'running' && ' It restarts, so it is briefly unavailable.'} If anything fails,
              the old container is restored.
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="contained" onClick={save}>
              Recreate
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    );
  }

  // ── Viewing ──────────────────────────────────────────────────────────────────
  const editButton = editable && (
    <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={startEditing}>
      Edit
    </Button>
  );

  // Saved to the compose file but not deployed yet: the container still has the old variables.
  const notDeployed = compose?.pending === 'changed' && (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" size="small" disabled={compose.deploying} onClick={compose.onDeploy}>
          {compose.deploying ? 'Deploying…' : 'Deploy'}
        </Button>
      }
    >
      The compose file has changes this container doesn't have yet. Deploy them to apply them.
    </Alert>
  );

  if (vars.length === 0) {
    return (
      <Stack spacing={1.5} alignItems="center" sx={{ m: 'auto' }}>
        {notDeployed}
        <Typography color="text.secondary">No environment variables.</Typography>
        {editable && (
          <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={startEditing}>
            Add variable
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Stack sx={{ p: 2 }} spacing={1}>
      {notDeployed}
      <Stack direction="row" alignItems="center">
        <FormControlLabel
          control={<Switch size="small" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />}
          label="Show values"
          sx={{ flexGrow: 1 }}
        />
        {editButton}
      </Stack>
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
        {!composeService
          ? 'Includes variables set by the image. Saving changes recreates the container.'
          : target
            ? 'Includes variables set by the image. Saving changes the compose file; the container changes when you deploy.'
            : 'Set in the compose file. Edit it there, then recreate the project. Includes variables set by the image.'}
      </Typography>
    </Stack>
  );
}
