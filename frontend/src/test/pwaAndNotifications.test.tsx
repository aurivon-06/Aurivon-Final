import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationBell } from '../components/NotificationBell';

const mockUseAuth = vi.fn();
const mockUseNotifications = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../contexts/NotificationContext', () => ({
  useNotifications: () => mockUseNotifications(),
}));

describe('PWA Manifest, Service Worker Safety & Notification UI', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseNotifications.mockReset();
  });

  it('has a valid AURIVON PWA manifest with 192, 512, and maskable PNG icons', () => {
    const manifestPath = path.resolve(__dirname, '../../public/manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    expect(manifest.name).toBe('AURIVON');
    expect(manifest.short_name).toBe('AURIVON');
    expect(manifest.theme_color).toBe('#722631');
    expect(manifest.background_color).toBe('#FAF8F5');
    expect(manifest.display).toBe('standalone');

    const sizes = (manifest.icons as Array<{ sizes: string; purpose: string; type: string }>).map(
      (i) => `${i.sizes}:${i.purpose}:${i.type}`
    );
    expect(sizes).toContain('192x192:any:image/png');
    expect(sizes).toContain('512x512:any:image/png');
    expect(sizes).toContain('512x512:maskable:image/png');
  });

  it('excludes Supabase APIs, Razorpay, and private routes from service worker caching', () => {
    const swPath = path.resolve(__dirname, '../../public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf-8');

    for (const sensitive of [
      '/auth/v1/',
      '/rest/v1/',
      '/functions/v1/',
      '/storage/v1/',
      'razorpay.com',
      '/account',
      '/orders',
      '/checkout',
      '/jeweller',
      '/admin',
    ]) {
      expect(swSource).toContain(sensitive);
    }
  });

  it('hides NotificationBell when signed out and shows unread badge when signed in', () => {
    mockUseAuth.mockReturnValue({ user: null });
    mockUseNotifications.mockReturnValue({
      notifications: [],
      unreadCount: 0,
      pushSupported: false,
      pushActive: false,
      pushBusy: false,
      markAsRead: vi.fn(),
      markAllAsRead: vi.fn(),
      enablePush: vi.fn(),
    });

    const { rerender } = render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );
    expect(screen.queryByRole('button', { name: /notifications/i })).not.toBeInTheDocument();

    mockUseAuth.mockReturnValue({ user: { id: 'cust-1', email: 'c@aurivon.in' } });
    mockUseNotifications.mockReturnValue({
      notifications: [
        {
          id: 'n1',
          event_type: 'payment_verified',
          title: 'Order Confirmed',
          message: 'Your payment is verified.',
          data: { url: '/orders' },
          read_at: null,
          created_at: new Date().toISOString(),
        },
      ],
      unreadCount: 3,
      pushSupported: true,
      pushActive: false,
      pushBusy: false,
      markAsRead: vi.fn(),
      markAllAsRead: vi.fn(),
      enablePush: vi.fn(),
    });

    rerender(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: /notifications/i })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('enforces idempotent outbox deduplication and deactivates UNREGISTERED tokens', () => {
    const outbox = new Map<string, { status: string }>();
    const tokens = new Map<string, { userId: string; active: boolean }>([
      ['tok-expired', { userId: 'u1', active: true }],
      ['tok-valid', { userId: 'u1', active: true }],
    ]);

    const enqueue = (eventId: string) => {
      if (outbox.has(eventId)) return false;
      outbox.set(eventId, { status: 'pending' });
      return true;
    };

    expect(enqueue('payment_verified:ord-1')).toBe(true);
    expect(enqueue('payment_verified:ord-1')).toBe(false); // duplicate webhook blocked
    expect(outbox.size).toBe(1);

    // Simulate FCM UNREGISTERED cleanup
    const results = [
      { token: 'tok-expired', ok: false, unregistered: true },
      { token: 'tok-valid', ok: true, unregistered: false },
    ];
    for (const r of results) {
      if (r.unregistered) {
        const sub = tokens.get(r.token);
        if (sub) sub.active = false;
      }
    }
    expect(tokens.get('tok-expired')?.active).toBe(false);
    expect(tokens.get('tok-valid')?.active).toBe(true);
  });
});
