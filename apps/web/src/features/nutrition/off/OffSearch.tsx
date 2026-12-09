/**
 * Explicit Open Food Facts name search under Add food's Search tab (B5b-1 deliverable 6; ADR-0006 §3).
 *
 * Nothing here runs as the user types: the search starts only when the **Search Open Food Facts for '<q>'** button is
 * pressed, and only after the consent choice (`settings.privacy.offLookups`; `'ask'` shows the consent dialog first).
 * Results are branded foods with the usual rows; opening or logging one stores it in `foodCache` (`off:<gtin14>`) so it
 * works offline from then on. Every request goes through the shared 6 s limiter (`off/limiter.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Globe } from 'lucide-react';
import {
  buildSnapshot,
  defaultServing,
  shouldCheckLabel,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { putFoodCache, useSettings } from '@/db';
import { errorCode, log } from '@/lib/log';
import { Button } from '@/ui/Button';
import { announcePolite } from '@/ui/Toast';
import { EntryBadges } from '../components/EntryBadges';
import { FoodRow, foodDetail, logLabel } from '../components/FoodRow';
import { CheckLabelBanner } from '../scan/CheckLabelBanner';
import { ConsentDialog } from '../scan/cards';
import {
  CONSENT_SEARCH_NOTE,
  ODBL_LINE,
  OFF_DENIED_TEXT,
  OFF_FAILED_TEXT,
  OFF_PRIVACY_LINK,
  OFF_RESULTS_LABEL,
  OFF_SEARCH_LOADING,
  OFF_SEARCH_NONE,
  OFF_SEARCH_OFFLINE,
  OFF_TRY_AGAIN,
  OFF_WAITING_TEXT,
  offMatchesText,
  offSearchButton,
} from '../scan/copy';
import { allowOffLookups, offGate } from './consent';
import { OffError, searchOffProducts, type OffMatch } from './api';
import type { OffPickExtra } from './extra';
import { offKey, offLoggable } from './map';

export interface OffSearchContext {
  readonly where: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onOpen: (food: LoggableFood, choice: ServingChoice, extra: OffPickExtra) => void;
  readonly onLog: (food: LoggableFood, choice: ServingChoice, extra: OffPickExtra) => void;
}

export interface OffSearchProps {
  /** The trimmed text of the search box. */
  readonly query: string;
  /** Where "Fix → save as my food" returns to when the page's own address isn't a safe `returnTo`. */
  readonly fallbackReturnTo: string;
  readonly context: OffSearchContext;
}

