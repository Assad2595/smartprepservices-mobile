/**
 * The questions the portal asks before a status move that does more than
 * change the status (confirmMove in the portal's Shipments/Show.jsx).
 * `finishing` is the page prop from ShipmentFinishingService::summary.
 *
 *  - Ready to ship / Shipped / Completed picked ahead of time: open services
 *    are marked done and billing runs on the way.
 *  - Box labels applied with no box label file: were the labels received
 *    directly and applied?
 */

export const BOX_LABEL_TITLE = 'No box label attached';
export const BOX_LABEL_QUESTION = 'No box label is attached to this shipment.\n\nWere the box labels received directly and applied? Yes marks box labeling done.';

export type MoveQuestion = { title: string; message: string; yes: string; extra: Record<string, unknown> };

/** The question to ask before moving to `toStatus`, or null when none is needed. */
export function moveQuestion(finishing: any, toStatus: string, label: string): MoveQuestion | null {
  if (!finishing) return null;

  if ((finishing.targets || []).includes(toStatus)) {
    const open: string[] = finishing.open_services || [];
    if (!open.length && !finishing.box_label_missing && finishing.has_invoice) return null;
    const lines: string[] = [];
    if (open.length) lines.push(`• Mark ${open.length === 1 ? 'this service' : `these ${open.length} services`} done: ${open.join(', ')}.`);
    if (finishing.box_label_missing) lines.push('• No box label is attached: you confirm the box labels were received directly and applied.');
    lines.push(`• ${finishing.has_invoice ? '' : 'Generate the invoice. '}It is paid from the company's balance when there is enough credit; otherwise the shipment stops at Waiting for payment.`);
    return {
      title: `Move to ${label}?`,
      message: lines.join('\n'),
      yes: 'Move',
      extra: { labels_received_directly: Boolean(finishing.box_label_missing) },
    };
  }

  if (toStatus === 'BOX_LABELS_APPLIED' && finishing.box_label_missing) {
    return { title: BOX_LABEL_TITLE, message: BOX_LABEL_QUESTION, yes: 'Yes, mark done', extra: { labels_received_directly: true } };
  }

  return null;
}
