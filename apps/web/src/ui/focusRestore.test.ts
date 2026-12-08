import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreFocusAfterModalClose, useRestoreFocus } from './focusRestore';

function mount(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
}

describe('ui/focusRestore (K24)', () => {
  afterEach(() => {
    // Ends any restore still watching the page and leaves a clean document for the next test.
    cleanup();
    document.dispatchEvent(new Event('keydown'));
    document.body.replaceChildren();
  });

  it('restores focus to the opener at once when focus already fell to <body>', () => {
    mount('<main tabindex="-1" id="main"><button id="opener">Open</button></main>');
    restoreFocusAfterModalClose(byId('opener'));
    expect(document.activeElement).toBe(byId('opener'));
  });

  it('falls back to <main> when the opener is gone, and when no opener is given', () => {
    mount('<main tabindex="-1" id="main"><button id="opener">Open</button></main>');
    const opener = byId('opener');
    opener.remove();
    restoreFocusAfterModalClose(opener);
    expect(document.activeElement).toBe(byId('main'));

    byId('main').blur();
    restoreFocusAfterModalClose(null);
    expect(document.activeElement).toBe(byId('main'));
  });

  it('waits while the closing dialog still holds focus and finishes once it unmounts, without frames', async () => {
    mount(
      '<main tabindex="-1" id="main"><button id="opener">Open</button></main>' +
        '<div data-ui="dialog" id="dialog"><input id="search" /></div>',
    );
    byId('search').focus();
    restoreFocusAfterModalClose(byId('opener'));
    expect(document.activeElement).toBe(byId('search'));

    byId('dialog').remove();
    await waitFor(() => {
      expect(document.activeElement).toBe(byId('opener'));
    });
  });

  it('waits until the page behind the dialog is no longer aria-hidden', async () => {
    mount(
      '<div id="page" aria-hidden="true"><main tabindex="-1" id="main"><button id="opener">Open</button></main></div>',
    );
    restoreFocusAfterModalClose(byId('opener'));
    expect(document.activeElement).toBe(document.body);

    byId('page').removeAttribute('aria-hidden');
    await waitFor(() => {
      expect(document.activeElement).toBe(byId('opener'));
    });
  });

  it('leaves focus alone when it already sits on a real element outside a dialog', () => {
    mount(
      '<main tabindex="-1" id="main"><button id="opener">Open</button><button id="other">Other</button></main>',
    );
    byId('other').focus();
    restoreFocusAfterModalClose(byId('opener'));
    expect(document.activeElement).toBe(byId('other'));
  });

  it('does not run a late restore over focus the user moved on after a key press', async () => {
    mount(
      '<main tabindex="-1" id="main"><button id="opener">Open</button><button id="other">Other</button></main>' +
        '<div data-ui="dialog" id="dialog"><input id="search" /></div>',
    );
    byId('search').focus();
    restoreFocusAfterModalClose(byId('opener'));

    // The user presses a key, then focus lands on another control, then the dialog is gone.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    byId('dialog').remove();
    byId('other').focus();
    await new Promise((resolve) => window.setTimeout(resolve, 150));
    expect(document.activeElement).toBe(byId('other'));
  });

  it('lets a newer restore supersede a pending one', async () => {
    mount(
      '<main tabindex="-1" id="main"><button id="first">First</button><button id="second">Second</button></main>' +
        '<div data-ui="dialog" id="dialog"><input id="search" /></div>',
    );
    byId('search').focus();
    restoreFocusAfterModalClose(byId('first'));
    restoreFocusAfterModalClose(byId('second'));

    byId('dialog').remove();
    await waitFor(() => {
      expect(document.activeElement).toBe(byId('second'));
    });
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    expect(document.activeElement).toBe(byId('second'));
  });

  it('moves focus to <main> for a navigating close even when another element holds focus', () => {
    mount('<main tabindex="-1" id="main"><button id="opener">Open</button></main>');
    byId('opener').focus();
    restoreFocusAfterModalClose(null);
    expect(document.activeElement).toBe(byId('main'));
  });

  it('captures the opener before a child dialog steals focus when useRestoreFocus omits opener', async () => {
    function AutoFocusDialogChild() {
      const dialogRef = useRef<HTMLDivElement | null>(null);
      useLayoutEffect(() => {
        // Mimics React Aria FocusScope moving focus into the dialog before parent effects run.
        dialogRef.current?.focus();
      }, []);
      return createElement(
        'div',
        {
          ref: dialogRef,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'data-ui': 'dialog',
        },
        'Dialog content',
      );
    }

    function Harness() {
      const [open, setOpen] = useState(false);
      useRestoreFocus(open);
      return createElement(
        'main',
        { tabIndex: -1 },
        createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              setOpen(true);
            },
          },
          'Trigger',
        ),
        createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              setOpen(false);
            },
          },
          'Close',
        ),
        open ? createElement(AutoFocusDialogChild) : null,
      );
    }

    render(createElement(Harness));
    const trigger = screen.getByRole('button', { name: 'Trigger' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    act(() => {
      trigger.click();
    });
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);

    // Unmount dialog without FocusScope restoring focus: focus falls to body, and useRestoreFocus
    // must restore it to the trigger button (not <main>).
    act(() => {
      screen.getByRole('button', { name: 'Close' }).click();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });
});
