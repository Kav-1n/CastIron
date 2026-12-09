/**
 * The barcode scanner (`/food/$day/scan`, B5b-1): full screen on iPhone, a 560 px dialog over the diary on desktop.
 *
 * The camera is only ever one way in: **Enter barcode manually** reaches every outcome the camera does, and a denied
 * camera or a reader that can't start puts focus on that field. A scan (or typed number) becomes a GTIN-14, which goes
 * through the three-tier lookup (`lookup.ts`) and ends in the serving picker or a calm card. Opened from a form with a
 * `returnTo` the scanner does no lookup at all: it hands the barcode back to the form.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Flashlight, SwitchCamera, X } from 'lucide-react';
import {
  barcodeFormatOf,
  gtinFromManualEntry,
  gtinFromScan,
  scanCodeClass,
  type BarcodeFormat,
} from '@castiron/core/nutrition';
import { useSettings } from '@/db';
import type { Day } from '@/lib/dates';
import { Button, IconButton } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { ToggleButton } from '@/ui/ToggleButton';
import { DiaryErrorBoundary } from '../diary/DiaryErrorBoundary';
import { safeReturnTo } from '../returnTo';
import { parseScanFoodSearch, type ScanFoodSearch } from '../routes';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { ConsentDialog, LookupCard, type CardLookup } from './cards';
import { getScanClient, releaseScanClient } from './client';
import {
  CONSENT_SEARCH_NOTE,
  OFF_WAITING_TEXT,
  SCAN_BAD_DIGITS_TEXT,
  SCAN_CAMERA_OFF_TEXT,
  SCAN_CAMERA_SELECT_LABEL,
  SCAN_CLOSE_LABEL,
  SCAN_EMPTY_TEXT,
  SCAN_HINT_DISTANCE,
  SCAN_LENGTH_TEXT,
  SCAN_MANUAL_BUTTON,
  SCAN_MANUAL_DESCRIPTION,
  SCAN_MANUAL_LABEL,
  SCAN_MANUAL_SUBMIT,
  SCAN_RESUME_CAMERA,
  SCAN_RESUME_TEXT,
  SCAN_STATUS_LOOKING,
  SCAN_STATUS_POINT,
  SCAN_STATUS_STARTING,
  SCAN_SWITCH_CAMERA_LABEL,
  SCAN_TITLE,
  SCAN_TORCH_LABEL,
  SCAN_UNAVAILABLE_TEXT,
  SCAN_UNAVAILABLE_TITLE,
  consentBody,
} from './copy';
import { requestScanFocusBack, takeScanOpener } from './focusBack';
import { lookupOff, runLookup, type LookupDeps, type OffGate, type ScanLookup } from './lookup';
import { allowOffLookups, offGate } from '../off/consent';
import { newCustomFoodHref } from './prefill';
import { ResultSheet } from './ResultSheet';
import { useCamera } from './useCamera';

/** A frame is read about every 80 ms (12 per second): fast enough to feel instant, slow enough for a phone. */
export const SCAN_FRAME_MS = 80;

type Stage =
  | { readonly kind: 'scan' }
  | { readonly kind: 'looking'; readonly gtin14: string }
  | {
      readonly kind: 'consent';
      readonly gtin14: string;
      readonly format: BarcodeFormat | undefined;
    }
  | { readonly kind: 'done'; readonly lookup: ScanLookup };

/** `returnTo` with `barcode` set (or removed): the form gets the code back, keeping everything else it asked for. */
export function hrefWithBarcode(returnTo: string, gtin14: string | null): string {
  const url = new URL(returnTo, window.location.origin);
  if (gtin14 === null) url.searchParams.delete('barcode');
  else url.searchParams.set('barcode', gtin14);
  return `${url.pathname}${url.search}`;
}

function isCard(lookup: ScanLookup): lookup is CardLookup {
  return lookup.kind !== 'found' && lookup.kind !== 'needConsent' && lookup.kind !== 'waiting';
}

