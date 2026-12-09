# Overlays & transitions

Low-level building blocks for things that float above the page, plus animation helpers.

All come from `@mui/material` (already installed). Most of the time you'll use the higher-level components built on them (Dialog, Menu, Tooltip, Drawer), but these help when those don't fit.

---

## Modal

The base of Dialog, Drawer, Menu and Popover: a backdrop, a focus trap and Esc to close. **Prefer `Dialog`.** Use Modal only for fully custom popups.

```tsx
<Modal open={open} onClose={() => setOpen(false)}>
  <Paper sx={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', p: 4 }}>
    …
  </Paper>
</Modal>
```

The child must be a single element that can hold a ref (`Box`, `Paper`, `div`…).

## Popover

Content anchored to an element. It closes when the user clicks outside it, and has an invisible backdrop.

```tsx
const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);

<Button onClick={(e) => setAnchor(e.currentTarget)}>Details</Button>
<Popover
  open={!!anchor}
  anchorEl={anchor}
  onClose={() => setAnchor(null)}
  anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}     // the point on the button
  transformOrigin={{ vertical: 'top', horizontal: 'left' }}     // the point on the popover that meets it
>
  <Typography sx={{ p: 2 }}>…</Typography>
</Popover>
```

## Popper

Like Popover, but with **no backdrop**: the rest of the page stays usable. Tooltip and Autocomplete's list are built on it.

- `placement`: `top`, `bottom`, `left`, `right`, each optionally `-start` / `-end`
- With `transition`, the children become a function that receives `TransitionProps`

```tsx
<Popper open={!!anchor} anchorEl={anchor} placement="bottom" transition sx={{ zIndex: 'tooltip' }}>
  {({ TransitionProps }) => (
    <Fade {...TransitionProps} timeout={250}>
      <Paper sx={{ p: 2 }}>…</Paper>
    </Fade>
  )}
</Popper>
```

Popper doesn't close itself on outside clicks. Combine it with `ClickAwayListener`.

## ClickAwayListener

Calls a function when the user clicks outside its single child.

```tsx
<ClickAwayListener onClickAway={() => setOpen(false)}>
  <Box sx={{ position: 'relative' }}>
    <Button onClick={() => setOpen((o) => !o)}>Toggle</Button>
    {open && <Paper sx={{ position: 'absolute', top: '100%', mt: 1, p: 2 }}>…</Paper>}
  </Box>
</ClickAwayListener>
```

## Portal

Renders its children into a different DOM node, such as `document.body` (the default) or one you choose. Useful to escape a parent with `overflow: hidden`.

```tsx
const target = React.useRef<HTMLDivElement>(null);

<Portal container={() => target.current}>…</Portal>
<div ref={target} />
```

## NoSsr

Renders its children only in the browser (skips server-side rendering). `fallback` is shown until then. A Docker extension always renders in the browser, so you'll rarely need it.

---

# Transitions

Each transition takes `in` (`true` = shown) and animates when it changes. The child must be a single element that can hold a ref. Wrap custom components in a `<div>` if unsure.

Common props on all of them:
- `timeout`: milliseconds, or `{ enter, exit }`
- `appear`: animate on first mount
- `mountOnEnter` / `unmountOnExit`: don't render while hidden

| Component | Effect | Extra props |
|---|---|---|
| `Collapse` | grows or shrinks the height (or width) | `orientation="horizontal"`, `collapsedSize` (e.g. `40` leaves a 40px peek) |
| `Fade` | opacity | none |
| `Grow` | scale + opacity, like Menu and Popover | `style={{ transformOrigin: '0 0 0' }}` to grow from a corner |
| `Zoom` | scale, like a Fab appearing | `style={{ transitionDelay: '300ms' }}` |
| `Slide` | slides in from an edge | `direction`: `up`, `down`, `left`, `right`. `container`: an element that limits where it slides from |

```tsx
<Collapse in={showAdvanced}>
  <AdvancedSettings />
</Collapse>

<Fade in={loaded}>
  <div><Chart /></div>
</Fade>

<Slide in={open} direction="left" container={containerRef.current}>
  <Paper>…</Paper>
</Slide>
```

Most other components accept a different transition through `slots={{ transition: Fade }}` (MUI v6) or the older `TransitionComponent` prop.
