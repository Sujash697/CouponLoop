import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthState } from '../features/auth/auth-context';
import { DeleteAccountPage } from './DeleteAccountPage';

const invokeMock = vi.fn();
let mockAuth: AuthState;

vi.mock('../features/auth/useAuth', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
  isSupabaseConfigured: true,
}));

function makeAuth(overrides: Partial<AuthState> = {}): AuthState {
  return {
    configured: true,
    loading: false,
    session: { access_token: 'fake-jwt', user: { id: 'user-1', email: 'alex@example.com' } } as AuthState['session'],
    user: { id: 'user-1', email: 'alex@example.com' } as AuthState['user'],
    profile: {
      id: 'user-1',
      name: 'Alex',
      role: 'user',
      coin_balance: 20,
      is_blocked: false,
    },
    isAdmin: false,
    refreshProfile: vi.fn().mockResolvedValue(undefined),
    signInWithGoogle: vi.fn().mockResolvedValue({}),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderPage(openMailto?: (url: string) => void) {
  return render(
    <MemoryRouter>
      <DeleteAccountPage openMailto={openMailto} />
    </MemoryRouter>,
  );
}

describe('DeleteAccountPage', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    mockAuth = makeAuth();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows a sign-in prompt when signed out', () => {
    mockAuth = makeAuth({ session: null, user: null, profile: null });
    renderPage();

    expect(screen.getByText('Sign in to delete your account')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Permanently delete my account' })).not.toBeInTheDocument();
  });

  it('blocks admin self-deletion with an explanation notice', () => {
    mockAuth = makeAuth({
      profile: {
        id: 'admin-1',
        name: 'Admin User',
        role: 'admin',
        coin_balance: 100,
        is_blocked: false,
      },
      isAdmin: true,
    });
    renderPage();

    expect(
      screen.getByText('Admin accounts cannot be self-deleted to protect audit logs.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Permanently delete my account' })).not.toBeInTheDocument();
  });

  it('keeps the delete button disabled until DELETE is typed (case-insensitive)', () => {
    renderPage();

    const button = screen.getByRole('button', { name: 'Permanently delete my account' });
    const input = screen.getByLabelText(/Type DELETE to confirm/i);

    expect(button).toBeDisabled();

    fireEvent.change(input, { target: { value: 'DEL' } });
    expect(button).toBeDisabled();

    fireEvent.change(input, { target: { value: 'delete' } });
    expect(button).toBeEnabled();

    fireEvent.change(input, { target: { value: '  DELETE  ' } });
    expect(button).toBeEnabled();
  });

  it('deletes via Edge Function, clears local state, and signs out on success', async () => {
    localStorage.setItem('couponloop:gemini-autofill-consent', 'true');
    sessionStorage.setItem('couponloop:draft', '123');
    invokeMock.mockResolvedValue({ data: { deleted: true }, error: null });

    const openMailto = vi.fn();
    renderPage(openMailto);

    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/i), {
      target: { value: 'DELETE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete my account' }));

    await waitFor(() => {
      expect(mockAuth.signOut).toHaveBeenCalledWith({ redirectTo: '/?notice=account_deleted' });
    });
    expect(invokeMock).toHaveBeenCalledWith('delete-account', { method: 'POST' });
    expect(openMailto).not.toHaveBeenCalled();
    expect(localStorage.getItem('couponloop:gemini-autofill-consent')).toBeNull();
    expect(sessionStorage.getItem('couponloop:draft')).toBeNull();
  });

  it('falls back to pre-filled mailto and signs out immediately when Edge Function fails', async () => {
    invokeMock.mockResolvedValue({ data: null, error: new Error('Function not found') });

    const openMailto = vi.fn();
    renderPage(openMailto);

    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/i), {
      target: { value: 'delete' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete my account' }));

    await waitFor(() => {
      expect(mockAuth.signOut).toHaveBeenCalledWith({ redirectTo: '/?notice=deletion_requested' });
    });
    expect(openMailto).toHaveBeenCalledTimes(1);
    const mailtoUrl = openMailto.mock.calls[0][0] as string;
    expect(mailtoUrl).toContain('mailto:sujash697@gmail.com');
    expect(decodeURIComponent(mailtoUrl)).toContain('alex@example.com');
  });

  it('handles explicit server 403 admin block without signing out or opening mailto', async () => {
    invokeMock.mockResolvedValue({
      data: null,
      error: {
        message: 'Forbidden',
        context: new Response(
          JSON.stringify({ error: 'Admin accounts cannot be self-deleted to protect audit logs.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      },
    });

    const openMailto = vi.fn();
    renderPage(openMailto);

    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/i), {
      target: { value: 'DELETE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete my account' }));

    await waitFor(() => {
      expect(
        screen.getByText('Admin accounts cannot be self-deleted to protect audit logs.'),
      ).toBeInTheDocument();
    });
    expect(mockAuth.signOut).not.toHaveBeenCalled();
    expect(openMailto).not.toHaveBeenCalled();
  });

  it('supports Request deletion by email button with immediate sign-out', async () => {
    const openMailto = vi.fn();
    renderPage(openMailto);

    fireEvent.click(screen.getByRole('button', { name: 'Request deletion by email' }));

    await waitFor(() => {
      expect(mockAuth.signOut).toHaveBeenCalledWith({ redirectTo: '/?notice=deletion_requested' });
    });
    expect(openMailto).toHaveBeenCalledTimes(1);
    const mailtoUrl = openMailto.mock.calls[0][0] as string;
    expect(mailtoUrl).toContain('mailto:sujash697@gmail.com');
    expect(decodeURIComponent(mailtoUrl)).toContain('alex@example.com');
  });
});
