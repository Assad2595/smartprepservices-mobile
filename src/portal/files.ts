import * as FileSystem from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import { API_URL } from '../config';
import { getToken } from '../api/client';
import { showAlert } from '../shared/alert';

const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** A public file (storage URL): open it in the phone's viewer or browser. */
export function openUrl(url?: string) {
  if (url) Linking.openURL(url).catch(() => showAlert('Could not open', 'No app on this phone can open this file.'));
}

/**
 * A file the portal only gives to a signed-in user (box export): download it
 * with the session token, then hand it to the phone's viewer.
 */
export async function openSigned(apiPath: string, fileName: string, mimeType: string) {
  try {
    const token = await getToken();
    const target = `${FileSystem.cacheDirectory}${fileName}`;
    const result = await FileSystem.downloadAsync(`${API_URL}${apiPath}`, target, {
      headers: { Authorization: `Bearer ${token}`, Accept: mimeType },
    });
    if (result.status !== 200) throw new Error(`HTTP ${result.status}`);
    if (Platform.OS === 'android') {
      const contentUri = await FileSystem.getContentUriAsync(result.uri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: contentUri, type: mimeType, flags: FLAG_GRANT_READ_URI_PERMISSION });
    } else {
      await Linking.openURL(result.uri);
    }
  } catch (e: any) {
    showAlert('Could not open the file', e?.message || 'Try again.');
  }
}
