/** The heading of a step or of the review: `h2` on iPhone, `h3` in the desktop pane (see headingLevel.ts). */
import { useContext, type ComponentPropsWithRef } from 'react';
import { SectionHeadingLevelContext } from './headingLevel';

export function SectionHeading(props: ComponentPropsWithRef<'h2'>) {
  const level = useContext(SectionHeadingLevelContext);
  return level === 3 ? <h3 {...props} /> : <h2 {...props} />;
}
