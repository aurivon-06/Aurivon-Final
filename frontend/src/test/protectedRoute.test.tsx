import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/ProtectedRoute';

const mockUseAuth = vi.fn();
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('ProtectedRoute (fail-closed security)', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
  });

  it('shows loading state and blocks children while auth is loading', () => {
    mockUseAuth.mockReturnValue({ user: null, profile: null, loading: true });

    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <ProtectedRoute allowedRoles={['ADMIN']} redirectTo="/admin/login">
          <div>Secret Admin Panel</div>
        </ProtectedRoute>
      </MemoryRouter>
    );

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.queryByText('Secret Admin Panel')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to login', () => {
    mockUseAuth.mockReturnValue({ user: null, profile: null, loading: false });

    render(
      <MemoryRouter initialEntries={['/jeweller/dashboard']}>
        <Routes>
          <Route path="/jeweller/login" element={<div>Jeweller Login</div>} />
          <Route
            path="/jeweller/dashboard"
            element={
              <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                <div>Jeweller Dashboard</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Jeweller Login')).toBeInTheDocument();
    expect(screen.queryByText('Jeweller Dashboard')).not.toBeInTheDocument();
  });

  it('fails closed when user is authenticated but profile is missing (null)', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'uuid-123', email: 'user@example.com' },
      profile: null,
      loading: false,
    });

    render(
      <MemoryRouter>
        <ProtectedRoute allowedRoles={['ADMIN']} redirectTo="/admin/login">
          <div>Secret Admin Panel</div>
        </ProtectedRoute>
      </MemoryRouter>
    );

    expect(screen.getByText('Profile Verification Required')).toBeInTheDocument();
    expect(screen.queryByText('Secret Admin Panel')).not.toBeInTheDocument();
  });

  it('blocks CUSTOMER from JEWELLER and ADMIN routes', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'uuid-cust', email: 'cust@example.com' },
      profile: { id: 'uuid-cust', role: 'CUSTOMER', full_name: 'Cust', phone: null, avatar_url: null },
      loading: false,
    });

    render(
      <MemoryRouter>
        <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
          <div>Jeweller Dashboard</div>
        </ProtectedRoute>
      </MemoryRouter>
    );

    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    expect(screen.queryByText('Jeweller Dashboard')).not.toBeInTheDocument();
  });

  it('allows authorised role when user and profile are verified', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'uuid-adm', email: 'admin@example.com' },
      profile: { id: 'uuid-adm', role: 'SUPER_ADMIN', full_name: 'Admin', phone: null, avatar_url: null },
      loading: false,
    });

    render(
      <MemoryRouter>
        <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
          <div>Secret Admin Panel</div>
        </ProtectedRoute>
      </MemoryRouter>
    );

    expect(screen.getByText('Secret Admin Panel')).toBeInTheDocument();
  });
});
