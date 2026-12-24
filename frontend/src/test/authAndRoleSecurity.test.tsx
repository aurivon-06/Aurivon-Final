import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthCallbackPage } from '../pages/auth/AuthCallbackPage';
import { AccountPage } from '../pages/customer/AccountPage';
import { JewellerAuthPage } from '../pages/jeweller/JewellerAuthPage';
import { AdminLoginPage } from '../pages/admin/AdminLoginPage';

const mockExchangeCodeForSession = vi.fn();
const mockGetSession = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('../lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      exchangeCodeForSession: (...args: unknown[]) => mockExchangeCodeForSession(...args),
      getSession: (...args: unknown[]) => mockGetSession(...args),
      signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

function mockSingleSelect(result: unknown) {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: result, error: null }),
        single: async () => ({ data: result, error: null }),
      }),
    }),
  };
}

describe('OAuth Callback, Account Redirect, and Role Escalation Protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: null,
      profile: null,
      loading: false,
      refreshProfile: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('does NOT double-exchange PKCE code when detectSessionInUrl already populated the session', async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'existing-uuid-777', email: 'buyer@aurivon.in' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'existing-uuid-777', role: 'CUSTOMER' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=already-exchanged&next=%2Fcheckout&portal=customer']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/checkout" element={<div>Checkout Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Checkout Page')).toBeInTheDocument());
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('exchanges PKCE code when session is not yet populated and preserves user UUID', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockGetSession
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockResolvedValueOnce({
        data: { session: { user: { id: 'existing-uuid-777', email: 'buyer@aurivon.in' } } },
        error: null,
      });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'existing-uuid-777', role: 'CUSTOMER' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=pkce-code-123&next=%2Fcheckout&portal=customer']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/checkout" element={<div>Checkout Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Checkout Page')).toBeInTheDocument());
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('blocks external next redirect in OAuth callback and falls back to home', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'existing-uuid-777', email: 'buyer@aurivon.in' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'existing-uuid-777', role: 'CUSTOMER' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=pkce-1&next=https%3A%2F%2Fevil.com&portal=customer']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/" element={<div>Safe Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Safe Home')).toBeInTheDocument());
  });

  it('does NOT silently upgrade CUSTOMER to JEWELLER on jeweller OAuth callback', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'cust-uuid-1', email: 'cust@aurivon.in' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'cust-uuid-1', role: 'CUSTOMER' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=pkce-2&portal=jeweller']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/jeweller/register" element={<div>Confirm Upgrade Route</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Confirm Upgrade Route')).toBeInTheDocument());
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('blocks ADMIN and SUPER_ADMIN from being converted or downgraded in Jeweller callback', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'admin-uuid-1', email: 'admin@aurivon.in' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'admin-uuid-1', role: 'SUPER_ADMIN' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=pkce-3&portal=jeweller']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Admin Account Protected')).toBeInTheDocument());
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AccountPage sanitizes external redirect param before Google OAuth', async () => {
    mockSignInWithOAuth.mockResolvedValue({ error: null });

    render(
      <MemoryRouter initialEntries={['/account?redirect=//evil.com']}>
        <AccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }));

    await waitFor(() => expect(mockSignInWithOAuth).toHaveBeenCalled());
    const callArg = mockSignInWithOAuth.mock.calls[0][0];
    expect(callArg.options.redirectTo).toContain('/auth/callback?next=%2F&portal=customer');
    expect(callArg.options.redirectTo).not.toContain('evil.com');
  });

  it('JewellerAuthPage requires explicit confirmation before upgrading CUSTOMER and never modifies ADMIN', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'cust-uuid-1', email: 'cust@aurivon.in' },
      profile: { id: 'cust-uuid-1', role: 'CUSTOMER', full_name: 'Buyer', phone: null, avatar_url: null },
      loading: false,
      refreshProfile: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn(),
    });

    const { rerender } = render(
      <MemoryRouter>
        <JewellerAuthPage mode="register" />
      </MemoryRouter>
    );

    expect(screen.getByText('Switch to Jeweller Account?')).toBeInTheDocument();
    expect(mockRpc).not.toHaveBeenCalled();

    mockUseAuth.mockReturnValue({
      user: { id: 'admin-uuid-1', email: 'admin@aurivon.in' },
      profile: { id: 'admin-uuid-1', role: 'ADMIN', full_name: 'Admin', phone: null, avatar_url: null },
      loading: false,
      refreshProfile: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn(),
    });

    rerender(
      <MemoryRouter>
        <JewellerAuthPage mode="register" />
      </MemoryRouter>
    );

    expect(screen.getByText('Admin Account Protected')).toBeInTheDocument();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('denies non-admin Google OAuth login on portal=admin and never escalates role', async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'excluded-uuid', email: 'connectaurivon@gmail.com' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'excluded-uuid', role: 'CUSTOMER' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?portal=admin']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/admin/dashboard" element={<div>Admin Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Admin Access Restricted')).toBeInTheDocument());
    expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('allows verified ADMIN Google OAuth login on portal=admin and AdminLoginPage triggers admin callback', async () => {
    mockSignInWithOAuth.mockResolvedValue({ error: null });
    render(
      <MemoryRouter>
        <AdminLoginPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }));
    await waitFor(() => expect(mockSignInWithOAuth).toHaveBeenCalled());
    expect(mockSignInWithOAuth.mock.calls[0][0].options.redirectTo).toContain(
      '/auth/callback?next=%2Fadmin%2Fdashboard&portal=admin'
    );

    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'admin-uuid-1', email: 'prasangborkute12@gmail.com' } } },
      error: null,
    });
    mockFrom.mockImplementation(() => mockSingleSelect({ id: 'admin-uuid-1', role: 'ADMIN' }));

    render(
      <MemoryRouter initialEntries={['/auth/callback?portal=admin']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/admin/dashboard" element={<div>Admin Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Admin Dashboard')).toBeInTheDocument());
  });
});
