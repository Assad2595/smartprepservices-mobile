import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { APP_URL, colors, monoFont, statusTone } from '../../config';
import { openUrl } from '../files';
import { portalAction } from '../client';
import { dateTime, dayFirst, useShipment } from '../context';
import { Badge, Btn, confirmThen, Muted, Panel, Row, useActions } from '../ui';

/** The portal's side column (details, invoice, recent activity) and the full history. */

function Detail({ label, children, mono }: { label: string; children?: React.ReactNode; mono?: boolean }) {
  const empty = children === null || children === undefined || children === '';
  return (
    <View style={st.detail}>
      <Text style={st.dt}>{label}</Text>
      {empty ? <Text style={st.ddMuted}>—</Text> : <Text style={[st.dd, mono && { fontFamily: monoFont }]}>{children}</Text>}
    </View>
  );
}

export function DetailsPanel() {
  const { shipment, flags } = useShipment();
  const fwd = flags.isForwarding;
  const notes = (
    <View style={st.notes}>
      <Muted>Notes for the warehouse</Muted>
      <Text style={shipment.notes ? st.dd : st.ddMuted}>{shipment.notes || 'No notes'}</Text>
    </View>
  );

  if (shipment.direction === 'outbound') {
    const r = shipment.receiver;
    // The quantity of its Outbound Pallets service.
    const pallets = (shipment.requested_services || [])
      .filter((s: any) => s.pricing_rule?.service?.code === 'OUTBOUND_PALLETS')
      .reduce((sum: number, s: any) => sum + Number(s.quantity || 0), 0);
    return (
      <Panel title="Shipping details">
        <Detail label="Going to">{fwd ? 'Delivery address' : 'Amazon FBA'}</Detail>
        {!fwd && <Detail label="FBA shipment ID" mono>{shipment.amazon_shipment_id}</Detail>}
        {fwd && (
          <>
            <Detail label="Receiver">{r?.name}</Detail>
            <Detail label="Receiver phone">{r?.phone}</Detail>
            <Detail label="Address">{r ? [r.address_line_1, r.city, r.zip, r.country].filter(Boolean).join(', ') : null}</Detail>
          </>
        )}
        {shipment.is_pickup ? <Detail label="Leaves by">Self pickup from the warehouse</Detail> : null}
        {pallets > 0 && <Detail label="Pallets">{String(pallets)}</Detail>}
        {shipment.carrier_name ? <Detail label="Carrier">{shipment.carrier_name}</Detail> : null}
        <Detail label="Outbound tracking" mono>{shipment.delivery?.tracking_number || 'Added when it ships'}</Detail>
        {notes}
      </Panel>
    );
  }

  const sender = shipment.sender;
  return (
    <Panel title="Tracking details">
      {!fwd && <Detail label="Tracking number" mono>{shipment.tracking_number}</Detail>}
      {shipment.carrier_name ? <Detail label="Carrier">{shipment.carrier_name}</Detail> : null}
      <Detail label="Expected arrival">{shipment.expected_arrival ? dayFirst(shipment.expected_arrival) : null}</Detail>
      <Detail label="Shipper company">{sender?.company_name}</Detail>
      <Detail label="Shipper phone">{sender?.phone}</Detail>
      <Detail label="Shipper address">{sender?.address_line_1}</Detail>
      {fwd && (
        <>
          <Detail label="Suite">{shipment.suite?.suite_number}</Detail>
          <Detail label="Shipping method">{shipment.shipping_method}</Detail>
          {shipment.direction !== 'inbound' && <Detail label="Shipping cost">{shipment.shipping_cost}</Detail>}
        </>
      )}
      {notes}
    </Panel>
  );
}

