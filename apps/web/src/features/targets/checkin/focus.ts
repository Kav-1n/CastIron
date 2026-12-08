/**
 * Moves keyboard and screen-reader focus to the heading of the page a check-in action navigated to. The Shell focuses
 * `<main>` on every route change; this runs after it, so the heading (not the landmark) is where the user lands.
 */
const MAX_FRAMES = 180;

export function focusPageHeading(options: { readonly notTitled: string }): void {
  if (typeof window === 'undefined') return;
  let frames = 0;
  const settle = (heading: HTMLElement, remaining: number) => {
    if (document.activeElement !== heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (remaining > 0)
      requestAnimationFrame(() => {
        settle(heading, remaining - 1);
      });
  };
  const poll = () => {
    const heading = document.querySelector<HTMLElement>('main h1');
    if (heading !== null && heading.textContent.trim() !== options.notTitled) {
      // A few more frames: the Shell's own focus of `<main>` may land just after the first one.
      requestAnimationFrame(() => {
        settle(heading, 3);
      });
      return;
    }
    frames += 1;
    if (frames < MAX_FRAMES) requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}
