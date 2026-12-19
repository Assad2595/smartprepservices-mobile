import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { portalAction } from '../portal/client';
import { confirmThen } from '../portal/ui';
import { showAlert } from '../shared/alert';
import { dateLabel, money, humanize } from '../shared/format';
import { Chip, EmptyRow, FilterChips, FormField, HeaderAction, KeyValue, PrimaryButton, Section } from '../shared/ui';

const LINES: Record<string, string> = { AMAZON_PREP: 'Amazon Prep', PACKAGE_FORWARDING: 'Package Forwarding' };
const DIRECTIONS = [
  { key: 'add', label: 'Add' },
  { key: 'subtract', label: 'Subtract' },
];

export function CompanyDetailScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const { can } = useAuth();
  const id = route.params?.id;
  const [company, setCompany] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [direction, setDirection] = useState<'add' | 'subtract'>('add');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [suiteNumber, setSuiteNumber] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.get(`/companies/${id}`);
      setCompany(res.data.data);
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useLayoutEffect(() => {
    nav.setOptions({
      title: company?.name || 'Company',
      headerRight: () => (company && can('companies.edit') ? <HeaderAction title="Edit" onPress={() => nav.navigate('CompanyForm', { id: company.id })} /> : null),
    });
  }, [nav, company, can]);

  /**
   * Send the company's stock to a customer with no portal account: a link to
   * the PDF that opens without signing in for 7 days (InventoryShareController
   * on the portal, same as the company page's Share there).
   */
  const shareInventory = async () => {
    setBusy('share');
    try {
      const res = await api.get(`/companies/${company.id}/inventory-share`);
      const l = res.data;
      const days = Math.max(1, Math.round((new Date(l.expires_at).getTime() - Date.now()) / 86400000));
      await Share.share({ message: `${l.subject} (PDF):\n${l.pdf}\n\nThe link works for ${days} days.` });
    } catch (e) {
      showAlert('Not shared', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  /** Run one of the portal's company actions, then reload. Returns whether it worked. */
  const act = async (key: string, method: 'post' | 'put' | 'delete', path: string, data: Record<string, unknown> = {}) => {
    setBusy(key);
    const res = await portalAction(method, path, data);
    setBusy(null);
    if (!res.ok) {
      showAlert('Not done', res.message);
      return false;
    }
    if (res.message) showAlert(res.message);
    await load();
    return true;
  };

  if (!company) {
    return (
      <View style={[styles.wrap, styles.content]}>
        <Text style={{ color: colors.muted }}>Loading…</Text>
      </View>
    );
  }

  // Opens a list narrowed to this company (status cleared, so nothing is hidden).
  // Inventory and the shipment lists are tabs; Invoices opens from More.
  const openTab = (screen: string) => {
    const params = { companyId: company.id, companyName: company.name, status: '' };
    return screen === 'Invoices' ? nav.navigate(screen, params) : nav.navigate('Main', { screen, params });
  };

  const balance = Number(company.balance) || 0;
  const address = [company.address_line1, company.address_line2, company.city, company.state, company.postal_code, company.country].filter(Boolean).join(', ');
  const subtracting = direction === 'subtract';
  const forwarding = (company.service_lines || []).includes('PACKAGE_FORWARDING');

  const adjustBalance = async () => {
    const done = await act('balance', 'post', `/companies/${company.id}/balance`, { amount, direction, note });
    if (done) {
      setAmount('');
      setNote('');
    }
  };

  const sendReminder = () =>
    confirmThen('Send reminder', `Send a low balance reminder to ${company.name}?`, () => {
      act('remind', 'post', `/companies/${company.id}/low-balance-reminder`);
    }, 'Send');

  const addSuite = async () => {
    const done = await act('suite', 'post', `/companies/${company.id}/suites`, { suite_number: suiteNumber.trim(), is_default: (company.suites || []).length === 0 });
    if (done) setSuiteNumber('');
  };

  const deleteCompany = () =>
    confirmThen('Delete company', `Delete company ${company.name}?`, async () => {
      setBusy('delete');
      const res = await portalAction('delete', `/companies/${company.id}`);
      setBusy(null);
      if (!res.ok) showAlert('Not deleted', res.message);
      else nav.goBack();
    }, 'Delete');

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <Text style={styles.title}>{company.name}</Text>
      <View style={styles.chips}>
        <Chip label={company.is_active ? 'ACTIVE' : 'INACTIVE'} tone={company.is_active ? 'success' : 'muted'} />
        {company.balance_is_low && <Chip label="LOW BALANCE" tone="amber" />}
        {(company.service_lines || []).map((l: string) => <Chip key={l} label={LINES[l] || humanize(l)} tone="muted" />)}
      </View>

      {can('products.share_inventory') && (
        <PrimaryButton title="Share inventory" variant="outline" onPress={shareInventory} busy={busy === 'share'} />
      )}

      <View style={[styles.balanceCard, balance < 0 && styles.balanceOwed]}>
        <Text style={styles.balanceLabel}>{balance < 0 ? 'Owes' : 'Balance'}</Text>
        <Text style={[styles.balanceValue, balance < 0 && { color: colors.danger }]}>{money(Math.abs(balance))}</Text>
        <Text style={styles.balanceHint}>Low-balance threshold {money(company.balance_threshold)}.</Text>
        {company.balance_is_low && can('balance.manage') && (
          <PrimaryButton title="Send low balance reminder" variant="outline" onPress={sendReminder} busy={busy === 'remind'} />
        )}
      </View>

      {can('balance.manage') && (
        <Section title="Adjust balance">
          <View style={{ marginHorizontal: -16 }}>
            <FilterChips options={DIRECTIONS} value={direction} onChange={(v) => setDirection(v as 'add' | 'subtract')} />
          </View>
          <FormField label="Amount ($) *" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          <FormField
            label={subtracting ? 'Note *' : 'Note'}
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            placeholder={subtracting ? 'e.g. credit issued in error 08/09' : 'e.g. bank transfer received 05/09'}
          />
          <Text style={styles.balanceHint}>
            {subtracting
              ? 'Recorded as a manual adjustment in the statement. The company is not emailed — the note is what explains it.'
              : 'Recorded as a manual adjustment in the statement, and the company is emailed.'}
          </Text>
          <PrimaryButton title={subtracting ? 'Subtract' : 'Add'} variant={subtracting ? 'danger' : 'solid'} onPress={adjustBalance} busy={busy === 'balance'} />
        </Section>
      )}

      <View style={styles.counts}>
        {[['shipments_count', 'Shipments'], ['products_count', 'Products'], ['users_count', 'Users']].map(([k, label]) => (
          <View key={k} style={styles.count}>
            <Text style={styles.countValue} numberOfLines={1} adjustsFontSizeToFit>{company[k] ?? 0}</Text>
            <Text style={styles.countLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </View>
        ))}
      </View>

      <Section title="Contact">
        <KeyValue label="Contact person" value={company.contact_person} />
        <KeyValue label="Email" value={company.email} />
        <KeyValue label="Billing email" value={company.billing_email} />
        <KeyValue label="Phone" value={company.phone} />
        {!!company.phone && (
          <Pressable onPress={() => Linking.openURL(`tel:${company.phone}`)}>
            <Text style={styles.link}>Call {company.phone}</Text>
          </Pressable>
        )}
        <KeyValue label="Address" value={address || '—'} />
      </Section>

      <Section title="Company">
        <KeyValue label="Legal name" value={company.legal_name} />
        <KeyValue label="Brand" value={company.brand_name} />
        <KeyValue label="Amazon seller ID" value={company.amazon_seller_id} />
        <KeyValue label="Added" value={dateLabel(company.created_at)} />
      </Section>

      {(forwarding || (company.suites || []).length > 0) && (
        <Section title="Suite numbers">
          {(company.suites || []).length === 0 && <EmptyRow text="No suites yet." />}
          {(company.suites || []).map((suite: any) => (
            <View key={suite.id} style={styles.suite}>
              <Text style={styles.suiteNumber}>{suite.suite_number}</Text>
              {suite.is_default ? (
                <Chip label="DEFAULT" tone="success" />
              ) : can('suites.edit') ? (
                <Pressable hitSlop={8} onPress={() => act(`suite-${suite.id}`, 'put', `/companies/${company.id}/suites/${suite.id}`, { suite_number: suite.suite_number, is_default: true })}>
                  <Text style={styles.suiteLink}>Make default</Text>
                </Pressable>
              ) : null}
              {can('suites.delete') && (
                <Pressable
                  hitSlop={8}
                  onPress={() => confirmThen('Remove suite', `Remove suite ${suite.suite_number}?`, () => { act(`suite-${suite.id}`, 'delete', `/companies/${company.id}/suites/${suite.id}`); }, 'Remove')}
                >
                  <Text style={[styles.suiteLink, { color: colors.danger }]}>Remove</Text>
                </Pressable>
              )}
            </View>
          ))}
          {forwarding && can('suites.create') && (
            <View style={styles.suiteAdd}>
              <TextInput style={styles.suiteInput} value={suiteNumber} onChangeText={setSuiteNumber} placeholder="SPS-10025" autoCapitalize="characters" placeholderTextColor="#9B9686" />
              <Pressable style={[styles.linkBtn, !suiteNumber.trim() && { opacity: 0.5 }]} disabled={!suiteNumber.trim() || busy === 'suite'} onPress={addSuite}>
                <Text style={styles.linkBtnText}>+ Add suite</Text>
              </Pressable>
            </View>
          )}
        </Section>
      )}

      {company.show_ledger && (
        <Section title="Account statement">
          {(company.ledger_entries || []).length === 0 ? (
            <EmptyRow text="No account activity yet." />
          ) : (
            company.ledger_entries.map((e: any) => {
              const amount = Number(e.amount) || 0;
              return (
                <View key={e.id} style={styles.ledger}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerType}>{e.type_label}</Text>
                    <Text style={styles.ledgerMeta}>
                      {dateLabel(e.created_at, true)}
                      {e.created_by?.name ? ` · ${e.created_by.name}` : ''}
                    </Text>
                    {!!e.note && <Text style={styles.ledgerMeta}>{e.note}</Text>}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.ledgerAmount, { color: amount < 0 ? colors.danger : colors.success }]}>
                      {amount > 0 ? '+' : ''}{money(amount)}
                    </Text>
                    <Text style={styles.ledgerMeta}>bal. {money(e.balance_after)}</Text>
                  </View>
                </View>
              );
            })
          )}
        </Section>
      )}

      {(can('shipments.view') || can('products.view') || can('invoices.view')) && (
        <Section title="Open for this company">
          <View style={styles.links}>
            {can('shipments.view') && (
              <Pressable style={styles.linkBtn} onPress={() => openTab('Inbound')}>
                <Text style={styles.linkBtnText}>Inbound</Text>
              </Pressable>
            )}
            {can('shipments.view') && (
              <Pressable style={styles.linkBtn} onPress={() => openTab('Outbound')}>
                <Text style={styles.linkBtnText}>Outbound</Text>
              </Pressable>
            )}
            {can('products.view') && (
              <Pressable style={styles.linkBtn} onPress={() => openTab('Products')}>
                <Text style={styles.linkBtnText}>Inventory</Text>
              </Pressable>
            )}
            {can('invoices.view') && (
              <Pressable style={styles.linkBtn} onPress={() => openTab('Invoices')}>
                <Text style={styles.linkBtnText}>Invoices</Text>
              </Pressable>
            )}
          </View>
        </Section>
      )}
      {can('users.create') && (
        <PrimaryButton title="+ Add a user for this company" variant="outline" onPress={() => nav.navigate('UserForm', { companyId: company.id })} />
      )}
      {can('companies.delete') && (
        <PrimaryButton title="Delete company" variant="danger" onPress={deleteCompany} busy={busy === 'delete'} />
      )}
      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 16, paddingBottom: 32 },
  title: { fontSize: 20, fontWeight: '700', color: colors.navy },
  chips: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' },
  balanceCard: { marginTop: 16, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 16 },
  balanceOwed: { borderColor: colors.danger },
  balanceLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  balanceValue: { fontSize: 30, fontWeight: '800', color: colors.navy, marginTop: 2 },
  balanceHint: { color: colors.muted, fontSize: 12, marginTop: 6 },
  counts: { flexDirection: 'row', gap: 8, marginTop: 10 },
  count: { flex: 1, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  countValue: { fontSize: 20, fontWeight: '800', color: colors.navy },
  countLabel: { color: colors.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 2 },
  link: { color: colors.navy, fontWeight: '700', paddingVertical: 6 },
  ledger: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  ledgerType: { fontWeight: '700', color: '#1B2430' },
  ledgerMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  ledgerAmount: { fontWeight: '800' },
  links: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  linkBtn: { backgroundColor: colors.navy, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 },
  linkBtnText: { color: '#fff', fontWeight: '700' },
  suite: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  suiteNumber: { flex: 1, fontWeight: '700', color: '#1B2430' },
  suiteLink: { color: colors.navy, fontWeight: '700', fontSize: 13 },
  suiteAdd: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  suiteInput: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, backgroundColor: '#fff' },
});
