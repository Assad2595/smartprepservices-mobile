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
