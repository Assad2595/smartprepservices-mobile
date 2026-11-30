import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../../config';
import { PickerField } from '../../shared/ui';
import { portalAction } from '../client';
import { bundleLines, unitsInBundles } from '../bundles';
import { useShipment } from '../context';
import { openSigned } from '../files';
import { Badge, Btn, Muted, NumField, Panel, Row, useActions } from '../ui';

/**
 * The portal's Box details: every box with its size, weight and what is in
 * it, saved together (ShipmentController::saveBoxes), which checks the boxes
 * hold exactly the units to pack — each bundle counting as one unit, the way
 * Amazon receives it. Read-only for anyone who cannot pack.
 */

const DIM_FIELDS: [key: 'length_in' | 'width_in' | 'height_in' | 'weight_lb', label: string][] = [
  ['length_in', 'Length (in)'], ['width_in', 'Width (in)'], ['height_in', 'Height (in)'], ['weight_lb', 'Weight (lb)'],
];

function ExportLinks({ shipmentId, reference }: { shipmentId: number; reference: string }) {
  return (
    <Row gap={6}>
      <Btn icon="document-text-outline" title="CSV" onPress={() => openSigned(`/portal/shipments/${shipmentId}/boxes/export/csv`, `${reference}-boxes.csv`, 'text/csv')} />
      <Btn icon="document-outline" title="PDF" onPress={() => openSigned(`/portal/shipments/${shipmentId}/boxes/export/pdf`, `${reference}-boxes.pdf`, 'application/pdf')} />
    </Row>
  );
}

