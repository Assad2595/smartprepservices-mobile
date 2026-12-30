import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { errorMessage } from '../api/client';
import { PickerField } from '../shared/ui';
import { DateBox } from '../shared/DateBox';
import { showAlert } from '../shared/alert';
import { portalAction, portalPage } from '../portal/client';
import { Badge, Btn, Field, Muted, NumField, Panel, Row } from '../portal/ui';

/**
 * Edit shipment — the portal's edit page (Pages/Shipments/Edit.jsx), saved
 * through the portal's own update, so the same corrections are allowed and
 * every change is recorded on the timeline the same way.
 */
export function ShipmentEditScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const id = route.params?.id;
  const { user } = useAuth();
  const staff = Boolean(user?.isInternal ?? true);
  const [page, setPage] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portalPage(`/shipments/${id}/edit`).then((p: any) => {
      const s = p.shipment;
      setPage(p);
      setData({
        company_id: s.company_id || '',
        expected_arrival: s.expected_arrival ? String(s.expected_arrival).slice(0, 10) : '',
        carrier_name: s.carrier_name || '',
        tracking_number: s.tracking_number || '',
        amazon_shipment_id: s.amazon_shipment_id || '',
        is_pickup: s.is_pickup ? 1 : 0,
        company_suite_id: s.company_suite_id || '',
        shipping_method: s.shipping_method || '',
        shipping_cost: s.shipping_cost ?? '',
        notes: s.notes || '',
        items: (s.items || []).map((i: any) => ({ id: i.id, product_id: i.product_id, qty_expected: i.qty_expected ?? 1, qty_received: i.qty_received ?? 0, qty_damaged: i.qty_damaged ?? 0 })),
      });
      nav.setOptions({ title: `Edit ${s.reference_code}` });
    }).catch((e) => setError(errorMessage(e)));
  }, [id, nav]);

  if (!page || !data) {
    return <View style={styles.center}>{error ? <Text style={{ color: colors.danger }}>{error}</Text> : <ActivityIndicator color={colors.navy} />}</View>;
  }

  const shipment = page.shipment;
  const isForwarding = shipment.service_type === 'receiving_forwarding';
  const isOutbound = shipment.direction === 'outbound';
  const set = (k: string, v: any) => setData((d: any) => ({ ...d, [k]: v }));
  const setItem = (index: number, patch: any) => setData((d: any) => ({ ...d, items: d.items.map((it: any, i: number) => (i === index ? { ...it, ...patch } : it)) }));
  const isLocked = (item: any) => isOutbound || (!staff && (Boolean(item.received_at) || Number(item.qty_received) > 0));
  const company = (page.companies || []).find((c: any) => String(c.id) === String(data.company_id)) || null;
  const balance = Number(company?.balance);

  const productsNote = isOutbound
    ? 'These units were taken from stock when the shipment was created, so they cannot be changed here. To send a different quantity, cancel this shipment and create a new one.'
    : staff ? 'Expected, received and damaged can be corrected at any status — every change is recorded on the timeline.' : null;

  const save = async () => {
    setBusy(true);
    const result = await portalAction('put', `/shipments/${shipment.id}`, data);
    setBusy(false);
    if (!result.ok) { showAlert('Not saved', result.message); return; }
    nav.goBack();
  };

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={{ padding: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Edit shipment {shipment.reference_code}</Text>
      <Muted style={{ marginBottom: 12 }}>{isForwarding ? 'Receiving & Forwarding' : 'Amazon Prep'}{company ? ` · ${company.name}` : ''}</Muted>

      <Panel title="Products">
        {productsNote ? <Muted>{productsNote}</Muted> : null}
        {(shipment.items || []).length === 0 && <Muted>No products on this shipment.</Muted>}
        {(shipment.items || []).map((item: any, index: number) => {
          const locked = isLocked(item);
          const row = data.items[index] || {};
          return (
            <View key={item.id} style={styles.line}>
              {locked ? <Text style={styles.name}>{item.product?.title || '—'}</Text> : (
                <PickerField label="Product" value={row.product_id}
                  options={(page.products || []).map((pr: any) => ({ value: pr.id, label: pr.sku ? `${pr.title} (${pr.sku})` : pr.title }))}
                  onChange={(v) => setItem(index, { product_id: v })} />
              )}
              <Row>
                {locked ? <Muted>{isOutbound ? 'Units' : 'Expected'} {item.qty_expected}</Muted>
                  : <NumField label="Expected" value={row.qty_expected} onChange={(v) => setItem(index, { qty_expected: v })} style={{ width: 100 }} />}
                {!isOutbound && (staff
                  ? <NumField label="Received" value={row.qty_received ?? 0} onChange={(v) => setItem(index, { qty_received: v })} style={{ width: 100 }} />
                  : <Muted>Received {item.qty_received ?? 0}</Muted>)}
                {staff && <NumField label="Damaged" value={row.qty_damaged ?? 0} onChange={(v) => setItem(index, { qty_damaged: v })} style={{ width: 100 }} />}
              </Row>
            </View>
          );
        })}
      </Panel>

      <Panel title="Details">
        {isOutbound ? <Muted>Company: {company?.name || '—'}</Muted> : (
          <PickerField label="Company" value={data.company_id} options={(page.companies || []).map((c: any) => ({ value: c.id, label: c.name }))} onChange={(v) => set('company_id', v)} />
        )}
        {company && !Number.isNaN(balance) && <Badge tone={balance < 0 ? 'bad' : balance === 0 ? 'warn' : 'good'} label={`Balance ${balance < 0 ? '−' : ''}$${Math.abs(balance).toFixed(2)}`} />}
        <Text style={styles.label}>Expected arrival</Text>
        <DateBox value={data.expected_arrival} onChange={(v) => set('expected_arrival', v)} placeholder="Expected arrival" />
        {isForwarding ? (
          <>
            <PickerField label="Suite" value={data.company_suite_id} options={(page.suites || []).map((s: any) => ({ value: s.id, label: s.suite_number }))} onChange={(v) => set('company_suite_id', v ?? '')} />
            <PickerField label="Carrier" value={data.carrier_name || null} options={(page.couriers || []).map((c: string) => ({ value: c, label: c }))} onChange={(v) => set('carrier_name', v ?? '')} />
            <Field label="Tracking number" value={data.tracking_number} maxLength={64} autoCapitalize="characters" onChangeText={(v) => set('tracking_number', v)} />
            <Field label="Shipping method" value={data.shipping_method} maxLength={100} onChangeText={(v) => set('shipping_method', v)} />
            <NumField label="Shipping cost" decimal value={data.shipping_cost} onChange={(v) => set('shipping_cost', v)} />
          </>
        ) : (
          <>
            <Field label="Carrier" value={data.carrier_name} maxLength={100} onChangeText={(v) => set('carrier_name', v)} />
            <Field label="Tracking number" value={data.tracking_number} maxLength={64} autoCapitalize="characters" onChangeText={(v) => set('tracking_number', v)} />
            <Field label="Amazon shipment ID" value={data.amazon_shipment_id} maxLength={50} autoCapitalize="characters" onChangeText={(v) => set('amazon_shipment_id', v)} />
          </>
        )}
        {isOutbound && (
          <Btn kind={data.is_pickup ? 'primary' : 'outline'} icon={data.is_pickup ? 'checkbox' : 'square-outline'} title="Self pickup from the warehouse"
            onPress={() => set('is_pickup', data.is_pickup ? 0 : 1)} />
        )}
        <Field label="Notes" multiline maxLength={2000} value={data.notes} onChangeText={(v) => set('notes', v)} />
        <Row>
          <Btn kind="primary" title="Save shipment" busy={busy} onPress={save} />
          <Btn title="Cancel" onPress={() => nav.goBack()} />
        </Row>
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { fontSize: 20, fontWeight: '800', color: colors.navy },
  line: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, gap: 8 },
  name: { fontWeight: '700', color: colors.navy },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
});
