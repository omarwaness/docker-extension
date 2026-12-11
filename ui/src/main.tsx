import React from "react";
import ReactDOM from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import GlobalStyles from "@mui/material/GlobalStyles";
import { DockerMuiV6ThemeProvider } from "@docker/docker-mui-theme";

import { App } from './App';

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {/*
      If you eject from MUI (which we don't recommend!), you should add
      the `dockerDesktopTheme` class to your root <html> element to get
      some minimal Docker theming.
    */}
    <DockerMuiV6ThemeProvider>
      <CssBaseline />
      {/*
        The extension runs in its own frame, so a dialog's dimmed backdrop can't cover Docker Desktop's sidebar
        and title bar. A light dim keeps that edge subtle; the dialog's shadow does the separating.
      */}
      <GlobalStyles
        styles={(theme) => ({
          ".MuiDialog-root > .MuiBackdrop-root": {
            backgroundColor: theme.palette.mode === "dark" ? "rgba(0, 0, 0, 0.3)" : "rgba(0, 0, 0, 0.12)",
          },
        })}
      />
      <App />
    </DockerMuiV6ThemeProvider>
  </React.StrictMode>
);
