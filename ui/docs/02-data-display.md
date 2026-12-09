# Data display

Components that show information: text, lists, tables, labels and status.

All come from `@mui/material` (already installed). The icons in the examples come from `@mui/icons-material`. See [07-icons.md](07-icons.md).

> **Docker rules for data display**
>
> - Use `Typography` variants, never raw `<h1>`, `<p>` or `<a>` tags.
> - Use semantic colors (`text.secondary`, `error`, `success`), not hex codes.
> - Show information in the UI (tables, chips, lists) rather than as raw terminal output.

---

## Typography

All text goes through `Typography`.

| Prop | Values |
|---|---|
| `variant` | `h1`–`h6`, `subtitle1`, `subtitle2`, `body1` (default), `body2`, `button`, `caption`, `overline` |
| `color` | `text.primary`, `text.secondary`, `text.disabled`, `primary`, `error`, `success`, … |
| `align` | `left`, `center`, `right`, `justify` |
| `noWrap` | cut long text off with "…" |
| `gutterBottom` | small space below |
| `paragraph` | paragraph spacing below (use this instead of margins) |
| `component` | the HTML tag to render, e.g. `variant="h6" component="h2"` |

```tsx
<Typography variant="h3">Containers</Typography>
<Typography variant="body2" color="text.secondary">12 running</Typography>
```

## Link

A styled link.

- `underline`: `"always"`, `"hover"` (default), `"none"`. `color`: `primary`, `inherit`, `secondary`…
- `component="button"` makes it a button that looks like a link.

```tsx
<Link href="https://docs.docker.com" target="_blank" rel="noopener">Docs</Link>
<Link component="button" variant="body2" onClick={openDetails}>Show details</Link>
```

> In a Docker extension, open external URLs with `ddClient.host.openExternal(url)`, so they open in the user's browser.

## Avatar & AvatarGroup

A round (or square) picture, letter or icon.

- `variant`: `circular` (default), `rounded`, `square`
- Children: text, an icon, or `src="…"` for an image
- `AvatarGroup max={3}` shows "+N" for the rest. `total` sets the number shown.

```tsx
<Avatar sx={{ bgcolor: 'primary.main' }}><StorageIcon /></Avatar>
<AvatarGroup max={3}>{users.map((u) => <Avatar key={u}>{u[0]}</Avatar>)}</AvatarGroup>
```

## Badge

A small counter or dot on the corner of another element.

| Prop | Values |
|---|---|
| `badgeContent` | number or text |
| `color` | `default`, `primary`, `secondary`, `error`, `success`, `info`, `warning` |
| `variant` | `"standard"`, `"dot"` |
| `max` | e.g. `99`, which shows "99+" |
| `showZero`, `invisible` | boolean |
| `anchorOrigin` | `{ vertical: 'top' \| 'bottom', horizontal: 'left' \| 'right' }` |
| `overlap` | `"circular"` when the badge sits on an `Avatar` |

```tsx
<Badge badgeContent={errors} color="error" max={99}><MailIcon /></Badge>
<Badge variant="dot" color="success" overlap="circular" anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
  <Avatar>DB</Avatar>
</Badge>
```

## Chip

A compact label: status, tag or filter.

| Prop | Values |
|---|---|
| `variant` | `"filled"` (default), `"outlined"` |
| `color` | `default`, `primary`, `secondary`, `success`, `error`, `info`, `warning` |
| `size` | `small`, `medium` |
| `onClick` | makes it clickable |
| `onDelete` | adds an × button (`deleteIcon` replaces it) |
| `icon` / `avatar` | element at the start |

```tsx
<Chip size="small" label="running" color="success" />
<Chip size="small" label="exited" variant="outlined" />
<Chip label="postgres" icon={<StorageIcon />} onDelete={remove} />
```

A good fit for container status in tables: `running` → `success`, `paused` → `warning`, `exited` → `default`.

## Divider

A thin line between content.

- `variant`: `fullWidth` (default), `inset`, `middle`
- `orientation="vertical"` + `flexItem` inside a row
- Text in the middle: `<Divider>OR</Divider>`, with `textAlign="left" | "center" | "right"`

```tsx
<Stack direction="row" spacing={2} divider={<Divider orientation="vertical" flexItem />}>…</Stack>
```

## Icon (font icons)

