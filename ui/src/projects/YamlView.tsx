import { Fragment, useMemo } from 'react';
import { Box, useTheme } from '@mui/material';

type TokenKind = 'key' | 'string' | 'number' | 'keyword' | 'comment' | 'punct' | 'plain';
type Token = { kind: TokenKind; text: string };

// VS Code's Dark+ and Light+ colors for YAML, so it reads like the editor people already use.
const PALETTES: Record<'dark' | 'light', Record<TokenKind | 'bg' | 'gutter' | 'gutterBg', string>> = {
  dark: {
    bg: '#1e1e1e',
    gutterBg: '#1e1e1e',
    gutter: '#6e7681',
    key: '#569cd6',
    string: '#ce9178',
    number: '#b5cea8',
    keyword: '#569cd6',
    comment: '#6a9955',
    punct: '#d4d4d4',
    plain: '#ce9178',
  },
  light: {
    bg: '#ffffff',
    gutterBg: '#ffffff',
    gutter: '#237893',
    key: '#800000',
    string: '#a31515',
    number: '#098658',
    keyword: '#0000ff',
    comment: '#008000',
    punct: '#000000',
    plain: '#0000ff',
  },
};

const KEYWORDS = /^(true|false|null|~|yes|no|on|off)$/i;
const NUMBER = /^[-+]?(\d[\d_]*(\.\d+)?([eE][-+]?\d+)?|0x[\da-fA-F]+|\.inf|\.nan)$/;

/** Colors a scalar value (everything after `key: ` or `- `). */
function valueTokens(text: string): Token[] {
  const comment = text.match(/^(.*?)(\s+#.*)$/);
  const [value, trailing] = comment ? [comment[1], comment[2]] : [text, ''];
  const tokens: Token[] = [];
  const v = value.trim();
  if (v) {
    let kind: TokenKind = 'plain';
    if (/^(["']).*\1$/.test(v)) kind = 'string';
    else if (NUMBER.test(v)) kind = 'number';
    else if (KEYWORDS.test(v)) kind = 'keyword';
    else if (/^[|>][-+]?$/.test(v) || v === '{}' || v === '[]') kind = 'punct';
    tokens.push({ kind, text: value });
  } else if (value) {
    tokens.push({ kind: 'plain', text: value });
  }
  if (trailing) tokens.push({ kind: 'comment', text: trailing });
  return tokens;
}

/** Splits one YAML line into colored tokens. Good enough for the block style `docker compose config` prints. */
function tokenizeLine(line: string, inBlock: boolean): Token[] {
  if (inBlock) return [{ kind: 'string', text: line }];
  const indent = line.match(/^\s*/)![0];
  let rest = line.slice(indent.length);
  const tokens: Token[] = indent ? [{ kind: 'plain', text: indent }] : [];
  if (rest.startsWith('#')) return [...tokens, { kind: 'comment', text: rest }];
  while (/^-(\s|$)/.test(rest)) {
    const dash = rest.match(/^-\s*/)![0];
    tokens.push({ kind: 'punct', text: dash });
    rest = rest.slice(dash.length);
  }
  const key = rest.match(/^((?:"[^"]*"|'[^']*'|[^\s:#"'][^:#]*?))(:)(\s+|$)/);
  if (key) {
    tokens.push({ kind: 'key', text: key[1] }, { kind: 'punct', text: key[2] + key[3] });
    rest = rest.slice(key[0].length);
  }
  return [...tokens, ...valueTokens(rest)];
}

/** Tokens per line, tracking `|` / `>` block scalars so their contents are colored as text. */
function tokenize(yaml: string): Token[][] {
  const lines = yaml.replace(/\n$/, '').split('\n');
  let blockIndent: number | null = null;
  return lines.map((line) => {
    const indent = line.match(/^\s*/)![0].length;
    if (blockIndent !== null && (line.trim() === '' || indent > blockIndent)) return tokenizeLine(line, true);
    blockIndent = null;
    const tokens = tokenizeLine(line, false);
    const last = tokens[tokens.length - 1];
    if (last && last.kind === 'punct' && /^[|>][-+]?$/.test(last.text.trim())) blockIndent = indent;
    return tokens;
  });
}

/** Read-only YAML in an editor-like frame: line numbers, syntax colors, light and dark palettes. */
export function YamlView({ yaml, maxHeight = '60vh' }: { yaml: string; maxHeight?: string }) {
  const theme = useTheme();
  const colors = PALETTES[theme.palette.mode];
  const lines = useMemo(() => tokenize(yaml), [yaml]);
  const gutterWidth = `${String(lines.length).length + 2}ch`;

  return (
    <Box
      sx={{
        maxHeight,
        overflow: 'auto',
        bgcolor: colors.bg,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        fontFamily: '"Cascadia Code", Consolas, "SF Mono", Menlo, monospace',
        fontSize: 13,
        lineHeight: '20px',
      }}
    >
      <Box
        component="pre"
        sx={{ m: 0, py: 1, display: 'grid', gridTemplateColumns: `${gutterWidth} 1fr`, minWidth: 'max-content' }}
      >
        {lines.map((tokens, i) => (
          <Fragment key={i}>
            <Box
              component="span"
              aria-hidden
              sx={{
                position: 'sticky',
                left: 0,
                bgcolor: colors.gutterBg,
                color: colors.gutter,
                textAlign: 'right',
                pr: 2,
                userSelect: 'none', // copying the text doesn't pick up line numbers
              }}
            >
              {i + 1}
            </Box>
            <Box component="span" sx={{ pr: 2, whiteSpace: 'pre' }}>
              {tokens.length === 0
                ? ' ' // keeps the row one line tall
                : tokens.map((t, j) => (
                    <span key={j} style={{ color: colors[t.kind] }}>
                      {t.text}
                    </span>
                  ))}
            </Box>
          </Fragment>
        ))}
      </Box>
    </Box>
  );
}
