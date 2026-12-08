import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorCode, log } from '@/lib/log';
import { quietChunk } from '@/lib/quietLazy';
import { announcePolite, dismissToast, pushToast } from '@/ui/Toast';
import type { UpdateDeferralHook, UpdateDeferralLoader } from './contributions';
import { applyUpdate, setUpdateDeferred } from './pwa';

interface ProbeReport {
  readonly settled: boolean;
  readonly message: string | null;
}

function UpdateDeferralProbe({
  index,
  useHook,
  onReport,
}: {
  readonly index: number;
  readonly useHook: UpdateDeferralHook;
  readonly onReport: (index: number, settled: boolean, message: string | null) => void;
}) {
  const message = useHook();

  useEffect(() => {
    onReport(index, true, message);
  }, [index, message, onReport]);

  useEffect(() => {
    return () => {
      onReport(index, false, null);
    };
  }, [index, onReport]);

  return null;
}

function LazyUpdateDeferralProbe({
  index,
  active,
  loader,
  onReport,
}: {
  readonly index: number;
  readonly active: boolean;
  readonly loader: UpdateDeferralLoader;
  readonly onReport: (index: number, settled: boolean, message: string | null) => void;
}) {
  const [state, setState] = useState<
    | { readonly status: 'idle' }
    | { readonly status: 'resolved'; readonly hook: UpdateDeferralHook }
    | { readonly status: 'failed' }
  >({ status: 'idle' });
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || state.status !== 'idle' || inFlightRef.current) return;
    inFlightRef.current = true;
    quietChunk(loader)()
      .then((hook) => {
        if (!mountedRef.current) return;
        setState({ status: 'resolved', hook });
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
        log('error', 'pwa', 'deferral.loadFailed', { error: errorCode(err) });
        setState({ status: 'failed' });
        onReport(index, true, null);
      });
  }, [active, index, loader, onReport, state.status]);

  if (state.status !== 'resolved') return null;
  return <UpdateDeferralProbe index={index} useHook={state.hook} onReport={onReport} />;
}

export interface UpdateDeferralHostProps {
  readonly updateAvailable: boolean;
  readonly updateDeferrals: readonly UpdateDeferralHook[];
  readonly updateDeferralLoaders: readonly UpdateDeferralLoader[];
}

export function UpdateDeferralHost({
  updateAvailable,
  updateDeferrals,
  updateDeferralLoaders,
}: UpdateDeferralHostProps) {
  const announcedWaitingRef = useRef(false);
  const [syncReports, setSyncReports] = useState<Readonly<Record<number, ProbeReport>>>({});
  const [loaderReports, setLoaderReports] = useState<Readonly<Record<number, ProbeReport>>>({});

  const handleSyncReport = useCallback(
    (index: number, settled: boolean, message: string | null) => {
      setSyncReports((prev) => {
        const cur = prev[index];
        if (cur && cur.settled === settled && cur.message === message) return prev;
        return { ...prev, [index]: { settled, message } };
      });
    },
    [],
  );

  const handleLoaderReport = useCallback(
    (index: number, settled: boolean, message: string | null) => {
      setLoaderReports((prev) => {
        const cur = prev[index];
        if (cur && cur.settled === settled && cur.message === message) return prev;
        return { ...prev, [index]: { settled, message } };
      });
    },
    [],
  );

  const syncPending = updateDeferrals.some((_, index) => !syncReports[index]?.settled);
  const loaderPending =
    updateAvailable && updateDeferralLoaders.some((_, index) => !loaderReports[index]?.settled);

  let deferralMessage: string | null = null;
  for (let i = 0; i < updateDeferrals.length; i += 1) {
    const msg = syncReports[i]?.message ?? null;
    if (msg !== null) {
      deferralMessage = msg;
      break;
    }
  }
  if (deferralMessage === null) {
    for (let i = 0; i < updateDeferralLoaders.length; i += 1) {
      const msg = loaderReports[i]?.message ?? null;
      if (msg !== null) {
        deferralMessage = msg;
        break;
      }
    }
  }

  const updateDeferred = syncPending || loaderPending || deferralMessage !== null;

  useLayoutEffect(() => {
    setUpdateDeferred(updateAvailable && updateDeferred);
    return () => {
      setUpdateDeferred(false);
    };
  }, [updateAvailable, updateDeferred]);

  // Surface prompt-mode service worker update toast (ADR-0001 §5, PRD PL-2),
  // deferring while any registered probe or pending loader suppresses restarts.
  useEffect(() => {
    if (!updateAvailable) {
      announcedWaitingRef.current = false;
      dismissToast('castiron.sw.update');
      return;
    }
    if (updateDeferred) {
      dismissToast('castiron.sw.update');
      if (
        deferralMessage !== null &&
        deferralMessage.trim().length > 0 &&
        !announcedWaitingRef.current
      ) {
        announcedWaitingRef.current = true;
        announcePolite(deferralMessage);
      }
      return;
    }
    pushToast({
      id: 'castiron.sw.update',
      variant: 'update',
      message: 'Update ready',
      durationMs: null,
      action: {
        label: 'Restart',
        onAction: () => {
          applyUpdate();
        },
      },
    });
  }, [deferralMessage, updateAvailable, updateDeferred]);

  return (
    <>
      {updateDeferrals.map((useHook, index) => (
        <UpdateDeferralProbe
          key={`deferral-sync-${String(index)}`}
          index={index}
          useHook={useHook}
          onReport={handleSyncReport}
        />
      ))}
      {updateDeferralLoaders.map((loader, index) => (
        <LazyUpdateDeferralProbe
          key={`deferral-lazy-${String(index)}`}
          index={index}
          active={updateAvailable}
          loader={loader}
          onReport={handleLoaderReport}
        />
      ))}
    </>
  );
}
