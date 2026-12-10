import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Breadcrumbs,
  CardActionArea,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined';
import DataObjectOutlinedIcon from '@mui/icons-material/DataObjectOutlined';
import { errorMessage } from '../api/docker';
import {
  changesTables,
  detectDb,
  listColumns,
  listTables,
  pageQueryText,
  readPage,
  runQuery,
  tableForQuery,
  tableLabel,
  tablesNoun,
  type DbColumn,
  type DbInfo,
  type DbTable,
  type QueryResult,
} from '../api/db';
import type { TabProps } from './ServicePanel';
import { SqlEditor } from './SqlEditor';
import { MONGO_DIALECT, REDIS_DIALECT, SQL_DIALECT, type CompletionContext } from '../model/sqlComplete';
import { REDIS_KEY_LIMIT } from '../api/redis';

const PAGE_SIZE = 50;
const MAX_CELL_CHARS = 120;
const mono = { fontFamily: 'monospace', fontSize: 13 } as const;

const DIALECTS = { postgres: SQL_DIALECT, mysql: SQL_DIALECT, redis: REDIS_DIALECT, mongo: MONGO_DIALECT };
const PLACEHOLDERS = {
  postgres: 'SELECT * FROM …   (Ctrl+Enter to run)',
  mysql: 'SELECT * FROM …   (Ctrl+Enter to run)',
  redis: 'GET key   (one command per line, Ctrl+Enter to run)',
  mongo: 'db.collection.find({})   (Ctrl+Enter to run)',
};
const CARD_ICONS = { postgres: TableChartOutlinedIcon, mysql: TableChartOutlinedIcon, redis: KeyOutlinedIcon, mongo: DataObjectOutlinedIcon };

const sameTable = (a: DbTable | null, b: DbTable | null) => !!a && !!b && a.schema === b.schema && a.name === b.name;

/** Railway-style data browser: tables on the left, a SQL box and the result grid on the right. */
export function DatabaseTab({ container, inspect }: TabProps) {
  const db = useMemo(() => detectDb(inspect), [inspect]);
  if (!db) return null;
  if (container.State !== 'running') {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        Start the container to browse its data.
      </Alert>
    );
  }
  return <DatabaseBrowser key={container.Id} db={db} containerId={container.Id} />;
}

