import React from 'react';
import { render } from '@testing-library/react-native';

/** The navigator every screen under test sees. */
export const nav = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  replace: jest.fn(),
  setOptions: jest.fn(),
};

let params: Record<string, unknown> = {};
let routeName = 'Screen';

/** The params the screen is opened with (route.params). */
export function setRouteParams(next: Record<string, unknown>) {
  params = next;
}

/** The route's name (route.name) — e.g. 'Inbound' or 'Outbound' for the shipment lists. */
export function setRouteName(next: string) {
  routeName = next;
}

export function resetNavigation() {
  params = {};
  routeName = 'Screen';
}

export const mockNavigation = {
  useNavigation: () => nav,
  useRoute: () => ({ name: routeName, params }),
  // On a real device this runs whenever the screen comes into view; here, on mount.
  useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect]),
};

/**
 * Render whatever the screen last put in the header's right-hand slot, and
 * return its queries. Throws when the screen set no header slot at all, so a
 * "no Edit button" check cannot pass just because the header was never set.
 */
export function renderHeaderRight() {
  const calls = nav.setOptions.mock.calls.filter(([o]) => o && typeof o.headerRight === 'function');
  if (calls.length === 0) throw new Error('The screen set no headerRight');
  const headerRight = calls[calls.length - 1][0].headerRight;
  return render(React.createElement(() => headerRight() ?? null));
}
