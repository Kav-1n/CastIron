import { useRef, useState, type TouchEvent } from 'react';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  dateFromDay,
  dayFromDate,
  formatDayHeading,
  todayDay,
  type Day,
} from '@/lib/dates';
import { Button, IconButton } from './Button';
import { announcePolite } from './Toast';

export interface DateStripProps {
  readonly day: Day;
  readonly onChange: (nextDay: Day) => void;
  readonly today?: Day;
  readonly className?: string;
}

const WEEKDAY_HEADERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

function buildMonthGrid(year: number, monthIndex: number): (Day | null)[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const startOffset = firstOfMonth.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const cells: (Day | null)[] = [];
  for (let i = 0; i < startOffset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(dayFromDate(new Date(year, monthIndex, d, 12, 0, 0, 0)));
  }
  return cells;
}

export function DateStrip({ day, onChange, today = todayDay(), className = '' }: DateStripProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const selectedDate = dateFromDay(day);
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const touchStartX = useRef<number | null>(null);

  const selectDay = (next: Day) => {
    onChange(next);
    const spoken = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(dateFromDay(next));
    announcePolite(`Viewing ${spoken}`);
  };

  const handleOpenChange = (open: boolean) => {
    if (open) {
      const current = dateFromDay(day);
      setViewYear(current.getFullYear());
      setViewMonth(current.getMonth());
    }
    setPickerOpen(open);
  };

  const shiftMonth = (delta: number) => {
    const shifted = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0, 0);
    setViewYear(shifted.getFullYear());
    setViewMonth(shifted.getMonth());
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    touchStartX.current = touch ? touch.clientX : null;
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    const touch = event.changedTouches[0];
    touchStartX.current = null;
    if (startX === null || !touch) return;
    const deltaX = touch.clientX - startX;
    if (Math.abs(deltaX) < 48) return;
    selectDay(addDays(day, deltaX < 0 ? 1 : -1));
  };

  const monthTitle = new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(viewYear, viewMonth, 1, 12, 0, 0, 0));

  const cells = buildMonthGrid(viewYear, viewMonth);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`flex flex-wrap items-center justify-between gap-2 ${className}`.trim()}
    >
      <div className="flex items-center gap-1">
        <IconButton
          aria-label="Previous day"
          onPress={() => {
            selectDay(addDays(day, -1));
          }}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </IconButton>

        <DialogTrigger isOpen={pickerOpen} onOpenChange={handleOpenChange}>
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<CalendarIcon className="h-4 w-4" />}
            aria-label={`Choose date, currently ${formatDayHeading(day, { today })}`}
          >
            {formatDayHeading(day, { today })}
          </Button>
          <Popover
            offset={6}
            className="z-[var(--z-sheet)] w-[328px] max-w-[calc(100vw-2rem)] rounded-[var(--radius-lg)] border border-line bg-surface-overlay p-3 shadow-[var(--shadow-lg)] outline-none"
          >
            <Dialog
              aria-label="Choose a calendar date"
              className="flex flex-col gap-3 outline-none"
            >
              <div className="flex items-center justify-between">
                <IconButton
                  aria-label="Previous month"
                  onPress={() => {
                    shiftMonth(-1);
                  }}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </IconButton>
                <span className="text-[length:var(--text-sm)] font-semibold text-fg">
                  {monthTitle}
                </span>
                <IconButton
                  aria-label="Next month"
                  onPress={() => {
                    shiftMonth(1);
                  }}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </div>
              <div className="grid grid-cols-7 gap-0.5 text-center" role="grid">
                {WEEKDAY_HEADERS.map((wd) => (
                  <span
                    key={wd}
                    className="py-1 text-[length:var(--text-xs)] font-medium text-fg-muted"
                  >
                    {wd}
                  </span>
                ))}
                {cells.map((cellDay, idx) => {
                  if (cellDay === null) {
                    return <span key={`empty-${idx}`} aria-hidden="true" />;
                  }
                  const isSelected = cellDay === day;
                  const isTodayCell = cellDay === today;
                  const dayNum = Number(cellDay.slice(8, 10));
                  return (
                    <button
                      key={cellDay}
                      type="button"
                      aria-pressed={isSelected}
                      aria-current={isTodayCell ? 'date' : undefined}
                      onClick={() => {
                        selectDay(cellDay);
                        setPickerOpen(false);
                      }}
                      className={`inline-flex h-[44px] w-full items-center justify-center rounded-[8px] text-[length:var(--text-sm)] font-medium motion-safe:transition-colors cursor-pointer ${isSelected ? 'bg-accent font-semibold text-fg-on-accent' : isTodayCell ? 'border border-accent text-accent-text hover:bg-accent-soft' : 'text-fg hover:bg-surface-interactive-hover'}`}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>
            </Dialog>
          </Popover>
        </DialogTrigger>

        <IconButton
          aria-label="Next day"
          onPress={() => {
            selectDay(addDays(day, 1));
          }}
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      </div>

      {day !== today ? (
        <Button
          variant="soft"
          size="sm"
          onPress={() => {
            selectDay(today);
          }}
        >
          Today
        </Button>
      ) : null}
    </div>
  );
}
