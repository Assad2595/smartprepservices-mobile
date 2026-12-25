import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../config';
import { PickerField } from '../../shared/ui';
import { portalAction } from '../client';
import { useShipment } from '../context';
import { BOX_LABEL_QUESTION, BOX_LABEL_TITLE } from '../finishing';
import { Badge, BundleContents, Btn, confirmThen, Field, Muted, NumField, Panel, Row, useActions } from '../ui';

/**
 * The portal's Services panel: add a catalogue service or a one-off extra,
 * and work down the lines — done, in progress, back to pending, edit
 * quantity/option, add another option, remove, or mark every open line done.
 * Every change goes through the portal's own service update, so its checks
 * (box labels before "box labeling done") and its automatic status moves
 * apply exactly as on the portal.
 */

const STATUS: Record<string, { label: string; tone: 'warn' | 'info' | 'good' }> = {
  pending: { label: 'Pending', tone: 'warn' },
  in_progress: { label: 'In progress', tone: 'info' },
  done: { label: 'Done', tone: 'good' },
};

const money = (n: number) => `$${n.toFixed(2)}`;
const flatRateOn = (shipment: any) => (shipment.requested_services || []).find((sv: any) => sv.pricing_rule?.service?.code === 'FLAT_RATE') || null;

/** Services grouped by catalogue service: one group per service, holding each priced line of it. */
function groupServices(selections: any[]) {
  const groups = new Map<string, { key: string; serviceId: number | null; lines: any[] }>();
  selections.forEach((sel) => {
    const key = sel.pricing_rule?.service_id != null ? `service-${sel.pricing_rule.service_id}` : `custom-${sel.id}`;
    if (!groups.has(key)) groups.set(key, { key, serviceId: sel.pricing_rule?.service_id ?? null, lines: [] });
    groups.get(key)!.lines.push(sel);
  });
  return Array.from(groups.values());
}

