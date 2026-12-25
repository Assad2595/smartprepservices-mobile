import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, monoFont, statusTone, tones } from '../../config';
import { PickerField } from '../../shared/ui';
import { portalAction } from '../client';
import { moveQuestion } from '../finishing';
import { flowSteps, statusText, turnFor } from '../stages';
import { bundleLines, unitsSent } from '../bundles';
import { dayFirst, useShipment } from '../context';
import { Badge, Btn, confirmThen, Field, Muted, Panel, Row, useActions } from '../ui';

/**
 * The top of the portal's shipment page: reference and badges, Change status,
 * the progress steps, Reopen, whose turn it is, "ready to send out" and the
 * figures strip. Same wording as the portal, same actions.
 */

const SERVICE_TYPE_LABELS: Record<string, string> = { amazon_prep: 'Amazon Prep', receiving_forwarding: 'Receiving & Forwarding' };

export function ShipmentStatusBadge({ shipment }: { shipment: any }) {
  const tone = shipment.direction === 'outbound' && shipment.status === 'INSPECTION' ? tones.active : statusTone(shipment.status);
  return (
    <View style={[s.status, { backgroundColor: tone.bg }]}>
      <Text style={[s.statusText, { color: tone.fg }]}>{statusText(shipment)}</Text>
    </View>
  );
}

function BalanceBadge({ balance }: { balance: any }) {
  const value = Number(balance);
  if (balance === null || balance === undefined || balance === '' || Number.isNaN(value)) return null;
  const owes = value < 0;
  return <Badge tone={owes ? 'bad' : value === 0 ? 'warn' : 'good'} label={`Balance ${owes ? '−' : ''}$${Math.abs(value).toFixed(2)}`} />;
}

export function Header({ onDeleted }: { onDeleted: () => void }) {
  const { shipment, viewer } = useShipment();
  const { run } = useActions();
  const flat = (shipment.requested_services || []).find((sv: any) => sv.pricing_rule?.service?.code === 'FLAT_RATE');
  const flatValue = Number(flat?.price_override ?? flat?.pricing_rule?.unit_price) || 0;
  const canDelete = viewer.can('shipments.delete') || viewer.can('packages.delete');

  const remove = () => confirmThen('Delete shipment', `Delete shipment ${shipment.reference_code}?`, async () => {
    if (await run(portalAction('delete', `/shipments/${shipment.id}`), { quiet: true })) onDeleted();
  }, 'Delete');

  return (
    <View style={{ gap: 6, marginBottom: 10 }}>
      <Row>
        <Text style={s.ref}>{shipment.reference_code}</Text>
        <ShipmentStatusBadge shipment={shipment} />
        <Badge label={SERVICE_TYPE_LABELS[shipment.service_type] || shipment.service_type} />
        {/* Made by a stock adjustment, not a delivery — the portal's StockAdjustmentBadge. */}
        {!!shipment.from_stock_adjustment && <Badge tone="warn" label="Stock adjustment" />}
        <BalanceBadge balance={shipment.company?.balance} />
        {flat && <Badge tone="info" label={`Flat rate $${flatValue.toFixed(2)}/unit`} />}
      </Row>
      <Muted>{[shipment.company?.name, shipment.created_at ? `created ${dayFirst(shipment.created_at)}` : null].filter(Boolean).join(' · ')}</Muted>
      {canDelete && (
        <Row>
          <Btn kind="danger" icon="trash-outline" title="Delete" onPress={remove} />
        </Row>
      )}
    </View>
  );
}

/** Change status: only the steps the server allows this user from here, with an optional note. */
export function StatusChanger() {
  const { page, shipment } = useShipment();
  const { run } = useActions();
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const transitions = page.allowedTransitions || [];
  if (transitions.length === 0) return null;

  const send = async (extra: Record<string, unknown>) => {
    if (!to) return;
    setBusy(true);
    const ok = await run(portalAction('post', `/shipments/${shipment.id}/transition`, { to_status: to, note: note || undefined, ...extra }));
    setBusy(false);
    if (ok) { setTo(null); setNote(''); }
  };
  // The same questions the portal asks first (finishing.ts).
  const submit = () => {
    if (!to) return;
    const q = moveQuestion(page.finishing, to, transitions.find((t) => t.value === to)?.label || to);
    if (q) confirmThen(q.title, q.message, () => send(q.extra), q.yes);
    else send({});
  };

  return (
    <Panel title="Change status">
      <PickerField
        label="Move to"
        value={to}
        placeholder="Change status…"
        options={transitions.map((t) => ({ value: t.value, label: t.label }))}
        onChange={(v) => setTo(v ? String(v) : null)}
      />
      <Field label="Note (optional)" value={note} onChangeText={setNote} />
      <Btn kind="primary" title="Update" onPress={submit} disabled={!to} busy={busy} />
    </Panel>
  );
}

