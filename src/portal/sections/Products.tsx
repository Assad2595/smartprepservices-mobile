import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config';
import { PickerField } from '../../shared/ui';
import { promptPhotoSource, PickedPhoto } from '../../shared/pickPhoto';
import { portalAction } from '../client';
import { bundleLines, unitsInBundles, unitsSent } from '../bundles';
import { useShipment } from '../context';
import { Badge, BundleContents, BundleThumb, Btn, confirmThen, Divider, Field, Ids, Muted, NumField, Panel, ProductThumb, Row, Stepper, useActions } from '../ui';

/**
 * The portal's Products panel and Receive panel. Amazon Prep is received on
 * one panel (all products, damage, photos, saved together: receiveAll);
 * Receiving & Forwarding parcels each keep their own form (receiveItem); an
 * outbound shipment shows its units, which staff may change before it leaves.
 */

// Matches ShipmentController::OUTBOUND_OPEN_FOR_PRODUCTS.
const OUTBOUND_OPEN_FOR_UNITS = ['INSPECTION', 'WAITING_FOR_FNSKU', 'FNSKU_APPLIED', 'PACKING', 'WAITING_FOR_BOX_LABELS', 'BOX_LABELS_APPLIED',
  'PROCESSING', 'WAITING_FOR_CUSTOMER', 'PENDING_CONSOLIDATION'];
const OPEN_FOR_NEW_PRODUCTS = ['EXPECTED', 'RECEIVED', 'PROCESSING', 'WAITING_FOR_CUSTOMER'];

const ids = (p: any) => [p?.reference_code, p?.sku && `SKU ${p.sku}`, p?.fnsku && `FNSKU ${p.fnsku}`].filter(Boolean).join(' · ');

/**
 * Change a number on an outbound shipment in place: a product's units, or a
 * bundle line's count. `offset` is added on save: with bundles a product shows
 * its single units, and its line also carries the units its bundles use.
 */
function UnitsEditor({ value, path, label = 'Change units', offset = 0, min = 1 }: { value: number; path: string; label?: string; offset?: number; min?: number }) {
  const { run } = useActions();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<number | ''>(value);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <Row gap={6}>
        <Text style={st.num}>{value}</Text>
        <Btn kind="link" icon="create-outline" title={label} onPress={() => { setQty(value); setOpen(true); }} />
      </Row>
    );
  }
  return (
    <Row>
      <NumField value={qty} onChange={setQty} style={{ width: 90 }} />
      <Btn kind="primary" title="Save" busy={busy} disabled={qty === '' || qty < min} onPress={async () => {
        setBusy(true);
        const ok = await run(portalAction('patch', path, { quantity: Number(qty) + offset }));
        setBusy(false);
        if (ok) setOpen(false);
      }} />
      <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
    </Row>
  );
}

/** Receiving & Forwarding: one parcel's count, damage and details. */
function ReceiveItemForm({ item }: { item: any }) {
  const { shipment } = useShipment();
  const { run } = useActions();
  const received = item.received_at !== null && item.received_at !== undefined;
  const [f, setF] = useState({
    qty_received: received ? (item.qty_received ?? '') : '',
    qty_damaged: received ? (item.qty_damaged ?? '') : '',
    tracking_number: item.tracking_number || '',
    carrier: item.carrier || '',
    weight_lb: item.weight_lb || '',
    storage_location: item.storage_location || '',
  } as Record<string, any>);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));
  const over = Number(f.qty_damaged) > Number(f.qty_received);
  const zeroing = item.qty_received > 0 && Number(f.qty_received) === 0 && f.qty_received !== '';

  return (
    <View style={st.rx}>
      <Row>
        <NumField label="Qty received" value={f.qty_received} onChange={(v) => set('qty_received', v)} style={{ width: 110 }} />
        <NumField label="Damaged" value={f.qty_damaged} onChange={(v) => set('qty_damaged', v)} style={{ width: 110 }} error={over ? `Cannot exceed ${f.qty_received || 0} received.` : null} />
      </Row>
      {zeroing && <Text style={st.err}>Already received — cannot be set back to zero.</Text>}
      <Row>
        <Field label="Tracking #" value={f.tracking_number} onChangeText={(v) => set('tracking_number', v)} style={{ flex: 1, minWidth: 140 }} autoCapitalize="characters" />
        <Field label="Carrier" value={f.carrier} onChangeText={(v) => set('carrier', v)} style={{ flex: 1, minWidth: 120 }} />
      </Row>
      <Row>
        <NumField label="Weight (lb)" decimal value={f.weight_lb} onChange={(v) => set('weight_lb', v)} style={{ width: 110 }} />
        <Field label="Storage location" value={f.storage_location} onChangeText={(v) => set('storage_location', v)} style={{ flex: 1, minWidth: 140 }} />
      </Row>
      <Btn title="Save receiving" busy={busy} disabled={over || zeroing || f.qty_received === ''} onPress={async () => {
        setBusy(true);
        await run(portalAction('post', `/shipments/${shipment.id}/items/${item.id}/receive`, f));
        setBusy(false);
      }} />
    </View>
  );
}

