import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { streamLogs } from '../api/docker';
import type { LogLine } from '../model/types';
import type { TabProps } from './ServicePanel';

const MAX_LINES = 2000;

export function LogsTab({ container }: TabProps) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [following, setFollowing] = useState(false);
  const [search, setSearch] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const running = container.State === 'running';

  // `docker logs -f` exits when the container stops, so start a new stream each time it
  // (re)starts. Incoming lines are buffered and flushed once per frame: busy containers can
  // print hundreds of lines a second.
  useEffect(() => {
    let nextId = 0;
    let pending: LogLine[] = [];
    let frame = 0;
    const flush = () => {
      frame = 0;
      const batch = pending;
      pending = [];
      setLines((prev) => {
        const all = prev.concat(batch);
        return all.length > MAX_LINES ? all.slice(all.length - MAX_LINES) : all;
      });
    };

    setLines([]);
    stickToBottom.current = true;
    setFollowing(true);
    const stop = streamLogs(
      container.Id,
      (text, stderr) => {
        pending.push({ id: nextId++, text, stderr });
        if (!frame) frame = requestAnimationFrame(flush);
      },
      () => setFollowing(false),
    );
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [container.Id, running]);

  const query = search.trim().toLowerCase();
  const visible = useMemo(
    () => (query ? lines.filter((l) => l.text.toLowerCase().includes(query)) : lines),
    [lines, query],
  );

  // Keep the newest line in view unless the user has scrolled up to read.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [visible]);

  const onScroll = () => {
    const el = scroller.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };

  const jumpToEnd = () => {
    stickToBottom.current = true;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  return (
    <Stack sx={{ flex: '1 1 0', minHeight: 0, p: 2, gap: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
        <TextField
          size="small"
          placeholder="Search logs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ flexGrow: 1 }}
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
        <Button size="small" onClick={jumpToEnd}>
          Latest
        </Button>
        <Button size="small" onClick={() => setLines([])}>
          Clear
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
        {following ? 'Following' : 'Not following (container stopped)'} ·{' '}
        {query ? `${visible.length} of ${lines.length} lines` : `${lines.length} lines`}
      </Typography>
      <Box
        ref={scroller}
        onScroll={onScroll}
        sx={{
          flex: '1 1 0', // fill what's left below the toolbar, whatever the number of lines
          minHeight: 0,
          overflow: 'auto',
          overscrollBehavior: 'contain', // reaching the top/bottom doesn't scroll the panel
          bgcolor: 'action.hover',
          borderRadius: 1,
          p: 1,
          fontFamily: 'monospace',
          fontSize: 12,
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}
      >
        {visible.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {lines.length === 0 ? 'No output yet.' : 'No lines match.'}
          </Typography>
        ) : (
          visible.map((l) => (
            <Box key={l.id} sx={{ color: l.stderr ? 'warning.main' : 'text.primary' }}>
              {l.text}
            </Box>
          ))
        )}
      </Box>
    </Stack>
  );
}
