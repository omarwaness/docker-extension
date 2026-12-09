# MUI X

MUI X is MUI's set of advanced components, each in its own package. The packages covered here are the free, MIT-licensed versions.

| Package | What it gives you |
|---|---|
| `@mui/x-data-grid` | a full data table: sorting, filtering, pagination, selection, editing |
| `@mui/x-charts` | line, bar, pie, scatter, radar, gauge and sparkline charts |
| `@mui/x-date-pickers` | date and time pickers and calendars |
| `@mui/x-tree-view` | expandable trees |

## Install

None of these are installed in the project yet. **Use version 8.** Version 9 requires MUI 7+, and Docker's theme (`DockerMuiV6ThemeProvider`) uses MUI 6.

```sh
cd ui
pnpm add @mui/x-data-grid@^8 @mui/x-charts@^8 @mui/x-tree-view@^8
pnpm add @mui/x-date-pickers@^8 dayjs        # pickers need a date library
pnpm add -D typescript@^5.8                   # MUI X 8 types need TypeScript 5 (the project has 4.9)
```

Install only the packages you use. They are large: the data grid and charts together add about 1 MB to the bundle. Consider loading the screens that use them with `React.lazy`:

```tsx
const StatsPage = React.lazy(() => import('./StatsPage'));
<React.Suspense fallback={<CircularProgress />}><StatsPage /></React.Suspense>
```

Paid features (Pro/Premium) are **not** part of these packages. Examples: DataGrid row grouping, column pinning and Excel export, date *range* pickers, and the drag-and-drop tree.

---

## Data Grid (`@mui/x-data-grid`)

```tsx
import { DataGrid, GridColDef } from '@mui/x-data-grid';

type Row = { id: string; name: string; image: string; status: string; cpu: number };

const columns: GridColDef<Row>[] = [
  { field: 'name', headerName: 'Name', flex: 1, editable: true },
  { field: 'image', headerName: 'Image', flex: 1 },
  {
    field: 'status',
    headerName: 'Status',
    type: 'singleSelect',
    valueOptions: ['running', 'exited', 'paused'],
    renderCell: (p) => <Chip size="small" label={p.value} color={p.value === 'running' ? 'success' : 'default'} />,
  },
  { field: 'cpu', headerName: 'CPU %', type: 'number', width: 100 },
];

<Box sx={{ height: 420 }}>
  <DataGrid
    rows={rows}
    columns={columns}
    checkboxSelection
    disableRowSelectionOnClick
    showToolbar
    pageSizeOptions={[10, 25, 50]}
    initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
  />
</Box>
```

Every row needs a unique `id`. If yours has a different key, pass `getRowId={(r) => r.ID}`.

**Columns (`GridColDef`)**

| Field | Use |
|---|---|
| `field`, `headerName` | data key and column title |
| `width` / `flex` / `minWidth` | sizing |
| `type` | `string` (default), `number`, `date`, `dateTime`, `boolean`, `singleSelect` (+ `valueOptions`), `actions` |
| `renderCell` | custom cell content (chips, buttons) |
| `valueGetter` / `valueFormatter` | compute or format the value |
| `editable`, `sortable`, `filterable` | boolean |

**Grid props**

| Prop | Use |
|---|---|
| `checkboxSelection`, `disableRowSelectionOnClick` | row selection |
| `onRowSelectionModelChange` | read the selected ids |
| `showToolbar` | adds the columns, filter, density and export toolbar |
| `density` | `"compact"`, `"standard"`, `"comfortable"` |
| `loading` | shows a loading overlay |
| `hideFooter` | hides the footer |
| `pageSizeOptions` + `initialState.pagination` | paging |
| `onRowClick` | open a details panel |

**Sizing:** give the parent a height, or leave it without one and the grid grows to fit its rows.

## Charts (`@mui/x-charts`)

