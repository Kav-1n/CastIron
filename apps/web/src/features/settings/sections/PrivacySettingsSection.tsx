/**
 * Settings > Privacy & Data Lookups (`id: 'privacy'`, B8 deliverable 3,
 * `screens/account-settings-data.md` §6, `content.md` §4.3, `ARCHITECTURE.md` §13).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { Download, User } from 'lucide-react';
import { getSettings, isReadOnlyRecord, put, useRecord, useSettings } from '@/db';
import { ReadOnlyGuard } from '@/ui/Banner';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { Radio, RadioGroup } from '@/ui/RadioGroup';

type OffLookupsPref = 'ask' | 'allow' | 'deny';

const OFF_LOOKUP_OPTIONS: readonly {
  readonly value: OffLookupsPref;
  readonly label: string;
  readonly description: string;
}[] = [
  {
    value: 'ask',
    label: 'Ask each time',
    description: 'Prompts before checking Open Food Facts for an unrecognised barcode.',
  },
  {
    value: 'allow',
    label: 'Always allow',
    description: 'Checks Open Food Facts automatically when a barcode is not in the offline catalog.',
  },
  {
    value: 'deny',
    label: 'Never allow',
    description: 'Uses only the offline catalog and your custom foods.',
  },
];

interface OutboundRow {
  readonly destination: string;
  readonly what: string;
  readonly when: string;
}

const WHAT_LEAVES_DEVICE: readonly OutboundRow[] = [
  {
    destination: 'Sync server',
    what: 'Encrypted records; record IDs, sequence numbers, sizes, deleted flags and timestamps; username; salt, KDF parameters and wrapped keys; session device names.',
    when: 'Only with an account',
  },
  {
    destination: 'App server (static files)',
    what: 'Requests for app bundles, offline catalogs and 3-digit barcode shards (1 of 1,000).',
    when: 'Normal use',
  },
  {
    destination: 'Sync server (rate limits)',
    what: 'Transient IP address hashed with a server secret for abuse protection (rows deleted within a day; IPs are never logged).',
    when: 'Account actions',
  },
  {
    destination: 'Open Food Facts',
    what: 'Only the barcode number or food search text, plus your IP address to their server.',
    when: 'Only after your consent',
  },
  {
    destination: 'Your chosen AI assistant',
    what: 'Only what you explicitly copy, save or share outside Castiron (location-stripped JPEG and plain-text prompt; Castiron makes zero network requests).',
    when: 'Only when you use Ask your AI',
  },
  {
    destination: 'Anyone else',
    what: 'Nothing — no analytics, telemetry, crash reporting, third-party fonts, CDNs or external product images.',
    when: 'Never',
  },
];

export function PrivacySettingsSection() {
  const settings = useSettings();
  const settingsRow = useRecord('settings', SINGLETON_IDS.settings);
  const isReadOnly = Boolean(settingsRow && isReadOnlyRecord('settings', settingsRow));

  const [savedNotice, setSavedNotice] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(
    () => () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    },
    [],
  );

  const flashSaved = () => {
    setSavedNotice(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      savedTimerRef.current = null;
      setSavedNotice(false);
    }, 1800);
  };

  const patchOffLookups = (offLookups: OffLookupsPref) => {
    const next = writeChainRef.current.then(
      async () => {
        const current = await getSettings();
        await put('settings', {
          ...current,
          privacy: { ...current.privacy, offLookups },
        });
        flashSaved();
      },
      async () => {
        const current = await getSettings();
        await put('settings', {
          ...current,
          privacy: { ...current.privacy, offLookups },
        });
        flashSaved();
      },
    );
    writeChainRef.current = next;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-[20px] items-center justify-end">
        {savedNotice ? (
          <span
            role="status"
            className="text-[length:var(--text-xs)] font-medium text-success-text"
          >
            Saved
          </span>
        ) : null}
      </div>

      <ReadOnlyGuard isReadOnly={isReadOnly}>
        <Card title="Open Food Facts barcode lookups">
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
              Lookups send only the barcode number to Open Food Facts; nothing else about you leaves
              this device.
            </p>
            <RadioGroup
              label="Barcode lookup permission"
              value={settings.privacy.offLookups}
              onChange={(val) => {
                if (val === 'ask' || val === 'allow' || val === 'deny') {
                  patchOffLookups(val);
                }
              }}
            >
              {OFF_LOOKUP_OPTIONS.map((opt) => (
                <Radio key={opt.value} value={opt.value} description={opt.description}>
                  {opt.label}
                </Radio>
              ))}
            </RadioGroup>
          </div>
        </Card>
      </ReadOnlyGuard>

      <Card title="End-to-end encryption summary">
        <div className="flex flex-col gap-2.5 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
          <p className="m-0">
            <strong className="font-semibold text-fg">What the sync server can see:</strong> your
            username, how many encrypted records you store, their sizes, and when your devices sync.
          </p>
          <p className="m-0">
            <strong className="font-semibold text-fg">What the sync server cannot see:</strong> your
            food diary, workouts, weights, targets, notes, or custom foods—they are encrypted on
            your device before upload.
          </p>
          <p className="m-0">
            <strong className="font-semibold text-fg">Important:</strong> Because we never have your
            passphrase or recovery key, losing both with no signed-in device left means the cloud
            copy cannot be recovered. Keep your recovery kit somewhere safe.
          </p>
        </div>
      </Card>

      <Card title="What leaves this device">
        <dl className="m-0 flex flex-col divide-y divide-line-subtle">
          {WHAT_LEAVES_DEVICE.map((row) => (
            <div key={row.destination} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <dt className="text-[length:var(--text-sm)] font-semibold text-fg">
                  {row.destination}
                </dt>
                <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
                  {row.when}
                </span>
              </div>
              <dd className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                {row.what}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <ListGroup title="Manage account & data">
        <Link to="/account" className="block text-inherit no-underline hover:bg-surface-interactive">
          <ListRowContent
            title="Account & Sync"
            subtitle="Encrypted cloud backup, recovery kit and active sessions"
            leadingIcon={<User className="h-5 w-5" />}
            showChevron
          />
        </Link>
        <Link to="/data" className="block text-inherit no-underline hover:bg-surface-interactive">
          <ListRowContent
            title="Export & Import"
            subtitle="Unencrypted JSON backups, CSV spreadsheets and progress photos"
            leadingIcon={<Download className="h-5 w-5" />}
            showChevron
          />
        </Link>
      </ListGroup>
    </div>
  );
}
