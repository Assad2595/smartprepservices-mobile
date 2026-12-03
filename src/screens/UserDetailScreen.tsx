import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { colors } from '../config';
import { portalAction } from '../portal/client';
import { confirmThen } from '../portal/ui';
import { showAlert } from '../shared/alert';
import { dateLabel } from '../shared/format';
import { Chip, HeaderAction, KeyValue, PrimaryButton, Section } from '../shared/ui';

export function UserDetailScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const { can } = useAuth();
  const id = route.params?.id;
  const [user, setUser] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [unblocking, setUnblocking] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.get(`/users/${id}`);
      setUser(res.data.data);
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const fullName = user ? `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.email : '';

  useLayoutEffect(() => {
    nav.setOptions({
      title: fullName || 'User',
      headerRight: () => (user && (user.can_edit ?? can('users.edit')) ? <HeaderAction title="Edit" onPress={() => nav.navigate('UserForm', { id: user.id })} /> : null),
    });
  }, [nav, fullName, user, can]);

  /**
   * The portal's Reset password: a new temporary password, emailed to the
   * user. Only when that email fails does the server send the password back,
   * once, to pass on by hand — so the error is read here, not via portalAction.
   */
  const resetPassword = () =>
    confirmThen(
      'Reset password',
      `${fullName}'s current password stops working straight away. A new temporary password is emailed to ${user.email}.`,
      async () => {
        setResetting(true);
        try {
          const res = await api.post(`/portal/users/${user.id}/reset-password`);
          showAlert('Password reset', res.data?.message || `A temporary password was emailed to ${user.email}.`);
        } catch (e: any) {
          const temporary = e?.response?.data?.temporary_password;
          if (temporary) {
            showAlert('Email not sent', `Pass this temporary password on yourself — it will not be shown again:\n\n${temporary}`);
          } else {
            showAlert('Not reset', errorMessage(e));
          }
        } finally {
          setResetting(false);
          // A reset also lifts a block on the server: show that.
          load();
        }
      },
      'Reset',
    );

  const unblock = async () => {
    setUnblocking(true);
    const res = await portalAction('post', `/users/${user.id}/unblock`);
    setUnblocking(false);
    showAlert(res.ok ? 'Unblocked' : 'Not unblocked', res.message);
    if (res.ok) load();
  };

  const deleteUser = () =>
    confirmThen('Delete user', `Delete ${fullName}?`, async () => {
      setDeleting(true);
      const res = await portalAction('delete', `/users/${user.id}`);
      setDeleting(false);
      if (!res.ok) showAlert('Not deleted', res.message);
      else nav.goBack();
    }, 'Delete');

  if (!user) {
    return (
      <View style={[styles.wrap, styles.content]}>
        <Text style={{ color: colors.muted }}>Loading…</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <View style={styles.head}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText} allowFontScaling={false}>{`${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase() || '?'}</Text>
        </View>
        <Text style={styles.title}>{fullName}</Text>
        <View style={styles.chips}>
          {!!user.role && <Chip label={user.role} tone="default" />}
          <Chip label={user.is_active ? 'ACTIVE' : 'INACTIVE'} tone={user.is_active ? 'success' : 'amber'} />
          <Chip label={user.is_internal ? 'TEAM' : 'CLIENT'} tone="muted" />
        </View>
      </View>

      <Section title="Contact">
        <KeyValue label="Email" value={user.email} />
        <KeyValue label="Phone" value={user.phone} />
        <View style={styles.actions}>
          {!!user.email && (
            <Pressable style={styles.actionBtn} onPress={() => Linking.openURL(`mailto:${user.email}`)}>
              <Text style={styles.actionText}>Email</Text>
            </Pressable>
          )}
          {!!user.phone && (
            <Pressable style={styles.actionBtn} onPress={() => Linking.openURL(`tel:${user.phone}`)}>
              <Text style={styles.actionText}>Call</Text>
            </Pressable>
          )}
        </View>
      </Section>

      <Section title="Account">
        <KeyValue label="Role" value={user.role} />
        <KeyValue label="Company" value={user.company?.name ?? (user.is_internal ? 'Smart Prep team' : '—')} />
        <KeyValue label="Last signed in" value={user.last_login_at ? dateLabel(user.last_login_at, true) : 'Never'} />
        <KeyValue label="Added" value={dateLabel(user.created_at)} />
      </Section>

      {!!user.company?.id && can('companies.view') && (
        <Pressable style={styles.openCompany} onPress={() => nav.navigate('CompanyDetail', { id: user.company.id })}>
          <Text style={styles.openCompanyText}>Open {user.company.name}</Text>
        </Pressable>
      )}

      {!!user.locked_until && (
        <View style={styles.blocked}>
          <Text style={styles.blockedTitle}>Blocked from signing in</Text>
          <Text style={styles.blockedText}>Until {dateLabel(user.locked_until, true)}, after too many wrong passwords.</Text>
          {user.can_unblock && <PrimaryButton title="Unblock now" onPress={unblock} busy={unblocking} />}
        </View>
      )}
      {user.can_reset_password && <PrimaryButton title="Reset password" variant="outline" onPress={resetPassword} busy={resetting} />}
      {(user.can_delete ?? can('users.delete')) && <PrimaryButton title="Delete user" variant="danger" onPress={deleteUser} busy={deleting} />}
      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 16, paddingBottom: 32 },
  head: { alignItems: 'center', marginTop: 4 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 26, fontWeight: '800' },
  title: { fontSize: 20, fontWeight: '700', color: colors.navy, marginTop: 10, textAlign: 'center' },
  chips: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: colors.navy, paddingVertical: 10, alignItems: 'center' },
  actionText: { color: colors.navy, fontWeight: '700' },
  blocked: { marginTop: 16, backgroundColor: '#FDECEA', borderRadius: 12, borderWidth: 1, borderColor: colors.danger, padding: 14 },
  blockedTitle: { color: colors.danger, fontWeight: '800' },
  blockedText: { color: '#1B2430', marginTop: 4 },
  openCompany: { marginTop: 18, backgroundColor: colors.navy, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  openCompanyText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
});
