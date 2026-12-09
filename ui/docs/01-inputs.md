# Inputs

Components the user clicks, types into, or picks values with.

All of them come from `@mui/material` (v6.5), which is already installed. The icons in the examples come from `@mui/icons-material`. See [07-icons.md](07-icons.md) to install it.

```tsx
import { Button, TextField, Select /* … */ } from '@mui/material';
```

> **Docker rules for inputs**
>
> - One **primary** action per screen: `variant="contained"`. Other actions: `variant="outlined"` or `variant="text"`.
> - Use `size="small"`, not pixel sizes. Use semantic colors (`color="error"`), not hex codes.
> - Don't send users to the CLI to finish a task. Build the input into the UI.

---

## Button

The main way to trigger an action.

| Prop | Values |
|---|---|
| `variant` | `"contained"` (primary), `"outlined"` (secondary), `"text"` (low emphasis) |
| `color` | `primary`, `secondary`, `success`, `error`, `info`, `warning`, `inherit` |
| `size` | `small`, `medium` (default), `large` |
| `startIcon` / `endIcon` | an icon element |
| `loading` | `true` shows a spinner and disables the button (MUI 6.4+) |
| `loadingPosition` | `"start"`, `"end"`, `"center"` (use with `startIcon`/`endIcon`) |
| `disabled`, `fullWidth` | boolean |

```tsx
<Button variant="contained" onClick={deploy}>Deploy</Button>
<Button variant="outlined" color="error" startIcon={<DeleteIcon />}>Delete</Button>
<Button variant="contained" loading={isDeploying} onClick={deploy}>Deploy</Button>
<Button loading={saving} loadingPosition="start" startIcon={<SaveIcon />} variant="outlined">
  Save
</Button>
```

## IconButton

A button that shows only an icon. Always give it an `aria-label`, and usually wrap it in a `Tooltip`.

