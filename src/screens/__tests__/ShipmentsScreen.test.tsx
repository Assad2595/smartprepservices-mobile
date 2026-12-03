import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { api } from '../../api/client';
import { setPermissions } from '../../test/auth';
import { nav, setRouteName, setRouteParams } from '../../test/navigation';
import { ShipmentsScreen } from '../ShipmentsScreen';

jest.mock('../../notifications/unread', () => ({ NotificationBell: () => null }));
const mockApi = api as unknown as Record<'get', jest.Mock>;

/** The /shipments calls made, as their params. */
const shipmentQueries = () => mockApi.get.mock.calls.filter(([url]) => url === '/shipments').map(([, config]) => config.params);
const lastQuery = () => shipmentQueries()[shipmentQueries().length - 1];

const SHIPMENTS = [
  { id: 1, reference_code: 'SPS-1', status: 'EXPECTED', company: { name: 'Acme' }, items_count: 2 },
  { id: 2, reference_code: 'SPS-2', status: 'RECEIVED', company: { name: 'Globex' }, items_count: 1 },
];

function open(route: 'Inbound' | 'Outbound', params: Record<string, unknown> = {}) {
  setRouteName(route);
  setRouteParams(params);
  mockApi.get.mockImplementation(async (url: string) => (url === '/shipments' ? { data: { data: SHIPMENTS } } : { data: { data: [] } }));
  render(<ShipmentsScreen />);
}

describe('ShipmentsScreen — Inbound tabs', () => {
  it('has All, New, Received, Completed and Overdue — no separate Cancelled tab', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');

    for (const tab of ['All', 'New', 'Received', 'Completed', 'Overdue']) {
      expect(screen.getByText(tab)).toBeTruthy();
    }
    expect(screen.queryByText('Cancelled')).toBeNull();
  });

  it('All (the default) asks only for open shipments: no completed or cancelled ones', async () => {
    open('Inbound');

    await waitFor(() => expect(lastQuery()).toMatchObject({ direction: 'inbound', status: 'OPEN' }));
  });

  it('Completed shows completed, delivered and cancelled shipments together', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');

    fireEvent.press(screen.getByText('Completed'));

    await waitFor(() => expect(lastQuery()).toMatchObject({ direction: 'inbound', status: 'COMPLETED,DELIVERED,CANCELLED' }));
  });

  it('New and Received ask for their own statuses', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');

    fireEvent.press(screen.getByText('New'));
    await waitFor(() => expect(lastQuery().status).toBe('EXPECTED'));

    fireEvent.press(screen.getByText('Received'));
    await waitFor(() => expect(lastQuery().status).toBe('RECEIVED,INSPECTION'));
  });

  it('Overdue asks for late shipments, with no status filter', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');

    fireEvent.press(screen.getByText('Overdue'));

    await waitFor(() => expect(lastQuery()).toMatchObject({ late: 1, status: undefined }));
  });

  it('going back to All hides finished shipments again', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');

    fireEvent.press(screen.getByText('Completed'));
    await waitFor(() => expect(lastQuery().status).toBe('COMPLETED,DELIVERED,CANCELLED'));
    fireEvent.press(screen.getByText('All'));

    await waitFor(() => expect(lastQuery().status).toBe('OPEN'));
  });

  it('opened from a company page: that company, All tab, still without finished shipments', async () => {
    open('Inbound', { companyId: 12, companyName: 'Acme', status: '' });

    await waitFor(() => expect(lastQuery()).toMatchObject({ company_id: 12, status: 'OPEN' }));
  });

  it('opened on a tab from the dashboard, asks for that tab', async () => {
    open('Inbound', { status: 'EXPECTED' });

    await waitFor(() => expect(lastQuery().status).toBe('EXPECTED'));
  });
});

describe('ShipmentsScreen — list', () => {
  it('lists the shipments and opens one', async () => {
    open('Inbound');

    fireEvent.press(await screen.findByText('SPS-2'));

    expect(nav.navigate).toHaveBeenCalledWith('ShipmentDetail', { id: 2 });
    expect(screen.getByText('2 products')).toBeTruthy();
    expect(screen.getByText('1 product')).toBeTruthy();
  });

  it('says so when a tab is empty', async () => {
    setRouteName('Inbound');
    mockApi.get.mockResolvedValue({ data: { data: [] } });

    render(<ShipmentsScreen />);

    expect(await screen.findByText('No shipments here.')).toBeTruthy();
  });

  it('offers "+ New" only with permission to create shipments', async () => {
    open('Inbound');
    await screen.findByText('SPS-1');
    const headerCalls = () => nav.setOptions.mock.calls.filter(([o]) => typeof o.headerRight === 'function');
    const { queryByText } = render(headerCalls()[headerCalls().length - 1][0].headerRight());
    expect(queryByText('+ New')).toBeNull();
  });

  it('"+ New" on Inbound books goods in', async () => {
    setPermissions(['shipments.create']);
    open('Inbound');
    await screen.findByText('SPS-1');
    const headerCalls = nav.setOptions.mock.calls.filter(([o]) => typeof o.headerRight === 'function');
    const header = render(headerCalls[headerCalls.length - 1][0].headerRight());

    fireEvent.press(header.getByText('+ New'));

    expect(nav.navigate).toHaveBeenCalledWith('ShipmentCreate');
  });
});

describe('ShipmentsScreen — Outbound is unchanged', () => {
  it('keeps its own Completed and Cancelled stages, and All means every stage', async () => {
    open('Outbound');
    await screen.findByText('SPS-1');

    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(lastQuery()).toMatchObject({ direction: 'outbound', status: undefined });
  });

  it('several stages can be picked at once', async () => {
    open('Outbound');
    await screen.findByText('SPS-1');

    fireEvent.press(screen.getByText('Shipped'));
    await waitFor(() => expect(lastQuery().status).toBe('SHIPPED,DISPATCHED'));
    fireEvent.press(screen.getByText('Cancelled'));

    await waitFor(() => expect(lastQuery().status).toBe('SHIPPED,DISPATCHED,CANCELLED'));
  });
});
