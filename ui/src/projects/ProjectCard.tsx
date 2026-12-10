import { useState, type ReactElement, type ReactNode } from 'react';
import {
  Avatar,
  Box,
  Card,
  CardActionArea,
  CardContent,
  CircularProgress,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CodeIcon from '@mui/icons-material/Code';
import ExtensionIcon from '@mui/icons-material/Extension';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import LayersIcon from '@mui/icons-material/Layers';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline';
import ScienceIcon from '@mui/icons-material/Science';
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined';
import WidgetsIcon from '@mui/icons-material/Widgets';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import {
  CONFIRMED_ACTIONS,
  PROJECT_ACTION_ICONS,
  PROJECT_ACTION_LABELS,
  useProjectAction,
} from '../hooks/useProjectAction';
import { containerName, KIND_LABELS, runningCount, type Project, type ProjectKind } from '../model/projects';
import { COMPOSE_SERVICE_LABEL } from '../model/types';

const KIND_ICONS: Record<ProjectKind, ReactElement> = {
  compose: <LayersIcon />,
  devcontainer: <CodeIcon />,
  testcontainers: <ScienceIcon />,
  extension: <ExtensionIcon />,
  other: <WidgetsIcon />,
};

/** One icon + muted value in the card footer. */
function Stat({ icon, children, title }: { icon: ReactElement; children: ReactNode; title?: string }) {
  const stat = (
    <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0, color: 'text.secondary' }}>
      {icon}
      <Typography variant="body2" color="inherit" noWrap>
        {children}
      </Typography>
    </Stack>
  );
  return title ? <Tooltip title={title}>{stat}</Tooltip> : stat;
}

interface ProjectCardProps {
  project: Project;
  onOpen: (id: string) => void;
  onForget: (id: string) => void;
  onDeleted: (id: string) => void;
}

export function ProjectCard({ project, onOpen, onForget, onDeleted }: ProjectCardProps) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const { actions, busy, progress, request, canShowComposeFile, openComposeFile, dialog } = useProjectAction(
    project,
    { onDeleted },
  );
  const stateActions = actions.filter((a) => a !== 'delete');
  // Compose projects are deleted (which also forgets them); other remembered projects can only be forgotten.
  const canForget = !!project.remembered && !actions.includes('delete');
  const hasMenu = actions.length > 0 || canForget;
  const pick = (fn: () => void) => () => {
    setMenuAnchor(null);
    fn();
  };
  const running = runningCount(project);
  const stopped = project.containers.length - running;
  const services = [
    ...new Set(project.containers.map((c) => c.Labels?.[COMPOSE_SERVICE_LABEL] || containerName(c))),
  ].sort();
  const description =
    services.length > 0 ? services.join(', ') : 'No containers. Open the project to see how to start it again.';

  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        position: 'relative',
        // Docker's own grey scale reads clearly in both modes; the default divider is very faint.
        borderColor: (t) => t.palette.docker?.grey[300] ?? t.palette.divider,
        // Flat like Docker Hub's cards: no raised shadow on hover.
        '&:hover': { boxShadow: 'none' },
      }}
    >
      <CardActionArea
        onClick={() => onOpen(project.id)}
        sx={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          // No hover tint either; keyboard focus still shows the highlight.
          '&:hover .MuiCardActionArea-focusHighlight': { opacity: 0 },
          '&.Mui-focusVisible .MuiCardActionArea-focusHighlight': { opacity: (t) => t.palette.action.focusOpacity },
        }}
      >
        <CardContent sx={{ flexGrow: 1 }}>
          <Stack spacing={2}>
            {/* Leaves room on the right for the menu button. */}
            <Stack direction="row" alignItems="center" spacing={2} sx={{ pr: hasMenu ? 4 : 0 }}>
              <Avatar variant="rounded" sx={{ bgcolor: 'action.selected', color: 'text.primary' }}>
                {KIND_ICONS[project.kind]}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6" noWrap color={project.remembered ? 'text.secondary' : 'text.primary'}>
                  {project.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {KIND_LABELS[project.kind]}
                </Typography>
              </Box>
            </Stack>
            <Typography
              variant="body2"
              color={services.length > 0 ? 'text.primary' : 'text.secondary'}
              // At most two lines, so cards in a row stay the same height.
              sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
            >
              {description}
            </Typography>
          </Stack>
        </CardContent>
        <Divider sx={{ borderColor: (t) => t.palette.docker?.grey[300] ?? t.palette.divider }} />
        <Stack direction="row" alignItems="center" spacing={2} sx={{ px: 2, py: 1.5 }}>
          {busy ? (
            <Stat icon={<CircularProgress size={16} />} title={progress ?? undefined}>
              {progress ?? 'Working…'}
            </Stat>
          ) : project.containers.length === 0 ? (
            <Stat icon={<StopCircleOutlinedIcon fontSize="small" />}>Not running</Stat>
          ) : (
            <>
              <Stat icon={<PlayCircleOutlineIcon fontSize="small" />} title="Running containers">
                {running}
              </Stat>
              <Stat icon={<StopCircleOutlinedIcon fontSize="small" />} title="Stopped containers">
                {stopped}
              </Stat>
            </>
          )}
          {!busy && project.workingDir && (
            <Stat icon={<FolderOutlinedIcon fontSize="small" />} title={project.workingDir}>
              {project.workingDir}
            </Stat>
          )}
        </Stack>
      </CardActionArea>
      {/* Outside CardActionArea: a button can't sit inside another button. */}
      {hasMenu && (
        <Box sx={{ position: 'absolute', top: (t) => t.spacing(2), right: (t) => t.spacing(1) }}>
          <Tooltip title={busy ? (progress ?? 'Working…') : 'Project options'}>
            <span>
              <IconButton
                size="small"
                aria-label="Project options"
                disabled={busy}
                onClick={(e) => setMenuAnchor(e.currentTarget)}
              >
                {busy ? <CircularProgress size={20} /> : <MoreVertIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>
          <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
            {stateActions.map((action) => (
              <MenuItem key={action} onClick={pick(() => request(action))}>
                <ListItemIcon>{PROJECT_ACTION_ICONS[action]}</ListItemIcon>
                <ListItemText>
                  {PROJECT_ACTION_LABELS[action]}
                  {CONFIRMED_ACTIONS.includes(action) ? '…' : ''}
                </ListItemText>
              </MenuItem>
            ))}
            {canShowComposeFile && (
              <MenuItem onClick={pick(openComposeFile)}>
                <ListItemIcon>
                  <DescriptionOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>View compose file</ListItemText>
              </MenuItem>
            )}
            {(stateActions.length > 0 || canShowComposeFile) && (actions.includes('delete') || canForget) && (
              <Divider />
            )}
            {actions.includes('delete') && (
              <MenuItem onClick={pick(() => request('delete'))} sx={{ color: 'error.main' }}>
                <ListItemIcon sx={{ color: 'inherit' }}>{PROJECT_ACTION_ICONS.delete}</ListItemIcon>
                <ListItemText>{PROJECT_ACTION_LABELS.delete}…</ListItemText>
              </MenuItem>
            )}
            {canForget && (
              <MenuItem onClick={pick(() => onForget(project.id))}>
                <ListItemText>Forget project</ListItemText>
              </MenuItem>
            )}
          </Menu>
          {dialog}
        </Box>
      )}
    </Card>
  );
}