| Prop | Values |
|---|---|
| `color` | `default`, `primary`, `secondary`, `success`, `error`, `info`, `warning` |
| `size` | `small`, `medium`, `large` (match the icon's `fontSize`) |
| `edge` | `"start"` / `"end"`: lines the icon up with the container's padding |

```tsx
<Tooltip title="Stop">
  <IconButton aria-label="stop" onClick={stop}>
    <StopIcon />
  </IconButton>
</Tooltip>
<IconButton size="small"><DeleteIcon fontSize="small" /></IconButton>
```

## ButtonGroup

Joins related buttons into one block.

- `variant`: `outlined` (default), `contained`, `text`
- `orientation`: `horizontal` / `vertical`
- `size`, `color`, `disabled` apply to every button in the group

```tsx
<ButtonGroup variant="outlined">
  <Button>Start</Button>
  <Button>Stop</Button>
  <Button>Restart</Button>
</ButtonGroup>
```

## ToggleButtonGroup

A set of buttons where one (`exclusive`) or several stay pressed, such as filters or view switches.

```tsx
const [filter, setFilter] = React.useState('running');

<ToggleButtonGroup
  exclusive
  value={filter}
  onChange={(_, v) => v && setFilter(v)}   // v is null when the user un-presses the current button
  size="small"
>
  <ToggleButton value="all">All</ToggleButton>
  <ToggleButton value="running">Running</ToggleButton>
  <ToggleButton value="stopped">Stopped</ToggleButton>
</ToggleButtonGroup>
```

Without `exclusive`, `value` is an array (`string[]`). Other props: `orientation="vertical"`, `color`, `size`.

## Fab (floating action button)

A round button for the single most important action on a page.

- `variant`: `"circular"` (default) or `"extended"` (icon + text)
- `size`: `small`, `medium`, `large`. `color`: `primary`, `secondary`, `default`…

```tsx
<Fab color="primary" aria-label="add"><AddIcon /></Fab>
<Fab variant="extended" color="primary"><AddIcon sx={{ mr: 1 }} />New service</Fab>
```

Use it sparingly. Docker Desktop itself rarely uses FABs, and a contained `Button` is usually the better fit.

## TextField

The standard text input. It includes the label, helper text and error state.

| Prop | Values / use |
|---|---|
| `variant` | `outlined` (default), `filled`, `standard` |
| `size` | `small`, `medium` |
| `label`, `helperText`, `placeholder` | text |
| `error`, `required`, `disabled`, `fullWidth` | boolean |
| `type` | `text`, `password`, `number`, … |
| `multiline` + `minRows` / `maxRows` | multi-line text box |
| `select` | turns it into a dropdown (children are `MenuItem`s) |
| `slotProps={{ input: { … } }}` | props for the inner input: `readOnly`, `startAdornment`, `endAdornment` |

```tsx
<TextField label="Port" type="number" error={portTaken} helperText={portTaken ? 'Port already in use' : ' '} />

<TextField
  label="Memory limit"
  slotProps={{ input: { endAdornment: <InputAdornment position="end">MB</InputAdornment> } }}
/>

<TextField select label="Restart" value={policy} onChange={(e) => setPolicy(e.target.value)}>
  <MenuItem value="no">no</MenuItem>
  <MenuItem value="always">always</MenuItem>
</TextField>
```

### InputAdornment

Puts a prefix, suffix, icon or icon button inside a field: `position="start"` or `"end"`. Common uses are a search icon, units ("MB"), and a show/hide password toggle.

## Low-level inputs

`TextField` is built from these. Use them only when `TextField` doesn't fit.

| Component | What it is |
|---|---|
| `Input` | underline style (`standard`) |
| `FilledInput` | filled style |
| `OutlinedInput` | outlined style. Needs a `label` prop matching the `InputLabel` |
| `InputBase` | no styling at all, e.g. a search bar inside a `Paper` |
| `FormControl`, `InputLabel`, `FormHelperText` | the wrapper, label and helper text that go around them |
| `TextareaAutosize` | a plain `<textarea>` that grows with its content |

```tsx
<Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', px: 1 }}>
  <SearchIcon color="action" />
  <InputBase sx={{ ml: 1 }} placeholder="Search containers" />
</Paper>
```

## Select

A dropdown. Wrap it in `FormControl` with an `InputLabel`, and give the `Select` the same `label` text.

```tsx
<FormControl sx={{ minWidth: 180 }}>
  <InputLabel id="img-label">Image</InputLabel>
  <Select labelId="img-label" label="Image" value={image} onChange={(e) => setImage(e.target.value)}>
    <MenuItem value="nginx">nginx</MenuItem>
    <MenuItem value="postgres">postgres</MenuItem>
  </Select>
</FormControl>
```

- `FormControl variant`: `outlined`, `filled`, `standard`. `size="small"`. `disabled`.
- **Multiple:** add `multiple`. The value becomes an array. Use `renderValue` to show chips, and `input={<OutlinedInput label="…" />}`.
- **NativeSelect:** the browser's own dropdown with `<option>` children. Simpler, but it can't be styled.

## Autocomplete

A text field with a filtered suggestion list.

```tsx
<Autocomplete
  options={['nginx:latest', 'postgres:16', 'redis:7']}
  renderInput={(params) => <TextField {...params} label="Image" />}
/>
```

- `multiple`: pick several. They show as chips.
- `freeSolo`: allow values that aren't in the list.
- `size="small"`, `value`/`onChange` for controlled use, `loading` while fetching options.

## Checkbox, Radio, Switch

Wrap each one in `FormControlLabel` to give it a clickable label.

```tsx
<FormControlLabel control={<Checkbox checked={x} onChange={(e) => setX(e.target.checked)} />} label="Auto-remove" />

<FormControl>
  <FormLabel>Restart policy</FormLabel>
  <RadioGroup row value={policy} onChange={(e) => setPolicy(e.target.value)}>
    <FormControlLabel value="no" control={<Radio />} label="no" />
    <FormControlLabel value="always" control={<Radio />} label="always" />
  </RadioGroup>
</FormControl>

<FormControlLabel control={<Switch checked={on} onChange={(e) => setOn(e.target.checked)} />} label="Enabled" />
```

- All three: `color`, `size="small"`, `disabled`.
- Checkbox only: `indeterminate`, for "some selected".
- `FormControlLabel labelPlacement`: `end` (default), `start`, `top`, `bottom`.
- `FormGroup row` lays several checkboxes or switches out side by side.
- **Switch** is for settings that apply immediately. **Checkbox** is for choices applied by a later "Save".

## Slider

Picks a number, or a range, from a scale.

```tsx
<Slider value={cpu} onChange={(_, v) => setCpu(v as number)} min={0} max={8} step={1} marks valueLabelDisplay="auto" />
<Slider value={range} onChange={(_, v) => setRange(v as number[])} />   {/* range: value is [min, max] */}
```

- `marks`: `true` or a list of `{ value, label }`. `step={null}` allows only the marked values.
- `orientation="vertical"` needs a parent with a height. Also: `size="small"`, `color`, `disabled`.

## Rating

Stars, from 0 to `max` (default 5).

```tsx
<Rating value={rating} onChange={(_, v) => setRating(v)} />
<Rating value={4.5} precision={0.5} readOnly size="small" />
```
