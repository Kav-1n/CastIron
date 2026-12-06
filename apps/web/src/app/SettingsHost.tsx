import { useSyncExternalStore } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { ListGroup, ListRowContent } from '@/ui/Card';
import { SplitPane } from '@/ui/SplitPane';
import type { SettingsSectionContribution } from './contributions';
import { useAppRegistry } from './registry';
import { NotFound } from './Shell';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function getIsDesktopSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function subscribeIsDesktop(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mql.addEventListener('change', listener);
  return () => {
    mql.removeEventListener('change', listener);
  };
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeIsDesktop, getIsDesktopSnapshot, () => false);
}

export interface SettingsHostProps {
  /** Slug from `/settings/$section`, or `undefined` on `/settings`. */
  readonly sectionSlug?: string;
}

function SettingsSectionNav({
  sections,
  activeId,
}: {
  readonly sections: readonly SettingsSectionContribution[];
  readonly activeId?: string;
}) {
  return (
    <nav aria-label="Settings sections">
      <ListGroup>
        {sections.map((section) => {
          const isActive = section.id === activeId;
          return (
            <Link
              key={section.id}
              to="/settings/$section"
              params={{ section: section.id }}
              aria-current={isActive ? 'page' : undefined}
              className={`block no-underline transition-colors ${isActive ? 'bg-surface-selected' : 'hover:bg-surface-interactive'}`}
            >
              <ListRowContent
                title={section.title}
                {...(section.description ? { subtitle: section.description } : {})}
                showChevron
              />
            </Link>
          );
        })}
      </ListGroup>
    </nav>
  );
}

/**
 * Settings host for `/settings` and `/settings/$section` (D1 `screens/account-settings-data.md`).
 * Holds zero section content of its own: B5a, B6a, B7a and B8 contribute every section.
 * - Unknown `$section` renders `NotFound`.
 * - When no sections are registered yet, `/settings` renders its heading only (no empty list/filler).
 */
export function SettingsHost({ sectionSlug }: SettingsHostProps) {
  const registry = useAppRegistry();
  const isDesktop = useIsDesktop();
  const sections = registry.settingsSections;

  if (sectionSlug !== undefined) {
    const matched = sections.find((s) => s.id === sectionSlug);
    if (!matched) {
      return <NotFound />;
    }

    const SectionComponent = matched.Component;

    if (!isDesktop) {
      return (
        <div className="flex flex-col">
          <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-2 pt-[calc(var(--space-2)+var(--safe-top))] pb-2">
            <Link
              to="/settings"
              className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              <span>Settings</span>
            </Link>
            <h1 className="m-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg">
              {matched.title}
            </h1>
          </header>
          <div className="max-w-[680px] p-4">
            <SectionComponent />
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col">
        <header className="border-b border-line-subtle bg-surface px-6 pt-5 pb-4">
          <h1 className="m-0 text-[length:var(--text-2xl)] font-bold tracking-tight text-fg">
            Settings
          </h1>
        </header>
        <div className="p-6">
          <SplitPane
            variant="sidebar-detail"
            primary={<SettingsSectionNav sections={sections} activeId={matched.id} />}
            secondary={
              <section
                aria-labelledby="settings-active-section-heading"
                className="flex max-w-[680px] flex-col gap-4"
              >
                <h2
                  id="settings-active-section-heading"
                  className="m-0 text-[length:var(--text-xl)] font-semibold text-fg"
                >
                  {matched.title}
                </h2>
                <SectionComponent />
              </section>
            }
          />
        </div>
      </div>
    );
  }

  // `/settings` index route
  if (sections.length === 0) {
    return (
      <div className="flex flex-col">
        <header className="sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
          <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Settings
          </h1>
        </header>
      </div>
    );
  }

  const firstSection = sections[0];

  if (!isDesktop || !firstSection) {
    return (
      <div className="flex flex-col">
        <header className="sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3">
          <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg">
            Settings
          </h1>
        </header>
        <div className="p-4">
          <SettingsSectionNav sections={sections} />
        </div>
      </div>
    );
  }

  const FirstComponent = firstSection.Component;

  return (
    <div className="flex flex-col">
      <header className="border-b border-line-subtle bg-surface px-6 pt-5 pb-4">
        <h1 className="m-0 text-[length:var(--text-2xl)] font-bold tracking-tight text-fg">
          Settings
        </h1>
      </header>
      <div className="p-6">
        <SplitPane
          variant="sidebar-detail"
          primary={<SettingsSectionNav sections={sections} activeId={firstSection.id} />}
          secondary={
            <section
              aria-labelledby="settings-active-section-heading"
              className="flex max-w-[680px] flex-col gap-4"
            >
              <h2
                id="settings-active-section-heading"
                className="m-0 text-[length:var(--text-xl)] font-semibold text-fg"
              >
                {firstSection.title}
              </h2>
              <FirstComponent />
            </section>
          }
        />
      </div>
    </div>
  );
}
