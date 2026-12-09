/**
 * `/food/$day/ask-ai` (Ask your AI, FD-11; `docs/design/screens/food.md` Route 8): the user picks a meal photo, sends
 * it with a prompt to their own assistant (ChatGPT, Claude or Gemini), pastes the answer back, checks the rows and
 * saves them. Everything is on one page, and nothing but the saved entries and the notice key is stored. This page
 * makes no request of its own (ADR-0008 option 1).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useSettings } from '@/db';
import { formatDayHeading, type Day } from '@/lib/dates';
import { readBooleanStorage, writeBooleanStorage } from '@/lib/storage';
import { Button, IconButton } from '@/ui/Button';
import { sectionAt, sectionName, type DiarySection } from '../data';
import { DiaryErrorBoundary } from '../diary/DiaryErrorBoundary';
import { ADD_TABS, type AddTab } from '../routes';
import { useCurrentDay } from '../useCurrentDay';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { AskSteps } from './AskStep';
import { AskAiReview } from './AskAiReview';
import { SectionHeadingLevelContext } from './headingLevel';
import {
  DESCRIBE_INSTEAD,
  PAGE_HEADING,
  PAGE_INTRO,
  RATHER_TYPE_IT,
  backLabelForTab,
  sectionLine,
} from './copy';
import { chooseAskFlow, probeAskFlow, probeFile } from './flow';
import { PasteStep, type FoundAnswer } from './PasteStep';
import { PhotoStep } from './PhotoStep';
import { PrivacyNotice } from './PrivacyNotice';
import { parseAskAiSearch, type AskAiSearch } from './routes';
import { usePhoto } from './usePhoto';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Which Add Food tab opened Ask your AI so Back / Not now returns focus there. */
    askAiReturnTab?: AddTab;
  }
}

export interface AskAiPageProps {
  readonly day: Day;
  readonly search: AskAiSearch;
}

