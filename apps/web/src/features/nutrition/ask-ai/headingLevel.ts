/**
 * The level of the step and review headings. The page title is the `h1` on iPhone and an `h2` in the
 * desktop pane (the diary column owns the `h1`), so the steps and the review sit one level below it:
 * `h2` on iPhone, `h3` in the pane. A context spares PhotoStep, AskSteps and PasteStep a prop each; `SectionHeading` reads it.
 */
import { createContext } from 'react';

export type SectionHeadingLevel = 2 | 3;

export const SectionHeadingLevelContext = createContext<SectionHeadingLevel>(2);
