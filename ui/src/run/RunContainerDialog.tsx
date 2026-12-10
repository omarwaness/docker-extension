import { useEffect, useMemo, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import VerifiedIcon from '@mui/icons-material/Verified';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import {
  errorMessage,
  imageExposedPorts,
  listImages,
  runContainer,
  searchHub,
} from '../api/docker';
import { emptySpec, RESTART_POLICIES, validate, type RunSpec } from '../model/runSpec';
import type { HubSearchResult, ImageSummary } from '../model/types';

const SEARCH_DELAY_MS = 400;
const MIN_SEARCH = 2;

type Option =
  | { group: 'On this machine'; image: ImageSummary }
  | { group: 'Docker Hub'; hub: HubSearchResult };

/** The chosen image: local ones run as they are; Hub ones get a tag field and are pulled first. */
type Picked = { source: 'local'; ref: string } | { source: 'hub'; name: string } | { source: 'typed'; ref: string };

const optionLabel = (o: Option | string) =>
  typeof o === 'string' ? o : o.group === 'Docker Hub' ? o.hub.name : o.image.ref;

function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}

/** `nginx` → `nginx:latest`; references with a tag or digest stay as they are. */
function withTag(ref: string): string {
  const last = ref.split('/').pop() ?? ref;
  return ref.includes('@') || last.includes(':') ? ref : `${ref}:latest`;
}

// ── Rows editor ────────────────────────────────────────────────────────────────

interface RowsProps<K extends string> {
  title: string;
  rows: Record<K, string>[];
  fields: { key: K; label: string; placeholder?: string; width?: number }[];
  errors: Record<string, string>;
  errorPrefix: string;
  disabled: boolean;
  onChange: (rows: Record<K, string>[]) => void;
}

function Rows<K extends string>({ title, rows, fields, errors, errorPrefix, disabled, onChange }: RowsProps<K>) {
  const blank = Object.fromEntries(fields.map((f) => [f.key, ''])) as Record<K, string>;
  return (
    <Stack spacing={1}>
      <Stack direction="row" alignItems="center">
        <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
          {title}
        </Typography>
        <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={disabled} onClick={() => onChange([...rows, blank])}>
          Add
        </Button>
      </Stack>
      {rows.map((row, i) => (
        <Stack key={i} direction="row" spacing={1} alignItems="flex-start">
          {fields.map((f) => {
            const error = errors[`${errorPrefix}.${i}.${f.key}`];
            return (
              <TextField
                key={f.key}
                size="small"
                label={f.label}
                placeholder={f.placeholder}
                value={row[f.key]}
                disabled={disabled}
                error={!!error}
                helperText={error}
                sx={f.width ? { width: f.width, flexShrink: 0 } : { flexGrow: 1 }}
                onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, [f.key]: e.target.value } : r)))}
              />
            );
          })}
          <IconButton
            aria-label="Remove"
            disabled={disabled}
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            sx={{ mt: 0.5 }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      ))}
    </Stack>
  );
}

// ── Dialog ─────────────────────────────────────────────────────────────────────

interface RunContainerDialogProps {
  open: boolean;
  /** Names of existing containers, so a clash is caught before Docker rejects it. */
  takenNames: Set<string>;
  onClose: () => void;
  /** Called with the new container's ID once it is running. */
  onRun: (id: string) => void;
}

