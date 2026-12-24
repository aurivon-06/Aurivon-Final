import { describe, expect, it } from 'vitest';
import { buildOAuthCallbackUrl, sanitizeRedirectPath } from '../lib/authRedirect';

describe('Redirect validation', () => {
  it('allows safe internal paths with query and hash', () => {
    expect(sanitizeRedirectPath('/checkout?step=2#pay')).toBe('/checkout?step=2#pay');
    expect(sanitizeRedirectPath('/orders')).toBe('/orders');
  });

  it('blocks external URLs, protocol-relative URLs, and dangerous schemes', () => {
    expect(sanitizeRedirectPath('https://evil.com/phish')).toBe('/');
    expect(sanitizeRedirectPath('http://evil.com')).toBe('/');
    expect(sanitizeRedirectPath('//evil.com/login')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.com')).toBe('/');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeRedirectPath('data:text/html,xss')).toBe('/');
  });

  it('falls back safely on null, empty, or whitespace inputs', () => {
    expect(sanitizeRedirectPath(null, '/account')).toBe('/account');
    expect(sanitizeRedirectPath('', '/account')).toBe('/account');
    expect(sanitizeRedirectPath('   ', '/account')).toBe('/account');
  });

  it('builds safe OAuth callback URLs without external redirect targets', () => {
    expect(buildOAuthCallbackUrl('http://localhost:5173', '//evil.com', 'customer')).toBe(
      'http://localhost:5173/auth/callback?next=%2F&portal=customer'
    );
    expect(buildOAuthCallbackUrl('http://localhost:5173', '/checkout', 'customer')).toBe(
      'http://localhost:5173/auth/callback?next=%2Fcheckout&portal=customer'
    );
    expect(buildOAuthCallbackUrl('http://localhost:5173', '/jeweller/register', 'jeweller')).toBe(
      'http://localhost:5173/auth/callback?next=%2Fjeweller%2Fregister&portal=jeweller'
    );
  });
});
