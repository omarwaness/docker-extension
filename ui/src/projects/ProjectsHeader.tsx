import { useState } from 'react';
import { FormControlLabel, IconButton, Stack, Switch, Tooltip, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';

const SHOW_SYSTEM_KEY = 'show-system-v1';

/** The "Show system containers" switch, remembered across reloads. */
export function useShowSystem() {
  const [showSystem, setShowSystem] = useState(() => localStorage.getItem(SHOW_SYSTEM_KEY) === 'true');
  const toggle = (on: boolean) => {
    localStorage.setItem(SHOW_SYSTEM_KEY, String(on));
    setShowSystem(on);
  };
  return [showSystem, toggle] as const;
}

interface ProjectsHeaderProps {
  showSystem: boolean;
  onShowSystemChange: (on: boolean) => void;
  onRefresh: () => void;
}

export function ProjectsHeader({ showSystem, onShowSystemChange, onRefresh }: ProjectsHeaderProps) {
  return (
    <Stack direction="row" alignItems="flex-start" spacing={2}>
      <Stack spacing={1} sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="h3">Projects</Typography>
        <Typography variant="body1" color="text.secondary">
          Compose projects, dev containers and standalone containers on this machine. Select a project to see its
          containers on a canvas and manage them.
        </Typography>
      </Stack>
      <Tooltip title="Also show containers Docker Desktop hides by default, such as extension backends">
        <FormControlLabel
          control={<Switch size="small" checked={showSystem} onChange={(e) => onShowSystemChange(e.target.checked)} />}
          label="Show system containers"
          slotProps={{ typography: { variant: 'body2' } }}
        />
      </Tooltip>
      <Tooltip title="Refresh">
        <IconButton onClick={onRefresh} aria-label="Refresh">
          <RefreshIcon />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}
