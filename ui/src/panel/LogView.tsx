import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import type { LogLine } from '../model/types';

const MAX_LINES = 2000;

export type StartLogStream = (onLine: (text: string, stderr: boolean) => void, onClose: () => void) => () => void;

interface LogViewProps {
  /** Starts following; returns a function that stops. */
  start: StartLogStream;
  /** A new stream starts (and the view is cleared) whenever this changes. */
  streamKey: string;
  /** Shown when the stream has ended, e.g. "container stopped". */
  endedReason: string;
}

/** A followed log stream with search, auto-scroll and a line cap. */
export function LogView({ start, streamKey, endedReason }: LogViewProps) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [following, setFollowing] = useState(false);
  const [search, setSearch] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Incoming lines are buffered and flushed once per frame: busy containers can print hundreds of lines a second.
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
    const stop = start(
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
    // `start` is usually an inline function; `streamKey` says when the stream really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamKey]);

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
        {following ? 'Following' : `Not following (${endedReason})`} ·{' '}
        {query ? `${visible.length} of ${lines.length} lines` : `${lines.length} lines`}
      </Typography>
      <Box
        ref={scroller}
        onScroll={onScroll}
        sx={{
          flex: '1 1 0', // fill what's left below the toolbar, whatever the number of lines
          minHeight: 0,
          overflow: 'auto',
          overscrollBehavior: 'contain', // reaching the top/bottom doesn't scroll the page behind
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
