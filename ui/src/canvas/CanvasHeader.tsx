import { useState, type ReactElement } from 'react';
import {
  Breadcrumbs,
  Button,
  ButtonGroup,
  Chip,
  CircularProgress,
  IconButton,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import RefreshIcon from '@mui/icons-material/Refresh';
import {
  CONFIRMED_ACTIONS,
  PROJECT_ACTION_ICONS,
  PROJECT_ACTION_LABELS,
  type ProjectActionState,
} from '../hooks/useProjectAction';
import { KIND_LABELS, PRIMARY_PROJECT_ACTIONS, type Project } from '../model/projects';

interface CanvasHeaderProps {
  project: Project | undefined;
  projectActions: ProjectActionState & { dialog: ReactElement };
  onBack: () => void;
  onRefresh: () => void;
}

/** Breadcrumbs back to Projects, the project's Compose actions, and its logs and compose file dialogs. */
export function CanvasHeader({ project, projectActions, onBack, onRefresh }: CanvasHeaderProps) {
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  const headerActions = projectActions.actions.filter((a) => PRIMARY_PROJECT_ACTIONS.includes(a));
  const moreActions = projectActions.actions.filter((a) => !PRIMARY_PROJECT_ACTIONS.includes(a));
  const pickMore = (fn: () => void) => () => {
    setMoreAnchor(null);
    fn();
  };

  return (
    <Stack direction="row" alignItems="center" spacing={1}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ flexGrow: 1, minWidth: 0 }}>
        <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} sx={{ minWidth: 0 }}>
          <Link component="button" variant="h6" underline="hover" color="inherit" onClick={onBack}>
            Projects
          </Link>
          <Typography variant="h6" color="text.primary" noWrap>
            {project?.name ?? 'Unknown project'}
          </Typography>
        </Breadcrumbs>
        {project && <Chip size="small" label={KIND_LABELS[project.kind]} />}
      </Stack>
      {projectActions.busy && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0, maxWidth: '40%' }}>
          <CircularProgress size={16} />
          <Typography variant="caption" color="text.secondary" noWrap title={projectActions.progress ?? undefined}>
            {projectActions.progress ?? 'Working…'}
          </Typography>
        </Stack>
      )}
      {projectActions.canShowLogs && (
        <Button
          size="small"
          variant="outlined"
          startIcon={<ArticleOutlinedIcon fontSize="small" />}
          onClick={projectActions.openLogs}
          sx={{ flexShrink: 0 }}
        >
          Logs
        </Button>
      )}
      {projectActions.canShowComposeFile && (
        <Button
          size="small"
          variant="outlined"
          startIcon={<DescriptionOutlinedIcon fontSize="small" />}
          onClick={projectActions.openComposeFile}
          sx={{ flexShrink: 0 }}
        >
          Compose file
        </Button>
      )}
      {headerActions.length > 0 && (
        <ButtonGroup variant="outlined" size="small" disabled={projectActions.busy} sx={{ flexShrink: 0 }}>
          {headerActions.map((action) => (
            <Button
              key={action}
              startIcon={PROJECT_ACTION_ICONS[action]}
              color={action === 'down' ? 'error' : 'primary'}
              onClick={() => projectActions.request(action)}
            >
              {PROJECT_ACTION_LABELS[action]}
            </Button>
          ))}
        </ButtonGroup>
      )}
      {moreActions.length > 0 && (
        <>
          <Tooltip title="More project actions">
            <IconButton aria-label="More project actions" onClick={(e) => setMoreAnchor(e.currentTarget)}>
              <MoreVertIcon />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)}>
            {moreActions.map((action) => (
              <MenuItem
                key={action}
                disabled={projectActions.busy}
                onClick={pickMore(() => projectActions.request(action))}
                sx={action === 'delete' ? { color: 'error.main' } : undefined}
              >
                <ListItemIcon sx={{ color: 'inherit' }}>{PROJECT_ACTION_ICONS[action]}</ListItemIcon>
                <ListItemText>
                  {PROJECT_ACTION_LABELS[action]}
                  {CONFIRMED_ACTIONS.includes(action) ? '…' : ''}
                </ListItemText>
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
      {projectActions.dialog}
      <Tooltip title="Refresh">
        <IconButton onClick={onRefresh} aria-label="Refresh">
          <RefreshIcon />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}
