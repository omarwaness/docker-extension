import { useMemo, useState } from 'react';
import { Button } from '@mui/material';
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined';
import { ddClient } from '../api/docker';
import { containerName } from '../model/projects';
import type { ContainerInfo } from '../model/types';
import { RunContainerDialog } from './RunContainerDialog';

interface RunContainerButtonProps {
  /** Every container on the machine, so the dialog can catch a name that's already taken. */
  containers: ContainerInfo[];
  /** Called with the new container's ID once it is running. */
  onRun: (id: string) => void;
  variant?: 'contained' | 'outlined';
}

/** Opens the Run container dialog: pick a local or Docker Hub image, set ports/env/volumes, `docker run -d`. */
export function RunContainerButton({ containers, onRun, variant = 'contained' }: RunContainerButtonProps) {
  const [open, setOpen] = useState(false);
  const takenNames = useMemo(() => new Set(containers.map(containerName)), [containers]);

  return (
    <>
      <Button
        variant={variant}
        size="small"
        startIcon={<RocketLaunchOutlinedIcon />}
        onClick={() => setOpen(true)}
        sx={{ flexShrink: 0 }}
      >
        Run container
      </Button>
      <RunContainerDialog
        open={open}
        takenNames={takenNames}
        onClose={() => setOpen(false)}
        onRun={(id) => {
          ddClient.desktopUI.toast.success('Container started');
          onRun(id);
        }}
      />
    </>
  );
}