/** Generate or rebuild this shipment's invoice from its current services (invoices.create). */
export function InvoicePanel({ onOpenInvoice }: { onOpenInvoice: (id: number) => void }) {
  const { shipment, viewer, flags } = useShipment();
  const { run } = useActions();
  const invoice = (shipment.invoices || [])[0] || null;
  const [resend, setResend] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!flags.showWork || !(viewer.isStaff && viewer.can('invoices.create'))) return null;

  const paid = Number(invoice?.amount_paid) > 0;
  const question = invoice
    ? `Rebuild invoice ${invoice.invoice_number} from this shipment's current services? Its total will be recalculated and the company's balance adjusted by the difference.`
      + (paid ? `\n\n$${Number(invoice.amount_paid).toFixed(2)} has already been applied to it. That stays applied: if the new total is higher the remainder becomes outstanding, if it is lower the difference returns to the company's balance.` : '')
    : 'Generate the invoice for this shipment from its current services?';

  return (
    <Panel title="Invoice" right={invoice ? (
      <Row gap={6}>
        <Text style={st.link} onPress={() => onOpenInvoice(invoice.id)}>{invoice.invoice_number}</Text>
        <Badge label={`$${Number(invoice.total_amount).toFixed(2)}`} />
      </Row>
    ) : undefined}>
      <Muted>{invoice
        ? 'Rebuilds this invoice from the services currently on the shipment, replacing its lines and its PDF. The invoice keeps its number; only the total changes, and the difference is posted to the company’s balance.'
        : 'Raises the invoice now, from the services currently on the shipment, rather than waiting for it to reach Waiting for payment.'}</Muted>
      <Row>
        <Switch value={resend} onValueChange={setResend} />
        <Text style={st.dd}>Email the invoice to the company</Text>
      </Row>
      <Btn kind="primary" title={invoice ? 'Regenerate invoice' : 'Generate invoice'} busy={busy} onPress={() => confirmThen(invoice ? 'Regenerate invoice' : 'Generate invoice', question, async () => {
        setBusy(true);
        await run(portalAction('post', `/shipments/${shipment.id}/invoice`, { resend }));
        setBusy(false);
      }, invoice ? 'Regenerate' : 'Generate')} />
    </Panel>
  );
}

export function RecentActivity({ onFullHistory }: { onFullHistory: () => void }) {
  const { page } = useShipment();
  const timeline = page.timeline || [];
  const recent = timeline.slice(0, 5);
  return (
    <Panel title="Recent activity" right={timeline.length > 5 ? <Btn kind="link" title="Full history" onPress={onFullHistory} /> : undefined}>
      {recent.length === 0 && <Muted>No events yet.</Muted>}
      {recent.map((e: any) => (
        <View key={e.id} style={{ gap: 1 }}>
          <Text style={st.dd}>{e.title}</Text>
          <Muted>{dateTime(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ''}</Muted>
        </View>
      ))}
    </Panel>
  );
}

/** History & timeline: newest first, who did it, and whether in the app or on the portal. */
export function Timeline() {
  const { page } = useShipment();
  const timeline = page.timeline || [];
  return (
    <Panel title="History & timeline">
      {timeline.length === 0 && <Muted>No events yet.</Muted>}
      {timeline.map((e: any) => {
        const actor = [e.actor_name, e.actor_role, e.source_label].filter(Boolean).join(' · ');
        return (
          <View key={e.id} style={st.event}>
            <View style={[st.dot, { backgroundColor: statusTone(e.metadata?.toStatus).fg }]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={st.eventTitle}>{e.title}</Text>
                <Muted>{dateTime(e.created_at)}</Muted>
              </Row>
              {e.message ? <Text style={st.dd}>{e.message}</Text> : null}
              {/* The uploaded or removed label file, kept even once replaced (portal timeline). */}
              {e.file_url ? <Text style={st.link} onPress={() => openUrl(`${APP_URL}${e.file_url}`)}>Open file</Text> : null}
              {(e.metadata?.fromStatus || e.metadata?.toStatus) && (
                <Muted>{(e.metadata.fromStatus || '').replaceAll('_', ' ')} → {(e.metadata.toStatus || '').replaceAll('_', ' ')}</Muted>
              )}
              {e.metadata?.changes && Object.entries(e.metadata.changes).map(([field, change]: [string, any]) => (
                <Muted key={field}><Text style={st.dd}>{field}</Text>: {String(change.from ?? '—')} → {String(change.to ?? '—')}</Muted>
              ))}
              {actor ? <Muted>{actor}</Muted> : null}
            </View>
          </View>
        );
      })}
    </Panel>
  );
}

const st = StyleSheet.create({
  detail: { gap: 1 },
  dt: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  dd: { color: colors.navy, fontSize: 14 },
  ddMuted: { color: colors.muted2, fontSize: 14 },
  notes: { backgroundColor: colors.surface, borderRadius: 8, padding: 10, gap: 2 },
  link: { color: colors.amber, fontWeight: '700' },
  event: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 5 },
  eventTitle: { fontWeight: '700', color: colors.navy, flexShrink: 1 },
});
