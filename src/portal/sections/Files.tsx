import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { colors, storageUrl } from '../../config';
import { PickerField } from '../../shared/ui';
import { DateBox } from '../../shared/DateBox';
import { promptPhotoSource, PickedPhoto } from '../../shared/pickPhoto';
import { FilePart } from '../../api/client';
import { portalAction } from '../client';
import { dateTime, dayFirst, useShipment } from '../context';
import { openUrl } from '../files';
import { Badge, Btn, confirmThen, Field, Muted, NumField, Panel, Row, useActions } from '../ui';

/** The portal's Label files, Delivery, Photos and Damaged units panels. */

function Thumb({ path, size = 80, onPress }: { path?: string; size?: number; onPress?: () => void }) {
  const uri = storageUrl(path);
  return (
    <Pressable onPress={onPress || (() => openUrl(uri))}>
      <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.neutralBg }} />
    </Pressable>
  );
}

// ---------- Label files

/** One label type as a slot: what is on file (view / replace / remove) or an upload. One file kept per type. */
function LabelSlot({ purpose, title, hint, allowed, sampleUrl }: { purpose: string; title: string; hint: string; allowed: boolean; sampleUrl?: string | null }) {
  const { shipment } = useShipment();
  const { run } = useActions();
  const file = (shipment.label_files || []).find((f: any) => f.purpose === purpose) || null;
  const [busy, setBusy] = useState(false);

  const upload = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.length) return;
    const a = picked.assets[0];
    const part: FilePart = { uri: a.uri, fileName: a.name, mimeType: a.mimeType || 'application/pdf' };
    setBusy(true);
    await run(portalAction('post', `/shipments/${shipment.id}/labels`, { purpose }, [{ field: 'label', file: part }]));
    setBusy(false);
  };
  const remove = () => file && confirmThen('Remove file', `Remove ${file.original_name}? Nothing will be on file for the ${title.toLowerCase()} until a new one is uploaded.`, () => {
    run(portalAction('delete', `/shipments/${shipment.id}/labels/${file.id}`));
  }, 'Remove');

  return (
    <View style={[st.slot, file && { borderColor: colors.success }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={st.name}>{title}</Text>
        <Badge tone={file ? 'good' : 'neutral'} label={file ? 'On file' : 'Not uploaded'} />
      </Row>
      {file ? (
        <>
          <Text style={st.link} numberOfLines={1} onPress={() => openUrl(storageUrl(file.path))}>{file.original_name}</Text>
          <Muted>Uploaded {file.created_at ? dayFirst(file.created_at) : ''}{file.uploaded_by?.name ? ` by ${file.uploaded_by.name}` : ''}</Muted>
          <Row>
            <Btn title="View" onPress={() => openUrl(storageUrl(file.path))} />
            {allowed && <Btn kind="danger" title="Remove" onPress={remove} />}
          </Row>
        </>
      ) : <Muted>{hint}</Muted>}
      {allowed && <Btn kind="primary" icon="cloud-upload-outline" title={file ? 'Replace' : 'Upload'} busy={busy} onPress={upload} />}
      {allowed && file && <Muted>Uploading a new file replaces the one on file — only one is kept per type.</Muted>}
      {sampleUrl ? <Text style={st.link} onPress={() => openUrl(sampleUrl)}>See a sample FNSKU label file</Text> : null}
    </View>
  );
}

export function LabelsPanel() {
  const { page, flags } = useShipment();
  if (!flags.showPacking) return null;
  return (
    <Panel title={flags.isForwarding ? 'Documents' : 'Label files'}>
      {!flags.isForwarding ? (
        <>
          <LabelSlot purpose="FNSKU_LABEL" title="FNSKU label" allowed={flags.canFnsku} sampleUrl={page.fnskuSampleUrl}
            hint="The Amazon item labels for this product, one per unit. The warehouse prints and applies them." />
          <LabelSlot purpose="BOX_LABEL" title="Box label" allowed={flags.canBoxLabel}
            hint="The FBA box label(s) from Seller Central, made from the box weights and dimensions recorded above. Needed before box labelling can be marked done." />
        </>
      ) : (
        <LabelSlot purpose="FORWARDING_DOCUMENT" title="Export document" allowed={flags.canUploadDocuments}
          hint="Packing list or commercial invoice for the consolidated shipment. The warehouse attaches it to the freight." />
      )}
    </Panel>
  );
}

// ---------- Delivery

/** Proof of delivery: tracking, carrier, date and hand-over photos — each optional, saved whenever it is known. */
export function DeliverySection() {
  const { shipment, flags } = useShipment();
  const { run } = useActions();
  const delivery = shipment.delivery || null;
  const photos = shipment.delivery_photos || [];
  const canRecord = flags.canRecordDelivery;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ tracking_number: '', carrier: '', delivered_at: '', notes: '' });
  const [newPhotos, setNewPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  if (!flags.showPacking) return null;
  if (!canRecord && !delivery && photos.length === 0) return null;
  const recorded = Boolean(delivery && (delivery.tracking_number || delivery.carrier || delivery.delivered_at || delivery.notes));

  const start = () => {
    setF({
      tracking_number: delivery?.tracking_number || '',
      carrier: delivery?.carrier || '',
      delivered_at: delivery?.delivered_at ? String(delivery.delivered_at).slice(0, 10) : '',
      notes: delivery?.notes || '',
    });
    setNewPhotos([]);
    setOpen(true);
  };
  const save = async () => {
    setBusy(true);
    const ok = await run(portalAction('post', `/shipments/${shipment.id}/delivery`, f, newPhotos.map((p, i) => ({ field: `photos[${i}]`, file: p }))));
    setBusy(false);
    if (ok) setOpen(false);
  };
  const removePhoto = (photo: any) => confirmThen('Remove photo', 'Remove this delivery photo?', () => {
    run(portalAction('delete', `/shipments/${shipment.id}/delivery/photos/${photo.id}`));
  }, 'Remove');

  return (
    <Panel title="Delivery" right={delivery?.delivered_at ? <Badge tone="good" label={`Delivered ${dayFirst(delivery.delivered_at)}`} /> : undefined}>
      {!recorded && photos.length === 0 && (
        <Muted>Nothing recorded yet. Add the outbound tracking number, the date it arrived and photos from hand-over — each on its own, whenever you have it.</Muted>
      )}
      {(recorded || photos.length > 0) && (
        <View style={{ gap: 3 }}>
          <Muted>Tracking number <Text style={st.value}>{delivery?.tracking_number || '—'}</Text></Muted>
          <Muted>Carrier <Text style={st.value}>{delivery?.carrier || '—'}</Text></Muted>
          <Muted>Delivered on <Text style={st.value}>{delivery?.delivered_at ? dayFirst(delivery.delivered_at) : 'Not yet'}</Text></Muted>
          {delivery?.notes ? <Muted>Notes: {delivery.notes}</Muted> : null}
        </View>
      )}
      {photos.length > 0 && (
        <Row gap={10}>
          {photos.map((photo: any) => (
            <View key={photo.id} style={{ alignItems: 'center', gap: 2 }}>
              <Thumb path={photo.path} size={88} />
              {canRecord && <Btn kind="link" title="Remove" onPress={() => removePhoto(photo)} />}
            </View>
          ))}
        </Row>
      )}
      {delivery?.updated_by?.name ? <Muted>Last updated by {delivery.updated_by.name}{delivery.updated_at ? ` · ${dateTime(delivery.updated_at)}` : ''}</Muted> : null}
      {canRecord && !open && <Btn title={recorded || photos.length > 0 ? 'Update delivery details' : '+ Record delivery'} onPress={start} />}
      {canRecord && open && (
        <View style={st.form}>
          <Field label="Tracking number" value={f.tracking_number} maxLength={128} autoCapitalize="characters" onChangeText={(v) => setF({ ...f, tracking_number: v })} />
          <Field label="Carrier" value={f.carrier} maxLength={100} onChangeText={(v) => setF({ ...f, carrier: v })} />
          <Text style={st.label}>Delivered on</Text>
          <DateBox value={f.delivered_at} onChange={(v) => setF({ ...f, delivered_at: v })} placeholder="Delivered on" />
          <Btn icon="camera-outline" title={newPhotos.length ? `${newPhotos.length} photo${newPhotos.length === 1 ? '' : 's'} added` : '+ Photos'}
            onPress={() => promptPhotoSource((p) => setNewPhotos((prev) => [...prev, p]))} />
          <Field label="Notes" multiline maxLength={2000} placeholder="Who signed for it, where it was left, anything worth keeping with the photos."
            value={f.notes} onChangeText={(v) => setF({ ...f, notes: v })} />
          <Row>
            <Btn kind="primary" title="Save delivery" busy={busy} onPress={save} />
            <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
          </Row>
          <Muted>Every field is optional — save what you have.</Muted>
        </View>
      )}
    </Panel>
  );
}

