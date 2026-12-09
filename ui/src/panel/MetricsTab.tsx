import { useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import { SparkLineChart } from '@mui/x-charts/SparkLineChart';
import { errorMessage, statsOnce } from '../api/docker';
import type { ContainerStats } from '../model/types';
import type { TabProps } from './ServicePanel';

const INTERVAL_MS = 3000;
const MAX_SAMPLES = 40;

function Metric({ label, value, detail, history }: { label: string; value: string; detail?: string; history?: number[] }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction="row" alignItems="baseline" spacing={1}>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
          {label}
        </Typography>
        <Typography variant="h6">{value}</Typography>
      </Stack>
      {detail && (
        <Typography variant="caption" color="text.secondary">
          {detail}
        </Typography>
      )}
      {history && history.length > 1 && (
        <SparkLineChart data={history} height={48} area curve="linear" showTooltip showHighlight yAxis={{ min: 0 }} />
      )}
    </Paper>
  );
}

export function MetricsTab({ container }: TabProps) {
  const [samples, setSamples] = useState<ContainerStats[]>([]);
  const [error, setError] = useState<string>();
  const running = container.State === 'running';

  // `docker stats --no-stream` itself takes a second or two, so wait for each sample before
  // scheduling the next rather than using setInterval and piling up processes.
  useEffect(() => {
    setSamples([]);
    setError(undefined);
    if (!running) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const s = await statsOnce(container.Id);
        if (cancelled) return;
        setSamples((prev) => [...prev, s].slice(-MAX_SAMPLES));
        setError(undefined);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
      if (!cancelled) timer = setTimeout(poll, INTERVAL_MS);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [container.Id, running]);

  if (!running) {
    return (
      <Typography color="text.secondary" sx={{ m: 'auto' }}>
        Container is not running.
      </Typography>
    );
  }
  if (samples.length === 0) {
    return error ? (
      <Alert severity="error" sx={{ m: 2 }}>Could not read stats: {error}</Alert>
    ) : (
      <CircularProgress sx={{ m: 'auto' }} />
    );
  }

  const latest = samples[samples.length - 1];
  return (
    <Stack spacing={1.5} sx={{ p: 2 }}>
      <Metric label="CPU" value={`${latest.cpu.toFixed(1)}%`} history={samples.map((s) => s.cpu)} />
      <Metric
        label="Memory"
        value={`${latest.memPct.toFixed(1)}%`}
        detail={latest.memUsage}
        history={samples.map((s) => s.memPct)}
      />
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
        <Metric label="Network I/O" value="" detail={latest.netIO} />
        <Metric label="Block I/O" value="" detail={latest.blockIO} />
      </Box>
      <Typography variant="caption" color="text.secondary">
        Processes: {latest.pids} · updates every {INTERVAL_MS / 1000}s
        {error ? ` · last update failed: ${error}` : ''}
      </Typography>
    </Stack>
  );
}
