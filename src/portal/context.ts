import { createContext, useContext } from 'react';

/**
 * Everything a section of the shipment screen needs: the portal page's own
 * data (ShipmentController::show, through /api/portal) and who is looking.
 * The permission flags are worked out exactly as the portal page works them
 * out (Pages/Shipments/Show.jsx), so the same buttons appear in both.
 */
export type ShipmentPage = {
  shipment: any;
  allowedTransitions: { value: string; label: string }[];
  reachableStatuses: string[];
  /** ShipmentFinishingService::summary — what the move questions say (finishing.ts). Staff only. */
  finishing?: { targets: string[]; open_services: string[]; box_label_missing: boolean; has_invoice: boolean } | null;
  timeline: any[];
  services: any[];
  photoPurposes: string[];
  products: any[];
  fnskuSampleUrl: string | null;
  stockLinks: Record<string, any>;
  splitFlow: boolean;
  list: 'inbound' | 'outbound';
  outboundStock: any[];
};

export type Viewer = {
  can: (permission: string) => boolean;
  isStaff: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
};

export type ShipmentCtx = { page: ShipmentPage; shipment: any; viewer: Viewer; flags: Flags };

export type Flags = {
  canManage: boolean;
  canReceive: boolean;
  canPack: boolean;
  canFnsku: boolean;
  canBoxLabel: boolean;
  canUploadDocuments: boolean;
  canRecordDelivery: boolean;
  isForwarding: boolean;
  dir: 'inbound' | 'outbound' | null;
  showWork: boolean;
  showReceiving: boolean;
  showPacking: boolean;
  awaitingStock: boolean;
  receivedUnits: number;
};

export function flagsFor(page: ShipmentPage, viewer: Viewer): Flags {
  const s = page.shipment;
  const { can, isStaff } = viewer;
  const dir = (s.direction || null) as Flags['dir'];
  const receivedUnits = (s.items || []).reduce((sum: number, i: any) => sum + (Number(i.qty_received) || 0), 0);
  const beforePrep = dir === null && ['EXPECTED', 'RECEIVED', 'INSPECTION'].includes(s.status);
  const hasPackingRecords = (s.boxes || []).length > 0 || (s.label_files || []).length > 0
    || Boolean(s.delivery) || (s.delivery_photos || []).length > 0;
  const showWork = dir !== 'inbound';

  return {
    canManage: isStaff && (can('shipments.edit') || can('packages.edit') || can('master_shipments.edit')),
    canReceive: isStaff && (can('shipments.receive') || can('packages.receive')),
    canPack: isStaff && can('shipments.packing'),
    canFnsku: can('shipments.upload_fnsku'),
    canBoxLabel: can('shipments.upload_box_labels'),
    canUploadDocuments: can('packages.upload_documents'),
    canRecordDelivery: isStaff && (can('shipments.dispatch') || can('master_shipments.dispatch')),
    isForwarding: s.service_type === 'receiving_forwarding',
    dir,
    showWork,
    showReceiving: dir !== 'outbound',
    showPacking: showWork && !(beforePrep && !hasPackingRecords),
    awaitingStock: receivedUnits === 0 && !viewer.isAdmin,
    receivedUnits,
  };
}

export const ShipmentContext = createContext<ShipmentCtx | null>(null);

export function useShipment(): ShipmentCtx {
  const ctx = useContext(ShipmentContext);
  if (!ctx) throw new Error('useShipment outside ShipmentContext');
  return ctx;
}

/** The portal's day-first date: 30 Nov 2026. */
export function dayFirst(value?: string | null): string {
  if (!value) return '';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00` : String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(value?: string | null): string {
  if (!value) return '';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
