import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert, Button, Stack } from '@mui/material';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Route-level safety net: a render crash (e.g. one malformed record) shows a
 * recoverable message instead of white-screening the whole portal.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('Render error caught by ErrorBoundary', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <Stack spacing={2} sx={{ p: 3 }}>
          <Alert severity="error">
            Something went wrong while displaying this page. Your booking data is safe —
            please reload to continue.
          </Alert>
          <Button variant="contained" onClick={() => window.location.reload()} sx={{ alignSelf: 'flex-start' }}>
            Reload page
          </Button>
        </Stack>
      );
    }
    return this.props.children;
  }
}
