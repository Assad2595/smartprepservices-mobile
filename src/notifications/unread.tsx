import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Notifications from 'expo-notifications';
import { useNavigation } from '@react-navigation/native';
import { api } from '../api/client';
import { colors } from '../config';

/**
 * The bell and its unread count, as in the portal's top bar. The count comes
 * from the same in-app notifications the portal shows (GET /api/notifications),
 * refreshed every minute, when the app comes back to the front, and the moment
 * a push arrives; opening the Notifications screen marks them read.
 */

type Ctx = { unread: number; refresh: () => void; clear: () => void };
const UnreadContext = createContext<Ctx>({ unread: 0, refresh: () => undefined, clear: () => undefined });

export function UnreadProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const [unread, setUnread] = useState(0);
  const busy = useRef(false);
  const clear = useCallback(() => setUnread(0), []);

  const refresh = useCallback(async () => {
    if (!enabled || busy.current) return;
    busy.current = true;
    try {
      const res = await api.get('/notifications');
      setUnread(Number(res.data?.unread_count) || 0);
    } catch {
      // Offline or signed out: keep the last count.
    } finally {
      busy.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setUnread(0); return undefined; }
    refresh();
    const timer = setInterval(refresh, 60000);
    const app = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    const push = Notifications.addNotificationReceivedListener(() => refresh());
    return () => { clearInterval(timer); app.remove(); push.remove(); };
  }, [enabled, refresh]);

  const value = useMemo(() => ({ unread, refresh, clear }), [unread, refresh, clear]);
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

export function useUnread() {
  return useContext(UnreadContext);
}

/** The bell for a screen's header: opens Notifications, with the unread count on it. */
export function NotificationBell() {
  const nav = useNavigation<any>();
  const { unread } = useUnread();
  return (
    <Pressable onPress={() => nav.navigate('Notifications')} hitSlop={10} style={styles.bell} accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`}>
      <Ionicons name="notifications-outline" size={22} color="#F5F3EE" />
      {unread > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { paddingHorizontal: 6, marginRight: 8 },
  badge: { position: 'absolute', top: -4, right: -2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