/** The journey's steps. For staff a later step is a button that walks the shipment there (advance). */
export function ShipmentProgress() {
  const { page, shipment, viewer } = useShipment();
  const { run } = useActions();
  const [moving, setMoving] = useState(false);
  const steps = flowSteps(shipment);
  const found = steps.findIndex(([, st]) => st.includes(shipment.status));
  const at = found === -1 && shipment.status === 'COMPLETED' ? steps.length : found;
  const tag = shipment.direction === 'inbound' ? 'Inbound' : shipment.direction === 'outbound' ? 'Outbound' : '';
  const reachable = page.reachableStatuses || [];
  const targetOf = (statuses: string[], i: number) => (viewer.isStaff && i > at ? statuses.find((st) => reachable.includes(st)) : undefined);

  const moveTo = async (status: string, label: string) => {
    const q = moveQuestion(page.finishing, status, label);
    confirmThen(q?.title || 'Change status', q?.message || `Move ${shipment.reference_code} to ${label}?`, async () => {
      setMoving(true);
      await run(portalAction('post', `/shipments/${shipment.id}/advance`, { to_status: status, ...(q?.extra || {}) }));
      setMoving(false);
    }, q?.yes || 'Move');
  };

  return (
    <View style={s.flow}>
      {tag ? <Text style={s.flowTag}>{tag}</Text> : null}
      {steps.map(([label, statuses], i) => {
        const target = targetOf(statuses, i);
        const on = i === at;
        const done = i < at;
        return (
          <Row key={label} gap={4}>
            {i > 0 && <Text style={{ color: colors.muted2 }}>›</Text>}
            {target ? (
              <Pressable disabled={moving} onPress={() => moveTo(target, label)} style={[s.step, s.stepGo]}>
                <Text style={[s.stepText, { color: colors.navy }]}>{label}</Text>
              </Pressable>
            ) : (
              <View style={[s.step, on && s.stepOn, done && s.stepDone]}>
                <Text style={[s.stepText, on && { color: '#fff' }, done && { color: colors.success }]}>{done ? '✓ ' : ''}{label}</Text>
              </View>
            )}
          </Row>
        );
      })}
    </View>
  );
}

/** Super Admin: a cancelled outbound shipment can be reopened, taking its units from stock again. */
export function ReopenBanner() {
  const { shipment, viewer } = useShipment();
  const { run } = useActions();
  const [busy, setBusy] = useState(false);
  if (shipment.direction !== 'outbound' || shipment.status !== 'CANCELLED' || !viewer.isSuperAdmin) return null;
  return (
    <Panel tint="neutral">
      <Muted>This shipment is cancelled and its units are back in stock. Reopening takes them from stock again.</Muted>
      <Btn kind="primary" title="Reopen shipment" busy={busy} onPress={async () => {
        setBusy(true);
        await run(portalAction('post', `/shipments/${shipment.id}/reopen`));
        setBusy(false);
      }} />
    </Panel>
  );
}

/** Whose turn it is, and the button that takes them to it. */
export function NextStep({ onGo }: { onGo: (where: string) => void }) {
  const { page, shipment, viewer } = useShipment();
  const [who, title, text, action, rawGo] = turnFor(shipment);
  const canCreateOutbound = page.splitFlow && (viewer.can('shipments.create') || viewer.can('packages.create'));
  const go = rawGo === 'outbound-create' ? (canCreateOutbound ? rawGo : undefined) : rawGo;
  const mine = (who === 'warehouse' && viewer.isStaff) || (who === 'company' && !viewer.isStaff);
  const heading = who === 'none' ? title : mine ? `Your turn: ${title.toLowerCase()}` : `Waiting for the ${who}: ${title.toLowerCase()}`;

  return (
    <View style={[s.next, !mine && s.nextWait]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.nextTitle}>{heading}</Text>
        {text ? <Muted>{text}</Muted> : null}
      </View>
      {mine && action && go ? <Btn kind="primary" title={action} onPress={() => onGo(go)} /> : null}
    </View>
  );
}

