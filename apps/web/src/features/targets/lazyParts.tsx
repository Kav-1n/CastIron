import { Component, Suspense, type ReactNode } from 'react';
import { log } from '@/lib/log';
import { retryableLazy } from '@/lib/quietLazy';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';

const LazyLowIntakeCard = retryableLazy(() =>
  import('./TodayCards').then((module) => ({ default: module.LowIntakeCard })),
);
const LazySetupCard = retryableLazy(() =>
  import('./TodayCards').then((module) => ({ default: module.TargetsSetupCard })),
);
const LazyWellbeingSettings = retryableLazy(() =>
  import('./wellbeing/WellbeingSettings').then((module) => ({ default: module.WellbeingSettings })),
);

const focusOnMount = (el: HTMLDivElement | null): void => el?.focus({ preventScroll: true });

class WellbeingSectionBoundary extends Component<
  { readonly children: ReactNode },
  { readonly failed: boolean; readonly recovered: boolean; readonly attempt: number }
> {
  override state = { failed: false, recovered: false, attempt: 0 };

  static getDerivedStateFromError(): { failed: true } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    log('warn', 'targets', 'wellbeing.chunkFailed');
  }

  override render(): ReactNode {
    if (!this.state.failed) {
      return this.state.recovered ? (
        <div key={this.state.attempt} ref={focusOnMount} tabIndex={-1} className="outline-none">
          {this.props.children}
        </div>
      ) : (
        <div key={this.state.attempt}>{this.props.children}</div>
      );
    }
    return (
      <div
        role="alert"
        data-ui="card"
        className="flex min-h-[280px] flex-col items-start justify-center gap-3 rounded-[var(--radius-md)] border border-line-subtle border-l-[3px] border-l-danger bg-surface-raised p-4 shadow-[var(--shadow-sm)] lg:p-5"
      >
        <div className="flex flex-col gap-1">
          <p className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
            Wellbeing settings didn&apos;t load
          </p>
          <p className="m-0 max-w-[var(--measure-prose)] text-[length:var(--text-sm)] text-fg-muted">
            Your data is safe on this device. Try again.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            this.setState((prev) => ({
              failed: false,
              recovered: true,
              attempt: prev.attempt + 1,
            }));
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
}

/** The WB-5 check-in card; the card renders nothing unless the intake has been low, so the fallback is empty. */
export function LowIntakeCard() {
  return (
    <Suspense fallback={null}>
      <LazyLowIntakeCard />
    </Suspense>
  );
}

export function TargetsSetupToday() {
  return (
    <Suspense fallback={null}>
      <LazySetupCard />
    </Suspense>
  );
}

export function WellbeingSection() {
  return (
    <WellbeingSectionBoundary>
      <Suspense
        fallback={
          <div aria-busy="true" className="min-h-[280px]">
            <LoadingSkeleton
              lines={5}
              label="Loading wellbeing settings"
              className="min-h-[280px]"
            />
          </div>
        }
      >
        <LazyWellbeingSettings />
      </Suspense>
    </WellbeingSectionBoundary>
  );
}
