# Lab (`@mui/lab`)

Lab holds components that MUI is still working on before moving them into the core package. Their APIs can change between releases.

## Install

This package is **not** installed in the project yet. Use the last version made for MUI 6:

```sh
cd ui
pnpm add @mui/lab@6.0.1-beta.36
```

> Don't install the `latest` tag. It requires MUI 9, and Docker's theme uses MUI 6.

Several things that used to live in Lab have moved:
- Autocomplete, Rating, Skeleton, SpeedDial, ToggleButton, Pagination, Alert → `@mui/material`
- Date pickers and TreeView → MUI X (see [09-mui-x.md](09-mui-x.md))

Their old Lab imports are empty stubs.

What is still useful in Lab: **LoadingButton, TabContext/TabList/TabPanel, Timeline, Masonry.**

---

## LoadingButton

A button with a loading state.

> Since MUI 6.4 the core `Button` has the same `loading` and `loadingPosition` props (see [01-inputs.md](01-inputs.md)). **Use `Button` instead.** LoadingButton is on its way out.

```tsx
import LoadingButton from '@mui/lab/LoadingButton';

<LoadingButton loading={saving} variant="contained" onClick={save}>Save</LoadingButton>
<LoadingButton loading={saving} loadingPosition="start" startIcon={<SaveIcon />} variant="outlined">
  Save
</LoadingButton>
<LoadingButton loading={pulling} loadingIndicator="Pulling…" variant="outlined">Pull image</LoadingButton>
```

- `loadingPosition`: `"center"` (default), `"start"` (needs `startIcon`), `"end"` (needs `endIcon`)
- `loadingIndicator`: custom text or element shown while loading

## TabContext / TabList / TabPanel

Tabs that show and hide their own panels, so you don't write the `tab === 0 && …` switching yourself. Values are **strings**.

```tsx
import TabContext from '@mui/lab/TabContext';
import TabList from '@mui/lab/TabList';
import TabPanel from '@mui/lab/TabPanel';
import { Box, Tab } from '@mui/material';

const [tab, setTab] = React.useState('logs');

<TabContext value={tab}>
  <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
    <TabList onChange={(_, v: string) => setTab(v)}>
      <Tab label="Logs" value="logs" />
      <Tab label="Inspect" value="inspect" />
    </TabList>
  </Box>
  <TabPanel value="logs"><Logs /></TabPanel>
  <TabPanel value="inspect"><Inspect /></TabPanel>
</TabContext>
```

`TabList` accepts the same props as `Tabs` (`variant`, `centered`, …). `TabPanel` has built-in padding, which you can remove with `sx={{ p: 0 }}`.

## Timeline

A vertical list of events, such as a container's history or a deploy log.

```tsx
import Timeline from '@mui/lab/Timeline';
import TimelineItem, { timelineItemClasses } from '@mui/lab/TimelineItem';
import TimelineSeparator from '@mui/lab/TimelineSeparator';
import TimelineConnector from '@mui/lab/TimelineConnector';
import TimelineContent from '@mui/lab/TimelineContent';
import TimelineDot from '@mui/lab/TimelineDot';
import TimelineOppositeContent from '@mui/lab/TimelineOppositeContent';

<Timeline>
  {events.map((e, i) => (
    <TimelineItem key={e.id}>
      <TimelineOppositeContent color="text.secondary">{e.time}</TimelineOppositeContent>
      <TimelineSeparator>
        <TimelineDot color="success" />
        {i < events.length - 1 && <TimelineConnector />}
      </TimelineSeparator>
      <TimelineContent>{e.text}</TimelineContent>
    </TimelineItem>
  ))}
</Timeline>
```

| Option | How |
|---|---|
| Side of the content | `Timeline position`: `"right"` (default), `"left"`, `"alternate"`, `"alternate-reverse"` |
| Dot style | `TimelineDot variant`: `"filled"` / `"outlined"`. `color`: `grey`, `primary`, `secondary`, `success`, `error`, `info`, `warning`, `inherit` |
| Icon in the dot | `<TimelineDot><PlayArrowIcon /></TimelineDot>` |
| Text on the other side | `TimelineOppositeContent` |
| Everything left-aligned (no empty left column) | `<Timeline sx={{ [`& .${timelineItemClasses.root}:before`]: { flex: 0, padding: 0 } }}>` |

## Masonry

Packs items of different heights into columns, like a Pinterest board.

```tsx
import Masonry from '@mui/lab/Masonry';

<Masonry columns={{ xs: 2, sm: 3, md: 4 }} spacing={2}>
  {cards.map((c) => <Paper key={c.id} variant="outlined">…</Paper>)}
</Masonry>
```

- `columns`: a number or per breakpoint
- `spacing`: theme units
- `sequential`: place items in order instead of filling the shortest column
