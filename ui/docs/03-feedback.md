# Feedback

Components that tell the user what is happening: results, progress, loading, confirmations.

All come from `@mui/material` (already installed).

> **Docker rule:** build trust through transparency. Always show what is happening and why: a spinner while waiting, an alert when something fails, a confirmation before something destructive.

---

## Alert

A coloured message box.

| Prop | Values |
|---|---|
| `severity` | `success`, `info`, `warning`, `error` (picks the color and icon) |
| `variant` | `"standard"` (light, default), `"outlined"`, `"filled"` (strong) |
| `onClose` | adds an × button |
| `action` | element on the right, e.g. a `Button color="inherit" size="small"` |
| `icon` | a custom icon, or `false` for none |
| `color` | override the color but keep the severity's icon |

Add a heading with `AlertTitle`.

```tsx
<Alert severity="warning" action={<Button color="inherit" size="small">Fix</Button>}>
  <AlertTitle>Port conflict</AlertTitle>
  Port 5432 is already used by another container.
</Alert>

<Collapse in={open}>
  <Alert severity="info" onClose={() => setOpen(false)}>Saved.</Alert>
</Collapse>
```

Wrapping an alert in `Collapse` animates it away when it closes.

## Progress

### CircularProgress

A spinner.

- With no `variant` it spins forever. `variant="determinate"` + `value={0–100}` shows real progress.
- `size` (e.g. `"1rem"`, `"2rem"`), `thickness`, `color` (`primary`, …, `inherit`), `disableShrink`.

```tsx
<CircularProgress />
<CircularProgress size="1rem" color="inherit" />        {/* inside a button */}
<CircularProgress variant="determinate" value={progress} />
```

**Show the percentage:** put the spinner in a `Box sx={{ position: 'relative', display: 'inline-flex' }}` with an absolutely positioned `Typography variant="caption"` on top of it.

### LinearProgress

A bar.

| `variant` | Use |
|---|---|
| `"indeterminate"` (default) | unknown duration |
| `"determinate"` + `value` | known progress |
| `"buffer"` + `value` + `valueBuffer` | e.g. downloaded vs. extracted while pulling an image |
| `"query"` | waiting before work starts |

```tsx
<LinearProgress variant="determinate" value={percent} color="success" />
```

## Skeleton

Grey placeholders shown while data loads, shaped like the content that is coming.

- `variant`: `text` (default), `circular`, `rectangular`, `rounded`
- `width`, `height`, or `sx={{ fontSize: 'h4.fontSize' }}` for text
- `animation`: `"pulse"` (default), `"wave"`, `false`

```tsx
{loading ? (
  <Stack spacing={1}>
    <Skeleton variant="text" sx={{ fontSize: 'h4.fontSize' }} />
    <Skeleton variant="rounded" height={60} />
  </Stack>
) : (
  <ContainerDetails />
)}
```

## Backdrop

Dims the whole screen. Use it while a blocking action runs.

```tsx
<Backdrop open={busy} sx={(t) => ({ zIndex: t.zIndex.drawer + 1 })}>
  <CircularProgress color="inherit" />
</Backdrop>
```

Prefer local spinners where possible. A Backdrop blocks the whole extension.

## Dialog

A modal window for confirmations and short forms.

| Component | Use |
|---|---|
| `Dialog` | `open`, `onClose` (called on backdrop click and Esc) |
| `DialogTitle` | heading |
| `DialogContent` | body. `dividers` adds lines above and below (good with long content) |
| `DialogContentText` | body text |
| `DialogActions` | buttons at the bottom right |

| `Dialog` prop | Values |
|---|---|
| `maxWidth` | `xs`, `sm` (default), `md`, `lg`, `xl`, `false` |
| `fullWidth` | stretch to `maxWidth` |
| `fullScreen` | cover the whole screen |
| `scroll` | `"paper"` (content scrolls inside the dialog) or `"body"` (the whole dialog scrolls) |

```tsx
<Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
  <DialogTitle>Delete container?</DialogTitle>
  <DialogContent>
    <DialogContentText>"web-1" will be stopped and removed. This cannot be undone.</DialogContentText>
  </DialogContent>
  <DialogActions>
    <Button onClick={close}>Cancel</Button>
    <Button variant="contained" color="error" onClick={confirmDelete}>Delete</Button>
  </DialogActions>
</Dialog>
```

**Close button in the corner:** put an `IconButton` with `sx={(t) => ({ position: 'absolute', right: t.spacing(1), top: t.spacing(1) })}` right after the `DialogTitle`.

## Snackbar

A short message at the edge of the screen that disappears on its own.

| Prop | Use |
|---|---|
| `open`, `onClose` | control. `onClose` receives a `reason`, which you can ignore when it is `"clickaway"` |
| `autoHideDuration` | milliseconds, e.g. `3000` |
| `message` | plain text |
| `action` | buttons, e.g. "UNDO" plus a close `IconButton` |
| `anchorOrigin` | `{ vertical: 'top' \| 'bottom', horizontal: 'left' \| 'center' \| 'right' }` |

```tsx
<Snackbar open={open} autoHideDuration={3000} onClose={() => setOpen(false)} message="Container started" />

{/* coloured version: put an Alert inside */}
<Snackbar open={open} autoHideDuration={3000} onClose={() => setOpen(false)}>
  <Alert severity="success" variant="filled" onClose={() => setOpen(false)}>Deployed 3 services</Alert>
</Snackbar>
```

> Docker Desktop has its own toasts: `ddClient.desktopUI.toast.success('…')`, `.warning(…)`, `.error(…)`. Use those to match the rest of Docker Desktop. Use a Snackbar when you need custom content or actions.
