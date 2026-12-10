import { useState } from 'react';
import { Button, CircularProgress } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { composeProjectNameOf, ddClient, errorMessage, pickComposeFile } from '../api/docker';
import type { KnownProject } from '../model/knownProjects';
import { dirname, type Project } from '../model/projects';

interface AddProjectButtonProps {
  projects: Project[];
  onAdd: (id: string, project: Omit<KnownProject, 'lastSeen'>) => void;
  onOpen: (id: string) => void;
  variant?: 'contained' | 'outlined';
}

/**
 * Picks a compose file and lists its project as not running, so it can be started from the extension.
 * Compose itself works out the project name, so it matches the containers `up` will create.
 */
export function AddProjectButton({ projects, onAdd, onOpen, variant = 'outlined' }: AddProjectButtonProps) {
  const [adding, setAdding] = useState(false);

  const add = async () => {
    try {
      const path = await pickComposeFile();
      if (!path) return;
      setAdding(true);
      const name = await composeProjectNameOf([path]);
      const id = `compose:${name}`;
      if (projects.some((p) => p.id === id)) {
        ddClient.desktopUI.toast.warning(`${name} is already in the list`);
      } else {
        onAdd(id, { name, kind: 'compose', workingDir: dirname(path), configFiles: path });
        ddClient.desktopUI.toast.success(`Added ${name}`);
      }
      onOpen(id);
    } catch (err) {
      ddClient.desktopUI.toast.error(`Could not add the project: ${errorMessage(err)}`);
    } finally {
      setAdding(false);
    }
  };

  return (
    <Button
      variant={variant}
      size="small"
      startIcon={adding ? <CircularProgress size={16} color="inherit" /> : <AddIcon />}
      disabled={adding}
      onClick={add}
      sx={{ flexShrink: 0 }}
    >
      Add project
    </Button>
  );
}
