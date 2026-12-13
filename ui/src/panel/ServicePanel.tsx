import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, CircularProgress, IconButton, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { errorMessage, inspectContainer } from '../api/docker';
import { detectDb } from '../api/db';
import type { PendingKind } from '../model/pending';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo, type ContainerInspect } from '../model/types';
import { containerName } from '../model/projects';
import { OverviewTab } from './OverviewTab';
import { LogsTab } from './LogsTab';
import { MetricsTab } from './MetricsTab';
import { VariablesTab } from './VariablesTab';
import { NetworkingTab } from './NetworkingTab';
import { VolumesTab } from './VolumesTab';
import { DatabaseTab } from './DatabaseTab';
import { StatusDot } from './StatusDot';

// The panel overlays the right part of the canvas: just over half of it, but never narrower
// than PANEL_MIN_WIDTH (or wider than the canvas).
const PANEL_FRACTION = 0.55;
const PANEL_MIN_WIDTH = 480;
export const PANEL_CSS_WIDTH = `min(100%, max(${PANEL_FRACTION * 100}%, ${PANEL_MIN_WIDTH}px))`;
/** The panel's width in px for a canvas `containerWidth` px wide; matches PANEL_CSS_WIDTH. */
export const panelWidthFor = (containerWidth: number) =>
  Math.min(containerWidth, Math.max(containerWidth * PANEL_FRACTION, PANEL_MIN_WIDTH));

const TABS = ['Overview', 'Logs', 'Metrics', 'Variables', 'Networking', 'Volumes', 'Database'] as const;
type TabName = (typeof TABS)[number];

interface ServicePanelProps {
  container: ContainerInfo;
  onClose: () => void;
  /** The container was replaced by a new one (e.g. recreated with new variables); the panel should follow it. */
  onReplaced: (newId: string) => void;
  /** For a compose project's container: its pending state, and how to reload and deploy it. */
  compose?: ComposeTabState;
  /** The container is gone and a deploy is creating its replacement: show that instead of its tabs. */
  replacing?: boolean;
}

/** Right-hand details panel for one container. Only the active tab is mounted, so log
 * streams and stats polling stop as soon as their tab or the panel closes. */
export function ServicePanel({ container, onClose, onReplaced, compose, replacing }: ServicePanelProps) {
  const [tab, setTab] = useState<TabName>('Overview');
  const [inspect, setInspect] = useState<ContainerInspect>();
  const [error, setError] = useState<string>();
  const name = containerName(container);
  const title = container.Labels?.[COMPOSE_SERVICE_LABEL] || name;
  // The Database tab only exists for supported database containers.
  const isDb = useMemo(() => !!inspect && !!detectDb(inspect), [inspect]);
  const tabs = TABS.filter((t) => t !== 'Database' || isDb);
  const activeTab: TabName = tabs.includes(tab) ? tab : 'Overview';

  // Re-inspect whenever `docker events` reports a change to this container.
  useEffect(() => {
    let cancelled = false;
    inspectContainer(container.Id)
      .then((result) => {
        if (cancelled) return;
        setInspect(result);
        setError(undefined);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [container.Id, container.State, container.Status]);

  // A different container was clicked: drop the old one's details.
  useEffect(() => setInspect(undefined), [container.Id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  let body: JSX.Element;
  if (replacing) {
    body = (
      <Stack spacing={1.5} alignItems="center" sx={{ m: 'auto' }}>
        <CircularProgress size={24} />
        <Typography color="text.secondary">Deploying: {title} is being recreated…</Typography>
      </Stack>
    );
  } else if (error && !inspect) {
    body = <Alert severity="error" sx={{ m: 2 }}>Could not inspect container: {error}</Alert>;
  } else if (!inspect) {
    body = <CircularProgress sx={{ m: 'auto' }} />;
  } else {
    const props = { container, inspect, name, onReplaced, compose };
    body = {
      Overview: <OverviewTab {...props} />,
      Logs: <LogsTab {...props} />,
      Metrics: <MetricsTab {...props} />,
      Variables: <VariablesTab {...props} />,
      Networking: <NetworkingTab {...props} />,
      Volumes: <VolumesTab {...props} />,
      Database: <DatabaseTab {...props} />,
    }[activeTab];
  }

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        borderLeft: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        // clip, not hidden: nothing (e.g. auto-scrolling logs) may scroll the header and tabs away.
        overflow: 'clip',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ px: 3, pt: 2.5, pb: 1, flexShrink: 0 }}>
        <StatusDot state={container.State} tooltip={container.Status} />
        <Typography variant="h6" noWrap title={name} sx={{ flexGrow: 1, minWidth: 0, fontWeight: 600 }}>
          {title}
        </Typography>
        <Tooltip title="Close (Esc)">
          <IconButton onClick={onClose} aria-label="Close details">
            <CloseIcon />
          </IconButton>
        </Tooltip>
      </Stack>
      <Tabs
        value={activeTab}
        onChange={(_e, value: TabName) => setTab(value)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ borderBottom: 1, borderColor: 'divider', px: 1, flexShrink: 0 }}
      >
        {tabs.map((t) => (
          <Tab key={t} value={t} label={t} />
        ))}
      </Tabs>
      {/* Logs and Database scroll inside their own views; every other tab scrolls here. */}
      <Box
        sx={{
          // Basis 0: size from the space left over, never from the content (a long log would
          // otherwise squash the header and tabs above it).
          flex: '1 1 0',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: activeTab === 'Logs' || activeTab === 'Database' ? 'hidden' : 'auto',
        }}
      >
        {body}
      </Box>
    </Box>
  );
}

/** Props every tab receives. */
export interface TabProps {
  container: ContainerInfo;
  inspect: ContainerInspect;
  name: string;
  onReplaced: (newId: string) => void;
  compose?: ComposeTabState;
}

/** What a tab needs to know about the container's compose project. */
export interface ComposeTabState {
  /** How the container differs from the compose files, if it does. */
  pending?: PendingKind;
  deploying: boolean;
  /** The compose files were saved: compare them with the containers again. */
  onSaved: () => void;
  /** Deploys the project's pending changes. */
  onDeploy: () => void;
}