function ServiceLine({ selection, parent, name, canManage, canAddOption, onAddOption }: {
  selection: any; parent: any; name: string; canManage: boolean; canAddOption: boolean; onAddOption: () => void;
}) {
  const { shipment, page } = useShipment();
  const { run } = useActions();
  const rule = selection.pricing_rule;
  const siblings = parent?.pricing_rules || [];
  const current = selection.status || 'pending';
  const status = STATUS[current] || STATUS.pending;
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState<number | ''>(selection.quantity);
  const [ruleId, setRuleId] = useState<number>(selection.pricing_rule_id);
  const [busy, setBusy] = useState<string | null>(null);

  const unitPrice = Number(selection.price_override ?? rule?.unit_price) || 0;
  const isFlatRateRow = rule?.service?.code === 'FLAT_RATE';
  const coveredByFlatRate = !isFlatRateRow && flatRateOn(shipment);
  const showPricing = canManage || current === 'done';
  const fromBoxes = Boolean(parent?.follows_boxes);
  const hint = (parent?.basis === 'PER_BOX' && 'Follows the number of boxes')
    || (fromBoxes && 'Set from box details: one line per weight band')
    || (isFlatRateRow && 'Billed on units received')
    || null;
  const onlyFor = (selection.options?.labels || []).join(', ');
  const bundle = selection.options?.bundle || null;
  const editRule = siblings.find((r: any) => r.id === ruleId);
  const path = `/shipments/${shipment.id}/services/${selection.id}`;

  const send = async (value: string, direct: boolean) => {
    setBusy(value);
    await run(portalAction('patch', path, { quantity: selection.quantity, pricing_rule_id: selection.pricing_rule_id, status: value, labels_received_directly: direct }));
    setBusy(null);
  };
  // Box Labeling done with no label file: only when the labels came directly.
  const setStatus = (value: string) => {
    const direct = value === 'done' && rule?.service?.code === 'BOX_LABEL' && Boolean(page.finishing?.box_label_missing);
    if (direct) confirmThen(BOX_LABEL_TITLE, BOX_LABEL_QUESTION, () => send(value, true), 'Yes, mark done');
    else send(value, false);
  };
  const save = async () => {
    setBusy('save');
    const ok = await run(portalAction('patch', path, { quantity: qty, pricing_rule_id: ruleId, status: current }));
    setBusy(null);
    if (ok) setEditing(false);
  };
  const remove = () => confirmThen('Remove service', 'Remove this service from the shipment?', () => {
    run(portalAction('delete', path));
  }, 'Remove');

  const rate = editing && editRule ? Number(editRule.unit_price) : unitPrice;
  const total = (editing ? (Number(qty) || 0) : (Number(selection.quantity) || 0)) * rate;

  return (
    <View style={[st.line, current === 'done' && { opacity: 0.75 }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: 2 }}>
          {name ? <Row gap={6}><Text style={st.name}>{name}</Text>{selection.is_addon && <Badge label="Add-on" />}</Row> : null}
          <Muted>{rule?.name || 'Standard'}</Muted>
          {hint ? <Muted style={{ fontStyle: 'italic' }}>{hint}</Muted> : null}
        </View>
        <Badge tone={status.tone} label={status.label} />
      </Row>
      {bundle && (
        <View>
          <Muted><Text style={st.name}>{bundle.name}</Text> · in each bundle{bundle.fnsku ? ` · FNSKU ${bundle.fnsku}` : ''}</Muted>
          <BundleContents items={bundle.items} productOf={(id) => (shipment.items || []).find((i: any) => i.product_id === id)?.product} />
          {bundle.notes ? <Muted>{bundle.notes}</Muted> : null}
        </View>
      )}
      {onlyFor ? <Muted>Only for: {onlyFor}</Muted> : null}
      {selection.notes ? <Muted>{selection.notes}</Muted> : null}

      {editing ? (
        <View style={{ gap: 8 }}>
          {siblings.length > 1 && (
            <PickerField label="Option" value={ruleId}
              options={siblings.map((r: any) => ({ value: r.id, label: `${r.name || 'Standard'} — ${money(Number(r.unit_price || 0))}` }))}
              onChange={(v) => v && setRuleId(Number(v))} />
          )}
          <NumField label="Qty" value={qty} onChange={setQty} style={{ width: 110 }} />
        </View>
      ) : null}

      <Row gap={14}>
        <Muted>Qty <Text style={st.num}>{editing ? qty : selection.quantity}</Text></Muted>
        <Muted>Rate <Text style={st.num}>{coveredByFlatRate || !showPricing ? '—' : money(rate)}</Text></Muted>
        {coveredByFlatRate ? <Badge tone="info" label="In flat rate" /> : <Muted>Total <Text style={st.num}>{showPricing ? money(total) : '—'}</Text></Muted>}
      </Row>

      {canManage && (
        editing ? (
          <Row>
            <Btn kind="success" icon="checkmark" title="Save" busy={busy === 'save'} disabled={qty === '' || qty < 1} onPress={save} />
            <Btn icon="close" title="Cancel" onPress={() => { setQty(selection.quantity); setRuleId(selection.pricing_rule_id); setEditing(false); }} />
          </Row>
        ) : (
          <Row gap={6}>
            {current !== 'done' && <Btn kind="success" icon="checkmark" title="Done" busy={busy === 'done'} onPress={() => setStatus('done')} />}
            {current === 'pending' && <Btn icon="play" title="In progress" busy={busy === 'in_progress'} onPress={() => setStatus('in_progress')} />}
            {current !== 'pending' && <Btn icon="arrow-undo" title="Pending" busy={busy === 'pending'} onPress={() => setStatus('pending')} />}
            {!fromBoxes && <Btn icon="create-outline" title={siblings.length > 1 ? 'Qty / option' : 'Qty'} onPress={() => setEditing(true)} />}
            {canAddOption && <Btn icon="add" title="Option" onPress={onAddOption} />}
            <Btn kind="danger" icon="trash-outline" onPress={remove} />
          </Row>
        )
      )}
    </View>
  );
}

