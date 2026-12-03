import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { portalAction, portalPage } from '../../portal/client';
import { lastAlert } from '../../test/auth';
import { nav, setRouteParams } from '../../test/navigation';
import { CompanyFormScreen } from '../CompanyFormScreen';

jest.mock('../../portal/client', () => ({ portalPage: jest.fn(), portalAction: jest.fn() }));
const page = portalPage as jest.Mock;
const action = portalAction as jest.Mock;

beforeEach(() => {
  page.mockReset();
  action.mockReset();
});

const LINES = [
  { value: 'AMAZON_PREP', label: 'Amazon Prep' },
  { value: 'PACKAGE_FORWARDING', label: 'Package Forwarding' },
];

describe('CompanyFormScreen — new company', () => {
  it('starts blank, with the US as the country, and loads nothing', () => {
    render(<CompanyFormScreen />);

    expect(nav.setOptions).toHaveBeenCalledWith({ title: 'New company' });
    expect(page).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Country').props.value).toBe('US');
    expect(screen.getByLabelText('Company name *').props.value).toBe('');
    expect(screen.queryByText('Service lines')).toBeNull(); // set once the company exists, as on the portal
  });

  it('creates the company through the portal and opens it', async () => {
    action.mockResolvedValue({ ok: true, message: 'Company created.', redirect: '/companies/12' });
    render(<CompanyFormScreen />);
    fireEvent.changeText(screen.getByLabelText('Company name *'), 'Acme');
    fireEvent.changeText(screen.getByLabelText('Email *'), 'ops@acme.test');
    fireEvent.press(screen.getByText('Yes')); // test company

    fireEvent.press(screen.getByText('Create company'));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('CompanyDetail', { id: 12 }));
    const [method, path, data] = action.mock.calls[0];
    expect([method, path]).toEqual(['post', '/companies']);
    expect(data).toMatchObject({ name: 'Acme', email: 'ops@acme.test', country: 'US', is_active: true, is_test: true, notes: '' });
    expect(data).not.toHaveProperty('service_lines');
  });

  it('shows the portal refusal and stays', async () => {
    action.mockResolvedValue({ ok: false, message: 'The name field is required.' });
    render(<CompanyFormScreen />);

    fireEvent.press(screen.getByText('Create company'));

    await waitFor(() => expect(lastAlert()).toEqual(['Could not save company', 'The name field is required.', undefined]));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe('CompanyFormScreen — editing', () => {
  const company = { name: 'Acme', email: 'ops@acme.test', country: null, notes: 'VIP', is_active: true, is_test: false };

  async function openEdit() {
    setRouteParams({ id: 12 });
    page.mockResolvedValue({ company, serviceLines: ['AMAZON_PREP'], availableServiceLines: LINES });
    render(<CompanyFormScreen />);
    await screen.findByText('Service lines');
  }

  it('fills the form from the portal', async () => {
    await openEdit();

    expect(page).toHaveBeenCalledWith('/companies/12/edit');
    expect(screen.getByLabelText('Company name *').props.value).toBe('Acme');
    expect(screen.getByLabelText('Country').props.value).toBe('US'); // empty country shows the default
    expect(screen.getByText('✓ Amazon Prep')).toBeTruthy();
    expect(screen.getByText('Package Forwarding')).toBeTruthy();
  });

  it('saves the service lines switched on and goes back', async () => {
    action.mockResolvedValue({ ok: true, message: 'Saved' });
    await openEdit();

    fireEvent.press(screen.getByText('Package Forwarding'));
    fireEvent.press(screen.getByText('✓ Amazon Prep'));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    const [method, path, data] = action.mock.calls[0];
    expect([method, path]).toEqual(['put', '/companies/12']);
    expect(data).toMatchObject({ name: 'Acme', notes: 'VIP', service_lines: ['PACKAGE_FORWARDING'] });
  });

  it('leaves a form that did not load — saving it would switch every service line off', async () => {
    setRouteParams({ id: 12 });
    page.mockRejectedValue(new Error('500'));

    render(<CompanyFormScreen />);

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(lastAlert()[0]).toBe('Could not load company');
    expect(action).not.toHaveBeenCalled();
  });
});
