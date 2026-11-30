import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, monoFont, storageUrl, tones, Tone } from '../config';
import { showAlert } from '../shared/alert';
import { ActionResult } from './client';

/**
 * Building blocks for the portal-style shipment screens. Same names and
 * wording as the portal's panels, laid out for a phone: a table on the
 * portal is a list of rows here.
 */

// ---------- Messages: the portal's green/red flash, at the top of the screen.

type Flash = { tone: 'good' | 'bad'; text: string } | null;
type ActionsCtx = {
  /** Run a portal action, show its message, reload the page on success. Resolves true on success. */
  run: (action: Promise<ActionResult>, opts?: { quiet?: boolean }) => Promise<boolean>;
  reload: () => Promise<void>;
  flash: Flash;
};

const Ctx = createContext<ActionsCtx | null>(null);

export function ActionsProvider({ reload, children }: { reload: () => Promise<void>; children: React.ReactNode }) {
  const [flash, setFlash] = useState<Flash>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((f: Flash) => {
    setFlash(f);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), 6000);
  }, []);

  const run = useCallback(async (action: Promise<ActionResult>, opts?: { quiet?: boolean }) => {
    const result = await action;
    if (!result.ok) {
      showAlert('Not saved', result.message);
      return false;
    }
    if (!opts?.quiet) show({ tone: 'good', text: result.message });
    await reload();
    return true;
  }, [reload, show]);

  return <Ctx.Provider value={{ run, reload, flash }}>{children}</Ctx.Provider>;
}

export function useActions(): ActionsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useActions outside ActionsProvider');
  return ctx;
}

export function FlashBanner() {
  const { flash } = useActions();
  if (!flash) return null;
  const tone = flash.tone === 'good' ? tones.good : tones.bad;
  return (
    <View style={[s.flash, { backgroundColor: tone.bg, borderColor: tone.fg }]}>
      <Text style={{ color: tone.fg, fontWeight: '600' }}>{flash.text}</Text>
    </View>
  );
}

/** Ask before something that cannot be undone, the way the portal's confirm() does. */
export function confirmThen(title: string, message: string, onYes: () => void, yesLabel = 'Yes') {
  showAlert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: yesLabel, style: 'destructive', onPress: onYes }]);
}

// ---------- Layout

