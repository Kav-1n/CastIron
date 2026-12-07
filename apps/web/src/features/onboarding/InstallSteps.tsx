/** The two Home Screen steps (docs/design/content.md, Install). B8's Today card shows the same two lines. */
export function InstallSteps() {
  return (
    <ol className="m-0 flex list-none flex-col gap-2 p-0 text-[length:var(--text-base)] text-fg">
      <li>1. Tap Share in Safari&apos;s toolbar (or tap &#x22EF;, then Share).</li>
      <li>2. Choose Add to Home Screen, then tap Add.</li>
    </ol>
  );
}