/** Amazon Prep receiving on one panel: every product's count and damage, damage photos and arrival photos. */
export function ReceivePanel({ onClose }: { onClose?: () => void }) {
  const { shipment } = useShipment();
  const { run } = useActions();
  const items = shipment.items || [];
  const savedReceived = (i: any) => (i.received_at ? Number(i.qty_received) || 0 : 0);
  const savedDamaged = (i: any) => Number(i.qty_damaged) || 0;
  const [lines, setLines] = useState(items.map((i: any) => ({ id: i.id, qty_received: savedReceived(i), qty_damaged: savedDamaged(i), photos: [] as PickedPhoto[] })));
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [warned, setWarned] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const minOf = (i: number) => (items[i].qty_received > 0 ? 1 : 0);
  const setLine = (index: number, patch: any) => {
    setLines((prev: any[]) => prev.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, ...patch };
      // No upper bound: more than expected can arrive, and is flagged below.
      next.qty_received = Math.max(Number(next.qty_received) || 0, minOf(i));
      next.qty_damaged = Math.min(Math.max(Number(next.qty_damaged) || 0, 0), next.qty_received);
      return next;
    }));
    setNotice('');
  };
  const changed = photos.length > 0 || lines.some((l: any, i: number) => l.qty_received !== savedReceived(items[i]) || l.qty_damaged !== savedDamaged(items[i]) || l.photos.length > 0);
  const allAtExpected = lines.every((l: any, i: number) => l.qty_received === Number(items[i].qty_expected));
  const newDamage = (i: number) => lines[i].qty_damaged > (Number(items[i].qty_damaged) || 0);
  const totals = lines.reduce((t: any, l: any, i: number) => ({ e: t.e + Number(items[i].qty_expected), r: t.r + l.qty_received, d: t.d + l.qty_damaged }), { e: 0, r: 0, d: 0 });

  const submit = async () => {
    if (!lines.some((l: any, i: number) => l.qty_received > 0 || items[i].received_at)) {
      setNotice('Enter what arrived for at least one product.');
      return;
    }
    if (lines.some((l: any, i: number) => newDamage(i) && l.photos.length === 0) && !warned) {
      setWarned(true);
      setNotice('Damaged units have no photo yet. The company will be asked what to do with them, so a photo helps. Save again to continue without one.');
      return;
    }
    const files = [
      ...lines.flatMap((l: any, i: number) => l.photos.map((p: PickedPhoto, k: number) => ({ field: `items[${i}][photos][${k}]`, file: p }))),
      ...photos.map((p, k) => ({ field: `photos[${k}]`, file: p })),
    ];
    setBusy(true);
    const ok = await run(portalAction('post', `/shipments/${shipment.id}/receive`, {
      items: lines.map((l: any) => ({ id: l.id, qty_received: l.qty_received, qty_damaged: l.qty_damaged })),
    }, files));
    setBusy(false);
    if (ok) onClose?.();
  };

  return (
    <Panel title={`Receive ${shipment.reference_code}`} tint="active" right={
      <Btn icon="checkmark" title="Receive all" disabled={allAtExpected} onPress={() => {
        setLines((prev: any[]) => prev.map((l, i) => ({ ...l, qty_received: Number(items[i].qty_expected) })));
        setNotice('');
      }} />
    }>
      {lines.map((line: any, index: number) => {
        const item = items[index];
        const remaining = Math.max(0, Number(item.qty_expected) - line.qty_received);
        const extra = line.qty_received - Number(item.qty_expected);
        return (
          <View key={line.id} style={st.line}>
            <Row>
              <ProductThumb product={item.product} />
              <View style={{ flex: 1 }}>
                <Text style={st.title}>{item.product?.title || item.product_id}</Text>
                <Ids>{[item.product?.sku && `SKU ${item.product.sku}`, item.product?.fnsku && `FNSKU ${item.product.fnsku}`].filter(Boolean).join(' · ')}</Ids>
              </View>
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <Muted>Expected <Text style={st.num}>{item.qty_expected}</Text></Muted>
              <Muted>Remaining <Text style={[st.num, remaining > 0 && { color: colors.warn }]}>{remaining}</Text></Muted>
            </Row>
            <Row>
              <View style={{ gap: 3 }}>
                <Text style={st.label}>Received</Text>
                <Row>
                  <Stepper label={`received ${item.product?.title || ''}`} value={line.qty_received} min={minOf(index)} onChange={(v) => setLine(index, { qty_received: v })} />
                  {remaining > 0 && <Btn title={`+${remaining}`} onPress={() => setLine(index, { qty_received: item.qty_expected })} />}
                  {extra > 0 && <Badge tone="info" label={`${extra} extra`} />}
                </Row>
              </View>
              <View style={{ gap: 3 }}>
                <Text style={st.label}>Damaged</Text>
                <Stepper label={`damaged ${item.product?.title || ''}`} value={line.qty_damaged} max={line.qty_received} onChange={(v) => setLine(index, { qty_damaged: v })} />
              </View>
            </Row>
            {newDamage(index) && (
              <Btn kind={line.photos.length ? 'outline' : 'danger'} icon="camera-outline"
                title={line.photos.length ? `${line.photos.length} damage photo${line.photos.length === 1 ? '' : 's'}` : 'Add damage photo'}
                onPress={() => promptPhotoSource((p) => setLine(index, { photos: [...line.photos, p] }))} />
            )}
          </View>
        );
      })}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={st.title}>Total</Text>
        <Muted>Expected {totals.e} · Received {totals.r} · Remaining {Math.max(0, totals.e - totals.r)} · Damaged {totals.d}</Muted>
      </Row>
      <Btn icon="camera-outline" title={photos.length ? `✓ ${photos.length} receiving photo${photos.length === 1 ? '' : 's'}` : '+ Receiving photos'}
        onPress={() => promptPhotoSource((p) => setPhotos((prev) => [...prev, p]))} />
      <Muted>Photos of the boxes as they arrived.</Muted>
      {notice ? <Text style={st.err}>{notice}</Text> : null}
      <Row style={{ justifyContent: 'flex-end' }}>
        {onClose && <Btn title="Cancel" onPress={onClose} disabled={busy} />}
        <Btn kind="primary" title="Save receiving" busy={busy} disabled={!changed} onPress={submit} />
      </Row>
    </Panel>
  );
}