function manualProblemText(problem: 'empty' | 'length' | 'checkDigit'): string {
  if (problem === 'empty') return SCAN_EMPTY_TEXT;
  if (problem === 'length') return SCAN_LENGTH_TEXT;
  return SCAN_BAD_DIGITS_TEXT;
}

export interface ScanPageProps {
  readonly day: Day;
  readonly search: ScanFoodSearch;
}

export function ScanPage({ day, search }: ScanPageProps) {
  const navigate = useNavigate();
  const settings = useSettings();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const returnTo = search.returnTo ?? null;
  const [fromTrigger] = useState(() => takeScanOpener());
  const ownReturn = useLocation({
    select: (location) => safeReturnTo(`${location.pathname}${location.searchStr}`),
  });
  const fallbackReturnTo = ownReturn ?? `/food/${day}`;

  const [stage, setStage] = useState<Stage>({ kind: 'scan' });
  const [waiting, setWaiting] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const manualHost = useRef<HTMLDivElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const last = useRef<{ gtin14: string; format: BarcodeFormat | undefined } | null>(null);
  // The code the user chose "Look up once" for: that consent covers retries of the same lookup on this screen.
  const consentedFor = useRef<string | null>(null);

  const cameraOn = stage.kind === 'scan' && !unavailable;
  const camera = useCamera(videoRef, cameraOn);
  const manualShown = manualOpen || camera.status === 'denied' || unavailable;

  // The reader loads once (and its worker goes away with the page). If it can't start, say so: no retry loop.
  useEffect(() => {
    let live = true;
    getScanClient()
      .init()
      .then((ok) => {
        if (live && !ok) setUnavailable(true);
      })
      .catch(() => {
        if (live) setUnavailable(true);
      });
    return () => {
      live = false;
      abort.current?.abort();
      releaseScanClient();
    };
  }, []);

  const focusManual = useCallback(() => {
    window.setTimeout(() => manualHost.current?.querySelector('input')?.focus(), 0);
  }, []);
  // A denied camera or an unavailable reader leaves the manual field as the way in: it takes focus.
  useEffect(() => {
    if (stage.kind !== 'scan') return;
    if (camera.status === 'denied' || unavailable) focusManual();
  }, [camera.status, unavailable, stage.kind, focusManual]);

  const close = (): void => {
    if (returnTo !== null) {
      void navigate({ href: hrefWithBarcode(returnTo, null) });
      return;
    }
    if (fromTrigger) {
      requestScanFocusBack();
      window.history.back();
      return;
    }
    void navigate({ href: `/food/${day}` });
  };

  const finish = (result: ScanLookup): void => {
    if (result.kind === 'needConsent') {
      setStage({ kind: 'consent', gtin14: result.gtin14, format: last.current?.format });
    } else if (result.kind === 'waiting') {
      setStage({ kind: 'done', lookup: { kind: 'offFailed', gtin14: result.gtin14 } });
    } else {
      setStage({ kind: 'done', lookup: result });
    }
  };

  const run = (
    gtin14: string,
    format: BarcodeFormat | undefined,
    mode: OffGate | 'off-only',
  ): void => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    last.current = { gtin14, format };
    setStage({ kind: 'looking', gtin14 });
    setWaiting(false);
    const deps: LookupDeps = {
      signal: controller.signal,
      off: {
        onWait: () => {
          if (!controller.signal.aborted) setWaiting(true);
        },
      },
    };
    const task =
      mode === 'off-only' ? lookupOff(gtin14, deps) : runLookup(gtin14, format, mode, deps);
    task
      .then((result) => {
        if (controller.signal.aborted) return;
        setWaiting(false);
        setConsentBusy(false);
        finish(result);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setWaiting(false);
        setConsentBusy(false);
        setStage({ kind: 'done', lookup: { kind: 'unavailable', gtin14 } });
      });
  };

  /** A valid GTIN-14, from the camera or the manual field. */
  const onGtin = (gtin14: string, format: BarcodeFormat | undefined): void => {
    setManualError(null);
    if (returnTo !== null) {
      // Opened from a form: no lookup. Only the code class matters (a coupon or a price-embedded code is no food).
      const codeClass = scanCodeClass(gtin14, format);
      if (codeClass === 'notProduct' || codeClass === 'variableMeasure') {
        setStage({ kind: 'done', lookup: { kind: 'codeClass', gtin14, codeClass } });
        return;
      }
      void navigate({ href: hrefWithBarcode(returnTo, gtin14) });
      return;
    }
    run(gtin14, format, offGate(settings.privacy.offLookups));
  };
  const onGtinRef = useRef(onGtin);
  useEffect(() => {
    onGtinRef.current = onGtin;
  });

  // The decode loop: one frame at a time (the client drops a frame while one is in flight), until a code is read.
  useEffect(() => {
    if (camera.status !== 'live' || stage.kind !== 'scan' || unavailable) return;
    let live = true;
    let timer: number | undefined;
    const tick = (): void => {
      const video = videoRef.current;
      if (!live || !video) return;
      const started = performance.now();
      const next = (): void => {
        if (live)
          timer = window.setTimeout(
            tick,
            Math.max(0, SCAN_FRAME_MS - (performance.now() - started)),
          );
      };
      getScanClient()
        .scan(video)
        .then((hit) => {
          if (!live) return;
          if (getScanClient().failed) {
            setUnavailable(true);
            return;
          }
          if (hit) {
            const format = barcodeFormatOf(hit.symbology);
            const gtin14 = gtinFromScan(hit.text, hit.symbology);
            // Something that isn't a food barcode (or has bad check digits) is ignored; scanning goes on.
            if (format !== null && gtin14 !== null) {
              live = false;
              onGtinRef.current(gtin14, format);
              return;
            }
          }
          next();
        })
        .catch(next);
    };
    tick();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [camera.status, stage.kind, unavailable]);

  const submitManual = (): void => {
    const parsed = gtinFromManualEntry(manualText);
    if (!parsed.ok) {
      setManualError(manualProblemText(parsed.problem));
      focusManual();
      return;
    }
    onGtin(parsed.gtin14, parsed.format);
  };

  const scanAgain = (): void => {
    abort.current?.abort();
    consentedFor.current = null;
    setManualError(null);
    setManualText('');
    setStage({ kind: 'scan' });
  };

  const createCustom = (gtin14: string | null): void => {
    void navigate({ href: newCustomFoodHref({ barcode: gtin14, returnTo: `/food/${day}` }) });
  };

  const searchFoods = (): void => {
    const params = new URLSearchParams();
    params.set('tab', 'search');
    if (search.section) params.set('section', search.section);
    void navigate({ href: `/food/${day}/add?${params.toString()}`, replace: true });
  };

  const retry = (): void => {
    const previous = last.current;
    if (!previous) return;
    const gate = offGate(settings.privacy.offLookups);
    const consented = gate === 'ask' && consentedFor.current === previous.gtin14;
    run(previous.gtin14, previous.format, consented ? 'go' : gate);
  };

  const fromConsent = (always: boolean): void => {
    if (stage.kind !== 'consent') return;
    const { gtin14, format } = stage;
    setConsentBusy(true);
    const go = (): void => {
      if (!always) consentedFor.current = gtin14;
      run(gtin14, format, 'off-only');
    };
    if (always) void allowOffLookups(settings).then(go);
    else go();
  };

  const headingLevel: 2 | 3 = isDesktop ? 3 : 2;
  const UnavailableHeading = headingLevel === 2 ? 'h2' : 'h3';
  const busy = stage.kind === 'looking';

  const cameraControls = (
    <>
      {camera.torchSupported && cameraOn ? (
        <ToggleButton
          aria-label={SCAN_TORCH_LABEL}
          isSelected={camera.torchOn}
          onChange={camera.setTorch}
          className="w-11 px-0"
        >
          <Flashlight aria-hidden="true" className="size-5" />
        </ToggleButton>
      ) : null}
      {camera.devices.length >= 2 && cameraOn && !isDesktop ? (
        <IconButton aria-label={SCAN_SWITCH_CAMERA_LABEL} onPress={camera.switchCamera}>
          <SwitchCamera aria-hidden="true" className="size-5" />
        </IconButton>
      ) : null}
    </>
  );

  let statusText: string | null = null;
  if (stage.kind === 'looking') statusText = waiting ? OFF_WAITING_TEXT : SCAN_STATUS_LOOKING;
  else if (stage.kind === 'scan') {
    if (unavailable) statusText = null;
    else if (camera.status === 'live') statusText = SCAN_STATUS_POINT;
    else if (camera.status === 'starting' || camera.status === 'idle')
      statusText = SCAN_STATUS_STARTING;
    else if (camera.status === 'denied')
      statusText = null; // said inside the viewfinder instead
    else statusText = SCAN_RESUME_TEXT;
  }

  const manualField = (
    <form
      className="flex flex-col gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submitManual();
      }}
    >
      <div ref={manualHost}>
        <TextField
          label={SCAN_MANUAL_LABEL}
          description={SCAN_MANUAL_DESCRIPTION}
          inputMode="numeric"
          autoComplete="off"
          value={manualText}
          onChange={(text) => {
            setManualText(text);
            if (manualError !== null) setManualError(null);
          }}
          {...(manualError !== null ? { errorMessage: manualError, isInvalid: true } : {})}
        />
      </div>
      <div>
        <Button type="submit" variant="primary" isDisabled={busy}>
          {SCAN_MANUAL_SUBMIT}
        </Button>
      </div>
    </form>
  );

  const body: ReactNode = (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div
        hidden={stage.kind !== 'scan' && stage.kind !== 'looking'}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        {isDesktop ? (
          <div className="flex flex-wrap items-end gap-2">
            {camera.devices.length >= 2 && cameraOn ? (
              <Select
                label={SCAN_CAMERA_SELECT_LABEL}
                options={camera.devices.map((device) => ({ id: device.id, label: device.label }))}
                selectedKey={camera.deviceId}
                onSelectionChange={(id) => {
                  camera.start(id);
                }}
                className="min-w-0 flex-1"
              />
            ) : null}
            {cameraControls}
          </div>
        ) : null}
        <div className="relative min-h-[240px] flex-1 overflow-hidden rounded-[var(--radius-lg)] bg-surface-sunken lg:aspect-video lg:flex-none">
          <video
            ref={videoRef}
            playsInline
            autoPlay
            muted
            aria-label="Camera preview"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {camera.status === 'live' && stage.kind === 'scan' ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[32.5%] right-[15%] left-[15%] h-[35%] rounded-[var(--radius-md)] border-2 border-accent"
            />
          ) : null}
          {unavailable && stage.kind === 'scan' ? (
            <div className="absolute inset-0 flex flex-col justify-center gap-1 bg-surface-sunken p-5">
              <UnavailableHeading className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
                {SCAN_UNAVAILABLE_TITLE}
              </UnavailableHeading>
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                {SCAN_UNAVAILABLE_TEXT}
              </p>
            </div>
          ) : null}
          {camera.status === 'denied' && stage.kind === 'scan' && !unavailable ? (
            <div className="absolute inset-0 flex flex-col justify-center bg-surface-sunken p-5">
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                {SCAN_CAMERA_OFF_TEXT}
              </p>
            </div>
          ) : null}
          {camera.status === 'paused' && stage.kind === 'scan' && !unavailable ? (
            <div className="absolute inset-0 flex flex-col items-start justify-center gap-3 bg-surface-sunken p-5">
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{SCAN_RESUME_TEXT}</p>
              <Button
                variant="primary"
                onPress={() => {
                  camera.start();
                }}
              >
                {SCAN_RESUME_CAMERA}
              </Button>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-1" role="status" aria-live="polite">
          {statusText !== null ? (
            <p className="m-0 text-[length:var(--text-base)] font-medium text-fg">{statusText}</p>
          ) : null}
          {stage.kind === 'scan' && camera.status === 'live' ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{SCAN_HINT_DISTANCE}</p>
          ) : null}
        </div>
      </div>
      {stage.kind === 'done' && stage.lookup.kind === 'found' ? (
        <ResultSheet
          found={stage.lookup}
          day={day}
          section={search.section}
          headingLevel={headingLevel}
          fallbackReturnTo={fallbackReturnTo}
          onCancel={scanAgain}
          onLogged={() => {
            void navigate({ href: `/food/${day}`, replace: true });
          }}
        />
      ) : null}
      {stage.kind === 'done' && isCard(stage.lookup) ? (
        <LookupCard
          lookup={stage.lookup}
          headingLevel={headingLevel}
          isDisabled={false}
          returnFlow={returnTo !== null}
          onScanAgain={scanAgain}
          onCreate={createCustom}
          onSearch={searchFoods}
          onRetry={retry}
          onBackToForm={() => {
            void navigate({ href: hrefWithBarcode(returnTo ?? `/food/${day}`, null) });
          }}
          onPrivacy={() => {
            void navigate({ href: '/settings/privacy' });
          }}
        />
      ) : null}
      {stage.kind === 'scan' || stage.kind === 'looking' ? (
        <div className="flex flex-col gap-3 pb-[max(var(--space-2),var(--safe-bottom))]">
          {manualShown ? (
            manualField
          ) : (
            <Button
              variant="secondary"
              isDisabled={busy}
              onPress={() => {
                setManualOpen(true);
                focusManual();
              }}
            >
              {SCAN_MANUAL_BUTTON}
            </Button>
          )}
        </div>
      ) : null}
      <ConsentDialog
        isOpen={stage.kind === 'consent'}
        body={stage.kind === 'consent' ? consentBody(stage.gtin14) : CONSENT_SEARCH_NOTE}
        isDisabled={consentBusy}
        onOnce={() => {
          fromConsent(false);
        }}
        onAlways={() => {
          fromConsent(true);
        }}
        onCreate={() => {
          if (stage.kind === 'consent') createCustom(stage.gtin14);
        }}
        onDismiss={() => {
          if (stage.kind === 'consent') {
            setStage({
              kind: 'done',
              lookup: { kind: 'notFound', gtin14: stage.gtin14, denied: false },
            });
          }
        }}
      />
    </div>
  );

  if (isDesktop) {
    return (
      <ModalDialog
        isOpen
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={SCAN_TITLE}
        closeFocusMode="none"
        className="max-w-[560px]!"
        dialogDataAttr={{ 'data-testid': 'scan-page' }}
      >
        {body}
      </ModalDialog>
    );
  }
  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex h-dvh flex-col bg-surface"
      data-testid="scan-page"
    >
      <header className="flex items-center gap-2 border-b border-line-subtle px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3">
        <IconButton aria-label={SCAN_CLOSE_LABEL} onPress={close}>
          <X aria-hidden="true" className="size-5" />
        </IconButton>
        <h1 className="m-0 min-w-0 flex-1 break-words text-[length:var(--text-xl)] font-semibold tracking-tight text-fg">
          {SCAN_TITLE}
        </h1>
        {cameraControls}
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3">{body}</div>
    </div>
  );
}

/** The `/food/$day/scan` route component. */
export function ScanRoute() {
  const params: { readonly day?: string } = useParams({ strict: false });
  // Parsed again here: the merged search still carries raw URL values for keys a parser leaves out (routes.tsx).
  const search = parseScanFoodSearch(useSearch({ strict: false }));
  const day: Day = params.day ?? '';
  return (
    <DiaryErrorBoundary key={day}>
      <ScanPage day={day} search={search} />
    </DiaryErrorBoundary>
  );
}
