import { api } from '../api/client';
import { portalAction, portalPage } from './client';

const mockApi = api as unknown as Record<'get' | 'post' | 'put' | 'patch' | 'delete', jest.Mock>;

/** An axios-style failure with the server's JSON body. */
const failure = (status: number, data: unknown) => Object.assign(new Error('Request failed'), { response: { status, data } });

describe('portalPage', () => {
  it('asks the bridge for the page and returns exactly its props', async () => {
    mockApi.get.mockResolvedValue({ data: { success: true, data: { roles: [{ value: 'Admin' }] } } });

    const page = await portalPage('/users/create', { company: 3 });

    expect(mockApi.get).toHaveBeenCalledWith('/portal/users/create', { params: { company: 3 } });
    expect(page).toEqual({ roles: [{ value: 'Admin' }] });
  });

  it('lets a failed load reach the screen, which then leaves the form', async () => {
    mockApi.get.mockRejectedValue(failure(404, { message: 'Not found' }));

    await expect(portalPage('/users/9/edit')).rejects.toThrow();
  });
});

describe('portalAction', () => {
  it('returns the portal message and where a created record lives', async () => {
    mockApi.post.mockResolvedValue({ data: { success: true, message: 'User created.', redirect: '/users/42' } });

    const res = await portalAction('post', '/users', { first_name: 'Sam' });

    expect(mockApi.post).toHaveBeenCalledWith('/portal/users', { first_name: 'Sam' });
    expect(res).toEqual({ ok: true, message: 'User created.', redirect: '/users/42' });
  });

  it('says "Saved" when the portal gave no message', async () => {
    mockApi.put.mockResolvedValue({ data: { success: true } });

    expect(await portalAction('put', '/companies/1', {})).toEqual({ ok: true, message: 'Saved', redirect: undefined });
  });

  it('sends a delete with its data in the body', async () => {
    mockApi.delete.mockResolvedValue({ data: { success: true, message: 'Deleted.' } });

    await portalAction('delete', '/users/5', { reason: 'left' });

    expect(mockApi.delete).toHaveBeenCalledWith('/portal/users/5', { data: { reason: 'left' } });
  });

  it('never throws: a refusal comes back in the portal own words, first field error first', async () => {
    mockApi.post.mockRejectedValue(failure(422, {
      message: 'The given data was invalid.',
      errors: { company_id: ['You can only add users to your own company.'], role: ['Not allowed.'] },
    }));

    expect(await portalAction('post', '/users', {})).toEqual({ ok: false, message: 'You can only add users to your own company.' });
  });

  it('falls back to the message, then to a generic one, when there are no field errors', async () => {
    mockApi.post.mockRejectedValueOnce(failure(403, { message: 'This action is unauthorized.' }));
    expect((await portalAction('post', '/users/1/unblock')).message).toBe('This action is unauthorized.');

    mockApi.post.mockRejectedValueOnce(new Error('Network Error'));
    expect((await portalAction('post', '/users/1/unblock')).message).toBe('Network Error');

    mockApi.post.mockRejectedValueOnce({});
    expect((await portalAction('post', '/users/1/unblock')).message).toBe('Something went wrong.');
  });

  it('sends files as a multipart POST, nested fields in bracket notation and booleans as 1/0', async () => {
    mockApi.post.mockResolvedValue({ data: { success: true, message: 'Uploaded.' } });

    await portalAction('post', '/shipments/7/receive', { notify: true, skip: false, items: [{ qty: 3 }], empty: null }, [
      { field: 'photo', file: { uri: 'file://p.jpg', name: 'p.jpg', mimeType: 'image/jpeg' } as any },
    ]);

    const [url, form, config] = mockApi.post.mock.calls[0];
    expect(url).toBe('/portal/shipments/7/receive');
    expect(config).toEqual({ headers: { 'Content-Type': 'multipart/form-data' } });
    const parts = Object.fromEntries(Array.from((form as any).entries() as Iterable<[string, unknown]>));
    expect(parts).toEqual({ notify: '1', skip: '0', 'items[0][qty]': '3', photo: 'FILE' });
  });
});
