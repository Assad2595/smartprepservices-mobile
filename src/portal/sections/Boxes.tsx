import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../../config';
import { PickerField } from '../../shared/ui';
import { portalAction } from '../client';
import { bundleLines, packLines } from '../bundles';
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const packRows = useMemo(() => packLines(items, shipment.requested_services || []), [shipment]);
  const received = packRows.reduce((sum, r) => sum + r.toPack, 0);
  const showNames = isForwarding || packRows.length > 1;

  const lineFor = (row: any, quantity: any = '') => ({
    key: row.key,
    shipment_item_id: row.shipment_item_id,
    bundle_line_id: row.bundle_line_id,
    quantity,
  });
  // As on the portal: with one thing to pack a box is just its count; with
  // several, a box lists only what it holds, each line picking a product.
  const itemsFor = (box: any) => packRows
    .map((row: any) => lineFor(row, (box?.items || [])
      .filter((ci: any) => (row.bundle_line_id ? ci.shipment_service_id === row.bundle_line_id : ci.shipment_item_id === row.shipment_item_id))
      .reduce((s2: number, ci: any) => s2 + (Number(ci.quantity) || 0), 0) || ''))
    .filter((line: any) => !showNames || Number(line.quantity) > 0);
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
  // One row is `count` identical boxes (same size, weight, type and contents
  // per box), as on the portal. Saved boxes are one row each, so consecutive
  // identical ones fold into a row here and save expands them again.
  const existingRows = useMemo(() => existing.reduce((rows: any[], box: any) => {
    const last = rows[rows.length - 1];
    if (last) {
      const { count, ...lastBox } = last;
      if (JSON.stringify(lastBox) === JSON.stringify(box)) {
        rows[rows.length - 1] = { ...last, count: count + 1 };
        return rows;
      }
    }
    return [...rows, { ...box, count: 1 }];
  }, []), [existing]);
  const blank = () => ({ length_in: '', width_in: '', height_in: '', weight_lb: '', is_new_box: false, new_box_rule_id: '', box_rate: '', items: itemsFor(null), count: 1 });
  const firstRow = () => ({ ...blank(), items: showNames && packRows[0] ? [lineFor(packRows[0])] : itemsFor(null) });

  const [boxes, setBoxes] = useState<any[]>(existingRows.length ? existingRows : [firstRow()]);
  const [busy, setBusy] = useState(false);
  // A save reloads the page: start again from what is saved.
  useEffect(() => { setBoxes(existingRows.length ? existingRows : [firstRow()]); }, [existingRows]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const countOf = (b: any) => Math.max(0, Math.floor(Number(b.count) || 0));
  const totalBoxes = boxes.reduce((sum, b) => sum + countOf(b), 0);
  const firstBox = boxes.map((_, i) => boxes.slice(0, i).reduce((sum, b) => sum + countOf(b), 0));
  const countsValid = boxes.every((b) => countOf(b) >= 1 && Number(b.count) === countOf(b)) && totalBoxes <= 200;
  const packed = boxes.reduce((sum, b) => sum + countOf(b) * b.items.reduce((s2: number, it: any) => s2 + (Number(it.quantity) || 0), 0), 0);
  const balanced = received > 0 && packed === received;
  const dirty = JSON.stringify(boxes) !== JSON.stringify(existingRows);
  const isPositive = (v: any) => v !== '' && Number(v) > 0;
  const allPositive = boxes.every((b) => DIM_FIELDS.every(([f]) => isPositive(b[f])) && b.items.some((it: any) => Number(it.quantity) > 0));

  const setBox = (index: number, patch: any) => setBoxes((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const setItemQty = (index: number, key: string, value: any) => setBoxes((prev) => prev.map((b, i) => (i === index
    ? { ...b, items: b.items.map((it: any) => (it.key === key ? { ...it, quantity: value } : it)) } : b)));
  // Units of a product or bundle not yet in any box (negative = too many).
  const remainingOf = (key: string) => (packRows.find((r) => r.key === key)?.toPack || 0)
    - boxes.reduce((sum, b) => sum + countOf(b) * Number(b.items.find((x: any) => x.key === key)?.quantity || 0), 0);
  // What a box may still add: units left to pack and not already in it. A
  // product packed in full drops out of every other box's picker.
  const addableFor = (box: any) => packRows.filter((r) => remainingOf(r.key) > 0 && !box.items.some((it: any) => it.key === r.key));
  const optionFor = (row: any) => {
    const left = remainingOf(row.key);
    return { value: row.key, label: `${row.label}${row.bundle_line_id ? ' (bundle)' : ''}`, hint: [row.meta, left < 0 ? `${-left} too many` : `${left} left`].filter(Boolean).join(' · ') };
  };
  const addRow = () => {
    const first = showNames ? packRows.find((r) => remainingOf(r.key) > 0) : null;
    setBoxes((prev) => [...prev, first ? { ...blank(), items: [lineFor(first)] } : blank()]);
  };
  const addLine = (index: number) => {
    const row = addableFor(boxes[index])[0];
    if (row) setBox(index, { items: [...boxes[index].items, lineFor(row)] });
  };
  const setLineProduct = (index: number, oldKey: string, newKey: any) => {
    const row = packRows.find((r) => r.key === newKey);
    if (row) setBox(index, { items: boxes[index].items.map((it: any) => (it.key === oldKey ? lineFor(row, it.quantity) : it)) });
  };
  const removeLine = (index: number, key: string) => setBox(index, { items: boxes[index].items.filter((it: any) => it.key !== key) });
  // Identical boxes go in one row with a count; copy is for a nearly-same box.
  const duplicate = (index: number) => setBoxes((prev) => [...prev.slice(0, index + 1),
    { ...prev[index], items: prev[index].items.map((it: any) => ({ ...it })), count: 1 }, ...prev.slice(index + 1)]);
  const remove = (index: number) => setBoxes((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));

  const save = async () => {
    setBusy(true);
    await run(portalAction('put', `/shipments/${shipment.id}/boxes`, {
      boxes: boxes.flatMap(({ count, ...b }) => Array.from(
        { length: Math.max(1, Math.floor(Number(count) || 1)) },
        () => ({ ...b, items: b.items.filter((it: any) => Number(it.quantity) > 0) }),
      )),
    }));
    setBusy(false);
  };

  return (
    <Panel title={isForwarding ? 'Consolidation details' : 'Box details'} right={<Badge tone={balanced ? 'good' : 'neutral'} label={`${packed} of ${received} units packed`} />}>
      {existingRows.length > 0 && <ExportLinks shipmentId={shipment.id} reference={shipment.reference_code} />}
      {received === 0 && <Muted>Record the received quantity before {isForwarding ? 'consolidating' : 'packing boxes'}.</Muted>}
      {boxes.map((box, index) => {
        const start = firstBox[index] + 1;
        const end = firstBox[index] + countOf(box);
        const label = countOf(box) > 1 ? `Boxes #${start}–${end}` : `Box #${start}`;
        return (
        <View key={index} style={st.box}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={st.name}>{label}</Text>
            <Row gap={6}>
              <Btn icon="copy-outline" title="Copy" disabled={totalBoxes >= 200} onPress={() => duplicate(index)} />
              <Btn kind="danger" icon="trash-outline" disabled={boxes.length <= 1} onPress={() => remove(index)} />
            </Row>
          </Row>
          {/* First, so the box type is picked before the size: choosing one fills it in. */}
          {!isForwarding && (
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
          <NumField label="No. of boxes (identical)" value={box.count} onChange={(v) => setBox(index, { count: v })} style={{ width: 170 }} />
          <Row>
            {DIM_FIELDS.map(([field, label]) => (
              <NumField key={field} label={label} decimal value={box[field]} onChange={(v) => setBox(index, { [field]: v })} style={{ width: '46%' }} />
            ))}
          </Row>
          <Text style={st.label}>{isForwarding ? 'Contents per box' : 'Units per box'}</Text>
          {/* Each line picks a product (name, PR number/SKU and units left
              in the list), as on the portal. */}
          {box.items.map((it: any) => {
            const row = packRows.find((r) => r.key === it.key);
            return (
              <Row key={it.key} style={{ alignItems: 'flex-end' }}>
                {showNames && (
                  <View style={{ flex: 1 }}>
                    <PickerField label="Product" value={it.key}
                      options={[row, ...addableFor(box)].filter(Boolean).map(optionFor)}
                      onChange={(v) => setLineProduct(index, it.key, v)} />
                  </View>
                )}
                <NumField label={showNames ? 'Qty' : undefined} value={it.quantity} onChange={(v) => setItemQty(index, it.key, v)} style={{ width: 80 }} />
                {showNames && <Btn kind="danger" icon="close-outline" onPress={() => removeLine(index, it.key)} />}
              </Row>
            );
          })}
          {showNames && addableFor(box).length > 0 && <Btn icon="add-outline" title="Add product" onPress={() => addLine(index)} />}
          {showNames && box.items.length === 0 && addableFor(box).length === 0 && <Muted>Everything is packed in the other boxes.</Muted>}
          {isForwarding && <NumField label="Rate override" decimal placeholder="auto" value={box.box_rate} onChange={(v) => setBox(index, { box_rate: v })} style={{ width: 140 }} />}
        </View>
        );
      })}

      <Row style={{ justifyContent: 'space-between' }}>
        <Btn icon="add-outline" title="Add row" disabled={totalBoxes >= 200} onPress={addRow} />
        <Muted>Total: {totalBoxes} {totalBoxes === 1 ? 'box' : 'boxes'}</Muted>
      </Row>
      {/* What is still unallocated across all boxes, on one line. */}
      {packRows.some((r) => remainingOf(r.key) !== 0) && (
        <Text style={st.small}>Left to pack: {packRows.filter((r) => remainingOf(r.key) !== 0).map((r, i) => {
          const left = remainingOf(r.key);
          return <Text key={r.key} style={left < 0 ? { color: colors.danger } : undefined}>{i > 0 ? ' · ' : ''}{showNames ? `${r.label} ` : ''}<Text style={{ fontWeight: '700' }}>{left < 0 ? `${-left} too many` : left}</Text></Text>;
        })}</Text>
      )}

      {isForwarding && <Muted>Leave the rate blank to price each box automatically from its size (Pricing → Master Box). Only a box larger than every size band needs a rate entered by hand.</Muted>}
      {bundleRows.length > 0 && <Muted>A bundle counts as one unit, the way Amazon receives it.</Muted>}
      {!allPositive && <Text style={[st.small, { color: colors.danger }]}>Every dimension and weight must be greater than zero, and each box needs at least one product in it.</Text>}
      {allPositive && !countsValid && <Text style={[st.small, { color: colors.danger }]}>Each row needs a whole number of boxes (at least 1), and no more than 200 in total.</Text>}
      {allPositive && !balanced && received > 0 && <Muted>{packed > received ? `${packed - received} more units in boxes than there are to pack.` : `${received - packed} units still to pack.`}</Muted>}
      <Btn kind="primary" title={isForwarding ? 'Save consolidation' : 'Save box details'} busy={busy} disabled={!dirty || !balanced || !allPositive || !countsValid} onPress={save} />
    </Panel>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: colors.surface },
  name: { fontWeight: '800', color: colors.navy },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  small: { fontSize: 12, color: colors.muted },
});