function DatabaseBrowser({ db, containerId }: { db: DbInfo; containerId: string }) {
  const [tables, setTables] = useState<DbTable[] | null>(null);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [columns, setColumns] = useState<DbColumn[]>([]);

  const [view, setView] = useState<'tables' | 'table' | 'query'>('tables');
  const [selected, setSelected] = useState<DbTable | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState<number | null>(null);

  const [sql, setSql] = useState('');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  // Only the latest request may update the grid; older ones finishing late are ignored.
  const requestId = useRef(0);

  // Redis searches keys on the server (there may be millions); the others filter the loaded list.
  const serverSearch = db.engine === 'redis';
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (!serverSearch) return;
    const timer = setTimeout(() => setSearch(filter), 300);
    return () => clearTimeout(timer);
  }, [filter, serverSearch]);

  const loadTables = useCallback(() => {
    setTablesError(null);
    listTables(db, containerId, search)
      .then(setTables)
      .catch((err) => {
        setTables([]);
        setTablesError(errorMessage(err));
      });
    // Only for autocomplete: a failure just means no column suggestions.
    listColumns(db, containerId)
      .then(setColumns)
      .catch(() => setColumns([]));
  }, [db, containerId, search]);

  const completion = useMemo<CompletionContext>(
    () => ({
      tables: (tables ?? []).map((t) => tableForQuery(db, t)),
      columns: columns.map((c) => ({ name: c.name, table: tableLabel(db, c.table) })),
    }),
    [db, tables, columns],
  );

  useEffect(loadTables, [loadTables]);

  /** Runs `load` and shows its rows (and total, if it returns one). */
  const execute = useCallback(async (load: () => Promise<{ result: QueryResult; total?: number }>) => {
    const id = ++requestId.current;
    setRunning(true);
    setResultError(null);
    try {
      const res = await load();
      if (id !== requestId.current) return;
      setResult(res.result);
      if (res.total !== undefined) setTotal(res.total);
    } catch (err) {
      if (id === requestId.current) {
        setResult(null);
        setResultError(errorMessage(err));
      }
    } finally {
      if (id === requestId.current) setRunning(false);
    }
  }, []);

  const openTable = (t: DbTable, newPage = 0, withTotal = !sameTable(t, selected)) => {
    if (!sameTable(t, selected)) setTotal(null);
    setView('table');
    setSelected(t);
    setPage(newPage);
    setSql(pageQueryText(db, t, PAGE_SIZE, newPage * PAGE_SIZE));
    execute(() => readPage(db, containerId, t, PAGE_SIZE, newPage * PAGE_SIZE, withTotal));
  };

  const runTyped = () => {
    if (!sql.trim()) return;
    // A typed query is shown as-is: no table selection, no pagination.
    const text = sql;
    setView('query');
    setSelected(null);
    setTotal(null);
    execute(() => runQuery(db, containerId, text).then((result) => ({ result }))).then(
      () => changesTables(db, text) && loadTables(),
    );
  };

  const shown = serverSearch
    ? tables ?? []
    : (tables ?? []).filter((t) => tableLabel(db, t).toLowerCase().includes(filter.toLowerCase()));
  // Rows are shown once a table is opened or a query is run; the breadcrumb goes back.
  const showingData = view !== 'tables';
  const noun = tablesNoun(db);
  const CardIcon = CARD_ICONS[db.engine];

  const backToTables = () => {
    requestId.current++; // drop any query still running
    setView('tables');
    setSelected(null);
    setResult(null);
    setResultError(null);
    setRunning(false);
    setSql('');
  };

  const refresh = () => {
    loadTables();
    if (selected) openTable(selected, page, true);
    else if (view === 'query' && sql.trim()) runTyped();
  };

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0, p: 2 }}>
      {/* Title (or breadcrumb) + search on the left, refresh on the right */}
      <Stack direction="row" alignItems="center" spacing={2} sx={{ minHeight: 40 }}>
        {showingData ? (
          <Breadcrumbs sx={{ flexGrow: 1, minWidth: 0 }}>
            <Link component="button" variant="h6" underline="hover" color="text.secondary" onClick={backToTables}>
              {noun}
            </Link>
            <Typography variant="h6" noWrap sx={{ fontWeight: 600 }}>
              {selected ? tableLabel(db, selected) : 'Query'}
            </Typography>
          </Breadcrumbs>
        ) : (
          <>
            <Tooltip title={`${db.label} · ${db.user}${db.database ? ` @ ${db.database}` : ''}`}>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>
                {noun}
              </Typography>
            </Tooltip>
            <TextField
              size="small"
              placeholder="Search…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              sx={{ width: 240 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
            <Box sx={{ flexGrow: 1 }} />
          </>
        )}
        <Tooltip title="Refresh">
          <IconButton onClick={refresh} aria-label="Refresh" sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
            <RefreshIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* Query */}
      <SqlEditor
        value={sql}
        onChange={setSql}
        onRun={runTyped}
        completion={completion}
        dialect={DIALECTS[db.engine]}
        placeholder={PLACEHOLDERS[db.engine]}
        endAdornment={
          <Tooltip title="Run (Ctrl+Enter)">
            <span>
              <IconButton size="small" onClick={runTyped} disabled={running || !sql.trim()} aria-label="Run query">
                {running ? <CircularProgress size={18} /> : <PlayArrowIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>
        }
      />

      {/* Table cards, or the rows */}
      {showingData ? (
        <Stack sx={{ flex: 1, minHeight: 0, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
          <ResultView result={result} error={resultError} running={running} />
          {selected && (
            <TablePagination
              component="div"
              sx={{ borderTop: 1, borderColor: 'divider', flexShrink: 0 }}
              count={total ?? -1}
              page={page}
              rowsPerPage={PAGE_SIZE}
              rowsPerPageOptions={[PAGE_SIZE]}
              onPageChange={(_e, p) => openTable(selected, p)}
              slotProps={{
                actions: {
                  nextButton: {
                    // Unknown total: allow paging on while pages come back full.
                    disabled:
                      running ||
                      (total === null
                        ? (result?.rows.length ?? 0) < PAGE_SIZE
                        : (page + 1) * PAGE_SIZE >= total),
                  },
                },
              }}
            />
          )}
        </Stack>
      ) : (
        <Box sx={{ flex: '1 1 0', overflow: 'auto' }}>
          {tables === null && <CircularProgress size={24} sx={{ display: 'block', mx: 'auto', mt: 4 }} />}
          {tablesError && <Alert severity="error" sx={{ wordBreak: 'break-word' }}>{tablesError}</Alert>}
          {tables && !tablesError && shown.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {tables.length === 0 && !(serverSearch && search)
                ? `No ${noun.toLowerCase()} yet.`
                : `No ${noun.toLowerCase()} match your search.`}
            </Typography>
          )}
          {serverSearch && (tables?.length ?? 0) >= REDIS_KEY_LIMIT && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Showing the first {REDIS_KEY_LIMIT} keys. Search to narrow them down.
            </Typography>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 1.5 }}>
            {shown.map((t) => {
              const label = tableLabel(db, t);
              return (
                <CardActionArea
                  key={`${t.schema}\u0000${t.name}`}
                  onClick={() => openTable(t)}
                  title={label}
                  sx={{
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                    height: 120,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                    px: 1.5,
                    '&:hover': { borderColor: 'primary.main' },
                  }}
                >
                  <CardIcon color="primary" sx={{ fontSize: 32 }} />
                  <Typography noWrap sx={{ maxWidth: '100%', fontWeight: 500 }}>
                    {label}
                  </Typography>
                  {t.kind && <Chip size="small" variant="outlined" label={t.kind} sx={{ height: 20, fontSize: 11 }} />}
                </CardActionArea>
              );
            })}
          </Box>
        </Box>
      )}
    </Stack>
  );
}

