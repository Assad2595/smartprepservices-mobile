/**
 * How a shipment's status reads on screen: the progress steps and whose turn
 * it is. A copy of the portal's resources/js/utils/shipmentStages.js, word
 * for word, so a shipment reads the same in the app as on the portal.
 * Guidance only — what anyone may do is still decided on the server.
 */

type Shipment = { status?: string; direction?: string | null; service_type?: string };

const isForwarding = (s: Shipment) => s.service_type === 'receiving_forwarding';

/** A separate inbound record whose goods are checked in and waiting to go out. */
export function isInStock(s: Shipment): boolean {
  return s.direction === 'inbound' && s.status === (isForwarding(s) ? 'RECEIVED' : 'INSPECTION');
}

export type Step = [label: string, statuses: string[]];

/** Progress steps for the half of the journey this record covers. */
export function flowSteps(s: Shipment): Step[] {
  const fwd = isForwarding(s);
  if (s.status === 'CANCELLED') return [['Cancelled', ['CANCELLED']]];
  const onInboundList = s.direction == null && ['EXPECTED', 'RECEIVED', 'INSPECTION', 'COMPLETED', 'DELIVERED'].includes(s.status ?? '');
  if (s.direction === 'inbound' || onInboundList) {
    return fwd
      ? [['Expected', ['EXPECTED']], ['Received', ['RECEIVED']], ['Completed', ['COMPLETED', 'DELIVERED']]]
      : [['Expected', ['EXPECTED']], ['Received', ['RECEIVED']], ['Inspected', ['INSPECTION']], ['Completed', ['COMPLETED']]];
  }
  const outAp: Step[] = [
    ['Preparing', ['WAITING_FOR_FNSKU', 'FNSKU_APPLIED', 'PACKING']],
    ['Waiting for box labels', ['WAITING_FOR_BOX_LABELS']],
    ['Box labels applied', ['BOX_LABELS_APPLIED']],
    ['Payment', ['WAITING_FOR_PAYMENT', 'PAYMENT_VERIFIED']],
    ['Ready to ship', ['READY_TO_SHIP']],
    ['Shipped', ['SHIPPED']],
    ['Completed', ['COMPLETED']],
  ];
  const outRf: Step[] = [
    ['Consolidating', ['PROCESSING', 'WAITING_FOR_CUSTOMER', 'PENDING_CONSOLIDATION']],
    ['Consolidated', ['CONSOLIDATED']],
    ['Ready to ship', ['READY_FOR_SHIPMENT']],
    ['Dispatched', ['DISPATCHED']],
    ['Delivered', ['DELIVERED']],
  ];
  if (s.direction === 'outbound') return fwd ? outRf : [['New', ['INSPECTION']], ...outAp];
  return fwd
    ? [['Expected', ['EXPECTED']], ['Received', ['RECEIVED']], ...outRf]
    : [['Expected', ['EXPECTED']], ['Received', ['RECEIVED']], ['Inspected', ['INSPECTION']], ...outAp];
}

/** [who, title, text, action label, where] — where is a section key or 'outbound-create'. */
export type Turn = [who: 'warehouse' | 'company' | 'none', title: string, text: string, action?: string, where?: string];

export function turnFor(s: Shipment): Turn {
  const fwd = isForwarding(s);
  if (isInStock(s)) {
    return ['company', 'Send it out', 'Your goods are checked in and in stock. Create an outbound shipment to choose products, quantities and services.', 'Create outbound shipment', 'outbound-create'];
  }
  const map: Record<string, Turn> = {
    EXPECTED: ['warehouse', 'Receive the goods', 'Count what arrived for each product and add receiving photos.', 'Receive', 'products'],
    RECEIVED: fwd
      ? ['company', 'Request consolidation', 'Everything you added has arrived. Request consolidation once nothing else is coming.', 'Change status', 'status']
      : ['warehouse', 'Inspect the goods', 'Check the condition and report any damage.', 'Report damage', 'damage'],
    INSPECTION: ['warehouse', 'Start prep', 'Work through the services, or move straight to packing.', 'Services', 'services'],
    WAITING_FOR_FNSKU: ['company', 'Upload FNSKU labels', 'The warehouse needs your FNSKU label file to label the units.', 'Upload FNSKU labels', 'labels'],
    FNSKU_APPLIED: ['warehouse', 'Pack the units', 'Labels are on. Pack into boxes and enter box sizes.', 'Boxes', 'boxes'],
    PACKING: ['warehouse', 'Enter box details', 'Add each box with its weight, size and contents.', 'Boxes', 'boxes'],
    WAITING_FOR_BOX_LABELS: ['company', 'Upload box labels', 'The boxes are packed. Upload the Amazon box labels from Seller Central.', 'Upload box labels', 'labels'],
    BOX_LABELS_APPLIED: ['warehouse', 'Bill it', 'Labels are applied. Once every service is done, move it to payment.', 'Change status', 'status'],
    WAITING_FOR_PAYMENT: ['company', 'Pay the invoice', 'Pay or submit proof of payment so the shipment can leave.', 'Invoice', 'invoice'],
    PAYMENT_VERIFIED: ['warehouse', 'Get it ready to ship', 'Payment is verified. Book the carrier.', 'Change status', 'status'],
    READY_TO_SHIP: ['warehouse', 'Ship it', 'Hand it to the carrier and record the tracking number.', 'Delivery', 'delivery'],
    PROCESSING: ['warehouse', 'Process the parcels', 'Check the parcels before consolidation.', 'Change status', 'status'],
    WAITING_FOR_CUSTOMER: ['company', 'Answer the warehouse', 'The warehouse is waiting on an answer from you. See the timeline or your tickets.', 'History', 'history'],
    PENDING_CONSOLIDATION: ['warehouse', 'Consolidate', 'Pack everything into as few boxes as possible.', 'Boxes', 'boxes'],
    CONSOLIDATED: ['warehouse', 'Prepare for shipment', 'Boxes are packed. Get it ready to leave.', 'Change status', 'status'],
    READY_FOR_SHIPMENT: ['warehouse', 'Dispatch it', 'Hand it to the carrier and record the tracking number.', 'Delivery', 'delivery'],
    SHIPPED: ['none', 'Shipped', 'On its way to Amazon.'],
    DISPATCHED: ['none', 'Dispatched', 'On its way to the receiver.'],
    COMPLETED: ['none', 'Completed', s.direction === 'inbound' ? 'Receiving is done. Anything still in stock can go out on an outbound shipment.' : 'Nothing left to do.'],
    DELIVERED: ['none', 'Delivered', 'Nothing left to do.'],
    CANCELLED: ['none', 'Cancelled', 'This shipment was cancelled.'],
  };
  return map[s.status ?? ''] || ['none', s.status ?? '', ''];
}

/** Outbound statuses that are all one "Preparing" step (flowSteps). */
export const PREPARING_STATUSES = ['WAITING_FOR_FNSKU', 'FNSKU_APPLIED', 'PACKING'];

/**
 * The status as the progress steps read it, as on the portal's
 * ShipmentStatusBadge: an outbound record starts at the shared Inspected
 * status, which reads "New" there, and Waiting for FNSKU / FNSKU applied /
 * Packing all read "Preparing".
 */
export function statusText(s: Shipment): string {
  if (s.direction === 'outbound' && s.status === 'INSPECTION') return 'New';
  if (s.direction !== 'inbound' && PREPARING_STATUSES.includes(s.status ?? '')) return 'Preparing';
  return (s.status ?? '').replaceAll('_', ' ');
}
