import { splitUnitTokens } from '../format';

/**
 * Renders formatted nutrition text with each number+unit token (for example "P 11 g", "303 kcal",
 * "148 g P") inside a `whitespace-nowrap` span so units never split from their numbers across
 * wrapped lines while preserving plain ASCII spaces in DOM `textContent`.
 */
export function NoBreakUnits({ text }: { readonly text: string }) {
  const parts = splitUnitTokens(text);
  return (
    <>
      {parts.map((part, index) =>
        part.nowrap ? (
          <span key={index} className="whitespace-nowrap">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
