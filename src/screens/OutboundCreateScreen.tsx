import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '../config';
import { errorMessage, FilePart } from '../api/client';
import { PickerField, SearchInput } from '../shared/ui';
import { showAlert } from '../shared/alert';
import { portalAction, portalPage } from '../portal/client';
import { openUrl } from '../portal/files';
import { Badge, BundleContents, BundleThumb, Btn, Field, Ids, Muted, Panel, ProductThumb, Row, Stepper } from '../portal/ui';

/**
 * New outbound shipment from stock — the portal's form (Pages/Shipments/
 * CreateOutbound.jsx), created through the portal's own storeOutbound, so the
 * units are taken oldest-first from stock, nothing more than is in stock can
 * be sent, and services are priced exactly as on the portal.
 */

const money = (n: any) => `$${(Number(n) || 0).toFixed(2)}`;
const identifiers = (p: any) => [p.reference_code, p.sku && `SKU ${p.sku}`, p.fnsku && `FNSKU ${p.fnsku}`, p.asin && `ASIN ${p.asin}`].filter(Boolean).join(' · ');

export function OutboundCreateScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const [params, setParams] = useState({ service_type: route.params?.serviceType || 'amazon_prep', company_id: route.params?.companyId || undefined });
  const [page, setPage] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const [qty, setQty] = useState<Record<number, number>>({});
  const [bundleQty, setBundleQty] = useState<Record<number, number>>({});
  const [selections, setSelections] = useState<any[]>([]);
  const [kind, setKind] = useState<'products' | 'bundles' | null>(null);
  const [pq, setPq] = useState('');
  const [notes, setNotes] = useState('');
  const [pickup, setPickup] = useState(false);
  const [label, setLabel] = useState<FilePart | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setPage(null);
    try {
      const p: any = await portalPage('/shipments/outbound/create', params);
      setPage(p);
      setQty({});
      setBundleQty({});
      setKind(p.canBundle ? null : 'products');
      // A service this company has its own price for starts ticked.
      setSelections((p.services || [])
        .filter((sv: any) => !sv.locked && !(sv.pricing_rules || []).some((r: any) => r.max_qty !== null || r.min_qty > 1))
        .map((sv: any) => (sv.pricing_rules || []).find((r: any) => r.company_id))
        .filter(Boolean)
        .map((r: any) => ({ pricing_rule_id: r.id, quantity: 1, scope: null })));
      setError(null);
    } catch (e: any) {
      setError(errorMessage(e));
    }
  }, [params]);

  useEffect(() => { load(); }, [load]);

  const stock: any[] = page?.stock || [];
  const bundles: any[] = page?.bundles || [];
  const services: any[] = page?.services || [];
  const isFba = (page?.serviceType || params.service_type) === 'amazon_prep';

  const chosen = stock.filter((p) => p.id in qty);
  const chosenBundles = bundles.filter((b) => b.id in bundleQty);
  const bundleCount = (b: any) => bundleQty[b.id] || 0;
  const bundleTotal = chosenBundles.reduce((sum, b) => sum + bundleCount(b), 0);
  const usedByBundles = (productId: number, exceptId: number | null = null) => chosenBundles.reduce((sum, b) => (b.id === exceptId ? sum
    : sum + bundleCount(b) * (b.items.find((i: any) => i.product_id === productId)?.quantity || 0)), 0);
  const availableOf = (productId: number) => stock.find((p) => p.id === productId)?.available || 0;
  const maxBundles = (b: any) => (b.items.length === 0 ? 0 : Math.min(...b.items.map((i: any) => Math.floor(
    Math.max(0, availableOf(i.product_id) - (qty[i.product_id] || 0) - usedByBundles(i.product_id, b.id)) / Math.max(i.quantity, 1)))));
  const singleUnits = stock.reduce((sum, p) => sum + (qty[p.id] || 0), 0);
  const units = singleUnits + bundleTotal;

  const has = (text: string, values: any[]) => { const q = text.trim().toLowerCase(); return !q || values.filter(Boolean).join(' ').toLowerCase().includes(q); };
  const matches = stock.filter((p) => has(pq, [p.reference_code, p.title, p.sku, p.fnsku, p.asin]));
  const bundleMatches = bundles.filter((b) => has(pq, [b.name, b.sku, b.fnsku, ...b.items.flatMap((i: any) => [i.sku, i.title])]));

  const toggleProduct = (p: any) => setQty((prev) => { const next = { ...prev }; if (p.id in next) delete next[p.id]; else next[p.id] = 1; return next; });
  const setProductQty = (p: any, value: number) => setQty((prev) => ({ ...prev, [p.id]: Math.max(1, Math.min(Math.max(1, p.available - usedByBundles(p.id)), value || 1)) }));
  const toggleBundle = (b: any) => setBundleQty((prev) => { const next = { ...prev }; if (b.id in next) delete next[b.id]; else if (maxBundles(b) > 0) next[b.id] = 1; return next; });
  const setBundleCount = (b: any, value: number) => setBundleQty((prev) => ({ ...prev, [b.id]: Math.max(1, Math.min(maxBundles(b), value || 1)) }));

  // ---- services
  const isQtyTiered = (sv: any) => (sv.pricing_rules || []).some((r: any) => r.max_qty !== null || r.min_qty > 1);
  const isIncluded = (sv: any) => Boolean(sv.locked) || isQtyTiered(sv);
  const included = services.filter(isIncluded);
  const optional = services.filter((sv) => !isIncluded(sv));
  const ruleIds = (sv: any) => (sv.pricing_rules || []).map((r: any) => r.id);
  const selOf = (sv: any) => selections.find((x) => ruleIds(sv).includes(x.pricing_rule_id));
  const chosenRule = (sv: any) => { const sel = selOf(sv); return sel ? (sv.pricing_rules || []).find((r: any) => r.id === sel.pricing_rule_id) : null; };
  const perUnit = (sv: any) => sv.basis === 'PER_UNIT';
  const perBox = (sv: any) => ['PER_BOX', 'WEIGHT_BASED'].includes(sv.basis);
  const isCounted = (sv: any) => sv.basis === 'FLAT';
  const countOf = (sv: any) => selOf(sv)?.quantity || 1;

  const scopeRows = [
    ...chosen.map((p) => ({ key: `p${p.id}`, label: p.title, units: qty[p.id] || 0, product: p })),
    ...chosenBundles.map((b) => ({ key: `b${b.id}`, label: b.name, units: bundleCount(b), bundle: b })),
  ];
  const allKeys = scopeRows.map((r) => r.key);
  const scopeOf = (sel: any) => (sel?.scope || allKeys).filter((k: string) => allKeys.includes(k));
  const unitsOf = (sel: any) => scopeRows.filter((r) => scopeOf(sel).includes(r.key)).reduce((sum, r) => sum + r.units, 0);
  const updateSel = (sv: any, patch: any) => setSelections((prev) => prev.map((x) => (ruleIds(sv).includes(x.pricing_rule_id) ? { ...x, ...patch } : x)));
  const pick = (sv: any, rule: any) => {
    const current = selOf(sv);
    const others = selections.filter((x) => x !== current);
    setSelections(rule ? [...others, { pricing_rule_id: rule.id, quantity: perUnit(sv) ? Math.max(unitsOf(current), 1) : countOf(sv), scope: current?.scope || null }] : others);
  };
  const toggleScoped = (sv: any, key: string) => {
    const keys = scopeOf(selOf(sv));
    const next = keys.includes(key) ? keys.filter((k: string) => k !== key) : [...keys, key];
    if (next.length > 0) updateSel(sv, { scope: next });
  };

  // A per-unit service follows its units as the shipment changes.
  useEffect(() => {
    setSelections((prev) => {
      const next = prev.map((sel) => {
        const sv = optional.find((s2) => ruleIds(s2).includes(sel.pricing_rule_id));
        if (sv && perUnit(sv)) {
          const keys = sel.scope ? scopeOf(sel) : null;
          const scoped = keys && keys.length > 0 ? keys : null;
          return { ...sel, scope: scoped, quantity: Math.max(unitsOf({ scope: scoped }), 1) };
        }
        if (sv && isCounted(sv) && sel.quantity > Math.max(units, 1)) return { ...sel, quantity: Math.max(units, 1) };
        return sel;
      });
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
  }, [units, allKeys.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const tierRule = (sv: any) => (sv.pricing_rules || []).find((r: any) => units >= r.min_qty && (r.max_qty === null || units <= r.max_qty));
  const estimate = useMemo(() => {
    const opt = optional.reduce((sum, sv) => {
      const r = chosenRule(sv);
      if (r && perUnit(sv)) return sum + unitsOf(selOf(sv)) * Number(r.unit_price || 0);
      if (r && isCounted(sv)) return sum + countOf(sv) * Number(r.unit_price || 0);
      return sum;
    }, 0);
    const inc = included.reduce((sum, sv) => { const r = isQtyTiered(sv) ? tierRule(sv) : null; return r && perUnit(sv) ? sum + units * Number(r.unit_price || 0) : sum; }, 0);
    return opt + inc;
  }, [selections, qty, units, services]); // eslint-disable-line react-hooks/exhaustive-deps
  const bundleCharges = chosenBundles.reduce((sum, b) => sum + bundleCount(b) * Number(b.rule?.unit_price || 0), 0);
  const estimateTotal = estimate + bundleCharges;

  const pickLabel = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (!res.canceled && res.assets?.length) setLabel({ uri: res.assets[0].uri, fileName: res.assets[0].name, mimeType: res.assets[0].mimeType || 'application/pdf' });
  };

  const submit = async () => {
    const idsOf = (keys: string[], prefix: string) => keys.filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(1)));
    const data: Record<string, unknown> = {
      service_type: page.serviceType,
      company_id: page.companyId,
      items: stock.filter((p) => (qty[p.id] || 0) > 0).map((p) => ({ product_id: p.id, quantity: qty[p.id] })),
      bundles: chosenBundles.map((b) => ({ bundle_id: b.id, count: bundleQty[b.id] })),
      service_selections: selections.map(({ scope, ...sel }) => (scope ? { ...sel, product_ids: idsOf(scope, 'p'), bundle_ids: idsOf(scope, 'b') } : sel)),
      notes,
      is_pickup: pickup ? 1 : 0,
    };
    setBusy(true);
    // Always multipart, as the portal sends it (forceFormData), with the label when there is one.
    const result = await portalAction('post', '/shipments/outbound', data, label ? [{ field: 'fnsku_label', file: label }] : []);
    setBusy(false);
    if (!result.ok) { showAlert('This shipment could not be created', result.message); return; }
    const newId = Number(result.redirect?.match(/\/shipments\/(\d+)/)?.[1]);
    if (newId) nav.replace('ShipmentDetail', { id: newId });
    else nav.goBack();
  };

  if (!page) {
    return <View style={styles.center}>{error ? <><Text style={{ color: colors.danger, textAlign: 'center' }}>{error}</Text><Btn title="Try again" onPress={load} /></> : <ActivityIndicator color={colors.navy} />}</View>;
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={{ padding: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      {page.canSelectCompany && (
        <Panel>
          <PickerField label="Company *" value={page.companyId} options={(page.companies || []).map((c: any) => ({ value: c.id, label: c.name }))}
            onChange={(v) => v && setParams((p) => ({ ...p, company_id: Number(v) }))} />
        </Panel>
      )}

      <Panel title={`1. ${page.canBundle ? 'What are you sending?' : 'Products from your inventory'}`}>
        {page.canBundle && stock.length > 0 && (
          <View style={{ gap: 8 }}>
            {[
              { key: 'products', icon: 'cube-outline', title: 'Single products', text: `Units of your products, sent as they are · ${stock.length} product${stock.length === 1 ? '' : 's'} in stock` },
              { key: 'bundles', icon: 'albums-outline', title: 'Bundles', text: `Products packed together and sold as one item · ${bundles.length} bundle${bundles.length === 1 ? '' : 's'}` },
            ].map((k) => (
              <Pressable key={k.key} onPress={() => { setKind(k.key as any); setPq(''); }} style={[styles.kind, kind === k.key && styles.kindOn]}>
                <Ionicons name={k.icon as any} size={20} color={colors.navy} />
                <View style={{ flex: 1 }}><Text style={styles.bold}>{k.title}</Text><Muted>{k.text}</Muted></View>
              </Pressable>
            ))}
          </View>
        )}
        {stock.length === 0 && <Muted>Nothing is in the warehouse yet. Create an inbound shipment first.</Muted>}
        {stock.length > 0 && kind !== null && (
          <View style={{ gap: 8 }}>
            <SearchInput value={pq} onChangeText={setPq} scannable
              placeholder={kind === 'bundles' ? 'Search bundles by name, SKU or a product in it' : 'Search product ID, name, SKU, FNSKU or ASIN'}
              onSubmit={() => {
                // As on the portal: Enter (or a scan) adds the top match.
                if (kind === 'bundles') { const top = bundleMatches[0]; if (top && !(top.id in bundleQty)) toggleBundle(top); }
                else if (matches[0] && !(matches[0].id in qty)) toggleProduct(matches[0]);
                setPq('');
              }} />
            <ScrollView style={styles.pickList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
              {kind === 'bundles' ? (
                <>
                  {bundleMatches.map((b) => {
                    const on = b.id in bundleQty;
                    const max = maxBundles(b);
                    return (
                      <Pressable key={b.id} disabled={!on && max === 0} onPress={() => toggleBundle(b)} style={[styles.pickRow, on && styles.pickOn, !on && max === 0 && { opacity: 0.45 }]}>
                        <BundleThumb size={28} />
                        <Text style={styles.pickName} numberOfLines={1}>{b.name}</Text>
                        <Ids>{max > 0 || on ? `can make ${max}` : 'not enough stock'}</Ids>
                        <Text style={styles.pickAct}>{on ? '✓' : '+'}</Text>
                      </Pressable>
                    );
                  })}
                  {bundles.length === 0 && <Muted>No bundles yet. Create one (6 of one product, or 1 each of two products) and it shows up here.</Muted>}
                </>
              ) : (
                <>
                  {matches.map((p) => {
                    const on = p.id in qty;
                    return (
                      <Pressable key={p.id} onPress={() => toggleProduct(p)} style={[styles.pickRow, on && styles.pickOn]}>
                        <ProductThumb product={p} size={28} />
                        <Text style={styles.pickName} numberOfLines={1}>{p.title}</Text>
                        <Ids>{p.sku} · {p.available} in stock</Ids>
                        <Text style={styles.pickAct}>{on ? '✓' : '+'}</Text>
                      </Pressable>
                    );
                  })}
                  {matches.length === 0 && <Muted>No product in stock matches “{pq}”.</Muted>}
                </>
              )}
            </ScrollView>
            {kind === 'products' && matches.some((p) => !(p.id in qty)) && (
              <Btn title={`+ Add all ${matches.filter((p) => !(p.id in qty)).length} ${pq.trim() ? 'matching ' : ''}products`}
                onPress={() => setQty((prev) => matches.filter((p) => !(p.id in prev)).reduce((next, p) => ({ ...next, [p.id]: 1 }), { ...prev }))} />
            )}

            <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <Text style={styles.bold}>In this shipment</Text>
              <Row gap={6}>
                <Muted>{chosen.length} product{chosen.length === 1 ? '' : 's'} · {singleUnits} unit{singleUnits === 1 ? '' : 's'}{chosenBundles.length > 0 ? ` · ${bundleTotal} bundle${bundleTotal === 1 ? '' : 's'}` : ''}</Muted>
                {units > 0 && <Btn kind="link" title="Remove all" onPress={() => { setQty({}); setBundleQty({}); }} />}
              </Row>
            </Row>
            {units === 0 && <Muted>Nothing added yet. Tap {kind === 'bundles' ? 'a bundle' : 'a product'} above.</Muted>}
            {chosen.map((p) => {
              const q = qty[p.id] || 0;
              return (
                <View key={`p${p.id}`} style={styles.sel}>
                  <Row>
                    <ProductThumb product={p} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bold} numberOfLines={1}>{p.title}</Text>
                      <Ids>{[identifiers(p), `${p.available} in stock`, usedByBundles(p.id) > 0 && `${usedByBundles(p.id)} in bundles`].filter(Boolean).join(' · ')}</Ids>
                    </View>
                    <Btn kind="link" icon="close" onPress={() => toggleProduct(p)} />
                  </Row>
                  <Row>
                    <Stepper label={`units of ${p.title}`} value={q} min={1} max={Math.max(1, p.available - usedByBundles(p.id))} onChange={(v) => setProductQty(p, v)} />
                    <Btn title={`All ${p.available}`} onPress={() => setProductQty(p, p.available)} />
                  </Row>
                </View>
              );
            })}
            {chosenBundles.map((b) => {
              const n = bundleCount(b);
              const max = maxBundles(b);
              return (
                <View key={`b${b.id}`} style={styles.sel}>
                  <Row>
                    <BundleThumb size={36} />
                    <View style={{ flex: 1 }}>
                      <Row gap={6}><Text style={styles.bold} numberOfLines={1}>{b.name}</Text><Badge tone="info" label="Bundle" /></Row>
                      <Ids>{[b.fnsku && `FNSKU ${b.fnsku}`, b.rule && `${money(b.rule.unit_price)} per bundle`].filter(Boolean).join(' · ')}</Ids>
                      <BundleContents items={b.items} />
                    </View>
                    <Btn kind="link" icon="close" onPress={() => toggleBundle(b)} />
                  </Row>
                  <Row>
                    <Stepper label={`how many ${b.name}`} value={n} min={1} max={max} onChange={(v) => setBundleCount(b, v)} />
                    <Btn title={`Max ${max}`} onPress={() => setBundleCount(b, max)} />
                  </Row>
                </View>
              );
            })}
            {bundleTotal > 0 && <Muted>Ships to Amazon as <Text style={styles.bold}>{units} item{units === 1 ? '' : 's'}: {bundleTotal} bundle{bundleTotal === 1 ? '' : 's'} + {singleUnits} single unit{singleUnits === 1 ? '' : 's'}</Text></Muted>}
          </View>
        )}
      </Panel>

      <Panel title="2. Services">
        <Muted>Tick what this shipment needs</Muted>
        {included.length > 0 && <Row gap={4}><Muted>Always included:</Muted>{included.map((sv) => <Badge key={sv.id} label={sv.name} />)}</Row>}
        {units === 0 && optional.length > 0 && <Muted>Choose products and quantities above first.</Muted>}
        {bundleTotal > 0 && (
          <View style={[styles.svc, styles.svcOn]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><Text style={styles.bold}>Bundling & Kitting</Text><Muted>Charged per bundle, by how many items it holds</Muted></View>
              <Muted>{money(bundleCharges)}</Muted>
            </Row>
            {chosenBundles.map((b) => <Muted key={b.id}>{b.name}: {bundleCount(b)} × {money(b.rule?.unit_price)}{b.rule?.name ? ` (${b.rule.name}${b.rule.size === b.size ? '' : ' rate'})` : ''} = {money(bundleCount(b) * Number(b.rule?.unit_price || 0))}</Muted>)}
          </View>
        )}
        {units > 0 && optional.map((sv) => {
          const rule = chosenRule(sv);
          const rules = sv.pricing_rules || [];
          const sel = selOf(sv);
          const serviceUnits = unitsOf(sel);
          return (
            <View key={sv.id} style={[styles.svc, rule && styles.svcOn]}>
              <Pressable onPress={() => pick(sv, rule ? null : rules[0])} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Ionicons name={rule ? 'checkbox' : 'square-outline'} size={22} color={rule ? colors.navy : colors.muted2} />
                <View style={{ flex: 1 }}>
                  <Row gap={6}><Text style={styles.bold}>{sv.name}</Text>{sv.staff_only && <Badge label="Warehouse only" />}</Row>
                  {sv.description ? <Muted>{sv.description}</Muted> : null}
                </View>
                {rules[0] && <Muted>{rules.length > 1 ? 'from ' : ''}{money(Math.min(...rules.map((r: any) => Number(r.unit_price) || 0)))}{perUnit(sv) ? ' / unit' : ''}{perBox(sv) ? ' / box' : ''}</Muted>}
              </Pressable>
              {rule && (
                <View style={{ gap: 8, marginTop: 8 }}>
                  {rules.length > 1 && (
                    <Row gap={6}>{rules.map((r: any) => <Btn key={r.id} kind={r.id === rule.id ? 'primary' : 'outline'} title={`${r.name || 'Standard'} · ${money(r.unit_price)}`} onPress={() => pick(sv, r)} />)}</Row>
                  )}
                  {perUnit(sv) && scopeRows.length > 1 && (
                    <Row gap={6}>
                      <Muted>Apply to</Muted>
                      <Btn kind={sel.scope ? 'outline' : 'primary'} title="All products" onPress={() => updateSel(sv, { scope: null })} />
                      <Btn kind={sel.scope ? 'primary' : 'outline'} title="Only some" onPress={() => updateSel(sv, { scope: allKeys })} />
                    </Row>
                  )}
                  {perUnit(sv) && sel.scope && scopeRows.length > 1 && scopeRows.map((row) => (
                    <Pressable key={row.key} onPress={() => toggleScoped(sv, row.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name={scopeOf(sel).includes(row.key) ? 'checkbox' : 'square-outline'} size={20} color={colors.navy} />
                      {'product' in row ? <ProductThumb product={row.product} size={24} /> : <BundleThumb size={24} />}
                      <Text style={{ flex: 1 }} numberOfLines={1}>{row.label}</Text>
                      <Muted>{row.units}</Muted>
                    </Pressable>
                  ))}
                  {perUnit(sv) && <Muted>{serviceUnits} units × {money(rule.unit_price)} = <Text style={styles.bold}>{money(serviceUnits * Number(rule.unit_price || 0))}</Text></Muted>}
                  {perBox(sv) && <Muted>{money(rule.unit_price)} per box · counted when the warehouse packs</Muted>}
                  {isCounted(sv) && (
                    <Row>
                      <Muted>How many?</Muted>
                      <Stepper value={countOf(sv)} min={1} max={Math.max(units, 1)} onChange={(v) => updateSel(sv, { quantity: Math.max(1, Math.min(Math.max(units, 1), v)) })} />
                      <Muted>{countOf(sv)} × {money(rule.unit_price)} = {money(countOf(sv) * Number(rule.unit_price || 0))} · up to {units}</Muted>
                    </Row>
                  )}
                </View>
              )}
            </View>
          );
        })}
        {services.length === 0 && <Muted>No services are set up for this destination.</Muted>}
        {estimateTotal > 0 && <Muted>Estimated services <Text style={styles.bold}>{money(estimateTotal)}{isFba ? ' + box charges at packing' : ''}</Text></Muted>}
      </Panel>

      {isFba && (
        <Panel title="3. Label files" right={<Muted>Optional</Muted>}>
          <Muted>Can be added from the shipment page later. PDF, PNG or JPG, up to 10 MB.</Muted>
          <Btn icon="document-attach-outline" title={label ? `FNSKU label: ${label.fileName}` : 'Choose FNSKU label'} onPress={pickLabel} />
          {label && <Btn kind="link" title="Remove file" onPress={() => setLabel(null)} />}
          {page.fnskuSampleUrl ? <Text style={{ color: colors.amber, fontWeight: '600' }} onPress={() => openUrl(page.fnskuSampleUrl)}>See a sample FNSKU label file</Text> : null}
        </Panel>
      )}

      <Panel>
        <Pressable onPress={() => setPickup(!pickup)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityRole="checkbox" accessibilityState={{ checked: pickup }}>
          <Ionicons name={pickup ? 'checkbox' : 'square-outline'} size={22} color={colors.navy} />
          <Text style={{ flex: 1 }}>Self pickup from the warehouse</Text>
        </Pressable>
        <Muted>You or your carrier collect it. Going on pallets? Tick Outbound Pallets under Services.</Muted>
        <Field label="Notes for the warehouse" multiline maxLength={2000} placeholder="Anything the warehouse should know about this shipment" value={notes} onChangeText={setNotes} />
      </Panel>

      {units === 0 && stock.length > 0 && <Muted style={{ textAlign: 'right', marginBottom: 6 }}>Choose at least one product or bundle to send.</Muted>}
      <Btn kind="primary" small={false} title="Create outbound shipment" busy={busy} disabled={units === 0} onPress={submit} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.surface },
  bold: { fontWeight: '800', color: colors.navy },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 },
  kindOn: { borderColor: colors.navy, backgroundColor: colors.accentBg },
  pickList: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, maxHeight: 320 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  pickOn: { backgroundColor: colors.accentBg },
  pickName: { flex: 1, fontWeight: '600', color: colors.navy },
  pickAct: { fontWeight: '800', color: colors.navy, width: 18, textAlign: 'center' },
  sel: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: '#fff' },
  svc: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 },
  svcOn: { borderColor: colors.navy, backgroundColor: '#fff' },
});