function ResultView({
  result,
  error,
  running,
}: {
  result: QueryResult | null;
  error: string | null;
  running: boolean;
}) {
  if (error) {
    return (
      <Alert severity="error" sx={{ m: 1.5, whiteSpace: 'pre-wrap', ...mono }}>
        {error}
      </Alert>
    );
  }
  if (!result) {
    return (
      <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', color: 'text.secondary' }}>
        {running ? <CircularProgress size={24} /> : <Typography variant="body2">Pick a table or run a query.</Typography>}
      </Box>
    );
  }
  if (result.columns.length === 0) {
    return (
      <Alert severity="success" sx={{ m: 1.5 }}>
        Query OK.
      </Alert>
    );
  }
  return (
    <Box sx={{ flex: '1 1 0', overflow: 'auto', opacity: running ? 0.5 : 1 }}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {result.columns.map((c, i) => (
              <TableCell key={i} sx={{ ...mono, fontWeight: 600, whiteSpace: 'nowrap' }}>
                {c}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {result.rows.map((row, r) => (
            <TableRow key={r} hover>
              {row.map((v, c) => (
                <TableCell key={c} sx={{ ...mono, whiteSpace: 'nowrap', maxWidth: 320 }}>
                  {v === null ? (
                    <Typography component="span" sx={{ ...mono, color: 'text.disabled', fontStyle: 'italic' }}>
                      NULL
                    </Typography>
                  ) : v.length > MAX_CELL_CHARS || v.includes('\n') ? (
                    <Tooltip title={<Box sx={{ whiteSpace: 'pre-wrap', ...mono }}>{v}</Box>}>
                      <span>{v.replace(/\s+/g, ' ').slice(0, MAX_CELL_CHARS)}…</span>
                    </Tooltip>
                  ) : (
                    v
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {result.rows.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
          No rows.
        </Typography>
      )}
    </Box>
  );
}
