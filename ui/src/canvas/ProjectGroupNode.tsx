import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import { GROUP_HEADER, type GroupNode } from './buildGraph';

function ProjectGroupNodeComponent({ data, width, height }: NodeProps<GroupNode>) {
  return (
    <Box
      sx={{
        width,
        height,
        border: 1,
        borderStyle: 'dashed',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'action.hover',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2.5, height: GROUP_HEADER }}>
        <Typography variant="subtitle1" fontWeight={600} noWrap>
          {data.project}
        </Typography>
        <Chip size="small" label={data.count} />
      </Stack>
    </Box>
  );
}

export const ProjectGroupNode = memo(ProjectGroupNodeComponent);
