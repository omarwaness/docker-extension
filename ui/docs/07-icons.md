# Icons (`@mui/icons-material`)

More than 2,000 Material icons as React SVG components. They follow the theme's colors and sizes automatically.

## Install

This package is **not** installed in the project yet. Use the version that matches `@mui/material` (6.5.0):

```sh
cd ui
pnpm add @mui/icons-material@6.5.0
```

> Don't install `@mui/icons-material@7` or later. They require MUI 7, and Docker's theme (`DockerMuiV6ThemeProvider`) uses MUI 6.

## Import

Import each icon from its own path. This keeps dev builds fast:

```tsx
import DeleteIcon from '@mui/icons-material/Delete';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
```

Avoid `import { Delete } from '@mui/icons-material'`. It works, but it slows the dev server down.

Find icons and their names at <https://mui.com/material-ui/material-icons/>.

## Themes

Every icon comes in five themes. Add the theme to the import name:

| Theme | Example import |
|---|---|
| Filled (default) | `@mui/icons-material/Delete` |
| Outlined | `@mui/icons-material/DeleteOutlined` |
| Rounded | `@mui/icons-material/DeleteRounded` |
| TwoTone | `@mui/icons-material/DeleteTwoTone` |
| Sharp | `@mui/icons-material/DeleteSharp` |

Choose one theme and use it everywhere in the extension.

## Size and color

Use props, not pixels or hex codes:

| Prop | Values |
|---|---|
| `fontSize` | `"small"`, `"medium"` (default), `"large"`, `"inherit"` (matches the surrounding text) |
| `color` | `"inherit"`, `"action"`, `"disabled"`, `"primary"`, `"secondary"`, `"success"`, `"error"`, `"info"`, `"warning"` |

```tsx
<DeleteIcon fontSize="small" />
<SettingsIcon color="action" />
<Typography variant="h4">Title <InfoIcon fontSize="inherit" /></Typography>
```

## Common patterns

```tsx
// Clickable icon: always inside an IconButton with an aria-label
<Tooltip title="Stop">
  <IconButton aria-label="stop"><StopIcon /></IconButton>
</Tooltip>

// Icon in a button
<Button startIcon={<PlayArrowIcon />}>Start</Button>

// Icon in a list
<ListItemIcon><StorageIcon /></ListItemIcon>
```

## Custom icons

Turn any SVG path into a themed icon with `SvgIcon` (from `@mui/material`, no extra package needed). The path should be drawn for a 24×24 box:

```tsx
import { SvgIcon, SvgIconProps } from '@mui/material';

export function MyIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M8 5v14l11-7z" />
    </SvgIcon>
  );
}

<MyIcon color="primary" fontSize="large" />
```

## Icons that suit a Docker extension

| Meaning | Icon name(s) |
|---|---|
| Container / service | `ViewInAr`, `Layers` |
| Volume / storage | `Storage` |
| Network | `Lan`, `Dns` |
| Resources | `Memory`, `Speed`, `BarChart` |
| Logs / terminal / code | `Article`, `Terminal`, `Code` |
| Lifecycle | `PlayArrow`, `Pause`, `Stop`, `RestartAlt`, `Refresh`, `Sync` |
| Edit actions | `Add`, `Edit`, `Delete`, `Close`, `ContentCopy` |
| Find | `Search`, `FilterList` |
| More / open | `MoreVert`, `OpenInNew`, `Link` |
| Visibility / security | `Visibility`, `VisibilityOff`, `Lock` |
| Transfer | `Download`, `Upload`, `Cloud`, `CloudDownload`, `CloudUpload` |
| Source | `GitHub` |
| Status | `CheckCircle`, `Info`, `Warning`, `Error`, `Help` |

> When you import `Error` or `Link`, rename them (`import ErrorIcon from '@mui/icons-material/Error'`). Otherwise they shadow JavaScript's built-in `Error` and MUI's `Link` component.
