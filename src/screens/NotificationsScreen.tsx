import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { colors } from '../config';
import { errorMessage } from '../api/client';
import { portalPage } from '../portal/client';
import { dateTime } from '../portal/context';
import { useUnread } from '../notifications/unread';
import { showAlert } from '../shared/alert';

/**
 * Notifications — the portal's page (Pages/Notifications/Index.jsx), from the
 * portal's own controller: opening it marks what was unread as read, the ones
 * that were unread show "New", and tapping one opens what it is about.
 */

type Row = { id: number; subject: string; body: string; created_at: string; payload?: { url?: string } | null };

/** Where a notification's portal link goes in the app. Anything with no screen here is just read. */
function routeFor(url?: string): [string, Record<string, unknown>?] | null {
  if (!url) return null;
  const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  const id = (re: RegExp) => Number(path.match(re)?.[1]);
  if (id(/^\/shipments\/(\d+)/)) return ['ShipmentDetail', { id: id(/^\/shipments\/(\d+)/) }];
  if (path === '/shipments/outbound') return ['Main', { screen: 'Outbound' }];
  if (path.startsWith('/shipments')) return ['Main', { screen: 'Inbound' }];
  if (id(/^\/invoices\/(\d+)/)) return ['InvoiceDetail', { id: id(/^\/invoices\/(\d+)/) }];
  if (path.startsWith('/invoices')) return ['Invoices'];
  if (id(/^\/payments\/(\d+)/)) return ['PaymentDetail', { id: id(/^\/payments\/(\d+)/) }];
  if (path.startsWith('/payments')) return ['Payments'];
  if (id(/^\/products\/(\d+)/)) return ['ProductDetail', { id: id(/^\/products\/(\d+)/) }];
  if (path.startsWith('/tasks')) return ['TaskList'];
  return null;
}

export function NotificationsScreen() {
  const nav = useNavigation<any>();
  const { clear, refresh } = useUnread();
  const [rows, setRows] = useState<Row[]>([]);
  const [newIds, setNewIds] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  const load = useCallback(async (p = 1) => {
    try {
      const data: any = await portalPage('/notifications', { page: p });
      const list: Row[] = data.notifications?.data || [];
      setRows((prev) => (p === 1 ? list : [...prev, ...list]));
      // Only the first visit marks things read, so later pages add nothing new.
      if (p === 1) setNewIds(new Set<number>(data.newIds || []));
      setPage(p);
      setLastPage(Number(data.notifications?.last_page) || 1);
      clear();
    } catch (e: any) {
      showAlert('Could not load notifications', errorMessage(e));
    }
  }, [clear]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    load(1).finally(() => { setLoading(false); refresh(); });
  }, [load, refresh]));

  const open = (n: Row) => {
    const target = routeFor(n.payload?.url);
    if (target) nav.navigate(target[0], target[1]);
  };

  if (loading && rows.length === 0) {
    return <View style={styles.center}><ActivityIndicator color={colors.navy} /></View>;
  }

  return (
    <FlatList
      style={styles.wrap}
      data={rows}
      keyExtractor={(n) => String(n.id)}
      contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={async () => { setLoading(true); await load(1); setLoading(false); }} />}
      ListHeaderComponent={newIds.size > 0 ? <Text style={styles.muted}>{newIds.size} new since you last looked</Text> : null}
      ListEmptyComponent={<Text style={styles.muted}>No notifications yet.</Text>}
      onEndReachedThreshold={0.4}
      onEndReached={async () => {
        if (more || page >= lastPage) return;
        setMore(true);
        await load(page + 1);
        setMore(false);
      }}
      ListFooterComponent={more ? <ActivityIndicator color={colors.navy} style={{ marginTop: 12 }} /> : null}
      renderItem={({ item: n }) => {
        const fresh = newIds.has(n.id);
        return (
          <Pressable onPress={() => open(n)} style={[styles.row, fresh && styles.rowNew]}>
            <View style={styles.top}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                {fresh && <View style={styles.newBadge}><Text style={styles.newText}>New</Text></View>}
                <Text style={[styles.subject, fresh && { fontWeight: '800' }]} numberOfLines={2}>{n.subject}</Text>
              </View>
              <Text style={styles.when}>{dateTime(n.created_at)}</Text>
            </View>
            {n.body ? <Text style={styles.body}>{n.body}</Text> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  muted: { color: colors.muted, marginBottom: 10 },
  row: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 8, gap: 4 },
  rowNew: { borderColor: colors.success, backgroundColor: colors.successBg },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  subject: { color: colors.navy, fontWeight: '600', flexShrink: 1 },
  when: { color: colors.muted, fontSize: 11 },
  body: { color: colors.inkSoft, fontSize: 13 },
  newBadge: { backgroundColor: colors.success, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  newText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
