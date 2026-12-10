import { Panel, useReactFlow } from '@xyflow/react';
import { Button, ButtonGroup, Tooltip } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import { FIT_VIEW_OPTIONS } from './buildGraph';

/**
 * Zoom in / zoom out / fit view / tidy up as an MUI ButtonGroup. Must be rendered inside <ReactFlow>.
 * `onTidy` forgets the dragged positions and lays the nodes out again.
 */
export function CanvasControls({ onTidy }: { onTidy: () => void }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  const controls = [
    { label: 'Zoom in', icon: <AddIcon fontSize="small" />, onClick: () => zoomIn({ duration: 200 }) },
    { label: 'Zoom out', icon: <RemoveIcon fontSize="small" />, onClick: () => zoomOut({ duration: 200 }) },
    { label: 'Fit view', icon: <FitScreenIcon fontSize="small" />, onClick: () => fitView({ ...FIT_VIEW_OPTIONS, duration: 200 }) },
    {
      label: 'Tidy up',
      icon: <AutoFixHighIcon fontSize="small" />,
      onClick: () => {
        onTidy();
        // Fit once React Flow has the new positions.
        requestAnimationFrame(() => fitView({ ...FIT_VIEW_OPTIONS, duration: 300 }));
      },
    },
  ];

  return (
    <Panel position="bottom-left">
      <ButtonGroup orientation="vertical" variant="outlined" size="small" sx={{ bgcolor: 'background.paper' }}>
        {controls.map(({ label, icon, onClick }) => (
          <Tooltip key={label} title={label} placement="right">
            <Button aria-label={label} onClick={onClick}  sx={{ minWidth: 0, px: 0.75, py: 0.75 }}>
              {icon}
            </Button>
          </Tooltip>
        ))}
      </ButtonGroup>
    </Panel>
  );
}
