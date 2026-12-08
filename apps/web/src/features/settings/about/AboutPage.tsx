/**
 * Route 5: `/about` (`screens/account-settings-data.md` Route 5, B8 deliverable 9,
 * PRD PL-5, AC-5, WB-6). Works 100% offline.
 */
import { Link } from '@tanstack/react-router';
import { ChevronLeft, FileText, Stethoscope } from 'lucide-react';
import { Banner } from '@/ui/Banner';
import { BrandMark } from '@/ui/BrandMark';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { APP_VERSION, BUILD_HASH } from '../buildInfo';
import { SETTINGS_COPY } from '../copy';

export function AboutPage() {
  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/more"
          aria-label="Back to More"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg lg:hidden"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          About Castiron
        </h1>
      </header>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 p-4 lg:p-6">
        <Card>
          <div className="flex items-start gap-4">
            <BrandMark className="h-12 w-12 shrink-0 rounded-[12px]" />
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="m-0 text-[length:var(--text-xl)] font-bold tracking-tight text-fg">
                Castiron v{APP_VERSION}
              </h2>
              <p className="m-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] text-fg-muted">
                Build {BUILD_HASH}
              </p>
              <p className="m-0 pt-1 text-[length:var(--text-base)] leading-relaxed text-fg-muted">
                Free, private, offline-first strength training and nutrition.
              </p>
            </div>
          </div>
        </Card>

        <Card title="Privacy promise">
          <div className="flex flex-col gap-2.5 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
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
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            <p className="m-0 text-fg">{SETTINGS_COPY.aboutCastironLicense}</p>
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
