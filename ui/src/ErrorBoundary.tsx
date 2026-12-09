import { Component, type ReactNode } from 'react';
import { Alert, AlertTitle } from '@mui/material';

/** Shows the error instead of unmounting the whole page when a child throws. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <Alert severity="error" sx={{ m: 2, alignSelf: 'flex-start' }}>
          <AlertTitle>Something went wrong rendering the canvas</AlertTitle>
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{this.state.error.stack ?? String(this.state.error)}</pre>
        </Alert>
      );
    }
    return this.props.children;
  }
}
