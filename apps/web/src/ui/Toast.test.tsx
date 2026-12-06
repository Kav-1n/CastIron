import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_UNDO_DURATION_MS,
  MIN_UNDO_DURATION_MS,
  ToastRegion,
  announceAssertive,
  announcePolite,
  pushToast,
  resetToastsForTests,
  setToastPersistence,
  triggerActiveUndo,
  useToastPersistence,
} from './Toast';

function getVisibleToast(): HTMLElement | null {
  return document.querySelector('[data-ui="toast"]');
}

describe('ui/Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetToastsForTests();
    window.localStorage.clear();
  });

  it('enforces >= 8s default and >= 5s minimum duration for Undo toasts and triggers action', () => {
    vi.useFakeTimers();
    const undoSpy = vi.fn();
    render(<ToastRegion />);

    act(() => {
      pushToast({
        message: 'Entry deleted',
        variant: 'undo',
        durationMs: 1_000, // below 5s floor — must be clamped to 5,000 ms
        action: { label: 'Undo', onAction: undoSpy },
      });
    });

    expect(getVisibleToast()).toHaveTextContent('Entry deleted');
    expect(screen.getByRole('status')).toHaveTextContent('Entry deleted');

    // Still present after 4.9s
    act(() => {
      vi.advanceTimersByTime(MIN_UNDO_DURATION_MS - 100);
    });
    expect(getVisibleToast()).toHaveTextContent('Entry deleted');

    // Auto-dismisses after 5s
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(getVisibleToast()).toBeNull();

    // Default duration is 8s
    act(() => {
      pushToast({
        message: 'Set deleted',
        variant: 'undo',
        action: { label: 'Undo', onAction: undoSpy },
      });
    });
    act(() => {
      vi.advanceTimersByTime(DEFAULT_UNDO_DURATION_MS - 100);
    });
    expect(getVisibleToast()).toHaveTextContent('Set deleted');

    act(() => {
      expect(triggerActiveUndo()).toBe(true);
    });
    expect(undoSpy).toHaveBeenCalledTimes(1);
    expect(getVisibleToast()).toBeNull();
  });

  it('pauses auto-dismiss on pointer hover and focus inside toast', () => {
    vi.useFakeTimers();
    render(<ToastRegion />);

    act(() => {
      pushToast({
        message: 'Water added',
        variant: 'undo',
        durationMs: 5_000,
        action: { label: 'Undo', onAction: () => {} },
      });
    });

    const toastEl = getVisibleToast();
    expect(toastEl).not.toBeNull();

    // Hover pauses timer
    if (toastEl) fireEvent.mouseEnter(toastEl);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(getVisibleToast()).toHaveTextContent('Water added');

    // Leave resumes
    if (toastEl) fireEvent.mouseLeave(toastEl);
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(getVisibleToast()).toHaveTextContent('Water added');

    // Focus inside pauses timer
    const undoBtn = within(toastEl as HTMLElement).getByRole('button', { name: 'Undo' });
    fireEvent.focus(undoBtn);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(getVisibleToast()).toHaveTextContent('Water added');

    fireEvent.blur(undoBtn);
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(getVisibleToast()).toBeNull();
  });

  it('keeps Undo toasts until dismissed when castiron.toast.persist is enabled (WCAG 2.2.1)', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToastPersistence());
    expect(result.current[0]).toBe(false);

    act(() => {
      setToastPersistence(true);
    });
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem('castiron.toast.persist')).toBe('true');

    render(<ToastRegion />);
    act(() => {
      pushToast({
        message: 'Persistent undo',
        variant: 'undo',
        action: { label: 'Undo', onAction: () => {} },
      });
    });

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(getVisibleToast()).toHaveTextContent('Persistent undo');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(getVisibleToast()).toBeNull();
  });

  it('announces polite and assertive messages to separate live regions', () => {
    render(<ToastRegion />);
    act(() => {
      announcePolite('Synced');
      announceAssertive('Could not save entry');
    });
    expect(screen.getByRole('status')).toHaveTextContent('Synced');
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save entry');
  });
});
