# Surfaces & layout

Containers that hold content (Paper, Card, Accordion, AppBar) and components that arrange it (Container, Grid2, Stack, Box).

All come from `@mui/material` (already installed). `Grid2` is imported from `@mui/material/Grid2`.

> **Docker rules for layout**
>
> - Don't hand-tune pixels. Do spacing with `Stack` and `Grid2` and their `spacing` props.
> - Spacing values are theme units (`spacing={2}` = 2 × the theme's base unit). Docker may change the base unit, for example for UI density, so units keep working while pixels don't.

---

## Paper

A surface with a background and an optional shadow. Most other surfaces are built on it.

- `elevation`: `0`–`24` (shadow depth, default `1`)
- `variant="outlined"`: a border instead of a shadow. The calmer choice, and common in Docker Desktop.
- `square`: no rounded corners

```tsx
<Paper variant="outlined" sx={{ p: 2 }}>…</Paper>
```

## Card

A Paper with a structured layout for one item.

| Component | Use |
|---|---|
| `Card` | container. `variant="outlined"` |
| `CardHeader` | `title`, `subheader`, `avatar`, `action` (e.g. a ⋮ button) |
| `CardMedia` | image area: `image="url"` + a height, or `component="img"` + `src` |
| `CardContent` | body |
| `CardActions` | buttons at the bottom |
| `CardActionArea` | makes the wrapped area clickable, with a hover effect |

```tsx
<Card variant="outlined">
  <CardHeader
    avatar={<Avatar><StorageIcon /></Avatar>}
    action={<IconButton aria-label="more"><MoreVertIcon /></IconButton>}
    title="postgres"
    subheader="postgres:16 · port 5432"
  />
  <CardContent>
    <Typography variant="body2" color="text.secondary">Primary database</Typography>
  </CardContent>
  <CardActions>
    <Button size="small">Open</Button>
    <Button size="small" color="error">Stop</Button>
  </CardActions>
</Card>
```

**Stat card:** `Typography variant="overline"` for the label, `variant="h4"` for the number, `body2` for the unit.

## Accordion

Sections that expand and collapse.

| Component / prop | Use |
|---|---|
| `AccordionSummary` | the clickable header. `expandIcon={<ExpandMoreIcon />}` |
| `AccordionDetails` | the hidden content |
| `AccordionActions` | buttons at the bottom of the open section |
| `defaultExpanded` | starts open |
| `expanded` + `onChange` | controlled, e.g. only one open at a time |
| `disabled`, `disableGutters`, `square` | boolean |

```tsx
const [open, setOpen] = React.useState<string | false>('env');

<Accordion expanded={open === 'env'} onChange={(_, isOpen) => setOpen(isOpen ? 'env' : false)}>
  <AccordionSummary expandIcon={<ExpandMoreIcon />}>Environment variables</AccordionSummary>
  <AccordionDetails>…</AccordionDetails>
</Accordion>
```

Good for a container's settings: env, ports, volumes, networks.

## AppBar & Toolbar

A bar at the top of a page.

- `AppBar position`: `"static"` (stays in the page flow), `"fixed"`, `"sticky"`, `"absolute"`
- `AppBar color`: `default`, `primary`, `secondary`, `transparent`, `inherit`
- `Toolbar variant`: `"regular"` or `"dense"`. Toolbar also works on its own, e.g. above a table.

```tsx
<AppBar position="static" color="default">
  <Toolbar>
    <Typography variant="h6" sx={{ flexGrow: 1 }}>My extension</Typography>
    <Button color="inherit">Settings</Button>
  </Toolbar>
</AppBar>
```

> Docker Desktop already has its own window chrome. A simple `Typography variant="h3"` header usually fits better than a full AppBar. A dense `Toolbar` is useful for table actions ("3 selected · Delete").

## Container

Centres content and limits its width.

- `maxWidth`: `xs`, `sm`, `md`, `lg` (default), `xl`, or `false`
- `disableGutters` removes the side padding

```tsx
<Container maxWidth="md">…</Container>
```

## Grid2

A twelve-column responsive grid. In MUI v6, import it from `@mui/material/Grid2`.

```tsx
import Grid from '@mui/material/Grid2';

<Grid container spacing={2}>
  <Grid size={{ xs: 12, sm: 6, md: 3 }}>…</Grid>   {/* full width on phones, ½ on tablets, ¼ on desktop */}
  <Grid size={{ xs: 12, sm: 6, md: 3 }}>…</Grid>
</Grid>
```

| Prop | Values |
|---|---|
| `container` | marks the grid parent |
| `spacing` / `rowSpacing` / `columnSpacing` | theme units |
| `size` | `1`–`12`, `"grow"` (fills the remaining space), `"auto"` (fits its content), or per breakpoint `{ xs, sm, md, lg, xl }` |
| `offset` | empty columns before the item, e.g. `offset={4}` |

**Nested grid:** give an item both `size` and `container`.

## Stack

Lays children out in one direction with even spacing. Use it for most layouts.

| Prop | Values |
|---|---|
| `direction` | `"column"` (default), `"row"`, or responsive: `{ xs: 'column', sm: 'row' }` |
| `spacing` | theme units |
| `divider` | element between items, e.g. `<Divider orientation="vertical" flexItem />` |
| `alignItems`, `justifyContent` | flexbox alignment |
| `useFlexGap` + `flexWrap="wrap"` | wrapping rows that keep their spacing |

```tsx
<Stack direction="row" spacing={2} alignItems="center">
  <Button variant="contained">Deploy</Button>
  <Button variant="outlined">Cancel</Button>
</Stack>
```

## Box

A plain `<div>` that accepts the `sx` prop with theme values.

```tsx
<Box sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: 'background.paper' }}>…</Box>
```

Useful `sx` theme keys:
- spacing: `p`, `m`, `px`, `mt`, …
- colors: `bgcolor: 'primary.main'`, `color: 'text.secondary'`, `borderColor: 'divider'`
- `borderRadius: 1` (theme radius)
- breakpoint widths: `maxWidth: 'sm'`
