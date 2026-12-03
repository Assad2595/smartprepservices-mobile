import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors } from '../config';
import { portalAction, portalPage } from '../portal/client';
import { showAlert } from '../shared/alert';
import { FormField, PrimaryButton, Section, ToggleField } from '../shared/ui';

type Fields = Record<string, string>;

// The portal's company form (Companies/Create.jsx, Edit.jsx), field for field.
const FIELDS: [key: string, label: string, required?: boolean, keyboard?: 'email-address' | 'phone-pad'][] = [
  ['name', 'Company name', true],
  ['legal_name', 'LLC name'],
  ['brand_name', 'Brand name'],
  ['contact_person', 'Contact person', true],
  ['email', 'Email', true, 'email-address'],
  ['phone', 'Phone', true, 'phone-pad'],
  ['amazon_seller_id', 'Amazon Seller ID'],
  ['billing_email', 'Billing email', false, 'email-address'],
  ['address_line1', 'Address line 1'],
  ['address_line2', 'Address line 2'],
  ['city', 'City'],
  ['state', 'State'],
  ['postal_code', 'Postal code'],
  ['country', 'Country'],
];

const blank = (): Fields => Object.fromEntries(FIELDS.map(([k]) => [k, k === 'country' ? 'US' : '']));

/**
 * New company when no `id` param is given; edit otherwise. Saved through the
 * portal's own CompanyController (/api/portal), so the rules are the portal's.
 */
export function CompanyFormScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const id: number | undefined = route.params?.id;

  const [fields, setFields] = useState<Fields>(blank);
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isTest, setIsTest] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [availableLines, setAvailableLines] = useState<{ value: string; label: string }[]>([]);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    nav.setOptions({ title: id ? 'Edit company' : 'New company' });
  }, [nav, id]);

  useEffect(() => {
    if (!id) return;
    portalPage(`/companies/${id}/edit`)
      .then((page) => {
        const c = page.company || {};
        setFields(Object.fromEntries(FIELDS.map(([k]) => [k, c[k] ?? (k === 'country' ? 'US' : '')])));
        setNotes(c.notes ?? '');
        setIsActive(c.is_active ?? true);
        setIsTest(c.is_test ?? false);
        setLines(page.serviceLines || []);
        setAvailableLines(page.availableServiceLines || []);
      })
      .catch(() => {
        showAlert('Could not load company');
        nav.goBack();
      })
      .finally(() => setLoading(false));
  }, [id, nav]);

  const toggleLine = (value: string) =>
    setLines((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));

  async function submit() {
    setBusy(true);
    const data = { ...fields, notes, is_active: isActive, is_test: isTest, ...(id ? { service_lines: lines } : {}) };
    const res = id ? await portalAction('put', `/companies/${id}`, data) : await portalAction('post', '/companies', data);
    setBusy(false);

    if (!res.ok) {
      showAlert('Could not save company', res.message);
      return;
    }
    if (id) {
      nav.goBack();
      return;
    }
    const newId = Number(res.redirect?.match(/\/companies\/(\d+)/)?.[1]);
    if (newId) nav.replace('CompanyDetail', { id: newId });
    else nav.goBack();
  }

  if (loading) {
    return (
      <View style={[styles.wrap, { padding: 24 }]}>
        <ActivityIndicator color={colors.navy} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {FIELDS.map(([key, label, required, keyboard]) => (
        <FormField
          key={key}
          label={`${label}${required ? ' *' : ''}`}
          value={fields[key]}
          onChangeText={(v) => setFields((prev) => ({ ...prev, [key]: v }))}
          keyboardType={keyboard}
          autoCapitalize={keyboard === 'email-address' ? 'none' : 'sentences'}
        />
      ))}
      <FormField label="Notes" value={notes} onChangeText={setNotes} multiline numberOfLines={3} maxLength={2000} />

      <ToggleField label="Status" value={isActive} onChange={setIsActive} trueLabel="Active" falseLabel="Inactive" />
      <ToggleField label="Test company" value={isTest} onChange={setIsTest} />
      <Text style={styles.hint}>A test company is a demo account rather than a real client.</Text>

      {/* As on the portal: service lines are set when editing, once the company exists. */}
      {!!id && availableLines.length > 0 && (
        <Section title="Service lines">
          <View style={styles.lines}>
            {availableLines.map((line) => {
              const on = lines.includes(line.value);
              return (
                <Pressable key={line.value} onPress={() => toggleLine(line.value)} style={[styles.line, on && styles.lineOn]}>
                  <Text style={[styles.lineText, on && styles.lineTextOn]}>{on ? '✓ ' : ''}{line.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>
      )}

      <PrimaryButton title={id ? 'Save' : 'Create company'} onPress={submit} busy={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  hint: { color: colors.muted, fontSize: 12, marginTop: -6, marginBottom: 12 },
  lines: { gap: 8 },
  line: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, backgroundColor: '#fff' },
  lineOn: { borderColor: colors.navy, backgroundColor: '#EEF1F6' },
  lineText: { color: '#4A4A40', fontWeight: '600' },
  lineTextOn: { color: colors.navy },
});
