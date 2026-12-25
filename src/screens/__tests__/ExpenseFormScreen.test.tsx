import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { portalAction, portalPage } from '../../portal/client';
import { lastAlert, pressAlertButton, setPermissions } from '../../test/auth';
import { nav, setRouteParams } from '../../test/navigation';
import { ExpenseFormScreen } from '../ExpenseFormScreen';

jest.mock('../../portal/client', () => ({ portalPage: jest.fn(), portalAction: jest.fn() }));
jest.mock('../../shared/pickPhoto', () => ({ promptPhotoSource: jest.fn() }));
const page = portalPage as jest.Mock;
const action = portalAction as jest.Mock;

beforeEach(() => {
  page.mockReset();
  action.mockReset();
});

const OPTIONS = {
  categories: [{ value: 1, label: 'Supplies' }, { value: 2, label: 'Fuel' }],
  currencies: [{ value: 'USD', label: 'US Dollar' }, { value: 'PKR', label: 'Pakistani Rupee' }],
  shipments: [{ id: 9, reference_code: 'SPS-9' }],
  staff: [{ value: 5, label: 'Ali Khan' }, { value: 6, label: 'Sara Ahmed' }],
};

const EXPENSE = {
  id: 12, category_id: 2, currency: 'PKR', amount: '1500.0000', spent_at: '2026-12-01T00:00:00.000000Z',
  description: 'Diesel', shipment_id: null, created_by_id: 5, notes: '', proof_file: null,
};

async function open(params: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  setRouteParams(params);
  page.mockResolvedValue({ ...OPTIONS, ...props });
  render(<ExpenseFormScreen />);
  await screen.findByLabelText('Description *');
}

function pick(current: string, option: string) {
  fireEvent.press(screen.getByText(current));
  const matches = screen.getAllByText(option);
  fireEvent.press(matches[matches.length - 1]);
}

describe('ExpenseFormScreen — new expense', () => {
  it('is added by the person entering it unless they pick someone else', async () => {
    await open({}, { currentUserId: 6 });

    expect(page).toHaveBeenCalledWith('/expenses/create');
    expect(screen.getByText('Sara Ahmed')).toBeTruthy();

    pick('Select category', 'Supplies');
    fireEvent.changeText(screen.getByLabelText('Amount *'), '25');
    fireEvent.changeText(screen.getByLabelText('Description *'), 'Tape');
    pick('Sara Ahmed', 'Ali Khan');
    action.mockResolvedValue({ ok: true, message: 'Expense recorded' });
    fireEvent.press(screen.getByText('Record expense'));

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('post', '/expenses', expect.objectContaining({
      category_id: 1, currency: 'USD', amount: '25', description: 'Tape', created_by_id: 5, shipment_id: '',
    }), []);
  });

  it('shows the portal refusal and stays on the form', async () => {
    await open({}, { currentUserId: 6 });
    action.mockResolvedValue({ ok: false, message: 'Choose what this expense was for.' });

    fireEvent.press(screen.getByText('Record expense'));

    await waitFor(() => expect(lastAlert()[0]).toBe('Could not save expense'));
    expect(lastAlert()[1]).toBe('Choose what this expense was for.');
    expect(nav.goBack).not.toHaveBeenCalled();
  });
});

describe('ExpenseFormScreen — edit', () => {
  it('loads the expense and changes who it is added by', async () => {
    await open({ id: 12 }, { expense: EXPENSE });

    expect(page).toHaveBeenCalledWith('/expenses/12/edit');
    expect(screen.getByDisplayValue('Diesel')).toBeTruthy();
    expect(screen.getByDisplayValue('1500')).toBeTruthy();

    pick('Ali Khan', 'Sara Ahmed');
    action.mockResolvedValue({ ok: true, message: 'Expense updated' });
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('put', '/expenses/12', expect.objectContaining({
      created_by_id: 6, currency: 'PKR', spent_at: '2026-12-01', category_id: 2,
    }), []);
  });

  it('offers no delete without expenses.delete', async () => {
    await open({ id: 12 }, { expense: EXPENSE });
    expect(screen.queryByText('Delete expense')).toBeNull();
  });

  it('deletes through the portal after confirming', async () => {
    setPermissions(['expenses.delete']);
    await open({ id: 12 }, { expense: EXPENSE });
    action.mockResolvedValue({ ok: true, message: 'Expense deleted' });

    fireEvent.press(screen.getByText('Delete expense'));
    pressAlertButton('Delete');

    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('delete', '/expenses/12');
  });
});
