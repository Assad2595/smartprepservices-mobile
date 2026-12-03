import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { api } from '../../api/client';
import { portalAction } from '../../portal/client';
import { lastAlert, pressAlertButton, setPermissions } from '../../test/auth';
import { nav, renderHeaderRight, setRouteParams } from '../../test/navigation';
import { UserDetailScreen } from '../UserDetailScreen';

jest.mock('../../portal/client', () => ({ portalAction: jest.fn() }));
const action = portalAction as jest.Mock;

beforeEach(() => {
  action.mockReset();
});
const mockApi = api as unknown as Record<'get' | 'post', jest.Mock>;

const failure = (status: number, data: unknown) => Object.assign(new Error('Request failed'), { response: { status, data } });

const USER = {
  id: 5,
  first_name: 'Sam',
  last_name: 'Lee',
  email: 'sam@example.test',
  role: 'Warehouse Manager',
  is_active: true,
  is_internal: true,
  created_at: '2026-11-01T10:00:00Z',
  locked_until: null,
  can_edit: true,
  can_delete: true,
  can_reset_password: true,
  can_unblock: false,
};

async function open(user: Record<string, unknown> = {}) {
  setRouteParams({ id: 5 });
  mockApi.get.mockResolvedValue({ data: { data: { ...USER, ...user } } });
  render(<UserDetailScreen />);
  await screen.findByText('Sam Lee');
}

describe('UserDetailScreen — what the server allows', () => {
  it('shows Edit, Reset password and Delete when the server says this person may', async () => {
    await open();

    expect(screen.getByText('Reset password')).toBeTruthy();
    expect(screen.getByText('Delete user')).toBeTruthy();
    const header = renderHeaderRight();
    fireEvent.press(header.getByText('Edit'));
    expect(nav.navigate).toHaveBeenCalledWith('UserForm', { id: 5 });
  });

  it('hides them when the server says no, whatever the permission list says', async () => {
    setPermissions(['users.edit', 'users.delete']);
    await open({ can_edit: false, can_delete: false, can_reset_password: false });

    expect(screen.queryByText('Reset password')).toBeNull();
    expect(screen.queryByText('Delete user')).toBeNull();
    expect(renderHeaderRight().queryByText('Edit')).toBeNull();
  });

  it('falls back to the permission list for an older server that sends no flags', async () => {
    setPermissions(['users.delete']);
    await open({ can_edit: undefined, can_delete: undefined });

    expect(screen.getByText('Delete user')).toBeTruthy();
    expect(renderHeaderRight().queryByText('Edit')).toBeNull();
  });
});

describe('UserDetailScreen — reset password', () => {
  it('asks first, then resets and says the password was emailed', async () => {
    mockApi.post.mockResolvedValue({ data: { success: true, message: 'A temporary password was emailed to sam@example.test.' } });
    await open();

    fireEvent.press(screen.getByText('Reset password'));
    expect(lastAlert()[0]).toBe('Reset password');
    expect(mockApi.post).not.toHaveBeenCalled();
    pressAlertButton('Reset');

    await waitFor(() => expect(lastAlert()).toEqual(['Password reset', 'A temporary password was emailed to sam@example.test.', undefined]));
    expect(mockApi.post).toHaveBeenCalledWith('/portal/users/5/reset-password');
    expect(mockApi.get).toHaveBeenCalledTimes(2); // reloaded: a reset also lifts a block
  });

  it('shows the temporary password once when the email could not be sent', async () => {
    mockApi.post.mockRejectedValue(failure(422, { success: false, message: 'Email not sent.', temporary_password: 'Tmp-Pass-123' }));
    await open();

    fireEvent.press(screen.getByText('Reset password'));
    pressAlertButton('Reset');

    await waitFor(() => expect(lastAlert()[0]).toBe('Email not sent'));
    expect(lastAlert()[1]).toContain('Tmp-Pass-123');
  });

  it('shows the portal refusal when there is no password to pass on', async () => {
    mockApi.post.mockRejectedValue(failure(422, { message: 'x', errors: { action: ['You cannot reset your own password here.'] } }));
    await open();

    fireEvent.press(screen.getByText('Reset password'));
    pressAlertButton('Reset');

    await waitFor(() => expect(lastAlert()).toEqual(['Not reset', 'You cannot reset your own password here.', undefined]));
  });

  it('cancelling changes nothing', async () => {
    await open();

    fireEvent.press(screen.getByText('Reset password'));
    pressAlertButton('Cancel');

    expect(mockApi.post).not.toHaveBeenCalled();
  });
});

describe('UserDetailScreen — blocked accounts', () => {
  const blocked = { locked_until: '2026-12-02T15:00:00Z', can_unblock: true };

  it('says the account is blocked and unblocks it', async () => {
    action.mockResolvedValue({ ok: true, message: 'Sam Lee can sign in again.' });
    await open(blocked);

    expect(screen.getByText('Blocked from signing in')).toBeTruthy();
    fireEvent.press(screen.getByText('Unblock now'));

    await waitFor(() => expect(lastAlert()).toEqual(['Unblocked', 'Sam Lee can sign in again.', undefined]));
    expect(action).toHaveBeenCalledWith('post', '/users/5/unblock');
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('shows the block without the button to someone who may not lift it', async () => {
    await open({ ...blocked, can_unblock: false });

    expect(screen.getByText('Blocked from signing in')).toBeTruthy();
    expect(screen.queryByText('Unblock now')).toBeNull();
  });

  it('shows no block panel for an account that is not blocked', async () => {
    await open();

    expect(screen.queryByText('Blocked from signing in')).toBeNull();
  });
});

describe('UserDetailScreen — delete', () => {
  it('asks first, deletes through the portal and goes back', async () => {
    action.mockResolvedValue({ ok: true, message: 'Deleted.' });
    await open();

    fireEvent.press(screen.getByText('Delete user'));
    pressAlertButton('Delete');

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('delete', '/users/5');
  });

  it('stays on the page when the portal refuses', async () => {
    action.mockResolvedValue({ ok: false, message: 'You cannot delete your own account.' });
    await open();

    fireEvent.press(screen.getByText('Delete user'));
    pressAlertButton('Delete');

    await waitFor(() => expect(lastAlert()).toEqual(['Not deleted', 'You cannot delete your own account.', undefined]));
    expect(nav.goBack).not.toHaveBeenCalled();
  });
});
