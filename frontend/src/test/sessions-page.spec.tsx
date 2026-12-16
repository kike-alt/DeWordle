/**
 * sessions-page.spec.tsx — QA-202 (#799)
 *
 * Demonstrates the read-model mock library in a route-level component test.
 * The sessions page fetches from the backend REST API; here we stub `fetch`
 * via mockReadModel so no network request is made.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockReadModel,
  resetReadModelMocks,
  getReadModelFetchMock,
  makeSessionEntry,
  makeSessionHistoryResponse,
} from './read-model-mock';

// ---------------------------------------------------------------------------
// Mock Next.js navigation. `navigation.search` sets the URL query the page
// reads; `navigation.replace` records filter changes written to the URL.
// ---------------------------------------------------------------------------
const navigation = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace }),
  usePathname: () => '/sessions',
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

// ---------------------------------------------------------------------------
// Mock the wallet hook so the page renders without a real provider
// ---------------------------------------------------------------------------
vi.mock('@/hooks/useStellarWallet', () => ({
  useStellarWallet: () => ({
    connected: false,
    address: undefined,
    readOnly: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    status: { id: '', state: 'idle' },
  }),
}));

// Lazy import after mocks are registered
async function importPage() {
  const mod = await import('@/app/sessions/page');
  return mod.default;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SessionsPage — read-model mock library (QA-202)', () => {
  beforeEach(() => {
    mockReadModel({
      sessions: makeSessionHistoryResponse({
        sessions: [
          makeSessionEntry({ dayId: 7, status: 'Finalized', attemptsUsed: 3 }),
          makeSessionEntry({
            sessionId: 'session-test-002',
            dayId: 8,
            status: 'Lost',
            attemptsUsed: 6,
          }),
        ],
        total: 2,
      }),
    });
  });

  afterEach(() => {
    resetReadModelMocks();
    vi.resetModules();
    navigation.search = '';
    navigation.replace.mockClear();
  });

  it('renders the page heading', async () => {
    const Page = await importPage();
    render(<Page />);
    expect(screen.getByRole('heading', { name: /session history/i })).toBeDefined();
  });

  it('fetches sessions from the API on mount', async () => {
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      const calls = getReadModelFetchMock().mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      const firstUrl = String(calls[0]?.[0] ?? '');
      expect(firstUrl).toContain('/sessions');
    });
  });

  it('renders session rows returned by the API', async () => {
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      expect(screen.getByText('Day #7')).toBeDefined();
      expect(screen.getByText('Day #8')).toBeDefined();
    });
  });

  it('shows read-only banner and connect-wallet prompt when wallet is disconnected', async () => {
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      expect(screen.getByText(/connect wallet/i)).toBeDefined();
    });
  });

  it('renders empty state when the API returns no sessions', async () => {
    resetReadModelMocks();
    mockReadModel({
      sessions: makeSessionHistoryResponse({ sessions: [], total: 0 }),
    });
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      expect(screen.getByText(/no sessions found/i)).toBeDefined();
    });
  });

  it('shows error state when the API returns a non-ok response', async () => {
    resetReadModelMocks();
    // Override fetch to reject so the page's error handler is triggered
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Failed to fetch sessions')),
    );
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      expect(screen.getByText(/failed to load/i)).toBeDefined();
    });
  });

  it('requests history in batches of 100 starting at skip=0', async () => {
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => {
      const calls = getReadModelFetchMock().mock.calls;
      const firstUrl = String(calls[0]?.[0] ?? '');
      expect(firstUrl).toContain('skip=0');
      expect(firstUrl).toContain('take=100');
    });
  });
});

describe('SessionsPage — outcome filter tabs (#1784)', () => {
  beforeEach(() => {
    mockReadModel({
      sessions: makeSessionHistoryResponse({
        sessions: [
          makeSessionEntry({ sessionId: 'won-1', dayId: 1, status: 'Won' }),
          // Legacy projection rows use "Finalized" for a won game.
          makeSessionEntry({ sessionId: 'won-2', dayId: 2, status: 'Finalized' }),
          makeSessionEntry({ sessionId: 'lost-1', dayId: 3, status: 'Lost' }),
          makeSessionEntry({
            sessionId: 'live-1',
            dayId: 4,
            status: 'InProgress',
            finalized: false,
          }),
        ],
        total: 4,
      }),
    });
  });

  afterEach(() => {
    resetReadModelMocks();
    vi.resetModules();
    navigation.search = '';
    navigation.replace.mockClear();
  });

  it('renders All, Won and Lost tabs above the list with matching counts', async () => {
    const Page = await importPage();
    render(<Page />);
    expect(screen.getByRole('tab', { name: /all/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /won/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /lost/i })).toBeDefined();
    await waitFor(() => {
      expect(screen.getByTestId('session-count-all').textContent).toBe('4');
      expect(screen.getByTestId('session-count-won').textContent).toBe('2');
      expect(screen.getByTestId('session-count-lost').textContent).toBe('1');
    });
  });

  it('shows only won sessions and writes status=won to the URL', async () => {
    const user = userEvent.setup();
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => expect(screen.getByText('Day #3')).toBeDefined());

    await user.click(screen.getByRole('tab', { name: /won/i }));

    expect(screen.getByText('Day #1')).toBeDefined();
    expect(screen.getByText('Day #2')).toBeDefined();
    expect(screen.queryByText('Day #3')).toBeNull();
    expect(screen.queryByText('Day #4')).toBeNull();
    expect(screen.getByRole('tab', { name: /won/i }).getAttribute('aria-selected')).toBe('true');
    expect(navigation.replace).toHaveBeenCalledWith('/sessions?status=won', { scroll: false });
  });

  it('removes the status param when switching back to All', async () => {
    navigation.search = 'status=lost';
    const user = userEvent.setup();
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => expect(screen.getByText('Day #3')).toBeDefined());

    await user.click(screen.getByRole('tab', { name: /all/i }));

    expect(navigation.replace).toHaveBeenCalledWith('/sessions', { scroll: false });
    expect(screen.getByText('Day #1')).toBeDefined();
  });

  it('restores the active filter from ?status=lost on load', async () => {
    navigation.search = 'status=lost';
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => expect(screen.getByText('Day #3')).toBeDefined());
    expect(screen.queryByText('Day #1')).toBeNull();
    expect(screen.getByRole('tab', { name: /lost/i }).getAttribute('aria-selected')).toBe('true');
  });

  it('falls back to All for an unknown status value', async () => {
    navigation.search = 'status=bogus';
    const Page = await importPage();
    render(<Page />);
    await waitFor(() => expect(screen.getByText('Day #4')).toBeDefined());
    expect(screen.getByRole('tab', { name: /all/i }).getAttribute('aria-selected')).toBe('true');
  });

  it('paginates the filtered list 20 rows at a time', async () => {
    resetReadModelMocks();
    const sessions = Array.from({ length: 25 }, (_, i) =>
      makeSessionEntry({ sessionId: `won-${i + 1}`, dayId: i + 1, status: 'Won' }),
    );
    sessions.push(makeSessionEntry({ sessionId: 'lost-x', dayId: 99, status: 'Lost' }));
    mockReadModel({ sessions: makeSessionHistoryResponse({ sessions, total: 26 }) });
    navigation.search = 'status=won';
    const user = userEvent.setup();
    const Page = await importPage();
    render(<Page />);

    await waitFor(() => expect(screen.getByText('1–20 of 25')).toBeDefined());
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('21–25 of 25')).toBeDefined();
    expect(screen.getByText('Day #25')).toBeDefined();
    expect(screen.queryByText('Day #99')).toBeNull();
  });
});
