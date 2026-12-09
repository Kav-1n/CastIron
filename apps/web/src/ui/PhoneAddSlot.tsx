/**
 * The slot for the phone "+" in a tab's title row (NAV-A P9). The "+" and its Add sheet live in `src/app`, which
 * features may not import (ARCHITECTURE §2.1), so the shell passes the element in through this context and a page
 * header reads it with {@link usePhoneAddSlot}. Without a provider (unit tests, a page outside the shell) the slot is
 * empty, and the header shows no "+".
 */
import { createContext, useContext, type ReactNode } from 'react';

/** The phone "+" element (`PHONE_ADD_MENU` in `src/app`), provided by the shell around its routes. */
export const PhoneAddSlotContext = createContext<ReactNode>(null);

/** The phone "+" to put in a title row's status slot (with `statusHideOnDesktop`), or `null` when there is none. */
export function usePhoneAddSlot(): ReactNode {
  return useContext(PhoneAddSlotContext);
}