/** Receiving & Forwarding: add a product to the shipment before consolidation. */
function AddItemForm() {
  const { page, shipment } = useShipment();
  const { run } = useActions();
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const options = (page.products || []).filter((p: any) => String(p.company_id) === String(shipment.company_id))
    .map((p: any) => ({ value: p.id, label: `${p.sku} — ${p.title}` }));
  if (!open) return <Btn title="+ Add product" onPress={() => setOpen(true)} />;
  return (
    <View style={st.rx}>
      <PickerField label="Product" value={productId} options={options} onChange={(v) => setProductId(v ? Number(v) : null)} />
      <Row>
        <Btn kind="primary" title="Add" busy={busy} disabled={!productId} onPress={async () => {
          setBusy(true);
          const ok = await run(portalAction('post', `/shipments/${shipment.id}/items`, { product_id: productId }));
          setBusy(false);
          if (ok) { setProductId(null); setOpen(false); }
        }} />
        <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

/** Staff add more of a product to an outbound shipment, from the company's free stock. */
function AddStockForm() {
  const { page, shipment } = useShipment();
  const { run } = useActions();
  const stock = page.outboundStock || [];
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  if (stock.length === 0) return null;
  const picked = stock.find((p: any) => p.id === productId);
  if (!open) return <Btn title="+ Add product" onPress={() => setOpen(true)} />;
  return (
    <View style={st.rx}>
      <PickerField label="Product (free stock)" value={productId}
        options={stock.map((p: any) => ({ value: p.id, label: `${p.reference_code || ''} ${p.title} — ${p.available} free`.trim() }))}
        onChange={(v) => setProductId(v ? Number(v) : null)} />
      <NumField label={picked ? `Units (up to ${picked.available})` : 'Units'} value={qty} onChange={setQty} style={{ width: 140 }} />
      <Row>
        <Btn kind="primary" title="Add" busy={busy} disabled={!productId || !qty} onPress={async () => {
          setBusy(true);
          const ok = await run(portalAction('post', `/shipments/${shipment.id}/items`, { product_id: productId, quantity: qty }));
          setBusy(false);
          if (ok) { setProductId(null); setQty(''); setOpen(false); }
        }} />
        <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

/** What was expected and what came in — or, outbound, the units going out with each bundle on its own line. */
export function ProductsPanel({ onEditReceiving, onOpenProduct }: { onEditReceiving?: () => void; onOpenProduct: (id: number) => void }) {
  const { page, shipment, viewer, flags } = useShipment();
  const fwd = flags.isForwarding;
  const outbound = flags.dir === 'outbound';
  const items = shipment.items || [];
  const total = (k: string) => items.reduce((sum: number, i: any) => sum + (Number(i[k]) || 0), 0);
  const showDamaged = !outbound || total('qty_damaged') > 0;
  const bundles = outbound ? bundleLines(shipment.requested_services || []) : [];
  const inBundles = (i: any) => unitsInBundles(bundles, i.product_id);
  const canEditOutbound = outbound && viewer.isStaff && viewer.can('shipments.edit') && OUTBOUND_OPEN_FOR_UNITS.includes(shipment.status);
  const { run } = useActions();
  const productOf = (id: number) => items.find((i: any) => i.product_id === id)?.product;
  const singles = (i: any) => Math.max(0, (Number(i.qty_received) || 0) - inBundles(i));
  const rows = outbound ? items.filter((i: any) => singles(i) > 0 || i.qty_damaged > 0) : items;
  const lineCount = rows.length + bundles.length;
  const canReceiveHere = flags.canReceive && flags.showReceiving;
  const canAddItem = fwd && (viewer.can('shipments.create') || viewer.can('packages.create')) && OPEN_FOR_NEW_PRODUCTS.includes(shipment.status) && flags.showReceiving;
  const remainingOf = (i: any) => Math.max(0, (Number(i.qty_expected) || 0) - (i.received_at ? Number(i.qty_received) || 0 : 0));
  const showRemaining = !outbound && !fwd && items.some((i: any) => remainingOf(i) > 0);

  const statusOf = (i: any) => {
    if (!i.received_at) return <Badge label={fwd ? 'Awaiting arrival' : 'Not received'} />;
    if (i.qty_damaged > 0) return <Badge tone="warn" label={`${i.qty_damaged} damaged`} />;
    if (!fwd && i.qty_received < i.qty_expected) return <Badge tone="warn" label={`${i.qty_expected - i.qty_received} short`} />;
    if (!fwd && i.qty_received > i.qty_expected) return <Badge tone="info" label={`${i.qty_received - i.qty_expected} extra`} />;
    return <Badge tone="good" label="Received" />;
  };

  return (
    <Panel title={`Products (${lineCount})`} right={onEditReceiving ? <Btn title="Edit counts & photos" onPress={onEditReceiving} /> : undefined}>
      {canReceiveHere && fwd && !outbound && <Muted>Record what arrived under each product</Muted>}
      {rows.map((i: any) => {
        const link = page.stockLinks?.[i.id] || {};
        return (
          <View key={i.id} style={st.line}>
            <Row>
              <ProductThumb product={i.product} />
              <View style={{ flex: 1 }}>
                <Text style={[st.title, { color: colors.amber }]} onPress={() => i.product_id && onOpenProduct(i.product_id)}>{i.product?.title || i.product_id}</Text>
                <Ids>{fwd && i.tracking_number ? [i.tracking_number, i.carrier].filter(Boolean).join(' · ') : ids(i.product)}</Ids>
                {outbound && inBundles(i) > 0 && <Muted>+ {inBundles(i)} in bundles</Muted>}
              </View>
              {!outbound && statusOf(i)}
            </Row>
            <Row gap={14}>
              {!outbound && <Muted>{fwd ? 'Parcel' : 'Expected'} <Text style={st.num}>{fwd ? (i.received_at ? '1' : '—') : i.qty_expected}</Text></Muted>}
              {outbound ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Muted>Units</Muted>
                  {canEditOutbound
                    ? <UnitsEditor value={singles(i)} offset={inBundles(i)} min={inBundles(i) > 0 ? 0 : 1} path={`/shipments/${shipment.id}/items/${i.id}/units`} label={inBundles(i) > 0 ? 'Change single units' : 'Change units'} />
                    : <Text style={st.num}>{singles(i)}</Text>}
                  {/* As on the portal: in a bundle, set its singles to 0 instead. */}
                  {canEditOutbound && inBundles(i) === 0 && lineCount > 1 && (
                    <Btn kind="danger" icon="trash-outline" onPress={() => confirmThen(
                      `Remove ${i.product?.title || 'this product'}?`,
                      `Its ${i.qty_received} unit${i.qty_received === 1 ? '' : 's'} go back to stock, and per-unit services shrink to match.`,
                      () => { run(portalAction('delete', `/shipments/${shipment.id}/items/${i.id}`)); },
                      'Yes, remove it',
                    )} />
                  )}
                </View>
              ) : (
                <Muted>Received <Text style={st.num}>{i.received_at ? i.qty_received : '—'}</Text></Muted>
              )}
              {showRemaining && <Muted>Remaining <Text style={[st.num, remainingOf(i) > 0 && { color: colors.warn }]}>{remainingOf(i)}</Text></Muted>}
              {showDamaged && <Muted>Damaged <Text style={[st.num, i.qty_damaged > 0 && { color: colors.danger }]}>{i.qty_damaged || 0}</Text></Muted>}
            </Row>
            {flags.dir === 'inbound' && i.received_at && <Muted>{link.in_stock ?? 0} in stock</Muted>}
            {canReceiveHere && fwd && !outbound && <ReceiveItemForm item={i} />}
          </View>
        );
      })}
      {bundles.map((sv: any) => {
        const b = sv.options.bundle;
        return (
          <View key={`bundle-${sv.id}`} style={st.line}>
            <Row>
              <BundleThumb />
              <View style={{ flex: 1 }}>
                <Row gap={6}><Text style={st.title}>{b.name}</Text><Badge tone="info" label="Bundle" /></Row>
                {b.fnsku ? <Ids>FNSKU {b.fnsku}</Ids> : null}
              </View>
            </Row>
            <BundleContents items={b.items} productOf={productOf} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Muted>Bundles</Muted>
              {canEditOutbound
                ? <UnitsEditor value={sv.quantity} path={`/shipments/${shipment.id}/services/${sv.id}/bundles`} label="Change number of bundles" />
                : <Text style={st.num}>{sv.quantity}</Text>}
            </View>
          </View>
        );
      })}
      {lineCount > 1 && (
        <>
          <Divider />
          <Row gap={14}>
            <Text style={st.title}>Total</Text>
            {!outbound && !fwd && <Muted>Expected <Text style={st.num}>{total('qty_expected')}</Text></Muted>}
            <Muted>{outbound ? 'Units' : 'Received'} <Text style={st.num}>{outbound ? unitsSent(items, bundles) : total('qty_received')}</Text></Muted>
            {showRemaining && <Muted>Remaining <Text style={st.num}>{items.reduce((sum: number, i: any) => sum + remainingOf(i), 0)}</Text></Muted>}
            {showDamaged && <Muted>Damaged <Text style={st.num}>{total('qty_damaged')}</Text></Muted>}
          </Row>
        </>
      )}
      {lineCount === 0 && <Muted>No items yet.</Muted>}
      {canAddItem && <AddItemForm />}
      <AddStockForm />
    </Panel>
  );
}

const st = StyleSheet.create({
  line: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, gap: 6 },
  rx: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: colors.surface },
  title: { fontWeight: '700', color: colors.navy, fontSize: 14 },
  num: { fontWeight: '800', color: colors.navy },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  err: { color: colors.danger, fontSize: 12, fontWeight: '600' },
});
