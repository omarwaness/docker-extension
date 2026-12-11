import { useMemo, useState } from 'react';
import { Button } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined';
import { ddClient } from '../api/docker';
import { composeProjectName, configFileList, containerName, type Project } from '../model/projects';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo } from '../model/types';
import { RunContainerDialog, type ServiceTarget } from './RunContainerDialog';

interface RunContainerButtonProps {
  /** Every container on the machine, so the dialog can catch a name that's already taken. */
  containers: ContainerInfo[];
  /** Called with the new container's ID once it is running. */
  onRun?: (id: string) => void;
  /** A compose project with known files: the button adds a service to it instead (see `canAddService`). */
  project?: Project;
  /** With `project`: called with the new service's name once it was added and started. */
  onAdded?: (service: string) => void;
  variant?: 'contained' | 'outlined';
}

/** Whether services can be added to this project: Compose manages it and its files are known. */
export const canAddService = (p: Project) => !!composeProjectName(p) && configFileList(p).length > 0;

/**
 * Opens the Run container dialog: pick a local or Docker Hub image, set ports/env/volumes, then either
 * `docker run -d`, or (with `project`) add it as a service to the project's compose file and start it.
 */
export function RunContainerButton({ containers, onRun, project, onAdded, variant = 'contained' }: RunContainerButtonProps) {
  const [open, setOpen] = useState(false);
  const takenNames = useMemo(() => new Set(containers.map(containerName)), [containers]);
  const target = useMemo<ServiceTarget | undefined>(() => {
    const name = project && composeProjectName(project);
    if (!project || !name) return undefined;
    const services = project.containers.map((c) => c.Labels?.[COMPOSE_SERVICE_LABEL]).filter((s): s is string => !!s);
    return { name, configFiles: configFileList(project), workingDir: project.workingDir, services: new Set(services) };
  }, [project]);

  return (
    <>
      <Button
        variant={variant}
        size="small"
        startIcon={target ? <AddIcon /> : <RocketLaunchOutlinedIcon />}
        onClick={() => setOpen(true)}
        sx={{ flexShrink: 0 }}
      >
        {target ? 'Add service' : 'Run container'}
      </Button>
      <RunContainerDialog
        open={open}
        takenNames={takenNames}
        target={target}
        onClose={() => setOpen(false)}
        onRun={(id) => {
          ddClient.desktopUI.toast.success('Container started');
          onRun?.(id);
        }}
        onAdded={(service) => {
          ddClient.desktopUI.toast.success(`Service ${service} added and started`);
          onAdded?.(service);
        }}
      />
    </>
  );
}
