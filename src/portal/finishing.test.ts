import { moveQuestion } from './finishing';

const base = { targets: ['READY_TO_SHIP', 'SHIPPED', 'COMPLETED'], open_services: [], box_label_missing: false, has_invoice: true };

describe('moveQuestion (mirrors confirmMove in the portal)', () => {
  it('asks nothing without the finishing prop or for an ordinary move', () => {
    expect(moveQuestion(null, 'READY_TO_SHIP', 'Ready to ship')).toBeNull();
    expect(moveQuestion(base, 'WAITING_FOR_PAYMENT', 'Payment')).toBeNull();
  });

  it('asks nothing for a finishing target with nothing left to do', () => {
    expect(moveQuestion(base, 'SHIPPED', 'Shipped')).toBeNull();
  });

  it('lists open services, the missing box label and billing for a finishing target', () => {
    const q = moveQuestion({ ...base, open_services: ['Box Labeling', 'Polybag'], box_label_missing: true, has_invoice: false }, 'READY_TO_SHIP', 'Ready to ship');
    expect(q?.title).toBe('Move to Ready to ship?');
    expect(q?.message).toContain('these 2 services done: Box Labeling, Polybag');
    expect(q?.message).toContain('received directly and applied');
    expect(q?.message).toContain('Generate the invoice');
    expect(q?.extra).toEqual({ labels_received_directly: true });
  });

  it('asks about labels received directly for Box labels applied with no file', () => {
    expect(moveQuestion({ ...base, box_label_missing: true }, 'BOX_LABELS_APPLIED', 'Box labels applied')?.extra).toEqual({ labels_received_directly: true });
    expect(moveQuestion(base, 'BOX_LABELS_APPLIED', 'Box labels applied')).toBeNull();
  });
});