export function RunContainerDialog({ open, takenNames, onClose, onRun }: RunContainerDialogProps) {
  const [images, setImages] = useState<ImageSummary[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [input, setInput] = useState('');
  const [hub, setHub] = useState<HubSearchResult[]>([]);
  const [hubLoading, setHubLoading] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [tag, setTag] = useState('latest');
  const [spec, setSpec] = useState<RunSpec>(emptySpec());
  const [touched, setTouched] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Start fresh each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setInput('');
    setHub([]);
    setPicked(null);
    setTag('latest');
    setSpec(emptySpec());
    setTouched(false);
    setProgress(null);
    setError(null);
    setImagesLoading(true);
    listImages()
      .then(setImages)
      .catch((err) => setError(`Could not list images: ${errorMessage(err)}`))
      .finally(() => setImagesLoading(false));
  }, [open]);

  // Search Docker Hub shortly after typing stops.
  useEffect(() => {
    const term = input.trim();
    if (picked || term.length < MIN_SEARCH) {
      setHub([]);
      setHubLoading(false);
      return;
    }
    let cancelled = false;
    setHubLoading(true);
    const timer = setTimeout(() => {
      searchHub(term)
        .then((results) => !cancelled && setHub(results))
        .catch(() => !cancelled && setHub([])) // Offline or rate limited: local images still work.
        .finally(() => !cancelled && setHubLoading(false));
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [input, picked]);

  const localRefs = useMemo(() => new Set(images.map((i) => i.ref)), [images]);
  const term = input.trim().toLowerCase();
  const options: Option[] = [
    ...images
      .filter((image) => !term || image.ref.toLowerCase().includes(term))
      .map((image) => ({ group: 'On this machine' as const, image })),
    ...hub.map((h) => ({ group: 'Docker Hub' as const, hub: h })),
  ];

  const imageRef =
    picked?.source === 'hub' ? `${picked.name}:${tag.trim() || 'latest'}` : picked ? picked.ref : '';
  const fullSpec = { ...spec, image: imageRef };
  const errors = validate(fullSpec, takenNames);
  const valid = Object.keys(errors).length === 0;
  const shown = touched ? errors : {};

  const pick = (value: Option | string | null) => {
    if (!value) return;
    setError(null);
    if (typeof value === 'string') {
      const ref = value.trim();
      if (!ref) return;
      setPicked({ source: localRefs.has(withTag(ref)) ? 'local' : 'typed', ref });
      return;
    }
    if (value.group === 'Docker Hub') {
      setPicked({ source: 'hub', name: value.hub.name });
      return;
    }
    const ref = value.image.ref;
    setPicked({ source: 'local', ref });
    // Pre-fill the ports the image declares; the host side defaults to the same number.
    imageExposedPorts(ref)
      .then((ports) =>
        setSpec((s) =>
          s.ports.length > 0
            ? s
            : {
                ...s,
                ports: ports.map((p) => {
                  const [port, proto] = p.split('/');
                  return { host: port, container: proto && proto !== 'tcp' ? p : port };
                }),
              },
        ),
      )
      .catch(() => undefined);
  };

  const run = async () => {
    setTouched(true);
    if (!valid || running) return;
    setRunning(true);
    setError(null);
    setProgress(null);
    try {
      const id = await runContainer(fullSpec, {
        pull: !localRefs.has(withTag(fullSpec.image)),
        onProgress: setProgress,
      });
      onRun(id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const set = <K extends keyof RunSpec>(key: K, value: RunSpec[K]) => setSpec((s) => ({ ...s, [key]: value }));

  const pickStep = (
    <Autocomplete<Option, false, false, true>
      freeSolo
      autoHighlight
      openOnFocus
      options={options}
      groupBy={(o) => o.group}
      getOptionLabel={optionLabel}
      filterOptions={(o) => o} // Filtered above: local by substring, Hub by Docker's own search.
      loading={imagesLoading || hubLoading}
      inputValue={input}
      onInputChange={(_e, value) => setInput(value)}
      onChange={(_e, value) => pick(value)}
      renderOption={({ key, ...props }, o) => (
        <Box component="li" key={key} {...props}>
          {o.group === 'On this machine' ? (
            <Stack direction="row" spacing={1} sx={{ width: '100%' }}>
              <Typography variant="body2" noWrap sx={{ flexGrow: 1, fontFamily: 'monospace' }}>
                {o.image.ref}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatSize(o.image.size)}
              </Typography>
            </Stack>
          ) : (
            <Stack sx={{ width: '100%', minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" noWrap sx={{ fontFamily: 'monospace' }}>
                  {o.hub.name}
                </Typography>
                {o.hub.official && (
                  <Tooltip title="Docker Official Image">
                    <VerifiedIcon fontSize="inherit" color="primary" />
                  </Tooltip>
                )}
                <Box sx={{ flexGrow: 1 }} />
                <StarBorderIcon fontSize="inherit" sx={{ color: 'text.secondary' }} />
                <Typography variant="caption" color="text.secondary">
                  {o.hub.stars.toLocaleString()}
                </Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary" noWrap>
                {o.hub.description}
              </Typography>
            </Stack>
          )}
        </Box>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          autoFocus
          label="Image"
          placeholder="Search local images and Docker Hub, or type a reference"
          helperText="Press Enter to use what you typed, e.g. ghcr.io/org/app:1.2"
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {(imagesLoading || hubLoading) && <CircularProgress size={16} />}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );

  const configureStep = picked && (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Typography variant="body2" sx={{ fontFamily: 'monospace' }} noWrap>
          {picked.source === 'hub' ? picked.name : picked.ref}
        </Typography>
        <Chip
          size="small"
          variant="outlined"
          label={picked.source === 'local' ? 'On this machine' : picked.source === 'hub' ? 'Docker Hub' : 'Will be pulled'}
        />
        <Box sx={{ flexGrow: 1 }} />
        {!running && (
          <Link
            component="button"
            variant="body2"
            onClick={() => {
              setPicked(null);
              setSpec(emptySpec());
              setTouched(false);
              setError(null);
            }}
          >
            Change image
          </Link>
        )}
      </Stack>
      <Stack direction="row" spacing={1}>
        {picked.source === 'hub' && (
          <TextField
            size="small"
            label="Tag"
            value={tag}
            disabled={running}
            onChange={(e) => setTag(e.target.value)}
            sx={{ width: 160 }}
          />
        )}
        <TextField
          size="small"
          label="Container name"
          placeholder="Random if empty"
          value={spec.name}
          disabled={running}
          error={!!shown.name}
          helperText={shown.name}
          onChange={(e) => set('name', e.target.value)}
          sx={{ flexGrow: 1 }}
        />
      </Stack>
      <Rows
        title="Ports"
        rows={spec.ports}
        fields={[
          { key: 'host', label: 'Host port', placeholder: 'Any', width: 130 },
          { key: 'container', label: 'Container port', placeholder: '80' },
        ]}
        errors={shown}
        errorPrefix="ports"
        disabled={running}
        onChange={(rows) => set('ports', rows)}
      />
      <Rows
        title="Environment variables"
        rows={spec.env}
        fields={[
          { key: 'key', label: 'Name', width: 200 },
          { key: 'value', label: 'Value' },
        ]}
        errors={shown}
        errorPrefix="env"
        disabled={running}
        onChange={(rows) => set('env', rows)}
      />
      <Accordion disableGutters variant="outlined" sx={{ '&:before': { display: 'none' } }}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2">Advanced</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={2.5}>
            <Rows
              title="Volumes"
              rows={spec.volumes}
              fields={[
                { key: 'source', label: 'Volume or host path', placeholder: 'my-data or C:/data', width: 220 },
                { key: 'target', label: 'Container path', placeholder: '/data' },
              ]}
              errors={shown}
              errorPrefix="volumes"
              disabled={running}
              onChange={(rows) => set('volumes', rows)}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                select
                size="small"
                label="Restart policy"
                value={spec.restart}
                disabled={running}
                onChange={(e) => set('restart', e.target.value as RunSpec['restart'])}
                sx={{ width: 200 }}
              >
                {RESTART_POLICIES.map((p) => (
                  <MenuItem key={p} value={p}>
                    {p}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                label="Command"
                placeholder="Image default"
                value={spec.command}
                disabled={running}
                onChange={(e) => set('command', e.target.value)}
                sx={{ flexGrow: 1 }}
              />
            </Stack>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );

  return (
    <Dialog open={open} onClose={running ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Run a container</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 1 }}>{configureStep || pickStep}</Box>
        {error && (
          <Alert severity="error" sx={{ mt: 2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        {running && (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexGrow: 1, minWidth: 0, pl: 2 }}>
            <CircularProgress size={16} />
            <Typography variant="caption" color="text.secondary" noWrap title={progress ?? undefined}>
              {progress ?? 'Working…'}
            </Typography>
          </Stack>
        )}
        <Button onClick={onClose} disabled={running}>
          Cancel
        </Button>
        <Button variant="contained" onClick={run} disabled={!picked || running || (touched && !valid)}>
          Run
        </Button>
      </DialogActions>
    </Dialog>
  );
}