// ---------- Photos

export function PhotosPanel() {
  const { page, shipment, flags } = useShipment();
  const { run } = useActions();
  const photos = shipment.photos || [];
  const purposes = page.photoPurposes || [];
  const [purpose, setPurpose] = useState<string>(purposes[0] || 'GENERAL');
  const [busy, setBusy] = useState(false);

  const upload = () => promptPhotoSource(async (p) => {
    setBusy(true);
    await run(portalAction('post', `/shipments/${shipment.id}/photos`, { purpose }, [{ field: 'photo', file: p }]));
    setBusy(false);
  });

  return (
    <Panel title="Photos" right={<Muted>{photos.length} photo{photos.length === 1 ? '' : 's'}</Muted>}>
      {photos.length === 0 && <Muted>No photos uploaded yet.</Muted>}
      {photos.length > 0 && (
        <Row gap={12}>
          {photos.map((photo: any) => (
            <View key={photo.id} style={{ alignItems: 'center', gap: 2, width: 88 }}>
              <Thumb path={photo.path} size={88} />
              <Text style={st.caption} numberOfLines={1}>{photo.purpose?.replaceAll('_', ' ')}</Text>
            </View>
          ))}
        </Row>
      )}
      {flags.canManage && (
        <View style={st.form}>
          <PickerField label="Purpose" value={purpose} options={purposes.map((p) => ({ value: p, label: p.replaceAll('_', ' ') }))} onChange={(v) => v && setPurpose(String(v))} />
          <Btn icon="camera-outline" title="Upload photo" busy={busy} onPress={upload} />
        </View>
      )}
    </Panel>
  );
}

