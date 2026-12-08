/**
 * Settings > Storage & App (`id: 'storage'`, B8 deliverable 4,
 * `screens/account-settings-data.md` §7, `content.md` §3.2).
 */
import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckCircle2, HelpCircle, Stethoscope } from 'lucide-react';
import { getDb, setMeta, useMeta } from '@/db';
import { formatNumber } from '@/lib/format';
import { isIosSafari, isStandalone, useInstallPrompt } from '@/lib/install';
import { Button } from '@/ui/Button';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { MeterBar } from '@/ui/Progress';

interface EstimateState {
  readonly status: 'loading' | 'ready' | 'unavailable';
  readonly usage: number;
  readonly quota: number;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${formatNumber(Math.round(bytes))} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${formatNumber(kb, { maximumFractionDigits: 1 })} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${formatNumber(mb, { maximumFractionDigits: 1 })} MB`;
  const gb = mb / 1024;
  return `${formatNumber(gb, { maximumFractionDigits: 1 })} GB`;
}

function canEstimateStorage(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'storage' in navigator &&
    typeof navigator.storage.estimate === 'function'
  );
}

export function StorageSettingsSection() {
  const persistedMeta = useMeta('storagePersisted');
  const installPrompt = useInstallPrompt();
  const [estimate, setEstimate] = useState<EstimateState>(() => ({
    status: canEstimateStorage() ? 'loading' : 'unavailable',
    usage: 0,
    quota: 0,
  }));
  const [requestingPersist, setRequestingPersist] = useState(false);
  const [persistDeclined, setPersistDeclined] = useState(false);

  useEffect(() => {
    let active = true;
    if (!canEstimateStorage()) {
      return () => {
        active = false;
      };
    }
    const storage = navigator.storage;
    storage
      .estimate()
      .then((res) => {
        if (!active) return;
        const usage = res.usage;
        const quota = res.quota;
        if (
          typeof usage === 'number' &&
          Number.isFinite(usage) &&
          typeof quota === 'number' &&
          Number.isFinite(quota) &&
          quota > 0
        ) {
          setEstimate({ status: 'ready', usage, quota });
        } else {
          setEstimate({ status: 'unavailable', usage: 0, quota: 0 });
        }
      })
      .catch(() => {
        if (!active) return;
        setEstimate({ status: 'unavailable', usage: 0, quota: 0 });
      });

    if (typeof storage.persisted === 'function') {
      void storage
        .persisted()
        .then((granted) => {
          if (!active) return;
          if (granted && persistedMeta !== true) {
            void setMeta(getDb(), 'storagePersisted', true);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [persistedMeta]);

  const handleRequestPersistence = async () => {
    if (
      typeof navigator === 'undefined' ||
      !('storage' in navigator) ||
      typeof navigator.storage.persist !== 'function'
    ) {
      setPersistDeclined(true);
      return;
    }
    setRequestingPersist(true);
    try {
      const granted = await navigator.storage.persist();
      await setMeta(getDb(), 'storagePersisted', granted);
      setPersistDeclined(!granted);
    } catch {
      setPersistDeclined(true);
    } finally {
      setRequestingPersist(false);
    }
  };

  const standalone = isStandalone();
  const iosSafari = isIosSafari();

  return (
    <div className="flex flex-col gap-4">
      <Card title="On-device storage">
        <div className="flex flex-col gap-3">
          {estimate.status === 'ready' ? (
            <MeterBar
              label="Storage used"
              value={estimate.usage}
              maxValue={estimate.quota}
              valueText={`${formatByteSize(estimate.usage)} used of ${formatByteSize(estimate.quota)}`}
            />
          ) : estimate.status === 'unavailable' ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Storage usage isn&apos;t available in this browser.
            </p>
          ) : (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Checking storage usage…
            </p>
          )}

          <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
            {persistedMeta === true ? (
              <div className="flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-success-text">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Persistent storage granted</span>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2">
                <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                  Persistent storage protects your offline workouts, food logs and photos from
                  automatic browser cleanup when device space runs low.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={requestingPersist}
                  onPress={() => {
                    void handleRequestPersistence();
                  }}
                >
                  Request persistent storage
                </Button>
                {persistDeclined ? (
                  <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                    This browser didn&apos;t grant persistent storage yet. On iPhone and iPad,
                    adding Castiron to your Home Screen protects your data from automatic cleanup.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card title="Home Screen & app install">
        <div className="flex flex-col gap-3">
          {standalone ? (
            <div className="flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-success-text">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Installed</span>
            </div>
          ) : iosSafari ? (
            <div className="flex flex-col gap-2 text-[length:var(--text-sm)] text-fg-muted">
              <p className="m-0 text-fg">
                Installing keeps your data safe from Safari&apos;s 7-day cleanup and enables
                full-screen workouts:
              </p>
              <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                <li>1. Tap Share in Safari&apos;s toolbar (or tap ⋯, then Share).</li>
                <li>2. Choose Add to Home Screen, then tap Add.</li>
              </ol>
            </div>
          ) : installPrompt.canPrompt ? (
            <div className="flex flex-col items-start gap-2">
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Install Castiron for one-tap launch and offline access from your desktop or dock.
              </p>
              <Button
                variant="primary"
                size="sm"
                onPress={() => {
                  void installPrompt.prompt();
                }}
              >
                Install Castiron
              </Button>
            </div>
          ) : (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Castiron is running in your browser and caches app files automatically for offline
              use.
            </p>
          )}
        </div>
      </Card>

      <ListGroup title="App info & tools">
        <Link
          to="/diagnostics"
          className="block text-inherit no-underline hover:bg-surface-interactive"
        >
          <ListRowContent
            title="Diagnostics"
            subtitle="Service worker status, sync health and privacy-safe debug report"
            leadingIcon={<Stethoscope className="h-5 w-5" />}
            showChevron
          />
        </Link>
        <Link to="/about" className="block text-inherit no-underline hover:bg-surface-interactive">
          <ListRowContent
            title="About Castiron"
            subtitle="Version, privacy promise, medical disclaimer and open-source licences"
            leadingIcon={<HelpCircle className="h-5 w-5" />}
            showChevron
          />
        </Link>
      </ListGroup>
    </div>
  );
}
