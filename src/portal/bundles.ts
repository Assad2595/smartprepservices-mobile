/**
 * Bundles on a shipment — a copy of the portal's resources/js/utils/bundles.js,
 * so units and bundles count the same in the app as on the portal.
 */

/** A shipment's bundles: its Bundling lines, each with a copy of the recipe in options.bundle. */
export const bundleLines = (selections: any[] = []): any[] => selections.filter((s) => s?.options?.bundle);

/** Units of a product that go into a shipment's bundles. */
export const unitsInBundles = (lines: any[], productId: number): number => lines.reduce((sum, s) => sum
  + (Number(s.quantity) || 0) * (s.options.bundle.items.find((i: any) => i.product_id === productId)?.quantity || 0), 0);

/** What an outbound shipment sends to Amazon: each product's single units, plus each bundle as one unit. */
export const unitsSent = (items: any[] = [], lines: any[] = []): number => items
  .reduce((sum, i) => sum + Math.max(0, (Number(i.qty_received) || 0) - unitsInBundles(lines, i.product_id)), 0)
  + lines.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

export type PackLine = { key: string; shipment_item_id?: number; bundle_line_id?: number; label: string; meta: string; toPack: number; bundle: boolean };

/**
 * One row per line that goes in the boxes: each product's single units, and
 * each bundle as one unit. Without bundles, every line as received. The box
 * form packs these rows and each can have label files of its own — the
 * portal's packLines.
 */
export const packLines = (items: any[] = [], selections: any[] = []): PackLine[] => {
  const bundles = bundleLines(selections);
  const singles = (si: any) => Math.max(0, (Number(si.qty_received) || 0) - unitsInBundles(bundles, si.product_id));
  return [
    ...items.filter((si: any) => bundles.length === 0 || singles(si) > 0)
      .map((si: any) => ({
        key: `p${si.id}`, shipment_item_id: si.id, label: si.product?.title || `Item #${si.id}`,
        // Tells apart products whose names start the same, as on the portal.
        meta: [si.product?.reference_code, si.product?.sku && `SKU ${si.product.sku}`].filter(Boolean).join(' · '),
        toPack: singles(si), bundle: false,
      })),
    ...bundles.map((sv: any) => ({ key: `b${sv.id}`, bundle_line_id: sv.id, label: sv.options.bundle.name, meta: '', toPack: Number(sv.quantity) || 0, bundle: true })),
  ];
};
