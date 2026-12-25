import React, { useEffect, useState } from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { shipmentIdFrom } from '../notifications/push';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { ActivityIndicator, View } from 'react-native';
// This path, not '@expo/vector-icons': the package root bundles every icon font.
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { UpdatePrompt } from '../shared/UpdatePrompt';
import { useAuth } from '../auth/AuthContext';
import { LoginScreen } from '../screens/LoginScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { ShipmentsScreen } from '../screens/ShipmentsScreen';
import { ShipmentDetailScreen } from '../screens/ShipmentDetailScreen';
import { ShipmentCreateScreen } from '../screens/ShipmentCreateScreen';
import { ShipmentEditScreen } from '../screens/ShipmentEditScreen';
import { OutboundCreateScreen } from '../screens/OutboundCreateScreen';
import { ProductsScreen } from '../screens/ProductsScreen';
import { ProductDetailScreen } from '../screens/ProductDetailScreen';
import { ProductFormScreen } from '../screens/ProductFormScreen';
import { InvoicesScreen } from '../screens/InvoicesScreen';
import { InvoiceDetailScreen } from '../screens/InvoiceDetailScreen';
import { InvoiceFormScreen } from '../screens/InvoiceFormScreen';
import { PaymentsScreen } from '../screens/PaymentsScreen';
import { PaymentDetailScreen } from '../screens/PaymentDetailScreen';
import { PaymentFormScreen } from '../screens/PaymentFormScreen';
import { TasksScreen } from '../screens/TasksScreen';
import { TaskFormScreen } from '../screens/TaskFormScreen';
import { CompaniesScreen } from '../screens/CompaniesScreen';
import { CompanyDetailScreen } from '../screens/CompanyDetailScreen';
import { CompanyFormScreen } from '../screens/CompanyFormScreen';
import { UsersScreen } from '../screens/UsersScreen';
import { UserDetailScreen } from '../screens/UserDetailScreen';
import { UserFormScreen } from '../screens/UserFormScreen';
import { ExpensesScreen } from '../screens/ExpensesScreen';
import { ExpenseFormScreen } from '../screens/ExpenseFormScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { NotificationBell, UnreadProvider } from '../notifications/unread';
import { colors } from '../config';

// Ink header with heavy titles and no shadow line (design canvas).
const headerOptions = {
  headerStyle: { backgroundColor: colors.navy },
  headerTintColor: '#F5F3EE',
  headerTitleStyle: { fontWeight: '800' as const },
  headerShadowVisible: false,
};

const modalScreenOptions = {
  ...headerOptions,
  presentation: 'modal' as const,
};

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<any>();
const Tabs = createBottomTabNavigator();

/**
 * Tabs appear by permission only — a role is just a bundle of permissions,
 * so nothing here checks role names. The backend gates every endpoint the
 * same way; this only avoids showing a tab that would come back 403.
 */
const TAB_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Home: 'grid-outline',
  Products: 'cube-outline',
  Inbound: 'arrow-down-circle-outline',
  Outbound: 'arrow-up-circle-outline',
  More: 'ellipsis-horizontal',
};

function MainTabs() {
  const { can } = useAuth();
  const insets = useSafeAreaInsets();

  return (
    <>
    {/* Offers a newer build uploaded on the portal (Android only). */}
    <UpdatePrompt />
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        ...headerOptions,
        tabBarActiveTintColor: colors.amber,
        tabBarInactiveTintColor: colors.muted2,
        tabBarIcon: ({ color }) => <Ionicons name={TAB_ICONS[route.name] ?? 'ellipse-outline'} size={22} color={color} />,
        tabBarLabelStyle: { fontSize: 10, lineHeight: 15, fontWeight: '600' },
        // Room for icon and label, above the phone's own navigation bar.
        tabBarStyle: { height: 56 + insets.bottom, backgroundColor: colors.panel, borderTopColor: colors.border },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarAllowFontScaling: false,
        // The bell, top right, as in the portal's top bar.
        headerRight: () => <NotificationBell />,
      })}
    >
      <Tabs.Screen name="Home" component={DashboardScreen} />
      {can('products.view') && <Tabs.Screen name="Products" component={ProductsScreen} options={{ title: 'Inventory' }} />}
      {/* Shipments in two lists, as on the portal: goods coming in, and goods going out. */}
      {(can('shipments.view') || can('packages.view') || can('master_shipments.view')) && (
        <Tabs.Screen name="Inbound" component={ShipmentsScreen} initialParams={{ direction: 'inbound' }} options={{ title: 'Inbound' }} />
      )}
      {(can('shipments.view') || can('packages.view') || can('master_shipments.view')) && (
        <Tabs.Screen name="Outbound" component={ShipmentsScreen} initialParams={{ direction: 'outbound' }} options={{ title: 'Outbound' }} />
      )}
      {/* Invoices, Payments, Companies, Users, Expenses and Tasks live behind More, so the bar stays at five tabs. */}
      <Tabs.Screen name="More" component={MoreScreen} />
    </Tabs.Navigator>
    </>
  );
}

