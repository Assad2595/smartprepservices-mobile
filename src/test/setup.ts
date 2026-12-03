import { Alert } from 'react-native';
import { api } from '../api/client';
import { resetNavigation } from './navigation';
import { setPermissions } from './auth';

// Every test gets a stand-in navigator, signed-in user and server, set per
// test through the helpers in this folder (navigation.ts, auth.ts).
jest.mock('@react-navigation/native', () => require('./navigation').mockNavigation);
jest.mock('../auth/AuthContext', () => ({ useAuth: () => require('./auth').auth }));
jest.mock('../api/client', () => ({
  ...jest.requireActual('../api/client'),
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  appendFile: jest.fn(async (form: FormData, field: string) => form.append(field, 'FILE')),
}));

// Icons load native fonts, which tests do not have: each icon becomes a plain
// element carrying its name instead.
jest.mock('@expo/vector-icons/Ionicons', () => {
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => require('react').createElement(Text, null, `icon:${name}`);
});

// Dialogs are recorded rather than shown (see auth.ts: lastAlert / pressAlertButton).
jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

beforeEach(() => {
  jest.clearAllMocks();
  // Responses too, so one test's stubbed reply never answers the next.
  Object.values(api as unknown as Record<string, jest.Mock>).forEach((m) => m.mockReset());
  resetNavigation();
  setPermissions([]);
});