`<Icon>star</Icon>` draws an icon from the Material Icons **font**, using the icon's name as text. It only works if the font is loaded, for example with `pnpm add material-icons` and then `import 'material-icons/iconfont/material-icons.css'`.

**Prefer `@mui/icons-material`** (SVG components, no font file). See [07-icons.md](07-icons.md).

## List

Vertical lists of items: menus, sidebars, item pickers.

| Component | Use |
|---|---|
| `List` | container. `dense` makes it compact. `subheader={<ListSubheader>…</ListSubheader>}` |
| `ListItem` | one row. `secondaryAction={…}` puts a button on the right. Use `disablePadding` when it holds a `ListItemButton` |
| `ListItemButton` | makes the row clickable. `selected` highlights it |
| `ListItemIcon` | icon at the start |
| `ListItemAvatar` | avatar at the start |
| `ListItemText` | `primary` and `secondary` text |
| `ListSubheader` | section heading inside a list |

```tsx
<List subheader={<ListSubheader>Project: my-app</ListSubheader>}>
  <ListItem
    disablePadding
    secondaryAction={<IconButton edge="end" aria-label="delete"><DeleteIcon /></IconButton>}
  >
    <ListItemButton selected={selectedId === 'web'} onClick={() => select('web')}>
      <ListItemIcon><ViewInArIcon /></ListItemIcon>
      <ListItemText primary="web" secondary="nginx:latest" />
    </ListItemButton>
  </ListItem>
</List>
```

**Nested list:** put a second `List` inside `<Collapse in={open}>` and indent its items with `sx={{ pl: 4 }}`.

## Table

Simple tables. For large, sortable or filterable data, use the MUI X DataGrid instead (see [09-mui-x.md](09-mui-x.md)).

| Component | Use |
|---|---|
| `TableContainer` | wrapper. Use `component={Paper} variant="outlined"` for a border |
| `Table` | `size="small"` for compact rows. `stickyHeader` keeps the header visible while scrolling (needs a `maxHeight` on the container) |
| `TableHead`, `TableBody`, `TableFooter` | sections |
| `TableRow` | `hover` highlights the row on mouse-over. `selected` |
| `TableCell` | `align="right"` for numbers. `colSpan` |
| `TableSortLabel` | clickable header with a sort arrow: `active`, `direction="asc" \| "desc"` |
| `TablePagination` | page controls. Use `component="div"` and place it after the `Table` |

```tsx
<TableContainer component={Paper} variant="outlined">
  <Table size="small">
    <TableHead>
      <TableRow>
        <TableCell sortDirection={orderBy === 'name' ? order : false}>
          <TableSortLabel active={orderBy === 'name'} direction={order} onClick={() => sortBy('name')}>
            Name
          </TableSortLabel>
        </TableCell>
        <TableCell align="right">CPU %</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {rows.map((r) => (
        <TableRow key={r.id} hover>
          <TableCell>{r.name}</TableCell>
          <TableCell align="right">{r.cpu}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
  <TablePagination
    component="div"
    count={total}
    page={page}
    onPageChange={(_, p) => setPage(p)}
    rowsPerPage={rowsPerPage}
    onRowsPerPageChange={(e) => { setRowsPerPage(+e.target.value); setPage(0); }}
  />
</TableContainer>
```

You do the sorting and slicing yourself. `TableSortLabel` and `TablePagination` only draw the controls.

## Tooltip

Text shown on hover.

| Prop | Values |
|---|---|
| `title` | the text |
| `placement` | `top`, `bottom`, `left`, `right`, each optionally `-start` / `-end` |
| `arrow` | small arrow |
| `followCursor` | moves with the mouse |
| `enterDelay` / `leaveDelay` | milliseconds |

```tsx
<Tooltip title="Restart container" arrow>
  <IconButton aria-label="restart"><RestartAltIcon /></IconButton>
</Tooltip>
```

A disabled button fires no mouse events, so wrap it in a `<span>` for the tooltip to show.

## ImageList

A grid of images (or any tiles).

- `variant`: `standard`, `quilted` (some tiles larger, set with `cols`/`rows` on `ImageListItem`), `woven`, `masonry`
- `cols`, `rowHeight`, `gap`
- `ImageListItemBar` adds a title bar over a tile

```tsx
<ImageList variant="quilted" cols={4} rowHeight={120}>
  <ImageListItem cols={2} rows={2}><img src={src} alt="" loading="lazy" /></ImageListItem>
</ImageList>
```
