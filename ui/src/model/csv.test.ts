import { describe, expect, it } from 'vitest';
import { parseCsv, parseMysqlBatch } from './csv';

describe('parseCsv (psql --csv)', () => {
  it('parses a header and rows', () => {
    expect(parseCsv('id,name\n1,alice\n2,bob\n')).toEqual({
      columns: ['id', 'name'],
      rows: [
        ['1', 'alice'],
        ['2', 'bob'],
      ],
    });
  });

  it('handles quotes, doubled quotes, commas and newlines inside fields', () => {
    expect(parseCsv('a,b\n"x, y","say ""hi""\nthere"\r\n').rows).toEqual([['x, y', 'say "hi"\nthere']]);
  });

  it('reads an unquoted \\N as NULL but a quoted one as text', () => {
    expect(parseCsv('a,b,c\n\\N,"\\N",\n').rows).toEqual([[null, '\\N', '']]);
  });

  it('returns no columns for empty output', () => {
    expect(parseCsv('')).toEqual({ columns: [], rows: [] });
  });
});

describe('parseMysqlBatch', () => {
  it('parses tab-separated rows with NULL and escapes', () => {
    expect(parseMysqlBatch('id\tnote\n1\tline\\nbreak\n2\tNULL\n3\ttab\\there\\\\\n')).toEqual({
      columns: ['id', 'note'],
      rows: [
        ['1', 'line\nbreak'],
        ['2', null],
        ['3', 'tab\there\\'],
      ],
    });
  });

  it('returns no columns for empty output', () => {
    expect(parseMysqlBatch('')).toEqual({ columns: [], rows: [] });
  });
});
