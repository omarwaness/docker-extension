# Navigation

Components for moving between views and steps.

All come from `@mui/material` (already installed).

> **Docker rules for navigation**
>
> - Keep navigation consistent with Docker Desktop. Tabs and a header are the usual pattern.
> - Break complicated flows into steps (Stepper), each with one clear action.

---

## Tabs

Switch between views on the same page.

```tsx
const [tab, setTab] = React.useState(0);

<Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
  <Tabs value={tab} onChange={(_, v) => setTab(v)}>
    <Tab label="Logs" />
    <Tab label="Inspect" />
    <Tab label="Stats" disabled />
  </Tabs>
</Box>
{tab === 0 && <Logs />}
{tab === 1 && <Inspect />}
```

| `Tabs` prop | Values |
|---|---|
| `variant` | `"standard"` (default), `"fullWidth"` (tabs share the width), `"scrollable"` (for many tabs) |
| `scrollButtons` | `"auto"`, `true`, `false` (with `scrollable`) |
| `centered` | centre the tabs (`standard` only) |
| `orientation` | `"horizontal"`, `"vertical"` |
| `textColor` / `indicatorColor` | `"primary"`, `"secondary"` |

| `Tab` prop | Values |
|---|---|
| `label`, `disabled`, `value` | basics (`value` defaults to the index) |
| `icon` + `iconPosition` | `"top"` (default), `"start"`, `"end"`, `"bottom"` |

For tabs that show and hide their own panels, see `TabContext` in [08-lab.md](08-lab.md).

## Breadcrumbs

Shows where the user is in a hierarchy.

- `separator`: any text or icon (default `/`)
- `maxItems`: collapses the middle items into "…"

```tsx
<Breadcrumbs separator={<NavigateNextIcon fontSize="small" />}>
  <Link underline="hover" color="inherit" onClick={goProjects}>Projects</Link>
  <Link underline="hover" color="inherit" onClick={goApp}>my-app</Link>
  <Typography color="text.primary">web</Typography>
</Breadcrumbs>
```

## Menu

A popup list of actions, opened from a button. The usual "⋮" container action menu.

```tsx
const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);

<IconButton aria-label="actions" onClick={(e) => setAnchor(e.currentTarget)}><MoreVertIcon /></IconButton>
<Menu
  anchorEl={anchor}
  open={!!anchor}
  onClose={() => setAnchor(null)}
  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
>
  <MenuItem onClick={start}>
    <ListItemIcon><PlayArrowIcon fontSize="small" /></ListItemIcon>
    <ListItemText>Start</ListItemText>
  </MenuItem>
  <Divider />
  <MenuItem onClick={remove} sx={{ color: 'error.main' }}>Delete</MenuItem>
</Menu>
```

- `MenuItem`: `selected`, `disabled`, `dense`
- `MenuList` is the same list without the popup, always visible. `dense` makes it compact. Keyboard shortcuts go in a `Typography variant="body2" color="text.secondary"` at the end of the item.

## Drawer

A panel that slides in from an edge.

| `variant` | Use |
|---|---|
| `"temporary"` (default) | opens over the page with a backdrop. Closes on outside click |
| `"persistent"` | pushes the page content aside. You open and close it |
| `"permanent"` | always visible, like a sidebar |

```tsx
<Drawer anchor="right" open={open} onClose={() => setOpen(false)}>
  <Box sx={{ width: 320 }}>…details panel…</Box>
</Drawer>
```

- `anchor`: `left`, `right`, `top`, `bottom`
- **SwipeableDrawer:** the same, but it can be swiped open on touch screens. It needs both `onOpen` and `onClose`.
- A right-hand temporary Drawer is a good fit for a "container details" side panel.

## BottomNavigation

Bottom tab bar, mainly for mobile layouts. Rarely right for a Docker extension. Use `Tabs` instead.

```tsx
<BottomNavigation showLabels value={value} onChange={(_, v) => setValue(v)}>
  <BottomNavigationAction label="Recents" icon={<RestoreIcon />} />
  <BottomNavigationAction label="Favorites" icon={<FavoriteIcon />} />
</BottomNavigation>
```

Without `showLabels`, only the selected item shows its label.

## SpeedDial

A floating button that fans out several actions. It needs a positioned parent.

- `direction`: `up`, `down`, `left`, `right`
- `icon={<SpeedDialIcon />}` (a + that turns into ×). `ariaLabel` is required.

```tsx
<SpeedDial ariaLabel="Add" icon={<SpeedDialIcon />} sx={{ position: 'absolute', bottom: 16, right: 16 }}>
  <SpeedDialAction icon={<StorageIcon />} tooltipTitle="Add database" onClick={addDb} />
  <SpeedDialAction icon={<ViewInArIcon />} tooltipTitle="Add service" onClick={addService} />
</SpeedDial>
```

## Pagination

Page number buttons.

| Prop | Values |
|---|---|
| `count`, `page`, `onChange` | `onChange={(_, p) => setPage(p)}` (pages start at 1) |
| `variant` | `"text"` (default), `"outlined"` |
| `shape` | `"circular"` (default), `"rounded"` |
| `color` | `"standard"`, `"primary"`, `"secondary"` |
| `size` | `small`, `medium`, `large` |
| `showFirstButton`, `showLastButton`, `disabled` | boolean |
| `siblingCount`, `boundaryCount` | how many page numbers to show around the current page and at the ends |

```tsx
<Pagination count={10} page={page} onChange={(_, p) => setPage(p)} shape="rounded" />
```

For tables, use `TablePagination` instead (see [02-data-display.md](02-data-display.md)).

## Stepper

Shows progress through a multi-step flow, such as create → configure → deploy.

```tsx
<Stepper activeStep={step}>
  {['Choose image', 'Configure', 'Deploy'].map((label) => (
    <Step key={label}><StepLabel>{label}</StepLabel></Step>
  ))}
</Stepper>
<Button disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
<Button variant="contained" onClick={() => setStep((s) => s + 1)}>Next</Button>
```

| Variation | How |
|---|---|
| Labels under the icons | `alternativeLabel` on `Stepper` |
| Optional step | `<StepLabel optional={<Typography variant="caption">Optional</Typography>}>` |
| Failed step | `<StepLabel error>` |
| Click any step | `nonLinear` on `Stepper`, `StepButton` instead of `StepLabel`, `completed` on each `Step` |
| Vertical, with content under each step | `orientation="vertical"` + `<StepContent>` inside each `Step` |

### MobileStepper

A compact stepper with Back/Next buttons.

- `variant`: `"dots"`, `"progress"`, `"text"` (e.g. "2 / 5")
- `steps`, `activeStep`, `position="static"`, `nextButton`, `backButton`
