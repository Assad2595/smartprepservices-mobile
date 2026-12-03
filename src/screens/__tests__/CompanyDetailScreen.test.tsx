import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { api } from '../../api/client';
import { portalAction } from '../../portal/client';
import { lastAlert, pressAlertButton, setPermissions } from '../../test/auth';
import { nav, renderHeaderRight, setRouteParams } from '../../test/navigation';
import { CompanyDetailScreen } from '../CompanyDetailScreen';

jest.mock('../../portal/client', () => ({ portalAction: jest.fn() }));
const action = portalAction as jest.Mock;

beforeEach(() => {
  action.mockReset();
});
const mockApi = api as unknown as Record<'get', jest.Mock>;

const COMPANY = {
  id: 12,
  name: 'Acme',
  is_active: true,
  balance: '-25.00',
  balance_threshold: '0',
  balance_is_low: true,
  service_lines: ['AMAZON_PREP', 'PACKAGE_FORWARDING'],
  suites: [
    { id: 1, suite_number: 'SPS-1', is_default: true },
    { id: 2, suite_number: 'SPS-2', is_default: false },
  ],
  created_at: '2026-11-01T10:00:00Z',
};

async function open(company: Record<string, unknown> = {}) {
  setRouteParams({ id: 12 });
  mockApi.get.mockResolvedValue({ data: { data: { ...COMPANY, ...company } } });
  render(<CompanyDetailScreen />);
  await screen.findByText('Suite numbers');
}

const ALL = ['companies.edit', 'companies.delete', 'balance.manage', 'suites.create', 'suites.edit', 'suites.delete', 'users.create'];

describe('CompanyDetailScreen', () => {
  it('shows the service lines by name and what the company owes', async () => {
    await open();

    expect(screen.getByText('Amazon Prep')).toBeTruthy();
    expect(screen.getByText('Package Forwarding')).toBeTruthy();
    expect(screen.getByText('Owes')).toBeTruthy();
  });

  it('shows no management controls without the permissions', async () => {
    await open();

    expect(screen.queryByText('Adjust balance')).toBeNull();
    expect(screen.queryByText('Send low balance reminder')).toBeNull();
    expect(screen.queryByText('+ Add suite')).toBeNull();
    expect(screen.queryByText('Make default')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
    expect(renderHeaderRight().queryByText('Edit')).toBeNull();
  });

  it('opens the edit form from the header', async () => {
    setPermissions(ALL);
    await open();

    const header = renderHeaderRight();
    fireEvent.press(header.getByText('Edit'));

    expect(nav.navigate).toHaveBeenCalledWith('CompanyForm', { id: 12 });
  });

  it('subtracts from the balance with a note, then clears the form and reloads', async () => {
    setPermissions(ALL);
    action.mockResolvedValue({ ok: true, message: 'Balance updated.' });
    await open();

    fireEvent.press(screen.getAllByText('Subtract')[0]); // the direction chip
    fireEvent.changeText(screen.getByLabelText('Amount ($) *'), '10');
    fireEvent.changeText(screen.getByLabelText('Note *'), 'credit issued in error');
    const buttons = screen.getAllByText('Subtract');
    fireEvent.press(buttons[buttons.length - 1]);

    await waitFor(() => expect(action).toHaveBeenCalledWith('post', '/companies/12/balance', { amount: '10', direction: 'subtract', note: 'credit issued in error' }));
    await waitFor(() => expect(screen.getByLabelText('Amount ($) *').props.value).toBe(''));
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('keeps what was typed when the portal refuses the adjustment', async () => {
    setPermissions(ALL);
    action.mockResolvedValue({ ok: false, message: 'A note is required when subtracting.' });
    await open();

    fireEvent.changeText(screen.getByLabelText('Amount ($) *'), '10');
    const add = screen.getAllByText('Add'); // the direction chip, then the button
    fireEvent.press(add[add.length - 1]);

    await waitFor(() => expect(lastAlert()).toEqual(['Not done', 'A note is required when subtracting.', undefined]));
    expect(screen.getByLabelText('Amount ($) *').props.value).toBe('10');
  });

  it('sends the low balance reminder after asking', async () => {
    setPermissions(ALL);
    action.mockResolvedValue({ ok: true, message: 'Reminder sent.' });
    await open();

    fireEvent.press(screen.getByText('Send low balance reminder'));
    pressAlertButton('Send');

    await waitFor(() => expect(action).toHaveBeenCalledWith('post', '/companies/12/low-balance-reminder', {}));
  });

  it('adds a suite, the first one becoming the default', async () => {
    setPermissions(ALL);
    action.mockResolvedValue({ ok: true, message: 'Saved' });
    await open({ suites: [] });

    expect(screen.getByText('No suites yet.')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('SPS-10025'), ' SPS-9 ');
    fireEvent.press(screen.getByText('+ Add suite'));

    await waitFor(() => expect(action).toHaveBeenCalledWith('post', '/companies/12/suites', { suite_number: 'SPS-9', is_default: true }));
  });

  it('makes a suite the default and removes one after asking', async () => {
    setPermissions(ALL);
    action.mockResolvedValue({ ok: true, message: 'Saved' });
    await open();

    fireEvent.press(screen.getByText('Make default'));
    await waitFor(() => expect(action).toHaveBeenCalledWith('put', '/companies/12/suites/2', { suite_number: 'SPS-2', is_default: true }));

    fireEvent.press(screen.getAllByText('Remove')[1]);
    pressAlertButton('Remove');
    await waitFor(() => expect(action).toHaveBeenCalledWith('delete', '/companies/12/suites/2', {}));
  });

  it('keeps existing suites listed when Package Forwarding is off, but offers no new ones', async () => {
    setPermissions(ALL);
    await open({ service_lines: ['AMAZON_PREP'] });

    expect(screen.getByText('SPS-1')).toBeTruthy();
    expect(screen.queryByText('+ Add suite')).toBeNull();
  });

  it('has no suites section for a company that neither forwards nor has suites', async () => {
    setRouteParams({ id: 12 });
    mockApi.get.mockResolvedValue({ data: { data: { ...COMPANY, service_lines: ['AMAZON_PREP'], suites: [] } } });

    render(<CompanyDetailScreen />);

    await screen.findByText('Amazon Prep');
    expect(screen.queryByText('Suite numbers')).toBeNull();
  });
});