Import each chart from its own path. All take `height` (and optionally `width`; the default is the parent's width).

```tsx
import { LineChart } from '@mui/x-charts/LineChart';
import { BarChart } from '@mui/x-charts/BarChart';
import { PieChart } from '@mui/x-charts/PieChart';
import { ScatterChart } from '@mui/x-charts/ScatterChart';
import { RadarChart } from '@mui/x-charts/RadarChart';
import { Gauge } from '@mui/x-charts/Gauge';
import { SparkLineChart } from '@mui/x-charts/SparkLineChart';
```

### LineChart

Values over time, such as CPU or memory history.

```tsx
<LineChart
  height={260}
  xAxis={[{ data: ['00', '04', '08', '12'], scaleType: 'point' }]}
  series={[
    { data: [12, 45, 62, 40], label: 'CPU %', area: true },
    { data: [30, 48, 55, 51], label: 'Memory %' },
  ]}
/>
```

Series options: `area`, `curve` (`"linear"`, `"natural"`, `"step"`…), `showMark`, `stack`.

### BarChart

Compares values.

```tsx
<BarChart
  height={260}
  xAxis={[{ data: ['web', 'api', 'db'], scaleType: 'band' }]}
  series={[{ data: [4, 12, 8], label: 'CPU %' }]}
/>
```

- **Horizontal:** `layout="horizontal"` and put the categories on `yAxis` instead.
- **Stacked:** give the series the same `stack: 'total'`.

### PieChart

Parts of a whole.

```tsx
<PieChart
  height={260}
  series={[{
    innerRadius: 50,          // > 0 makes a donut
    paddingAngle: 2,
    cornerRadius: 4,
    data: [
      { id: 0, value: 12, label: 'Running' },
      { id: 1, value: 4, label: 'Exited' },
    ],
  }]}
/>
```

### ScatterChart

Points with x and y values.

```tsx
<ScatterChart height={260} series={[{ label: 'containers', data: rows.map((r) => ({ id: r.id, x: r.cpu, y: r.mem })) }]} />
```

### RadarChart

Several metrics on one spider web.

```tsx
<RadarChart
  height={260}
  series={[{ label: 'web', data: [60, 30, 80, 40] }]}
  radar={{ max: 100, metrics: ['CPU', 'Memory', 'Network', 'Disk I/O'] }}
/>
```

### Gauge

One value on an arc.

```tsx
<Gauge width={140} height={140} value={62} text={({ value }) => `${value}%`} />
<Gauge width={160} height={120} value={35} startAngle={-90} endAngle={90} innerRadius="70%" />   {/* half arc */}
```

### SparkLineChart

A tiny chart with no axes, for table cells and stat cards.

```tsx
<SparkLineChart data={cpuHistory} height={40} showTooltip showHighlight />
<SparkLineChart data={memHistory} height={40} area curve="natural" />
<SparkLineChart data={cpuHistory} height={40} plotType="bar" />
```

**Common chart props:** `colors`, `margin`, `loading`, `slotProps={{ legend: { … } }}`, `grid={{ horizontal: true }}`. Chart colors follow the theme automatically.

## Date & Time Pickers (`@mui/x-date-pickers`)

Wrap pickers in a `LocalizationProvider` with a date-library adapter, once near the root or around the pickers:

```tsx
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import dayjs, { Dayjs } from 'dayjs';

const [since, setSince] = React.useState<Dayjs | null>(dayjs().subtract(1, 'hour'));

<LocalizationProvider dateAdapter={AdapterDayjs}>
  <DateTimePicker label="Logs since" value={since} onChange={setSince} />
</LocalizationProvider>
```

**Field pickers** (a text field that opens a popup): `DatePicker`, `TimePicker`, `DateTimePicker`. `Desktop…` and `Mobile…` variants also exist.

| Prop | Use |
|---|---|
| `value` / `onChange` / `defaultValue` | dayjs objects |
| `label`, `disabled`, `readOnly` | basics |
| `views` + `openTo` | e.g. `views={['year', 'month']}` |
| `minDate`, `maxDate`, `disableFuture`, `disablePast` | limits |
| `slotProps={{ textField: { size: 'small', helperText: '…' } }}` | props for the inner TextField |

**Static views** (always visible, no popup): `DateCalendar`, `MonthCalendar`, `YearCalendar`, `TimeClock`, `DigitalClock`, `StaticDatePicker`, `StaticTimePicker`, `StaticDateTimePicker`.

Range pickers (`DateRangePicker`) are paid (Pro).

## Tree View (`@mui/x-tree-view`)

### SimpleTreeView: items written as JSX

```tsx
import { SimpleTreeView } from '@mui/x-tree-view/SimpleTreeView';
import { TreeItem } from '@mui/x-tree-view/TreeItem';

<SimpleTreeView defaultExpandedItems={['my-app']}>
  <TreeItem itemId="my-app" label="my-app">
    <TreeItem itemId="web" label="web" />
    <TreeItem itemId="db" label="db">
      <TreeItem itemId="pgdata" label="volume: pgdata" />
    </TreeItem>
  </TreeItem>
  <TreeItem itemId="other" label="Other containers" disabled />
</SimpleTreeView>
```

### RichTreeView: items from data

```tsx
import { RichTreeView } from '@mui/x-tree-view/RichTreeView';
import { TreeViewBaseItem } from '@mui/x-tree-view/models';

const items: TreeViewBaseItem[] = [
  { id: 'my-app', label: 'my-app', children: [{ id: 'web', label: 'web' }, { id: 'db', label: 'db' }] },
];

<RichTreeView items={items} defaultExpandedItems={['my-app']} />
```

**Props (both):**
- expansion: `defaultExpandedItems` / `expandedItems` + `onExpandedItemsChange`
- selection: `selectedItems` + `onSelectedItemsChange`, `multiSelect`, `checkboxSelection`
- `onItemClick`

A tree is a natural fit for projects → services → volumes.
