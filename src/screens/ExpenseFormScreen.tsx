import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { portalAction, portalPage } from '../portal/client';
import { showAlert } from '../shared/alert';
import { DateBox } from '../shared/DateBox';
import { PickedPhoto, promptPhotoSource } from '../shared/pickPhoto';
import { FormField, PickerField, PrimaryButton } from '../shared/ui';

type Option = { value: string | number; label: string };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * New expense when no `id` param is given; edit otherwise. Mirrors the
 * portal's Expenses/ExpenseForm.jsx and saves through its own
 * ExpenseController (/api/portal), so every rule is the portal's.
 */
export function ExpenseFormScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { can } = useAuth();
  const id: number | undefined = route.params?.id;

  const [categories, setCategories] = useState<Option[]>([]);
  const [currencies, setCurrencies] = useState<Option[]>([]);
  const [shipments, setShipments] = useState<Option[]>([]);
  const [staff, setStaff] = useState<Option[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [amount, setAmount] = useState('');
  const [spentAt, setSpentAt] = useState(today());
  const [description, setDescription] = useState('');
  const [shipmentId, setShipmentId] = useState<number | null>(null);
  const [addedBy, setAddedBy] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [proof, setProof] = useState<PickedPhoto | null>(null);
  const [proofName, setProofName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    nav.setOptions({ title: id ? 'Edit expense' : 'New expense' });
  }, [nav, id]);

  useEffect(() => {
    portalPage(id ? `/expenses/${id}/edit` : '/expenses/create')
      .then((page) => {
        setCategories(page.categories || []);
        setCurrencies((page.currencies || []).map((c: Option) => ({ value: c.value, label: String(c.value) })));
        setShipments((page.shipments || []).map((s: any) => ({ value: s.id, label: s.reference_code || `#${s.id}` })));
        setStaff(page.staff || []);
        const e = page.expense;
        if (e) {
          setCategoryId(e.category_id ?? null);
          setCurrency(e.currency || 'USD');
          setAmount(e.amount != null ? String(Number(e.amount)) : '');
          setSpentAt(e.spent_at ? String(e.spent_at).slice(0, 10) : '');
          setDescription(e.description ?? '');
          setShipmentId(e.shipment_id ?? null);
          setAddedBy(e.created_by_id ?? null);
          setNotes(e.notes ?? '');
          setProofName(e.proof_file?.original_name ?? null);
        } else {
          setAddedBy(page.currentUserId ?? null);
        }
      })
      .catch(() => {
        showAlert('Could not load the form');
        nav.goBack();
      })
      .finally(() => setLoading(false));
  }, [id, nav]);

  async function submit() {
    setBusy(true);
    const data: Record<string, unknown> = {
      category_id: categoryId,
      currency,
      amount,
      spent_at: spentAt,
      description,
      shipment_id: shipmentId ?? '',
      created_by_id: addedBy ?? '',
      notes,
    };
    const files = proof ? [{ field: 'proof', file: proof }] : [];
    // A file can only go as a POST, so an edit carrying one says it is a PUT.
    const res = id
      ? await portalAction(files.length ? 'post' : 'put', `/expenses/${id}`, files.length ? { ...data, _method: 'put' } : data, files)
      : await portalAction('post', '/expenses', data, files);
    setBusy(false);

    if (!res.ok) {
      showAlert('Could not save expense', res.message);
      return;
    }
    nav.goBack();
  }

  function remove() {
    showAlert('Delete this expense?', description, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await portalAction('delete', `/expenses/${id}`);
          if (!res.ok) showAlert('Could not delete expense', res.message);
          else nav.goBack();
        },
      },
    ]);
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
      <PickerField label="Category *" value={categoryId} options={categories} onChange={(v) => setCategoryId(v ? Number(v) : null)} placeholder="Select category" />
      <View style={styles.row2}>
        <PickerField label="Currency *" value={currency} options={currencies} onChange={(v) => v && setCurrency(String(v))} wrapperStyle={styles.third} />
        <FormField label="Amount *" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" wrapperStyle={styles.half} />
      </View>

      <Text style={styles.label}>Date spent *</Text>
      <View style={styles.date}>
        <DateBox value={spentAt} onChange={setSpentAt} placeholder="Date spent" />
      </View>

      <FormField label="Description *" value={description} onChangeText={setDescription} maxLength={255} placeholder="e.g. 500 bubble mailers" />
      <PickerField label="Added by" value={addedBy} options={staff} onChange={(v) => setAddedBy(v ? Number(v) : null)} />
      <PickerField label="Shipment" value={shipmentId} options={shipments} onChange={(v) => setShipmentId(v ? Number(v) : null)} placeholder="None" />
      <FormField label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={2000} style={{ minHeight: 60 }} />

      <Text style={styles.label}>Proof</Text>
      {!!(proof || proofName) && <Text style={styles.hint}>{proof ? 'New photo attached' : `Attached: ${proofName}`}</Text>}
      <PrimaryButton title={proof || proofName ? 'Replace receipt photo' : 'Attach receipt photo'} variant="outline" onPress={() => promptPhotoSource(setProof)} />

      <Text style={[styles.hint, { marginTop: 12 }]}>Expenses are internal cost records — they never affect a company's balance or appear on an invoice.</Text>

      <PrimaryButton title={id ? 'Save' : 'Record expense'} onPress={submit} busy={busy} />
      {!!id && can('expenses.delete') && <PrimaryButton title="Delete expense" variant="danger" onPress={remove} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  row2: { flexDirection: 'row', gap: 8 },
  third: { width: 110 },
  half: { flex: 1 },
  label: { marginBottom: 4, color: '#4A4A40', fontWeight: '600', fontSize: 13 },
  date: { flexDirection: 'row', marginBottom: 12 },
  hint: { color: colors.muted, fontSize: 12, marginBottom: 6 },
});