function ServiceGroup({ group, canManage }: { group: { key: string; serviceId: number | null; lines: any[] }; canManage: boolean }) {
  const { page, shipment } = useShipment();
  const { run } = useActions();
  const parent = (page.services || []).find((sv: any) => sv.id === group.serviceId) || null;
  const first = group.lines[0];
  const name = first.custom_name || parent?.name || first.pricing_rule?.service?.name || 'Service';
  const used = new Set(group.lines.map((l) => l.pricing_rule_id));
  const spare = (parent?.pricing_rules || []).filter((r: any) => !used.has(r.id));
  const [adding, setAdding] = useState(false);
  const [ruleId, setRuleId] = useState<number | null>(null);
  const [qty, setQty] = useState<number | ''>(1);
  const [busy, setBusy] = useState(false);

  return (
    <View style={st.group}>
      {group.lines.map((sel, i) => (
        <ServiceLine key={sel.id} selection={sel} parent={parent} name={i === 0 ? name : ''} canManage={canManage}
          canAddOption={canManage && i === 0 && spare.length > 0 && !adding && !parent?.follows_boxes}
          onAddOption={() => setAdding(true)} />
      ))}
      {canManage && adding && (
        <View style={st.form}>
          <Muted>Add option to {name}</Muted>
          <PickerField label="Option" value={ruleId}
            options={spare.map((r: any) => ({ value: r.id, label: `${r.name || 'Standard'} — ${money(Number(r.unit_price || 0))}` }))}
            onChange={(v) => setRuleId(v ? Number(v) : null)} />
          <NumField label="Qty" value={qty} onChange={setQty} style={{ width: 110 }} />
          <Row>
            <Btn kind="success" icon="checkmark" title="Add" busy={busy} disabled={!ruleId} onPress={async () => {
              setBusy(true);
              const ok = await run(portalAction('post', `/shipments/${shipment.id}/services`, { pricing_rule_id: ruleId, quantity: qty, notes: '' }));
              setBusy(false);
              if (ok) { setAdding(false); setRuleId(null); setQty(1); }
            }} />
            <Btn icon="close" title="Cancel" onPress={() => setAdding(false)} />
          </Row>
        </View>
      )}
    </View>
  );
}