/** One portal panel: a white card with a heading and something on the right. */
export function Panel({ title, right, children, style, tint }: { title?: string; right?: React.ReactNode; children?: React.ReactNode; style?: ViewStyle; tint?: Tone }) {
  return (
    <View style={[s.panel, tint ? { borderColor: tones[tint].fg } : null, style]}>
      {(title || right) && (
        <View style={s.panelHead}>
          {title ? <Text style={s.panelTitle}>{title}</Text> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function Muted({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function Row({ children, style, gap = 8 }: { children: React.ReactNode; style?: ViewStyle; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={s.divider} />;
}

// ---------- Badges and buttons

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone | 'info' }) {
  const t = tone === 'info' ? { fg: '#2C6E8F', bg: '#DDEEF5' } : tones[tone];
  return (
    <View style={[s.badge, { backgroundColor: t.bg }]}>
      <Text style={[s.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

type BtnKind = 'primary' | 'outline' | 'success' | 'danger' | 'link';

export function Btn({ title, onPress, kind = 'outline', disabled, busy, icon, small = true }: {
  title?: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; busy?: boolean; icon?: keyof typeof Ionicons.glyphMap; small?: boolean;
}) {
  const look = BTN[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [s.btn, small && s.btnSmall, look.box, (disabled || busy) && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {busy ? <ActivityIndicator size="small" color={look.fg} /> : icon ? <Ionicons name={icon} size={15} color={look.fg} /> : null}
      {title ? <Text style={[s.btnText, { color: look.fg }]}>{title}</Text> : null}
    </Pressable>
  );
}

const BTN: Record<BtnKind, { box: ViewStyle; fg: string }> = {
  primary: { box: { backgroundColor: colors.navy, borderColor: colors.navy }, fg: '#fff' },
  outline: { box: { backgroundColor: '#fff', borderColor: colors.border }, fg: colors.navy },
  success: { box: { backgroundColor: '#fff', borderColor: colors.success }, fg: colors.success },
  danger: { box: { backgroundColor: '#fff', borderColor: colors.danger }, fg: colors.danger },
  link: { box: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 2 }, fg: colors.amber },
};

// ---------- Inputs

export function Field({ label, error, style, ...props }: TextInputProps & { label?: string; error?: string | null; style?: ViewStyle }) {
  return (
    <View style={[{ gap: 3 }, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.muted2}
        {...props}
        style={[s.input, props.multiline && { minHeight: 64, textAlignVertical: 'top' }, error ? { borderColor: colors.danger } : null]}
      />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

/** A number box: empty stays empty, anything else is a number. */
export function NumField({ value, onChange, decimal, ...props }: Omit<TextInputProps, 'value' | 'onChange'> & { label?: string; error?: string | null; style?: ViewStyle; value: number | '' | string; onChange: (v: number | '') => void; decimal?: boolean }) {
  return (
    <Field
      {...props}
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
      value={value === '' || value === null || value === undefined ? '' : String(value)}
      onChangeText={(t) => {
        const clean = t.replace(',', '.');
        onChange(clean === '' ? '' : (Number(clean) as number));
      }}
    />
  );
}

/** − [n] + , as the portal's receiving panel. */
export function Stepper({ value, onChange, min = 0, max, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label?: string }) {
  const clamp = (n: number) => Math.min(Math.max(Number.isFinite(n) ? n : min, min), max ?? Number.MAX_SAFE_INTEGER);
  return (
    <View style={s.stepper}>
      <Pressable style={s.stepBtn} onPress={() => onChange(clamp(value - 1))} accessibilityLabel={`One less ${label ?? ''}`}><Text style={s.stepText}>−</Text></Pressable>
      <TextInput
        style={s.stepInput}
        keyboardType="number-pad"
        value={String(value)}
        onChangeText={(t) => onChange(clamp(Number(t) || 0))}
        accessibilityLabel={label}
      />
      <Pressable style={s.stepBtn} onPress={() => onChange(clamp(value + 1))} accessibilityLabel={`One more ${label ?? ''}`}><Text style={s.stepText}>+</Text></Pressable>
    </View>
  );
}

// ---------- Products

export function ProductThumb({ product, size = 40 }: { product?: any; size?: number }) {
  const image = (product?.images || [])[0];
  const uri = image ? storageUrl(image.path) : undefined;
  if (!uri) {
    return <View style={[s.thumb, { width: size, height: size }]}><Ionicons name="cube-outline" size={size * 0.45} color={colors.muted2} /></View>;
  }
  return <Image source={{ uri }} style={[s.thumb, { width: size, height: size }]} />;
}

export function BundleThumb({ size = 40 }: { size?: number }) {
  return <View style={[s.thumb, { width: size, height: size, backgroundColor: '#DDEEF5' }]}><Ionicons name="albums-outline" size={size * 0.5} color="#2C6E8F" /></View>;
}

/** A bundle's contents: each product with its photo, "6 × Title". */
export function BundleContents({ items = [], productOf }: { items?: any[]; productOf?: (id: number) => any }) {
  return (
    <Row gap={10} style={{ marginTop: 4 }}>
      {items.map((item) => (
        <Row key={item.product_id} gap={4}>
          <ProductThumb product={productOf?.(item.product_id) || item} size={22} />
          <Text style={s.small}>{item.quantity} × {item.title || item.sku || 'product'}</Text>
        </Row>
      ))}
    </Row>
  );
}

export function Ids({ children }: { children: React.ReactNode }) {
  return <Text style={s.ids} numberOfLines={1}>{children}</Text>;
}

export const portalStyles = StyleSheet.create({
  small: { fontSize: 12, color: colors.inkSoft },
});

const s = StyleSheet.create({
  flash: { borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 10 },
  panel: { backgroundColor: colors.panel, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 12, gap: 10 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  panelTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  muted: { color: colors.muted, fontSize: 12.5 },
  small: { fontSize: 12, color: colors.inkSoft },
  ids: { fontFamily: monoFont, fontSize: 11, color: colors.muted },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },
  badge: { borderRadius: 6, paddingVertical: 3, paddingHorizontal: 7, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14 },
  btnSmall: { paddingVertical: 7, paddingHorizontal: 11 },
  btnText: { fontWeight: '700', fontSize: 13 },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: colors.navy, backgroundColor: '#fff' },
  error: { color: colors.danger, fontSize: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: 'hidden', alignSelf: 'flex-start' },
  stepBtn: { paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.neutralBg },
  stepText: { fontSize: 16, fontWeight: '800', color: colors.navy },
  stepInput: { minWidth: 48, textAlign: 'center', paddingVertical: 6, fontSize: 15, fontWeight: '700', color: colors.navy },
  thumb: { borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.neutralBg, alignItems: 'center', justifyContent: 'center' },
});
