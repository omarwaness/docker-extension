import type { ReactNode } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import Grid from '@mui/material/Grid2';
import { ddClient } from '../api/docker';
import type { Project } from '../model/projects';
import { ProjectCard } from './ProjectCard';

interface ProjectsPageProps {
  /** Already filtered by the "Show system containers" switch. */
  projects: Project[];
  onOpen: (id: string) => void;
  onForget: (id: string) => void;
  onDeleted: (id: string) => void;
  /** The "Add project" button, offered again in the empty state. */
  addButton: ReactNode;
}

export function ProjectsPage({ projects, onOpen, onForget, onDeleted, addButton }: ProjectsPageProps) {
  if (projects.length === 0) {
    return (
      <Stack spacing={2} alignItems="center" sx={{ m: 'auto', textAlign: 'center' }}>
        <Typography variant="h6">No projects yet</Typography>
        <Typography variant="body1" color="text.secondary">
          Add a compose file, start a container from an image, or run <code>docker compose up</code> in a project
          folder. It shows up here automatically.
        </Typography>
        <Stack direction="row" spacing={1}>
          {addButton}
          <Button variant="outlined" size="small" onClick={() => ddClient.desktopUI.navigate.viewImages()}>
            Browse images
          </Button>
        </Stack>
      </Stack>
    );
  }
  return (
    // Scrolls on its own so the header and separator stay put. The padding keeps card edges and focus
    // rings from being clipped by the scroll area; the negative margin keeps cards aligned with the header.
    <Box sx={{ flexGrow: 1, overflow: 'auto', p: 1, mx: -1 }}>
      <Grid container spacing={2}>
        {projects.map((p) => (
          <Grid key={p.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
            <ProjectCard project={p} onOpen={onOpen} onForget={onForget} onDeleted={onDeleted} />
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
