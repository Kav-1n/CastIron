/**
 * Route 5: `/about` (`screens/account-settings-data.md` Route 5, B8 deliverable 9,
 * PRD PL-5, AC-5, WB-6). Works 100% offline.
 */
import { Link } from '@tanstack/react-router';
import { FileText, Stethoscope } from 'lucide-react';
import { Banner } from '@/ui/Banner';
import { BrandMark } from '@/ui/BrandMark';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { PageHeader } from '@/ui/PageHeader';
import { APP_VERSION, BUILD_HASH } from '../buildInfo';
import { SETTINGS_COPY } from '../copy';

export function AboutPage() {
  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        title="About Castiron"
        backLink={{
          to: '/more',
          label: 'More',
          ariaLabel: 'Back to More',
          showLabel: true,
          hideOnDesktop: true,
        }}
      />

      <div className="mx-auto flex w-full max-w-[720px] min-w-0 flex-col gap-5 p-4 lg:p-6">
        <Card>
          <div className="flex min-w-0 flex-wrap items-start gap-4">
            <BrandMark className="h-12 w-12 shrink-0 rounded-[12px]" />
            <div className="flex min-w-[min(100%,11rem)] flex-1 flex-col gap-1">
              <h2 className="m-0 text-[length:var(--text-xl)] font-bold tracking-tight text-fg [overflow-wrap:anywhere]">
                Castiron v{APP_VERSION}
              </h2>
              <p className="m-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] text-fg-muted [overflow-wrap:anywhere]">
                Build {BUILD_HASH}
              </p>
              <p className="m-0 pt-1 text-[length:var(--text-base)] leading-relaxed text-fg-muted [overflow-wrap:anywhere]">
                Free, private, offline-first strength training and nutrition.
              </p>
            </div>
          </div>
        </Card>

        <Card title="Privacy promise">
          <div className="flex min-w-0 flex-col gap-2.5 text-[length:var(--text-sm)] leading-relaxed text-fg-muted [overflow-wrap:anywhere]">
            <p className="m-0">
              <strong className="font-semibold text-fg">What the sync server can see:</strong> your
              username, how many encrypted records you store, their sizes, and when your devices
              sync.
            </p>
            <p className="m-0">
              <strong className="font-semibold text-fg">What the sync server cannot see:</strong>{' '}
              your food diary, workouts, weights, targets, notes, or custom foods—they are encrypted
              on your device before upload.
            </p>
            <p className="m-0">
              <strong className="font-semibold text-fg">Important:</strong> Because we never have
              your passphrase or recovery key, losing both with no signed-in device left means the
              cloud copy cannot be recovered. Keep your recovery kit somewhere safe.
            </p>
          </div>
        </Card>

        <Banner variant="wellbeing" title="Medical & wellness notice">
          Not medical advice. Targets and scores are general wellness estimates, not clinical
          guidance. Talk with a clinician before changing your diet or training if you have
          diabetes, kidney disease, a history of eating disorders, or take GLP-1 or blood-sugar
          medication.
        </Banner>

        <Card title={SETTINGS_COPY.aboutLicenseTitle}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            <p className="m-0 min-w-0 text-fg [overflow-wrap:anywhere]">
              {SETTINGS_COPY.aboutCastironLicense}
            </p>
            <a
              href={SETTINGS_COPY.aboutReadLicenseHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center font-medium text-accent-text underline"
            >
              {SETTINGS_COPY.aboutReadLicenseLabel}
            </a>
          </div>
        </Card>

        <ListGroup title="Legal & technical">
          <Link
            to="/about/licenses"
            className="block text-inherit no-underline hover:bg-surface-interactive"
          >
            <ListRowContent
              title="Data sources & licences"
              subtitle="Dataset attributions and open-source software notices"
              leadingIcon={<FileText className="h-5 w-5" />}
              showChevron
            />
          </Link>
          <Link
            to="/diagnostics"
            className="block text-inherit no-underline hover:bg-surface-interactive"
          >
            <ListRowContent
              title="Diagnostics"
              subtitle="Service worker status, storage counts and privacy-safe debug report"
              leadingIcon={<Stethoscope className="h-5 w-5" />}
              showChevron
            />
          </Link>
        </ListGroup>
      </div>
    </div>
  );
}
