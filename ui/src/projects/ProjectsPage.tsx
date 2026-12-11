import { useMemo, useState, type ReactNode } from 'react';
import { Box, Button, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import Grid from '@mui/material/Grid2';
import { ddClient } from '../api/docker';
import { containerName, KIND_LABELS, type Project } from '../model/projects';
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

/** True when every word of the query appears in the project's name, kind, path, or its containers' names/images. */
function matches(p: Project, words: string[]): boolean {
  const haystack = [
    p.name,
    KIND_LABELS[p.kind],
    p.workingDir ?? '',
    ...p.containers.flatMap((c) => [containerName(c), c.Image]),
  ]
    .join('\n')
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function ProjectsPage({ projects, onOpen, onForget, onDeleted, addButton }: ProjectsPageProps) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? projects.filter((p) => matches(p, words)) : projects;
  }, [projects, query]);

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
      <TextField
        size="small"
        placeholder="Filter projects, containers or images"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
        sx={{ mb: 2, width: 360, maxWidth: '100%' }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
      {shown.length === 0 ? (
        <Typography variant="body1" color="text.secondary" sx={{ mt: 4, textAlign: 'center' }}>
          No projects match "{query.trim()}".
        </Typography>
      ) : (
        <Grid container spacing={2}>
          {shown.map((p) => (
            <Grid key={p.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
              <ProjectCard project={p} onOpen={onOpen} onForget={onForget} onDeleted={onDeleted} />
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
}