// ---------- Damaged units

const SEVERITIES = [{ value: 'minor', label: 'Minor' }, { value: 'moderate', label: 'Moderate' }, { value: 'severe', label: 'Severe' }];
const CONSENT: Record<string, { label: string; tone: 'warn' | 'good' | 'neutral' }> = {
  PENDING: { label: 'Awaiting company decision', tone: 'warn' },
  INCLUDED: { label: 'Included in prep', tone: 'good' },
  EXCLUDED: { label: 'Excluded from prep', tone: 'neutral' },
};

function ReportDamageForm() {
  const { shipment } = useShipment();
  const { run } = useActions();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ shipment_item_id: shipment.items?.[0]?.id || '', quantity: '' as number | '', severity: 'minor', description: '' });
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  if (!open) return <Btn title="+ Report damage" onPress={() => setOpen(true)} />;
  return (
    <View style={st.form}>
      <PickerField label="Product" value={f.shipment_item_id}
        options={(shipment.items || []).map((i: any) => ({ value: i.id, label: i.product?.title || `Item #${i.id}` }))}
        onChange={(v) => setF({ ...f, shipment_item_id: v ?? '' })} />
      <Row>
        <NumField label="Qty damaged" value={f.quantity} onChange={(v) => setF({ ...f, quantity: v })} style={{ width: 120 }} />
        <View style={{ flex: 1, minWidth: 140 }}>
          <PickerField label="Severity" value={f.severity} options={SEVERITIES} onChange={(v) => v && setF({ ...f, severity: String(v) })} />
        </View>
      </Row>
      <Field label="Description" value={f.description} maxLength={2000} onChangeText={(v) => setF({ ...f, description: v })} />
      <Btn icon="camera-outline" title={photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}` : '+ Photos'} onPress={() => promptPhotoSource((p) => setPhotos((prev) => [...prev, p]))} />
      <Row>
        <Btn kind="primary" title="Submit" busy={busy} disabled={!f.quantity || !f.description} onPress={async () => {
          setBusy(true);
          const ok = await run(portalAction('post', `/shipments/${shipment.id}/damage-reports`, f, photos.map((p, i) => ({ field: `photos[${i}]`, file: p }))));
          setBusy(false);
          if (ok) { setOpen(false); setPhotos([]); setF({ ...f, quantity: '', description: '' }); }
        }} />
        <Btn kind="link" title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

export function DamagePanel() {
  const { shipment, flags } = useShipment();
  const reports = shipment.damage_reports || [];
  const canReport = flags.canManage && !flags.awaitingStock;
  // Damage is found while receiving; an outbound shipment only shows a report already on it.
  if (!(reports.length > 0 || (canReport && flags.showReceiving))) return null;
  return (
    <Panel title="Damaged units">
      {reports.length === 0 && <Muted>No damage reported.</Muted>}
      {reports.map((r: any) => {
        const consent = CONSENT[r.consent_status] || CONSENT.PENDING;
        return (
          <View key={r.id} style={st.slot}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={st.name}>{r.shipment_item?.product?.title || r.product_sku || 'Item'}</Text>
                <Muted>{r.quantity} unit{r.quantity === 1 ? '' : 's'}{r.severity ? ` · ${r.severity}` : ''}</Muted>
              </View>
              <Badge tone={consent.tone} label={consent.label} />
            </Row>
            {r.description ? <Text style={st.value}>{r.description}</Text> : null}
            {(r.photos || []).length > 0 && <Row gap={8}>{r.photos.map((p: any) => <Thumb key={p.id} path={p.file_asset?.path} size={72} />)}</Row>}
            <Muted>Reported by {r.reported_by?.name || 'staff'}{r.created_at ? ` · ${dayFirst(r.created_at)}` : ''}</Muted>
            {r.consent_status !== 'PENDING' && <Muted>Decided by {r.consent_by?.name || 'company'}{r.consent_note ? ` — "${r.consent_note}"` : ''}</Muted>}
          </View>
        );
      })}
      {canReport && <ReportDamageForm />}
    </Panel>
  );
}

const st = StyleSheet.create({
  slot: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 6 },
  form: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 8, backgroundColor: colors.surface },
  name: { fontWeight: '800', color: colors.navy },
  value: { color: colors.navy, fontWeight: '600' },
  link: { color: colors.amber, fontWeight: '600' },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  caption: { fontSize: 10, color: colors.muted, textAlign: 'center' },
});
