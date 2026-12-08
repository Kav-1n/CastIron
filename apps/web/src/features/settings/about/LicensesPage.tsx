/**
 * Route 5: `/about/licenses` (`screens/account-settings-data.md` Route 5, B8 deliverable 9,
 * PRD PL-5, ADR-0006 §5).
 *
 * Renders offline dataset attributions (`DATA_ATTRIBUTIONS`, including `SECLISTS_MIT_NOTICE`)
 * and lazily loads `./oss-notices.json` so the ~168 KB licence texts never touch any other chunk.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { DATA_ATTRIBUTIONS } from '@castiron/core/schema';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { TextField } from '@/ui/TextField';

export interface OssNoticePackage {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly text: string;
}

export function LicensesPage() {
  const [ossPackages, setOssPackages] = useState<readonly OssNoticePackage[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    import('./oss-notices.json')
      .then((mod) => {
        if (!active) return;
        setOssPackages(mod.default);
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredPackages = useMemo(() => {
    if (!ossPackages) return [];
    const q = filter.trim().toLowerCase();
    if (!q) return ossPackages;
    return ossPackages.filter(
      (pkg) => pkg.name.toLowerCase().includes(q) || pkg.license.toLowerCase().includes(q),
    );
  }, [ossPackages, filter]);

  const togglePackage = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/about"
          aria-label="Back to About Castiron"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          Data sources &amp; licences
        </h1>
      </header>

      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 p-4 lg:p-6">
        <section aria-labelledby="datasets-heading" className="flex flex-col gap-3">
          <h2
            id="datasets-heading"
            className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
          >
            Datasets &amp; reference tables
          </h2>

          <div className="flex flex-col gap-4">
            {DATA_ATTRIBUTIONS.map((item) => (
              <Card key={item.id} title={item.name} headingLevel={3}>
                <div className="flex flex-col gap-2.5 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  <p className="m-0 text-fg">{item.attribution}</p>

                  <div className="flex flex-wrap items-center gap-4 pt-0.5">
                    <a
                      href={item.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-accent-text underline"
                    >
                      <span>{item.license}</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-fg-muted underline hover:text-fg"
                    >
                      <span>Source</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  {item.notice ? (
                    <pre
                      tabIndex={0}
                      role="region"
                      aria-label={`${item.name} licence text`}
                      className="m-0 max-h-64 overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] leading-relaxed whitespace-pre-wrap text-fg"
                    >
                      {item.notice}
                    </pre>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section aria-labelledby="oss-heading" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="oss-heading" className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
              Open-source software notices
            </h2>
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Production libraries bundled into Castiron and their full licence texts.
            </p>
          </div>

          <TextField
            label="Filter packages"
            placeholder="Search by package name or licence"
            value={filter}
            onChange={setFilter}
          />

          {loadFailed ? (
            <Card>
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Open-source notices couldn&apos;t be loaded right now. Reload Castiron and try
                again.
              </p>
            </Card>
          ) : ossPackages === null ? (
            <Card>
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Loading open-source software notices…
              </p>
            </Card>
          ) : filteredPackages.length === 0 ? (
            <Card>
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                No packages match &ldquo;{filter.trim()}&rdquo;.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredPackages.map((pkg) => {
                const key = `${pkg.name}@${pkg.version}`;
                const expanded = expandedKeys.has(key);
                return (
                  <Card key={key} variant="compact">
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-col">
                          <span className="font-[family-name:var(--font-mono)] text-[length:var(--text-sm)] font-semibold text-fg">
                            {pkg.name}@{pkg.version}
                          </span>
                          <span className="text-[length:var(--text-xs)] text-fg-muted">
                            {pkg.license}
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={expanded}
                          onPress={() => {
                            togglePackage(key);
                          }}
                        >
                          {expanded ? 'Hide licence text' : 'Show licence text'}
                        </Button>
                      </div>
                      {expanded ? (
                        <pre
                          tabIndex={0}
                          role="region"
                          aria-label={`${pkg.name} licence text`}
                          className="m-0 max-h-64 overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] leading-relaxed whitespace-pre-wrap text-fg"
                        >
                          {pkg.text}
                        </pre>
                      ) : null}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
