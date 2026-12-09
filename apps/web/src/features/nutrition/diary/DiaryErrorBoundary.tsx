import { Component, type ReactNode } from 'react';
import { errorCode, log } from '@/lib/log';
import { ErrorState } from '@/ui/Feedback';

export const DIARY_ERROR_TITLE = "Couldn't show this day";
export const DIARY_ERROR_TEXT = 'Your entries are safe on this device. Try again.';

interface BoundaryProps {
  readonly children: ReactNode;
  readonly title?: string;
  readonly description?: string;
}

interface BoundaryState {
  readonly failed: boolean;
}

/** Keeps a rendering fault inside the diary: the rest of the app stays usable and Retry re-renders. */
export class DiaryErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    log('warn', 'nutrition', 'diary.render.failed', { error: errorCode(error) });
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <ErrorState
          title={this.props.title ?? DIARY_ERROR_TITLE}
          description={this.props.description ?? DIARY_ERROR_TEXT}
          onRetry={() => {
            this.setState({ failed: false });
          }}
          className="m-4"
        />
      );
    }
    return this.props.children;
  }
}
