import { api, appendFile, errorMessage, FilePart } from '../api/client';

/**
 * The portal's own shipment pages and actions (/api/portal/..., PortalBridge
 * on the server). A page comes back as exactly the data the portal page gets;
 * an action runs the portal's own code and comes back as its message — so a
 * shipment worked in the app follows the portal's rules to the letter.
 */

export async function portalPage<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
  const res = await api.get(`/portal${path}`, { params });
  return res.data?.data as T;
}

export type ActionResult = { ok: true; message: string; redirect?: string } | { ok: false; message: string };

type Method = 'post' | 'put' | 'patch' | 'delete';

/** Send an action. Never throws: a refusal comes back as { ok: false, message } in the portal's own words. */
export async function portalAction(method: Method, path: string, data: Record<string, unknown> = {}, files: { field: string; file: FilePart }[] = []): Promise<ActionResult> {
  try {
    let res;
    if (files.length > 0) {
      // Multipart can only be POSTed from React Native; the portal routes that take files are all POST.
      const form = new FormData();
      appendFields(form, data);
      for (const { field, file } of files) await appendFile(form, field, file);
      res = await api.post(`/portal${path}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    } else if (method === 'delete') {
      res = await api.delete(`/portal${path}`, { data });
    } else {
      res = await api[method](`/portal${path}`, data);
    }
    return { ok: true, message: res.data?.message || 'Saved', redirect: res.data?.redirect };
  } catch (e: any) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Nested fields in PHP's bracket notation (items[0][qty_received]); booleans as 1/0. */
function appendFields(form: FormData, data: Record<string, unknown>, prefix = '') {
  Object.entries(data).forEach(([key, value]) => {
    const name = prefix ? `${prefix}[${key}]` : key;
    if (value === undefined || value === null) return;
    if (Array.isArray(value) || (typeof value === 'object')) {
      appendFields(form, value as Record<string, unknown>, name);
    } else if (typeof value === 'boolean') {
      form.append(name, value ? '1' : '0');
    } else {
      form.append(name, String(value));
    }
  });
}