function AddServiceForm() {
  const { page, shipment } = useShipment();
  const { run } = useActions();
  const [open, setOpen] = useState(false);
  const [ruleId, setRuleId] = useState<number | null>(null);
  const [qty, setQty] = useState<number | ''>(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const used = new Set((shipment.requested_services || []).map((sel: any) => sel.pricing_rule_id).filter((id: any) => id != null));
  const options = (page.services || []).flatMap((service: any) => (service.pricing_rules || [])
    .filter((rule: any) => !used.has(rule.id))
    .map((rule: any) => ({ value: rule.id, label: `${service.name} — ${rule.name || 'Standard'} ($${rule.unit_price})` })));

  if (options.length === 0) return <Muted>Every available service option is already on this shipment.</Muted>;
  if (!open) return <Btn title="+ Add service" onPress={() => setOpen(true)} />;
  return (
    <View style={st.form}>
      <PickerField label="Service" value={ruleId} options={options} onChange={(v) => setRuleId(v ? Number(v) : null)} />
      <NumField label="Qty" value={qty} onChange={setQty} style={{ width: 110 }} />
      <Field label="Notes" value={notes} onChangeText={setNotes} maxLength={500} />
      <Row>
        <Btn kind="primary" title="Add" busy={busy} disabled={!ruleId} onPress={async () => {
          setBusy(true);
          const ok = await run(portalAction('post', `/shipments/${shipment.id}/services`, { pricing_rule_id: ruleId, quantity: qty, notes }));
          setBusy(false);
          if (ok) { setRuleId(null); setQty(1); setNotes(''); setOpen(false); }
        }} />
        <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

/** A one-off charge that is not in the catalogue. Internal staff only — it sets its own price. */
function AddCustomServiceForm() {
  const { shipment } = useShipment();
  const { run } = useActions();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ custom_name: '', quantity: 1 as number | '', price_override: '' as number | '', notes: '' });
  const [busy, setBusy] = useState(false);
  const total = (Number(f.quantity) || 0) * (Number(f.price_override) || 0);
  if (!open) return <Btn title="+ Add extra service" onPress={() => setOpen(true)} />;
  return (
    <View style={st.form}>
      <Field label="Service name *" placeholder="e.g. Pallet sorting" value={f.custom_name} maxLength={255} onChangeText={(v) => setF({ ...f, custom_name: v })} />
      <Row>
        <NumField label="Qty *" value={f.quantity} onChange={(v) => setF({ ...f, quantity: v })} style={{ width: 100 }} />
        <NumField label="Price each *" decimal value={f.price_override} onChange={(v) => setF({ ...f, price_override: v })} style={{ width: 120 }} />
        <Muted>Total <Text style={st.num}>{money(total)}</Text></Muted>
      </Row>
      <Muted>Billed on this shipment only — nothing is added to the pricing catalogue.</Muted>
      <Row>
        <Btn kind="primary" title="Add" busy={busy} onPress={async () => {
          setBusy(true);
          const ok = await run(portalAction('post', `/shipments/${shipment.id}/services/custom`, f));
          setBusy(false);
          if (ok) { setF({ custom_name: '', quantity: 1, price_override: '', notes: '' }); setOpen(false); }
        }} />
        <Btn title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

export function ServicesPanel() {
  const { shipment, viewer, flags, page } = useShipment();
  const { run } = useActions();
  const [finishing, setFinishing] = useState(false);
  const lines = shipment.requested_services || [];

  // A separate inbound record carries no services: they are picked on the outbound shipment.
  if (flags.dir === 'inbound') {
    return (
      <Panel title="Services">
        <Muted>{shipment.status === 'CANCELLED' ? 'Cancelled.' : 'Chosen once the goods arrive and are checked. Receiving and inspection are included.'}</Muted>
      </Panel>
    );
  }
  if (!flags.showWork) return null;

  const canManage = flags.canManage && !flags.awaitingStock;
  const open = lines.filter((l: any) => (l.status || 'pending') !== 'done');
  const flat = flatRateOn(shipment);
  const grandTotal = lines.reduce((sum: number, l: any) => (flat && l !== flat ? sum
    : sum + (Number(l.price_override ?? l.pricing_rule?.unit_price) || 0) * (Number(l.quantity) || 0)), 0);

  // Each line through the same endpoint as a single tick, one after the other.
  // No box label file yet: confirming also says the labels came directly.
  const boxLabelMissing = Boolean(page.finishing?.box_label_missing);
  const markAllDone = () => confirmThen(
    `Mark ${open.length} service${open.length === 1 ? '' : 's'} as done?`,
    open.map((l: any) => l.custom_name || l.pricing_rule?.service?.name || 'Service').join(', ')
      + (boxLabelMissing ? '\n\nNo box label is attached. Confirming also says the box labels were received directly and applied.' : ''),
    async () => {
      setFinishing(true);
      for (const l of open) {
        const ok = await run(portalAction('patch', `/shipments/${shipment.id}/services/${l.id}`, { quantity: l.quantity, pricing_rule_id: l.pricing_rule_id, status: 'done', labels_received_directly: boxLabelMissing }), { quiet: true });
        if (!ok) break;
      }
      setFinishing(false);
    },
    'Yes, mark all done',
  );

  return (
    <Panel title="Services" right={<Muted>{lines.length - open.length} of {lines.length} done</Muted>}>
      {flags.awaitingStock && <Muted>Record what was received before working on these services.</Muted>}
      {flags.canManage && (
        <Row>
          {!flags.awaitingStock && <AddServiceForm />}
          {viewer.isStaff && <AddCustomServiceForm />}
        </Row>
      )}
      {lines.length === 0 && <Muted>No services selected for this shipment.</Muted>}
      {lines.length > 0 && (
        <>
          <View style={st.progress}><View style={[st.progressFill, { width: `${(lines.length - open.length) / lines.length * 100}%` }]} /></View>
          {canManage && open.length > 0 && <Btn kind="success" icon="checkmark-done" title={`Mark all done (${open.length})`} busy={finishing} onPress={markAllDone} />}
          {groupServices(lines).map((g) => <ServiceGroup key={g.key} group={g} canManage={canManage} />)}
          {(canManage || open.length === 0) && (
            <Row style={{ justifyContent: 'flex-end' }}><Muted>Services total <Text style={st.num}>{money(grandTotal)}</Text></Muted></Row>
          )}
        </>
      )}
    </Panel>
  );
}

const st = StyleSheet.create({
  group: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 8 },
  line: { gap: 6 },
  name: { fontWeight: '800', color: colors.navy },
  num: { fontWeight: '800', color: colors.navy },
  form: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: colors.surface, width: '100%' },
  progress: { height: 5, borderRadius: 3, backgroundColor: colors.neutralBg, overflow: 'hidden' },
  progressFill: { height: 5, backgroundColor: colors.success },
});
