/**
 * Catches a failed live query of the library (Dexie throws into the render) and shows a calm error with a retry,
 * so a failed read never leaves a blank page or a spinner. The saved items are on the device; retry re-reads.
 */
import { Component, type ReactNode } from 'react';
import { errorCode, log } from '@/lib/log';
import { ErrorState } from '@/ui/Feedback';
import { LIBRARY_COPY } from './copy';

interface State {
  readonly failed: boolean;
}

export class LibraryBoundary extends Component<{ readonly children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    log('warn', 'nutrition', 'library.read.failed', { error: errorCode(error) });
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        title={LIBRARY_COPY.loadFailedTitle}
        description={LIBRARY_COPY.loadFailedBody}
        onRetry={() => {
          this.setState({ failed: false });
        }}
      />
    );
  }
}
