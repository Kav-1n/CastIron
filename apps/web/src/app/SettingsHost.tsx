import { Link } from '@tanstack/react-router';
import { ListGroup, ListRowContent } from '@/ui/Card';
import { PageHeader } from '@/ui/PageHeader';
import { SplitPane } from '@/ui/SplitPane';
import { useIsDesktop } from '@/lib/useIsDesktop';
import type { SettingsSectionContribution } from './contributions';
import { useAppRegistry } from './registry';
import { NotFound } from './Shell';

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
          <PageHeader
            sticky
            backLink={{
              to: '/settings',
              label: 'Settings',
              ariaLabel: 'Back to Settings',
              showLabel: true,
            }}
            title={matched.title}
          />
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

  // `/settings` index route. Both phone headers are the shared sticky PageHeader, so its pin guard drops the pin
  // when large text or a landscape phone makes the header taller than a quarter of the screen (Q3F-1 m-3).
  if (sections.length === 0) {
    return (
      <div className="flex flex-col">
        <PageHeader
          sticky
          title="Settings"
          backLink={{
            to: '/more',
            label: 'More',
            ariaLabel: 'Back to More',
            showLabel: true,
            hideOnDesktop: true,
          }}
        />
      </div>
    );
  }

  const firstSection = sections[0];

  if (!isDesktop || !firstSection) {
    return (
      <div className="flex flex-col">
        <PageHeader
          sticky
          title="Settings"
          backLink={{
            to: '/more',
            label: 'More',
            ariaLabel: 'Back to More',
            showLabel: true,
            hideOnDesktop: true,
          }}
        />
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
