import { act } from '@testing-library/react-native';
import { Alert } from 'react-native';

let permissions: string[] = [];

/** The signed-in user's permissions for this test. */
export function setPermissions(next: string[]) {
  permissions = next;
}

export const auth = {
  can: (permission: string) => permissions.includes(permission),
};

/** The last dialog shown (Alert.alert), as [title, message, buttons]. */
export function lastAlert(): [string, string | undefined, { text?: string; onPress?: () => void }[] | undefined] {
  const calls = (Alert.alert as jest.Mock).mock.calls;
  if (calls.length === 0) throw new Error('No dialog was shown');
  return calls[calls.length - 1] as any;
}

/** Press a button on the last dialog shown — "Reset", "Delete"... */
export function pressAlertButton(text: string) {
  const button = lastAlert()?.[2]?.find((b) => b.text === text);
  if (!button) throw new Error(`No "${text}" button on the last dialog`);
  // Inside act(): the button starts work that updates the screen.
  act(() => {
    button.onPress?.();
  });
}
