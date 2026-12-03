import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { portalAction, portalPage } from '../../portal/client';
import { lastAlert } from '../../test/auth';
import { nav, setRouteParams } from '../../test/navigation';
import { UserFormScreen } from '../UserFormScreen';

jest.mock('../../portal/client', () => ({ portalPage: jest.fn(), portalAction: jest.fn() }));
const page = portalPage as jest.Mock;
const action = portalAction as jest.Mock;

beforeEach(() => {
  page.mockReset();
  action.mockReset();
});

const ROLES = [
  { value: 'Admin', label: 'Admin' },
  { value: 'Warehouse Manager', label: 'Warehouse Manager' },
  { value: 'Company Manager', label: 'Company Manager' },
];
const COMPANIES = [{ id: 3, name: 'Acme' }, { id: 4, name: 'Globex' }];

async function open(params: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  setRouteParams(params);
  page.mockResolvedValue({ roles: ROLES, companies: COMPANIES, ...props });
  render(<UserFormScreen />);
  await screen.findByLabelText('First name *');
}

/** Pick an option in a PickerField: open it by its current text, press the option. */
function pick(current: string, option: string) {
  fireEvent.press(screen.getByText(current));
  const matches = screen.getAllByText(option);
  fireEvent.press(matches[matches.length - 1]);
}

function fillName() {
  fireEvent.changeText(screen.getByLabelText('First name *'), 'Sam');
  fireEvent.changeText(screen.getByLabelText('Last name *'), 'Lee');
  fireEvent.changeText(screen.getByLabelText('Email *'), '  sam@example.test ');
}

describe('UserFormScreen — new user', () => {
  it('loads the roles and companies the portal offers this person', async () => {
    await open();

    expect(page).toHaveBeenCalledWith('/users/create');
    expect(nav.setOptions).toHaveBeenCalledWith({ title: 'New user' });
    expect(screen.getByText('Company Manager')).toBeTruthy();
  });

  it('invites a company user by email by default, so no password is asked for', async () => {
    await open({ companyId: 3 });

    expect(screen.getByText('Acme')).toBeTruthy(); // preselected from the company page
    expect(screen.getByText('Invite by email (temporary password)')).toBeTruthy();
    expect(screen.queryByLabelText('Password *')).toBeNull();
  });

  it('creates a company user and opens their page', async () => {
    action.mockResolvedValue({ ok: true, message: 'User created.', redirect: '/users/42' });
    await open({ companyId: 3 });
    fillName();

    fireEvent.press(screen.getByText('Create user'));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('UserDetail', { id: 42 }));
    expect(action).toHaveBeenCalledWith('post', '/users', {
      first_name: 'Sam',
      last_name: 'Lee',
      email: 'sam@example.test',
      phone: '',
      role: 'Company Manager',
      company_id: 3,
      is_active: true,
      invite_by_email: true,
      send_welcome_email: true,
    });
  });

  it('staff get no company, no invitation, and must be given a password', async () => {
    action.mockResolvedValue({ ok: true, message: 'User created.', redirect: '/users/43' });
    await open({ companyId: 3 });
    fillName();

    pick('Company Manager', 'Warehouse Manager');

    expect(screen.queryByText('Company *')).toBeNull();
    expect(screen.queryByText('Invite by email (temporary password)')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Password *'), 'Long-enough-1');
    fireEvent.press(screen.getByText('Create user'));

    await waitFor(() => expect(action).toHaveBeenCalled());
    const data = action.mock.calls[0][2];
    expect(data).toMatchObject({ role: 'Warehouse Manager', company_id: null, password: 'Long-enough-1' });
    expect(data).not.toHaveProperty('invite_by_email');
  });

  it('turning the invitation off asks for a password', async () => {
    await open({ companyId: 3 });

    fireEvent.press(screen.getAllByText('No')[0]);

    expect(screen.getByLabelText('Password *')).toBeTruthy();
  });

  it('shows the portal refusal and stays on the form', async () => {
    action.mockResolvedValue({ ok: false, message: 'You can only add users to your own company.' });
    await open({ companyId: 4 });
    fillName();

    fireEvent.press(screen.getByText('Create user'));

    await waitFor(() => expect(lastAlert()).toEqual(['Could not save user', 'You can only add users to your own company.', undefined]));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('leaves a form whose data did not load, rather than letting blanks be saved', async () => {
    setRouteParams({ id: 9 });
    page.mockRejectedValue(new Error('404'));

    render(<UserFormScreen />);

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(lastAlert()[0]).toBe('Could not load the form');
  });
});

describe('UserFormScreen — editing', () => {
  const user = { first_name: 'Ann', last_name: 'Ray', email: 'ann@example.test', phone: '555', role: 'Company Manager', company_id: 4, is_active: true };

  it('fills the form from the portal and saves only what the edit form takes', async () => {
    action.mockResolvedValue({ ok: true, message: 'Saved' });
    await open({ id: 7 }, { user });

    expect(page).toHaveBeenCalledWith('/users/7/edit');
    expect(screen.getByDisplayValue('Ann')).toBeTruthy();
    expect(screen.getByText('Globex')).toBeTruthy();
    expect(screen.queryByText('Invite by email (temporary password)')).toBeNull();

    fireEvent.press(screen.getByText('Inactive'));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('put', '/users/7', {
      first_name: 'Ann',
      last_name: 'Ray',
      email: 'ann@example.test',
      phone: '555',
      role: 'Company Manager',
      company_id: 4,
      is_active: false,
    });
  });

  it('a blank password keeps the current one; a typed one is sent', async () => {
    action.mockResolvedValue({ ok: true, message: 'Saved' });
    await open({ id: 7 }, { user });

    fireEvent.changeText(screen.getByLabelText('New password'), 'Brand-new-pass-1');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action.mock.calls[0][2].password).toBe('Brand-new-pass-1');
  });
});
