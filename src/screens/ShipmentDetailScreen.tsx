import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { errorMessage } from '../api/client';
import { portalPage } from '../portal/client';
import { flagsFor, ShipmentContext, ShipmentPage, Viewer } from '../portal/context';
import { ActionsProvider, Btn, FlashBanner, Muted } from '../portal/ui';
import { Header, NextStep, ReopenBanner, SendOutPanel, ShipmentProgress, StatStrip, StatusChanger } from '../portal/sections/Top';
import { ProductsPanel, ReceivePanel } from '../portal/sections/Products';
import { ServicesPanel } from '../portal/sections/Services';
import { BoxDetails } from '../portal/sections/Boxes';
import { DamagePanel, DeliverySection, LabelsPanel, PhotosPanel } from '../portal/sections/Files';
import { DetailsPanel, InvoicePanel, RecentActivity, Timeline } from '../portal/sections/Aside';

/**
 * A shipment, laid out like the portal's shipment page (Pages/Shipments/
 * Show.jsx) so someone who knows one knows the other: the same sections in
 * the same order, with the same names and the same buttons.
 *
 * Its data is the portal page's own (GET /api/portal/shipments/{id}) and every
 * action runs the portal's own code (PortalBridge), so the rules — stock,
 * automatic status moves, billing gate, timeline — are the portal's exactly.
 * Each change done here is marked "via mobile app" on the timeline.
 */
export function ShipmentDetailScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const id = route.params?.id;
  const { can, roles, user } = useAuth();
  const [page, setPage] = useState<ShipmentPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [receiving, setReceiving] = useState<boolean | null>(null);
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const data = await portalPage<ShipmentPage>(`/shipments/${id}`);
      setPage(data);
      setError(null);
    } catch (e: any) {
      setError(errorMessage(e));
    }
  }, [id]);

  // On open, and every minute while it is on screen: several people work one shipment.
  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]));

  const viewer: Viewer = useMemo(() => ({
    can,
    isStaff: Boolean(user?.isInternal ?? true),
    isAdmin: roles.includes('Super Admin') || roles.includes('Admin'),
    isSuperAdmin: roles.includes('Super Admin'),
  }), [can, roles, user]);

  const flags = useMemo(() => (page ? flagsFor(page, viewer) : null), [page, viewer]);

  // Amazon Prep is received on one panel, which opens by itself while nothing has arrived.
  const quickReceive = Boolean(page && flags && flags.canReceive && flags.showReceiving && !flags.isForwarding && page.shipment.status !== 'CANCELLED');
  useEffect(() => {
    if (page && flags && receiving === null) setReceiving(quickReceive && page.shipment.status === 'EXPECTED' && flags.receivedUnits === 0);
  }, [page, flags, quickReceive, receiving]);

  useEffect(() => {
    if (page) nav.setOptions({ title: page.shipment.reference_code });
  }, [page, nav]);

  const at = (key: string) => (e: any) => { offsets.current[key] = e.nativeEvent.layout.y; };
  const goTo = (where: string) => {
    if (where === 'outbound-create') {
      nav.navigate('OutboundCreate', { serviceType: page?.shipment.service_type, companyId: page?.shipment.company_id });
      return;
    }
    if (where === 'products' && quickReceive) setReceiving(true);
    const y = offsets.current[where];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  };

  if (!page || !flags) {
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            <Btn title="Try again" onPress={load} />
          </>
        ) : <ActivityIndicator color={colors.navy} />}
      </View>
    );
  }

  const shipment = page.shipment;
  const canEdit = viewer.can('shipments.edit') || viewer.can('packages.edit') || viewer.can('master_shipments.edit');

  return (
    <ShipmentContext.Provider value={{ page, shipment, viewer, flags }}>
      <ActionsProvider reload={load}>
        <ScrollView
          ref={scroll}
          style={styles.wrap}
          contentContainerStyle={{ padding: 14, paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        >
          <FlashBanner />
          <Header onDeleted={() => nav.goBack()} />
          {canEdit && <View style={{ marginBottom: 10, alignSelf: 'flex-start' }}><Btn icon="create-outline" title="Edit shipment" onPress={() => nav.navigate('ShipmentEdit', { id: shipment.id })} /></View>}
          <ShipmentProgress />
          <ReopenBanner />
          <NextStep onGo={goTo} />
          <SendOutPanel onOpenShipment={(sid) => nav.push('ShipmentDetail', { id: sid })} />
          <StatStrip />
          <View onLayout={at('status')}><StatusChanger /></View>

          <View onLayout={at('products')}>
            {receiving ? (
              <ReceivePanel onClose={() => setReceiving(false)} />
            ) : (
              <ProductsPanel
                onOpenProduct={(pid) => nav.navigate('ProductDetail', { id: pid })}
                onEditReceiving={quickReceive && flags.receivedUnits > 0 ? () => setReceiving(true) : undefined}
              />
            )}
          </View>
          <View onLayout={at('damage')}><DamagePanel /></View>
          <View onLayout={at('services')}><ServicesPanel /></View>
          {flags.showPacking && <View onLayout={at('boxes')}><BoxDetails /></View>}
          <View onLayout={at('labels')}><LabelsPanel /></View>
          <View onLayout={at('delivery')}><DeliverySection /></View>
          <PhotosPanel />

          <DetailsPanel />
          <View onLayout={at('invoice')}><InvoicePanel onOpenInvoice={(iid) => nav.navigate('InvoiceDetail', { id: iid })} /></View>
          <RecentActivity onFullHistory={() => goTo('history')} />
          <View onLayout={at('history')}><Timeline /></View>
          <Muted style={{ textAlign: 'center', marginTop: 6 }}>Pull down to refresh</Muted>
        </ScrollView>
      </ActionsProvider>
    </ShipmentContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.surface },
  error: { color: colors.danger, textAlign: 'center' },
});