type Outcome =
  | { readonly kind: 'results'; readonly matches: readonly OffMatch[] }
  | { readonly kind: 'offline' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'denied' };

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = (): void => {
      setOnline(navigator.onLine);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

function OffRow({
  match,
  fallbackReturnTo,
  context,
}: {
  readonly match: OffMatch;
  readonly fallbackReturnTo: string;
  readonly context: OffSearchContext;
}) {
  const food = offLoggable(match.gtin14, match.food);
  const choice = defaultServing(food, null);
  const snapshot = buildSnapshot(food, choice);
  const checkLabel = shouldCheckLabel(food.per);

  const extra = (): OffPickExtra => ({
    ...(checkLabel ? { flags: { checkLabel: true as const } } : {}),
    banner: (
      <div className="flex flex-col gap-2">
        {checkLabel ? (
          <CheckLabelBanner
            food={food}
            barcode={match.gtin14}
            fallbackReturnTo={fallbackReturnTo}
          />
        ) : null}
        <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">{ODBL_LINE}</p>
      </div>
    ),
  });
  // The product is kept on this device the moment the user picks it (open or log), not for every hit shown.
  const keep = (): void => {
    putFoodCache({ key: offKey(match.gtin14), gtin: match.gtin14, food: { ...match.food } }).catch(
      (error: unknown) => {
        log('warn', 'nutrition', 'off.cacheFailed', { error: errorCode(error) });
      },
    );
  };

  return (
    <li>
      <FoodRow
        name={food.name}
        brand={food.brand}
        source={food.source}
        detail={
          snapshot
            ? foodDetail(snapshot, context.energyUnit, context.numbersLight)
            : 'No amount to log'
        }
        {...(checkLabel ? { badges: <EntryBadges kinds={['checkLabel']} /> } : {})}
        logLabel={
          snapshot ? logLabel(snapshot, context.where) : `Log ${food.name} to ${context.where}`
        }
        isLogDisabled={!snapshot}
        onOpen={() => {
          keep();
          context.onOpen(food, choice, extra());
        }}
        onLog={() => {
          keep();
          context.onLog(food, choice, extra());
        }}
      />
    </li>
  );
}

export function OffSearch({ query, fallbackReturnTo, context }: OffSearchProps) {
  const settings = useSettings();
  const navigate = useNavigate();
  const online = useOnline();
  const [outcome, setOutcome] = useState<{
    readonly query: string;
    readonly value: Outcome;
  } | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  // The query the user chose "Look up once" for: that one consent covers retries of the same search on this screen.
  const consentedFor = useRef<string | null>(null);

  // A new query or leaving the tab drops a request that is still waiting its turn.
  useEffect(() => {
    return () => {
      abort.current?.abort();
    };
  }, [query]);

  const start = (): void => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const searched = query;
    setRunning(searched);
    setWaiting(false);
    setBusy(false);
    searchOffProducts(searched, {
      signal: controller.signal,
      onWait: () => {
        if (!controller.signal.aborted) setWaiting(true);
      },
    })
      .then((limited) => {
        if (controller.signal.aborted || limited.status === 'superseded') return;
        const { matches } = limited.value;
        setOutcome({ query: searched, value: { kind: 'results', matches } });
        announcePolite(offMatchesText(matches.length));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const offline = error instanceof OffError && error.problem === 'offline';
        setOutcome({ query: searched, value: { kind: offline ? 'offline' : 'failed' } });
      })
      .finally(() => {
        if (abort.current === controller) {
          setRunning(null);
          setWaiting(false);
        }
      });
  };

  const gate = offGate(settings.privacy.offLookups);
  const press = (): void => {
    if (gate === 'never') {
      setOutcome({ query, value: { kind: 'denied' } });
      return;
    }
    if (gate === 'ask') {
      setAsking(true);
      return;
    }
    start();
  };

  /** Try again after a failure: a one-time consent for this same query still stands, so it isn't asked for again. */
  const retry = (): void => {
    if (gate === 'ask' && consentedFor.current === query) start();
    else press();
  };
  const searching = running === query;
  // The previous outcome (a failure card, old results) goes away while a new search runs.
  const shown = !searching && outcome?.query === query ? outcome.value : null;
  const offlineShown = !online || shown?.kind === 'offline';

  return (
    <section className="flex flex-col gap-3" aria-label="Open Food Facts" data-testid="off-search">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          className="text-left"
          leadingIcon={<Globe aria-hidden="true" className="size-4 shrink-0" />}
          isDisabled={!online || searching}
          onPress={press}
        >
          {offSearchButton(query)}
        </Button>
      </div>
      {offlineShown ? (
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {OFF_SEARCH_OFFLINE}
        </p>
      ) : null}
      {searching ? (
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {waiting ? OFF_WAITING_TEXT : OFF_SEARCH_LOADING}
        </p>
      ) : null}
      {shown?.kind === 'failed' ? (
        <div role="status" className="flex flex-col items-start gap-2">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{OFF_FAILED_TEXT}</p>
          <Button variant="secondary" size="sm" isDisabled={searching} onPress={retry}>
            {OFF_TRY_AGAIN}
          </Button>
        </div>
      ) : null}
      {shown?.kind === 'denied' ? (
        <div role="status" className="flex flex-col items-start gap-2">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{OFF_DENIED_TEXT}</p>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              void navigate({ href: '/settings/privacy' });
            }}
          >
            {OFF_PRIVACY_LINK}
          </Button>
        </div>
      ) : null}
      {shown?.kind === 'results' ? (
        shown.matches.length === 0 ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{OFF_SEARCH_NONE}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              {offMatchesText(shown.matches.length)}
            </p>
            <ul aria-label={OFF_RESULTS_LABEL} className="m-0 flex list-none flex-col p-0">
              {shown.matches.map((match) => (
                <OffRow
                  key={match.gtin14}
                  match={match}
                  fallbackReturnTo={fallbackReturnTo}
                  context={context}
                />
              ))}
            </ul>
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">{ODBL_LINE}</p>
          </div>
        )
      ) : null}
      <ConsentDialog
        isOpen={asking}
        body={CONSENT_SEARCH_NOTE}
        showCreate={false}
        isDisabled={busy}
        onDismiss={() => {
          setAsking(false);
        }}
        onCreate={() => undefined}
        onOnce={() => {
          setAsking(false);
          consentedFor.current = query;
          start();
        }}
        onAlways={() => {
          setBusy(true);
          void allowOffLookups(settings).then(() => {
            setBusy(false);
            setAsking(false);
            start();
          });
        }}
      />
    </section>
  );
}

export default OffSearch;
