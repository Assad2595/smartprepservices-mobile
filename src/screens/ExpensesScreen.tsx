import React, { useCallback, useLayoutEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { portalPage } from '../portal/client';
import { dateLabel, money } from '../shared/format';
import { Card, Chip, HeaderAction, SearchInput } from '../shared/ui';

/**
 * The warehouse's own costs, as on the portal's Expenses page (the same page
 * data through /api/portal). Totals are one per currency, never added up.
 */
export function ExpensesScreen() {
  const nav = useNavigation<any>();
  const { can } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const page = await portalPage('/expenses', { search: search || undefined });
      setItems(page?.expenses || []);
      setTotals(page?.totals || {});
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, [search]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useLayoutEffect(() => {
    nav.setOptions({
      headerRight: () => (can('expenses.create') ? <HeaderAction title="+ New" onPress={() => nav.navigate('ExpenseForm')} /> : null),
    });
  }, [nav, can]);

  const totalText = Object.entries(totals).map(([currency, total]) => money(total, currency)).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <SearchInput value={search} onChangeText={setSearch} onSubmit={load} placeholder="Description or notes…" />
      {loaded && items.length > 0 && (
        <Text style={styles.summary}>{items.length} expense{items.length === 1 ? '' : 's'} · {totalText}</Text>
      )}
      <FlatList
        contentContainerStyle={{ padding: 16, paddingTop: 4 }}
        data={items}
        keyExtractor={(i) => String(i.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={loaded ? <Text style={styles.empty}>No expenses</Text> : null}
        renderItem={({ item }) => (
          <Card onPress={can('expenses.edit') ? () => nav.navigate('ExpenseForm', { id: item.id }) : undefined}>
            <View style={styles.top}>
              <Text style={styles.name} numberOfLines={2}>{item.description}</Text>
              <Text style={styles.amount}>{money(item.amount, item.currency)}</Text>
            </View>
            <Text style={styles.meta}>
              {[dateLabel(item.spent_at), item.created_by?.name ? `Added by ${item.created_by.name}` : null].filter(Boolean).join(' · ')}
            </Text>
            <View style={styles.chips}>
              {!!item.category?.name && <Chip label={item.category.name} tone="muted" />}
              {!!item.shipment?.reference_code && <Chip label={item.shipment.reference_code} tone="default" />}
              {!!item.proof_file && <Chip label="PROOF" tone="success" />}
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, fontWeight: '700', color: colors.navy },
  amount: { fontWeight: '800', color: colors.navy },
  meta: { color: colors.muted, marginTop: 4, fontSize: 12 },
  chips: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  summary: { color: colors.muted, fontSize: 12, paddingHorizontal: 16, paddingBottom: 2 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40 },
});
