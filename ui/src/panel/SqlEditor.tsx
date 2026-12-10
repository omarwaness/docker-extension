import { useRef, useState } from 'react';
import { Box, List, ListItemButton, Paper, Popper, TextField, Typography } from '@mui/material';
import {
  applySuggestion,
  suggest,
  type CompletionContext,
  type Dialect,
  type Suggestion,
  type SuggestionKind,
} from '../model/sqlComplete';

const mono = { fontFamily: 'monospace', fontSize: 13 } as const;

const KIND_LABEL: Record<SuggestionKind, string> = {
  snippet: 'query',
  keyword: 'keyword',
  table: 'table',
  column: 'column',
};

interface SqlEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/Cmd+Enter. */
  onRun: () => void;
  completion: CompletionContext;
  /** Which language to suggest for (SQL by default). */
  dialect?: Dialect;
  /** Shown inside the input on the right, e.g. a run button. */
  endAdornment?: React.ReactNode;
  placeholder?: string;
}

/** Multiline SQL input with a basic suggestion list (↑/↓ to move, Enter/Tab to accept, Esc to close). */
export function SqlEditor({ value, onChange, onRun, completion, dialect, endAdornment, placeholder }: SqlEditorProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(0);

  const refresh = (text: string, cursor: number) => {
    setItems(suggest(text, cursor, completion, dialect));
    setActive(0);
  };

  const accept = (s: Suggestion) => {
    const el = input.current;
    const cursor = el?.selectionStart ?? value.length;
    const next = applySuggestion(value, cursor, s, dialect);
    onChange(next.text);
    // Keep suggesting: after "SELECT * FROM " the tables come next.
    refresh(next.text, next.cursor);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      setItems([]);
      onRun();
      return;
    }
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      accept(items[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // Esc would otherwise also close the panel
      setItems([]);
    }
  };

  return (
    <>
      <TextField
        ref={anchor}
        inputRef={input}
        multiline
        size="small"
        minRows={1}
        maxRows={8}
        fullWidth
        placeholder={placeholder ?? 'SELECT * FROM …   (Ctrl+Enter to run)'}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          refresh(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setItems([])}
        inputProps={{ spellCheck: false, style: mono }}
        InputProps={{ endAdornment }}
      />
      <Popper
        open={items.length > 0}
        anchorEl={anchor.current}
        placement="bottom-start"
        sx={{ zIndex: (t) => t.zIndex.modal, width: anchor.current?.offsetWidth }}
      >
        <Paper elevation={8} sx={{ mt: 0.5, maxHeight: 280, overflow: 'auto' }}>
          <List dense disablePadding>
            {items.map((s, i) => (
              <ListItemButton
                key={`${s.kind}:${s.label}:${s.detail ?? ''}`}
                selected={i === active}
                // mousedown, not click: keep focus in the textarea (blur would close the list first).
                onMouseDown={(e) => {
                  e.preventDefault();
                  accept(s);
                }}
                onMouseEnter={() => setActive(i)}
              >
                <Typography noWrap sx={{ ...mono, flexGrow: 1 }}>
                  {s.label}
                  {s.detail && (
                    <Box component="span" sx={{ color: 'text.disabled', ml: 1 }}>
                      {s.detail}
                    </Box>
                  )}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ ml: 2 }}>
                  {KIND_LABEL[s.kind]}
                </Typography>
              </ListItemButton>
            ))}
          </List>
        </Paper>
      </Popper>
    </>
  );
}
