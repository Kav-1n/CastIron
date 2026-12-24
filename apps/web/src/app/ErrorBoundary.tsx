import { useTodayCardReady } from '@/lib/quietLazy';
import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/ui/Feedback';

/**
 * Tiny local logger interface so U1 logs caught errors through B4a's `lib/log.ts` once present,
 * without creating a build-time dependency on B4a (ARCH §17).
 */
export interface DiagnosticsLogger {
  readonly log: (
    level: 'info' | 'warn' | 'error',
    area: string,
    code: string,
    data?: Record<string, number | string | boolean>,
  ) => void;
}

let diagnosticsLogger: DiagnosticsLogger | null = null;

export function setDiagnosticsLogger(logger: DiagnosticsLogger | null): void {
  diagnosticsLogger = logger;
}

function reportBoundaryError(area: string, error: Error): void {
  if (diagnosticsLogger) {
    diagnosticsLogger.log('error', area, 'react_error_boundary', {
      name: error.name,
    });
  } else if (import.meta.env.DEV) {
    console.error(`[${area}] ErrorBoundary caught`, error);
  }
}

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly area?: string;
  readonly fallbackTitle?: string;
  readonly fallbackDescription?: string;
  readonly diagnosticsHref?: string;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    reportBoundaryError(this.props.area ?? 'app', error);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      const {
        fallbackTitle = 'Something went wrong',
        fallbackDescription = 'This section ran into an unexpected error. Your local data is safe.',
        diagnosticsHref = '/diagnostics',
      } = this.props;
      return (
        <div className="mx-auto max-w-2xl p-6">
          <ErrorState
            title={fallbackTitle}
            description={fallbackDescription}
            onRetry={this.handleReset}
            secondaryAction={
              <a
                href={diagnosticsHref}
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-medium text-accent-text underline"
              >
                Open diagnostics
              </a>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export interface CardErrorBoundaryProps {
  readonly cardId: string;
  readonly children: ReactNode;
}

/** A card that failed has nothing more to read: Today need not wait for it. */
function FailedCardReady() {
  useTodayCardReady(true);
  return null;
}

/** Local boundary wrapping each Today card so one failing card never breaks Today. */
export class CardErrorBoundary extends Component<CardErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    reportBoundaryError(`today.${this.props.cardId}`, error);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <>
          <FailedCardReady />
          <ErrorState
            title="Couldn't load this card"
            description="Try reloading this card. Your other cards and local data are unaffected."
            onRetry={this.handleRetry}
          />
        </>
      );
    }
    return this.props.children;
  }
}
