import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors } from '../config';
import { portalAction, portalPage } from '../portal/client';
import { showAlert } from '../shared/alert';
import { FormField, PickerField, PrimaryButton, ToggleField } from '../shared/ui';

// Roles tied to one company, as on the portal (Users/Create.jsx).
const COMPANY_ROLES = ['Company Manager'];

/**
 * New user when no `id` param is given; edit otherwise. `companyId` preselects
 * the company (opened from a company's page). Saved through the portal's own
 * UserController (/api/portal), so roles offered, the welcome email and every
 * rule are the portal's.
 */
export function UserFormScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const id: number | undefined = route.params?.id;

  const [roles, setRoles] = useState<{ value: string; label: string }[]>([]);
  const [companies, setCompanies] = useState<{ id: number; name: string }[]>([]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Company Manager');
  const [companyId, setCompanyId] = useState<number | null>(route.params?.companyId ?? null);
  const [isActive, setIsActive] = useState(true);
  const [invite, setInvite] = useState(true);
  const [welcome, setWelcome] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const isCompanyUser = COMPANY_ROLES.includes(role);

  useLayoutEffect(() => {
    nav.setOptions({ title: id ? 'Edit user' : 'New user' });
  }, [nav, id]);

  useEffect(() => {
    portalPage(id ? `/users/${id}/edit` : '/users/create')
      .then((page) => {
        setRoles(page.roles || []);
        setCompanies(page.companies || []);
        const u = page.user;
        if (u) {
          setFirstName(u.first_name ?? '');
          setLastName(u.last_name ?? '');
          setEmail(u.email ?? '');
          setPhone(u.phone ?? '');
          setRole(u.role || 'Company Manager');
          setCompanyId(u.company_id ?? null);
          setIsActive(u.is_active ?? true);
        }
      })
      .catch(() => {
        showAlert('Could not load the form');
        nav.goBack();
      })
      .finally(() => setLoading(false));
  }, [id, nav]);

  const pickRole = (value: string) => {
    const companyRole = COMPANY_ROLES.includes(value);
    setRole(value);
    if (!companyRole) setCompanyId(null);
    if (!id) {
      setInvite(companyRole);
      setWelcome(companyRole);
    }
  };

  // When editing, a blank password keeps the current one. When creating, staff
  // always need one; a company user only when not invited by email.
  const needsPassword = !id && (!isCompanyUser || !invite);
  const showPassword = Boolean(id) || needsPassword;

  async function submit() {
    setBusy(true);
    const data: Record<string, unknown> = {
      first_name: firstName,
      last_name: lastName,
      email: email.trim(),
      phone,
      role,
      company_id: isCompanyUser ? companyId : null,
      is_active: isActive,
      ...(showPassword && password ? { password } : {}),
      ...(!id && isCompanyUser ? { invite_by_email: invite, send_welcome_email: welcome } : {}),
    };
    const res = id ? await portalAction('put', `/users/${id}`, data) : await portalAction('post', '/users', data);
    setBusy(false);

    if (!res.ok) {
      showAlert('Could not save user', res.message);
      return;
    }
    if (id) {
      nav.goBack();
      return;
    }
    const newId = Number(res.redirect?.match(/\/users\/(\d+)/)?.[1]);
    if (res.message) showAlert(res.message);
    if (newId) nav.replace('UserDetail', { id: newId });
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
      <View style={styles.row2}>
        <FormField label="First name *" value={firstName} onChangeText={setFirstName} wrapperStyle={styles.half} />
        <FormField label="Last name *" value={lastName} onChangeText={setLastName} wrapperStyle={styles.half} />
      </View>
      <FormField label="Email *" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <FormField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={50} />

      <PickerField
        label="Role *"
        value={role}
        options={roles.map((r) => ({ value: r.value, label: r.label }))}
        onChange={(v) => v && pickRole(String(v))}
      />
      {isCompanyUser && (
        <PickerField
          label="Company *"
          value={companyId}
          options={companies.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(v) => setCompanyId(v ? Number(v) : null)}
          placeholder="Select company"
        />
      )}

      {!id && isCompanyUser && (
        <>
          <ToggleField label="Invite by email (temporary password)" value={invite} onChange={setInvite} />
          <ToggleField label="Send welcome email" value={welcome} onChange={setWelcome} />
        </>
      )}

      {showPassword && (
        <FormField
          label={needsPassword ? 'Password *' : 'New password'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder={id ? 'Leave blank to keep the current one' : 'At least 8 characters'}
        />
      )}

      <ToggleField label="Status" value={isActive} onChange={setIsActive} trueLabel="Active" falseLabel="Inactive" />
      {!isActive && <Text style={styles.hint}>An inactive user cannot sign in to the portal or the app.</Text>}

      <PrimaryButton title={id ? 'Save' : 'Create user'} onPress={submit} busy={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  row2: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  hint: { color: colors.muted, fontSize: 12, marginTop: -6, marginBottom: 12 },
});
