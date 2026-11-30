import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '../api/client';

/**
 * Push notifications, through Firebase Cloud Messaging (free).
 *
 * After sign-in (and on every launch) the app asks permission, gets this
 * phone's FCM token and sends it to the portal (POST /device-tokens); the
 * portal pushes to it for the events switched on under Notification
 * templates. Signing out removes it, so the phone stops getting that
 * person's alerts.
 *
 * Needs android/app/google-services.json from the Firebase project. Without
 * it the build still works and this quietly does nothing.
 */

/** Must match PushNotificationService::ANDROID_CHANNEL on the portal. */
const CHANNEL_ID = 'default';

let registeredToken: string | null = null;
let tokenListener: Notifications.Subscription | null = null;

// A push that arrives while the app is open is shown as a banner too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function send(token: string) {
  await api.post('/device-tokens', { token, platform: Platform.OS });
  registeredToken = token;
}

/** Ask permission and register this phone with the portal. Never throws. */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Shipments and tasks',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') return;

    const { data: token } = await Notifications.getDevicePushTokenAsync();
    await send(String(token));

    // Firebase occasionally replaces a phone's token; follow it.
    tokenListener ??= Notifications.addPushTokenListener(({ data }) => {
      send(String(data)).catch(() => undefined);
    });
  } catch (e) {
    // Most likely no google-services.json in this build, or no signal.
    console.warn('Push notifications unavailable:', (e as Error)?.message);
  }
}

/** Before signing out, while the session still works. Never throws. */
export async function unregisterPush(): Promise<void> {
  tokenListener?.remove();
  tokenListener = null;
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try {
    await api.post('/device-tokens/remove', { token });
  } catch {
    // The portal also drops tokens Firebase reports as dead.
  }
}

/** The shipment a tapped notification is about, if any. */
export function shipmentIdFrom(response: Notifications.NotificationResponse | null | undefined): number | null {
  if (!response) return null;
  const request = response.notification.request;
  const data: Record<string, unknown> = {
    ...((request.trigger as any)?.remoteMessage?.data ?? {}),
    ...(request.content.data ?? {}),
  };
  const id = Number(data.shipment_id);
  return Number.isInteger(id) && id > 0 ? id : null;
}