export function BoxDetails() {
  const { page, shipment, flags } = useShipment();
  const { run } = useActions();
  const isForwarding = flags.isForwarding;
  const canPack = flags.canPack && !flags.awaitingStock;
  const items = shipment.items || [];

  const newBoxService = (page.services || []).find((sv: any) => sv.code === 'NEW_BOX') || null;
  const boxTypes: any[] = newBoxService?.pricing_rules || [];
  const dimsOf = (rule: any) => (rule && (rule.max_length_in || rule.max_width_in || rule.max_height_in)
    ? { length_in: Number(rule.max_length_in) || '', width_in: Number(rule.max_width_in) || '', height_in: Number(rule.max_height_in) || '' }
    : null);
  const typeLabel = (rule: any) => {
    const d = dimsOf(rule);
    return `${rule.name || 'Standard'}${d ? ` — ${d.length_in}×${d.width_in}×${d.height_in} in` : ''} — $${Number(rule.unit_price || 0).toFixed(2)}`;
  };

  // What goes in the boxes: each product's single units, and each bundle as one unit.
  const bundleRows = bundleLines(shipment.requested_services || []);
  const toPackOf = (si: any) => Math.max(0, (Number(si.qty_received) || 0) - unitsInBundles(bundleRows, si.product_id));
  const packRows = useMemo(() => [
    ...items.filter((si: any) => bundleRows.length === 0 || toPackOf(si) > 0)
      .map((si: any) => ({ key: `p${si.id}`, shipment_item_id: si.id, label: si.product?.title || `Item #${si.id}`, toPack: toPackOf(si), bundle: false })),
    ...bundleRows.map((sv: any) => ({ key: `b${sv.id}`, bundle_line_id: sv.id, label: sv.options.bundle.name, toPack: Number(sv.quantity) || 0, bundle: true })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [shipment]);
  const received = packRows.reduce((sum, r) => sum + r.toPack, 0);
  const showNames = isForwarding || packRows.length > 1;

  const itemsFor = (box: any) => packRows.map((row: any) => ({
    key: row.key,
    shipment_item_id: row.shipment_item_id,
    bundle_line_id: row.bundle_line_id,
    quantity: (box?.items || [])
      .filter((ci: any) => (row.bundle_line_id ? ci.shipment_service_id === row.bundle_line_id : ci.shipment_item_id === row.shipment_item_id))
      .reduce((s2: number, ci: any) => s2 + (Number(ci.quantity) || 0), 0) || '',
  }));
  const existing = useMemo(() => (shipment.boxes || []).map((c: any) => ({
    length_in: Number(c.length_in) || '',
    width_in: Number(c.width_in) || '',
    height_in: Number(c.height_in) || '',
    weight_lb: Number(c.weight_lb) || '',
    is_new_box: Boolean(c.is_new_box),
    new_box_rule_id: !isForwarding && c.is_new_box && c.pricing_rule_id ? c.pricing_rule_id : '',
    box_rate: c.box_rate !== null && c.box_rate !== undefined ? Number(c.box_rate) : '',
    items: itemsFor(c),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [shipment]);
  const blank = () => ({ length_in: '', width_in: '', height_in: '', weight_lb: '', is_new_box: false, new_box_rule_id: '', box_rate: '', items: itemsFor(null) });

  const [boxes, setBoxes] = useState<any[]>(existing.length ? existing : [blank()]);
  const [busy, setBusy] = useState(false);
  // A save reloads the page: start again from what is saved.
  useEffect(() => { setBoxes(existing.length ? existing : [blank()]); }, [existing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (items.length === 0) return null;

  if (!canPack) {
    return (
      <Panel title={isForwarding ? 'Master boxes' : 'Boxes'} right={(shipment.boxes || []).length > 0 ? <ExportLinks shipmentId={shipment.id} reference={shipment.reference_code} /> : undefined}>
        {(shipment.boxes || []).length === 0 ? (
          <Muted>The warehouse has not {isForwarding ? 'consolidated' : 'packed'} this shipment yet.</Muted>
        ) : shipment.boxes.map((c: any) => (
          <View key={c.id} style={st.box}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={st.name}>Box #{c.box_number}</Text>
              {isForwarding
                ? <Muted>{c.box_rate ? `$${c.box_rate}` : '—'}{c.pricing_rule?.name ? ` · ${c.pricing_rule.name}` : ''}</Muted>
                : <Badge tone={c.is_new_box ? 'info' : 'neutral'} label={c.is_new_box ? 'New' : 'Reused'} />}
            </Row>
            <Muted>{Number(c.length_in)} × {Number(c.width_in)} × {Number(c.height_in)} in · {Number(c.weight_lb)} lb</Muted>
            {(c.items || []).map((ci: any) => (
              <Muted key={ci.id}>{(c.items || []).length > 1 ? `${ci.product?.title || bundleRows.find((sv: any) => sv.id === ci.shipment_service_id)?.options.bundle.name || 'Item'}: ` : ''}{ci.quantity}{ci.shipment_service_id ? ' (bundle)' : ''}</Muted>
            ))}
          </View>
        ))}
      </Panel>
    );
  }

  const packed = boxes.reduce((sum, b) => sum + b.items.reduce((s2: number, it: any) => s2 + (Number(it.quantity) || 0), 0), 0);
  const balanced = received > 0 && packed === received;
  const dirty = JSON.stringify(boxes) !== JSON.stringify(existing);
  const isPositive = (v: any) => v !== '' && Number(v) > 0;
  const allPositive = boxes.every((b) => DIM_FIELDS.every(([f]) => isPositive(b[f])) && b.items.some((it: any) => Number(it.quantity) > 0));

  const setBox = (index: number, patch: any) => setBoxes((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const setItemQty = (index: number, key: string, value: any) => setBoxes((prev) => prev.map((b, i) => (i === index
    ? { ...b, items: b.items.map((it: any) => (it.key === key ? { ...it, quantity: value } : it)) } : b)));
  const setCount = (n: number | '') => {
    if (n === '') return;
    const count = Math.max(1, Math.min(Number(n) || 1, 200));
    setBoxes((prev) => Array.from({ length: count }, (_, i) => prev[i] || blank()));
  };
  const duplicate = (index: number) => setBoxes((prev) => prev.length >= 200 ? prev
    : [...prev.slice(0, index + 1), { ...prev[index], items: prev[index].items.map((it: any) => ({ ...it })) }, ...prev.slice(index + 1)]);
  const remove = (index: number) => setBoxes((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));

  const save = async () => {
    setBusy(true);
    await run(portalAction('put', `/shipments/${shipment.id}/boxes`, {
      boxes: boxes.map((b) => ({ ...b, items: b.items.filter((it: any) => Number(it.quantity) > 0) })),
    }));
    setBusy(false);
  };

  return (
    <Panel title={isForwarding ? 'Consolidation details' : 'Box details'} right={<Badge tone={balanced ? 'good' : 'neutral'} label={`${packed} of ${received} units packed`} />}>
      {existing.length > 0 && <ExportLinks shipmentId={shipment.id} reference={shipment.reference_code} />}
      {received === 0 && <Muted>Record the received quantity before {isForwarding ? 'consolidating' : 'packing boxes'}.</Muted>}
      <NumField label="Total no. of boxes" value={boxes.length} onChange={setCount} style={{ width: 150 }} />

      {boxes.map((box, index) => (
        <View key={index} style={st.box}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={st.name}>Box #{index + 1}</Text>
            <Row gap={6}>
              <Btn icon="copy-outline" title="Copy" disabled={boxes.length >= 200} onPress={() => duplicate(index)} />
              <Btn kind="danger" icon="trash-outline" disabled={boxes.length <= 1} onPress={() => remove(index)} />
            </Row>
          </Row>
          <Row>
            {DIM_FIELDS.map(([field, label]) => (
              <NumField key={field} label={label} decimal value={box[field]} onChange={(v) => setBox(index, { [field]: v })} style={{ width: '46%' }} />
            ))}
          </Row>
          <Text style={st.label}>{isForwarding ? 'Contents' : 'Units in box'}</Text>
          {box.items.map((it: any) => {
            const row = packRows.find((r) => r.key === it.key);
            return (
              <Row key={it.key}>
                {showNames && <Text style={st.itemName} numberOfLines={1}>{row?.label}{row?.bundle ? ' (bundle)' : ''}</Text>}
                <NumField value={it.quantity} onChange={(v) => setItemQty(index, it.key, v)} style={{ width: 90 }} />
              </Row>
            );
          })}
          {index === boxes.length - 1 && packRows.map((row) => {
            const allocated = boxes.reduce((sum, b) => sum + Number(b.items.find((x: any) => x.key === row.key)?.quantity || 0), 0);
            const remaining = row.toPack - allocated;
            if (remaining === 0) return null;
            return <Text key={`rem-${row.key}`} style={[st.small, remaining < 0 && { color: colors.danger }]}>{showNames ? `${row.label}: ` : ''}{remaining > 0 ? `${remaining} left to pack` : `${Math.abs(remaining)} too many`}</Text>;
          })}
          {isForwarding ? (
            <NumField label="Rate override" decimal placeholder="auto" value={box.box_rate} onChange={(v) => setBox(index, { box_rate: v })} style={{ width: 140 }} />
          ) : (
            <View style={{ gap: 6 }}>
              <Row>
                <Switch value={Boolean(box.is_new_box)} onValueChange={(on) => {
                  if (on && boxTypes.length === 1 && !box.new_box_rule_id) {
                    setBox(index, { is_new_box: true, new_box_rule_id: boxTypes[0].id, ...(dimsOf(boxTypes[0]) || {}) });
                  } else {
                    setBox(index, { is_new_box: on, new_box_rule_id: on ? box.new_box_rule_id : '' });
                  }
                }} />
                <Text style={st.label}>New box</Text>
              </Row>
              {box.is_new_box && boxTypes.length > 0 && (
                <PickerField label="Box type" value={box.new_box_rule_id || null} placeholder="Box type…"
                  options={boxTypes.map((r) => ({ value: r.id, label: typeLabel(r) }))}
                  onChange={(v) => {
                    const rule = boxTypes.find((r) => r.id === Number(v)) || null;
                    setBox(index, { new_box_rule_id: rule ? rule.id : '', ...(dimsOf(rule) || {}) });
                  }} />
              )}
            </View>
          )}
        </View>
      ))}

      {isForwarding && <Muted>Leave the rate blank to price each box automatically from its size (Pricing → Master Box). Only a box larger than every size band needs a rate entered by hand.</Muted>}
      {bundleRows.length > 0 && <Muted>A bundle counts as one unit, the way Amazon receives it.</Muted>}
      {!allPositive && <Text style={[st.small, { color: colors.danger }]}>Every dimension and weight must be greater than zero, and each box needs at least one product in it.</Text>}
      {allPositive && !balanced && received > 0 && <Muted>{packed > received ? `${packed - received} more units in boxes than there are to pack.` : `${received - packed} units still to pack.`}</Muted>}
      <Btn kind="primary" title={isForwarding ? 'Save consolidation' : 'Save box details'} busy={busy} disabled={!dirty || !balanced || !allPositive} onPress={save} />
    </Panel>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: colors.surface },
  name: { fontWeight: '800', color: colors.navy },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  itemName: { flex: 1, fontSize: 13, color: colors.inkSoft },
  small: { fontSize: 12, color: colors.muted },
});
