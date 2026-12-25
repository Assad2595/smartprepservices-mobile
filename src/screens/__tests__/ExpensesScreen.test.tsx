import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { portalPage } from '../../portal/client';
import { setPermissions } from '../../test/auth';
import { nav, renderHeaderRight } from '../../test/navigation';
import { ExpensesScreen } from '../ExpensesScreen';

jest.mock('../../portal/client', () => ({ portalPage: jest.fn(), portalAction: jest.fn() }));
const page = portalPage as jest.Mock;

beforeEach(() => {
  page.mockReset();
  page.mockResolvedValue({
    expenses: [{
      id: 12, description: 'Diesel', amount: '1500.0000', currency: 'PKR', spent_at: '2026-12-01',
      category: { id: 2, name: 'Fuel' }, created_by: { id: 5, name: 'Ali Khan' }, shipment: null, proof_file: null,
    }],
    totals: { PKR: 1500 },
  });
});

describe('ExpensesScreen', () => {
  it('lists the portal expenses with who added each', async () => {
    render(<ExpensesScreen />);

    expect(await screen.findByText('Diesel')).toBeTruthy();
    expect(page).toHaveBeenCalledWith('/expenses', { search: undefined });
    expect(screen.getByText(/Added by Ali Khan/)).toBeTruthy();
    expect(screen.getByText('Fuel')).toBeTruthy();
  });

  it('opens the expense to edit only with expenses.edit', async () => {
    setPermissions(['expenses.edit']);
    render(<ExpensesScreen />);

    fireEvent.press(await screen.findByText('Diesel'));

    expect(nav.navigate).toHaveBeenCalledWith('ExpenseForm', { id: 12 });
  });

  it('offers no + New without expenses.create', async () => {
    render(<ExpensesScreen />);
    await screen.findByText('Diesel');

    expect(renderHeaderRight().queryByText('+ New')).toBeNull();
  });

  it('+ New opens a new expense', async () => {
    setPermissions(['expenses.create']);
    render(<ExpensesScreen />);
    await screen.findByText('Diesel');

    fireEvent.press(renderHeaderRight().getByText('+ New'));

    expect(nav.navigate).toHaveBeenCalledWith('ExpenseForm');
  });
});
