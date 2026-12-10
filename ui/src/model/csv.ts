/** A query result: column names and rows of cell text (null for SQL NULL). */
export interface QueryResult {
  columns: string[];
  rows: (string | null)[][];
}

/** The marker psql is told to print for NULL (`-P null=\N`); only an unquoted field counts. */
export const PSQL_NULL = '\\N';

/**
 * Parses `psql --csv` output (RFC 4180: fields quoted with `"`, quotes doubled, newlines allowed
 * inside quotes). The first record is the header. Empty output means the statement returned no rows.
 */
export function parseCsv(text: string): QueryResult {
  const records: (string | null)[][] = [];
  let record: (string | null)[] = [];
  let field = '';
  let quoted = false; // the current field started with a quote
  let inQuotes = false; // currently inside a quoted section
  let started = false; // anything read for the current record

  const endField = () => {
    record.push(!quoted && field === PSQL_NULL ? null : field);
    field = '';
    quoted = false;
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
    started = false;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      quoted = true;
      started = true;
    } else if (c === ',') {
      endField();
      started = true;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (started || field) endRecord();
    } else {
      field += c;
      started = true;
    }
  }
  if (started || field) endRecord();

  const [header, ...rows] = records;
  return { columns: (header ?? []).map((h) => h ?? ''), rows };
}

const MYSQL_ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\' };

/**
 * Parses `mysql --batch` output: tab-separated, one row per line, header first, with `\n \t \\ \0`
 * escapes inside values and the bare word NULL for SQL NULL. Empty output means no result set.
 */
export function parseMysqlBatch(text: string): QueryResult {
  const lines = text.split(/\r?\n/).filter((l) => l !== '');
  const split = (line: string) =>
    line.split('\t').map((v) => (v === 'NULL' ? null : v.replace(/\\(.)/g, (m, ch) => MYSQL_ESCAPES[ch] ?? m)));
  const [header, ...rows] = lines.map(split);
  return { columns: (header ?? []).map((h) => h ?? 'NULL'), rows };
}