/** An inbound record in stock: the one thing left to do with it is send it out. */
export function SendOutPanel({ onOpenShipment }: { onOpenShipment: (id: number) => void }) {
  const { page, shipment, flags } = useShipment();
  const inStock = shipment.direction === 'inbound' && [flags.isForwarding ? 'RECEIVED' : 'INSPECTION', 'COMPLETED'].includes(shipment.status);
  if (!inStock) return null;
  const links = Object.values(page.stockLinks || {}) as any[];
  const left = links.reduce((a, l) => a + (l.in_stock || 0), 0);
  const sentTo = [...new Map(links.flatMap((l) => l.shipments || []).map((o: any) => [o.id, o])).values()] as any[];
  if (left === 0 && sentTo.length === 0) return null;
  return (
    <Panel tint="good">
      <Text style={s.nextTitle}>{left > 0 ? 'Ready to send out' : 'Everything has gone out'}</Text>
      <Muted>{left} good unit{left === 1 ? '' : 's'} in stock from this shipment</Muted>
      {sentTo.length > 0 && (
        <Row>
          <Muted>Already sent on</Muted>
          {sentTo.map((o) => <Btn key={o.id} kind="link" title={o.reference_code} onPress={() => onOpenShipment(o.id)} />)}
        </Row>
      )}
    </Panel>
  );
}

/** The figures strip: expected, received/units, bundles, damaged, boxes, received on. */
export function StatStrip() {
  const { shipment, flags } = useShipment();
  const items = shipment.items || [];
  const dir = flags.dir;
  const bundles = dir === 'outbound' ? bundleLines(shipment.requested_services || []) : [];
  const sum = (k: string) => items.reduce((t: number, i: any) => t + (Number(i[k]) || 0), 0);
  const damaged = sum('qty_damaged');
  const receivedOn = items.map((i: any) => i.received_at).filter(Boolean).sort().pop();
  const stats: [string, string | number, boolean?][] = [];
  if (dir !== 'outbound' && !flags.isForwarding) stats.push(['Expected', sum('qty_expected')]);
  stats.push([dir === 'outbound' ? 'Units' : 'Received', dir === 'outbound' ? unitsSent(items, bundles) : flags.receivedUnits]);
  if (bundles.length > 0) stats.push(['Bundles', bundles.reduce((t, b) => t + (Number(b.quantity) || 0), 0)]);
  if (dir !== 'outbound' || damaged > 0) stats.push(['Damaged', damaged, damaged > 0]);
  if (flags.showPacking) stats.push(['Boxes', (shipment.boxes || []).length]);
  if (dir !== 'outbound') stats.push(['Received on', receivedOn ? dayFirst(receivedOn) : '—']);

  return (
    <View style={s.strip}>
      {stats.map(([label, value, bad]) => (
        <View key={label} style={s.stat}>
          <Text style={[s.statValue, bad && { color: colors.danger }]}>{value}</Text>
          <Text style={s.statLabel}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  ref: { fontFamily: monoFont, fontSize: 20, fontWeight: '800', color: colors.navy },
  status: { borderRadius: 6, paddingVertical: 3, paddingHorizontal: 7 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  flow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginBottom: 12 },
  flowTag: { fontSize: 11, fontWeight: '800', color: colors.muted, textTransform: 'uppercase', marginRight: 4 },
  step: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingVertical: 4, paddingHorizontal: 9, backgroundColor: '#fff' },
  stepOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  stepDone: { borderColor: colors.successBg, backgroundColor: colors.successBg },
  stepGo: { borderStyle: 'dashed', borderColor: colors.navy },
  stepText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 12, marginBottom: 12, backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.amber },
  nextWait: { backgroundColor: colors.neutralBg, borderColor: colors.border },
  nextTitle: { fontWeight: '800', color: colors.navy, fontSize: 14 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  stat: { flexGrow: 1, minWidth: 90, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingVertical: 8, paddingHorizontal: 10 },
  statValue: { fontSize: 18, fontWeight: '800', color: colors.navy },
  statLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
});