/**
 * Tapping a push notification opens the shipment it is about — whether the
 * app was open, in the background, or started by the tap itself.
 */
function usePushTaps(signedIn: boolean, navReady: boolean) {
  // A shipment to open, or 'notifications' for a push about anything else.
  const [pending, setPending] = useState<number | 'notifications' | null>(null);
  const targetOf = (response: Notifications.NotificationResponse | null) => (response ? shipmentIdFrom(response) ?? 'notifications' : null);

  useEffect(() => {
    Notifications.getLastNotificationResponseAsync()
      .then((response) => setPending(targetOf(response)))
      .catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      setPending(targetOf(response));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (pending === null || !signedIn || !navReady || !navigationRef.isReady()) return;
    if (pending === 'notifications') navigationRef.navigate('Notifications');
    else navigationRef.navigate('ShipmentDetail', { id: pending });
    setPending(null);
  }, [pending, signedIn, navReady]);
}

export function RootNavigator() {
  const { user, loading } = useAuth();
  const [navReady, setNavReady] = useState(false);
  usePushTaps(Boolean(user), navReady);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  }

  return (
    <UnreadProvider enabled={Boolean(user)}>
    <NavigationContainer ref={navigationRef} onReady={() => setNavReady(true)}>
      <Stack.Navigator>
        {!user ? (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />

            {/* Shipments */}
            <Stack.Screen name="ShipmentDetail" component={ShipmentDetailScreen} options={{ title: 'Shipment', ...headerOptions }} />
            <Stack.Screen name="ShipmentCreate" component={ShipmentCreateScreen} options={{ title: 'New inbound shipment', ...modalScreenOptions }} />
            {/* The portal's own edit and outbound forms (PortalBridge). Receiving, damage, boxes,
                labels and delivery are done on the shipment page itself, as on the portal. */}
            <Stack.Screen name="ShipmentEdit" component={ShipmentEditScreen} options={{ title: 'Edit shipment', ...modalScreenOptions }} />
            <Stack.Screen name="OutboundCreate" component={OutboundCreateScreen} options={{ title: 'New outbound shipment', ...modalScreenOptions }} />

            {/* Products */}
            <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: 'Product', ...headerOptions }} />
            <Stack.Screen name="ProductForm" component={ProductFormScreen} options={{ title: 'Product', ...modalScreenOptions }} />

            {/* Invoices and payments lists (opened from More) */}
            <Stack.Screen name="Invoices" component={InvoicesScreen} options={{ title: 'Invoices', ...headerOptions }} />
            <Stack.Screen name="Payments" component={PaymentsScreen} options={{ title: 'Payments', ...headerOptions }} />

            {/* Invoices */}
            <Stack.Screen name="InvoiceDetail" component={InvoiceDetailScreen} options={{ title: 'Invoice', ...headerOptions }} />
            <Stack.Screen name="InvoiceForm" component={InvoiceFormScreen} options={{ title: 'New invoice', ...modalScreenOptions }} />

            {/* Tasks (opened from More) */}
            <Stack.Screen name="TaskList" component={TasksScreen} options={{ title: 'Tasks', ...headerOptions }} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications', ...headerOptions }} />
            <Stack.Screen name="TaskForm" component={TaskFormScreen} options={{ title: 'Task', ...modalScreenOptions }} />

            {/* Companies and users (opened from More) */}
            <Stack.Screen name="Companies" component={CompaniesScreen} options={{ title: 'Companies', ...headerOptions }} />
            <Stack.Screen name="CompanyDetail" component={CompanyDetailScreen} options={{ title: 'Company', ...headerOptions }} />
            <Stack.Screen name="CompanyForm" component={CompanyFormScreen} options={{ title: 'Company', ...modalScreenOptions }} />
            <Stack.Screen name="Users" component={UsersScreen} options={{ title: 'Users', ...headerOptions }} />
            <Stack.Screen name="UserDetail" component={UserDetailScreen} options={{ title: 'User', ...headerOptions }} />
            <Stack.Screen name="UserForm" component={UserFormScreen} options={{ title: 'User', ...modalScreenOptions }} />

            {/* Expenses (opened from More) */}
            <Stack.Screen name="Expenses" component={ExpensesScreen} options={{ title: 'Expenses', ...headerOptions }} />
            <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} options={{ title: 'Expense', ...modalScreenOptions }} />

            {/* Payments */}
            <Stack.Screen name="PaymentDetail" component={PaymentDetailScreen} options={{ title: 'Payment', ...headerOptions }} />
            <Stack.Screen name="PaymentForm" component={PaymentFormScreen} options={{ title: 'Record payment', ...modalScreenOptions }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
    </UnreadProvider>
  );
}