export function AskAiPage({ day, search }: AskAiPageProps) {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const sections: readonly DiarySection[] = settings.diary.sections;

  // The section rules of Add Food: a valid `?section=` wins, then the time of day, and Timeline mode has none.
  const askedSection =
    search.section && sections.some((s) => s.id === search.section) ? search.section : null;
  const timeline = settings.diary.mode === 'timeline' && askedSection === null;
  const [sectionNow] = useState<string | null>(() => sectionAt(sections, Date.now()));
  const sectionId: string | null = askedSection ?? (timeline ? null : sectionNow);
  const where = sectionName(sections, sectionId);
  const dayLabel = formatDayHeading(day, { today, style: 'long' });
  const headerDayLabel = day === today ? 'Today' : formatDayHeading(day, { today, style: 'short' });
  const toastWhere = day === today ? where : `${where}, ${dayLabel}`;

  const photo = usePhoto();
  const photoFile = photo.state.status === 'ready' ? photo.state.photo : null;
  const photoUrl = photo.state.status === 'ready' ? photo.state.url : null;
  // Read when the page opens and again when a photo is ready: `canShare` takes the real file.
  const inputs = useMemo(() => probeAskFlow(photoFile ?? probeFile()), [photoFile]);
  const flow = chooseAskFlow(inputs);
  const total = flow === 'copyPhoto' ? 4 : 3;

  const [noticeOpen, setNoticeOpen] = useState(
    () => !readBooleanStorage('castiron.askAi.noticeSeen', false),
  );
  const [review, setReview] = useState<{
    readonly answer: FoundAnswer;
    readonly seq: number;
  } | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  // Focus goes to the heading on arrival, or to it again once the notice is accepted; while the notice shows, its
  // `Continue` button has focus. Waiting two frames lets the dialog finish closing.
  useEffect(() => {
    if (noticeOpen) return;
    let live = true;
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (live) heading.current?.focus();
      });
    });
    return () => {
      live = false;
      window.cancelAnimationFrame(frame);
    };
  }, [noticeOpen]);

  const rawReturnTab = useLocation({ select: (location) => location.state.askAiReturnTab });
  const returnTab: AddTab =
    rawReturnTab === undefined
      ? 'quick'
      : (ADD_TABS as readonly string[]).includes(rawReturnTab)
        ? rawReturnTab
        : 'search';
  const addHref = (tab: AddTab = 'quick'): string =>
    `/food/${day}/add?${sectionId === null ? '' : `section=${encodeURIComponent(sectionId)}&`}tab=${tab}`;
  const goBackToAdd = (): void => {
    void navigate({ href: addHref(returnTab), replace: true, state: { focusAskAi: true } });
  };
  const goToQuick = (
    state: { readonly focusAskAi: true } | { readonly quickMode: 'multi' },
  ): void => {
    void navigate({ href: addHref('quick'), replace: true, state });
  };

  const HeadingTag = isDesktop ? 'h2' : 'h1';

  return (
    <SectionHeadingLevelContext value={isDesktop ? 3 : 2}>
      <div className="flex min-h-full flex-col" data-testid="ask-ai-page">
        <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5">
          <IconButton aria-label={backLabelForTab(returnTab)} onPress={goBackToAdd}>
            <ChevronLeft aria-hidden="true" className="size-5" />
          </IconButton>
          <div className="flex min-w-0 flex-1 flex-col">
            <HeadingTag
              ref={heading}
              tabIndex={-1}
              data-ask-ai-heading
              className="m-0 min-w-0 break-words text-[length:var(--text-xl)] font-semibold tracking-tight text-fg outline-none"
            >
              {PAGE_HEADING}
            </HeadingTag>
            <p className="m-0 min-w-0 break-words text-[length:var(--text-sm)] text-fg-muted">
              {sectionLine(where, headerDayLabel)}
            </p>
          </div>
        </header>
        <div className="flex min-w-0 flex-col gap-5 px-4 py-4 lg:px-6">
          <p className="m-0 text-[length:var(--text-base)] text-fg-muted">{PAGE_INTRO}</p>
          <PhotoStep
            photo={photo}
            total={total}
            isPrimary={review === null && photo.state.status !== 'ready'}
            onDescribe={() => {
              goToQuick({ quickMode: 'multi' });
            }}
          />
          <AskSteps
            flow={flow}
            photo={photoFile}
            photoUrl={photoUrl}
            canShareFiles={inputs.canShareFiles}
            total={total}
          />
          <PasteStep
            index={total}
            total={total}
            isPrimary={review === null && photo.state.status === 'ready'}
            onFound={(answer) => {
              setReview((current) => ({ answer, seq: (current?.seq ?? 0) + 1 }));
            }}
            onDescribe={() => {
              goToQuick({ quickMode: 'multi' });
            }}
          />
          <p className="m-0 flex flex-wrap items-center gap-x-2 text-[length:var(--text-sm)] text-fg-muted">
            <span>{RATHER_TYPE_IT}</span>
            <Button
              variant="ghost"
              onPress={() => {
                goToQuick({ quickMode: 'multi' });
              }}
            >
              {DESCRIBE_INSTEAD}
            </Button>
          </p>
          {review === null ? null : (
            <AskAiReview
              key={review.seq}
              answer={review.answer}
              day={day}
              today={today}
              sectionId={sectionId}
              where={toastWhere}
              energyUnit={settings.units.energy}
              numbersLight={settings.wellbeing.numbersLight}
              onSaved={() => {
                void navigate({ href: `/food/${day}` });
              }}
            />
          )}
        </div>
        <PrivacyNotice
          isOpen={noticeOpen}
          onContinue={() => {
            writeBooleanStorage('castiron.askAi.noticeSeen', true);
            setNoticeOpen(false);
          }}
          onNotNow={() => {
            setNoticeOpen(false);
            goBackToAdd();
          }}
        />
      </div>
    </SectionHeadingLevelContext>
  );
}

/** The `/food/$day/ask-ai` route component. */
export function AskAiRoute() {
  const params: { readonly day?: string } = useParams({ strict: false });
  // Parsed again here, as Add Food does: the merged search still carries raw URL values for keys a parser leaves out.
  const search = parseAskAiSearch(useSearch({ strict: false }));
  const day: Day = params.day ?? '';
  return (
    <DiaryErrorBoundary key={day}>
      <AskAiPage day={day} search={search} />
    </DiaryErrorBoundary>
  );
}
