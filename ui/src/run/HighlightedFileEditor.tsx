import { useEffect, useMemo, useRef } from 'react';
import { alpha, Box, Typography } from '@mui/material';
import { changedLines } from '../model/lineDiff';

const LINE_HEIGHT = 20;
const PAD = 8;
const GUTTER = 48;

interface HighlightedFileEditorProps {
  /** The file as it is on disk; lines that differ from it are highlighted. */
  original: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  height?: number;
}

/**
 * A plain text editor for a whole file that highlights the lines that are new or changed compared with
 * `original`, so the part being added stands out while the rest stays editable. Lines don't wrap, so every
 * line is exactly `LINE_HEIGHT` tall and the highlight layer behind the textarea lines up with it.
 */
export function HighlightedFileEditor({ original, value, onChange, disabled, height = 360 }: HighlightedFileEditorProps) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const changed = useMemo(() => changedLines(original, value), [original, value]);
  const lineCount = value.split('\n').length;

  // Scroll the first changed line into view when the editor opens (or the file changes), not on every edit.
  useEffect(() => {
    const el = textarea.current;
    const first = Math.min(...changed);
    if (!el || !Number.isFinite(first)) return;
    el.scrollTop = Math.max(0, first * LINE_HEIGHT - height / 3);
    sync();
  }, [original]);

  const sync = () => {
    if (!textarea.current || !backdrop.current) return;
    backdrop.current.style.transform = `translateY(${-textarea.current.scrollTop}px)`;
  };

  const font = { fontFamily: 'monospace', fontSize: 13, lineHeight: `${LINE_HEIGHT}px` };

  return (
    <Box>
      <Box
        sx={{
          position: 'relative',
          height,
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
          bgcolor: 'background.default',
          '&:focus-within': { borderColor: 'primary.main' },
        }}
      >
        {/* Highlight layer and line numbers, moved with the textarea's scroll. */}
        <Box ref={backdrop} aria-hidden sx={{ position: 'absolute', inset: 0, pt: `${PAD}px`, pointerEvents: 'none' }}>
          {Array.from({ length: lineCount }, (_, i) => (
            <Box
              key={i}
              sx={(theme) => ({
                ...font,
                height: LINE_HEIGHT,
                display: 'flex',
                bgcolor: changed.has(i) ? alpha(theme.palette.success.main, 0.16) : undefined,
                borderLeft: 3,
                borderColor: changed.has(i) ? 'success.main' : 'transparent',
              })}
            >
              <Box
                component="span"
                sx={{ width: GUTTER - 3, pr: 1, textAlign: 'right', color: 'text.disabled', userSelect: 'none', flexShrink: 0 }}
              >
                {i + 1}
              </Box>
            </Box>
          ))}
        </Box>
        <Box
          component="textarea"
          ref={textarea}
          value={value}
          disabled={disabled}
          spellCheck={false}
          wrap="off"
          aria-label="Compose file"
          onScroll={sync}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
            // Tab indents with two spaces instead of leaving the editor.
            if (e.key !== 'Tab' || e.shiftKey) return;
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: start, selectionEnd: end } = el;
            onChange(value.slice(0, start) + '  ' + value.slice(end));
            requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2));
          }}
          sx={{
            ...font,
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            m: 0,
            border: 0,
            outline: 0,
            resize: 'none',
            boxSizing: 'border-box',
            p: `${PAD}px ${PAD}px ${PAD}px ${GUTTER + PAD}px`,
            whiteSpace: 'pre',
            overflow: 'auto',
            bgcolor: 'transparent',
            color: 'text.primary',
            caretColor: 'currentColor',
            tabSize: 2,
            '&:disabled': { color: 'text.secondary' },
          }}
        />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {changed.size === 0
          ? 'No changes yet.'
          : `${changed.size} new or changed line${changed.size === 1 ? '' : 's'}, highlighted. You can edit anything.`}
      </Typography>
    </Box>
  );
}
