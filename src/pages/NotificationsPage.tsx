import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { GuestSignInCard } from '../components/SignInPrompt';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';

interface NotificationRow {
  id: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationsPage() {
  const { configured, user } = useAuth();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (silent = false) => {
    if (!configured || !supabase) return;
    if (!silent) setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('list_notifications');
    if (rpcError) setError(rpcError.message);
    else setItems((data ?? []) as NotificationRow[]);
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    if (configured && user) void load();
  }, [configured, user]);

  useLiveRefresh(() => {
    void load(true);
  }, Boolean(configured && user));

  const markRead = async (id: string) => {
    if (!supabase) return;
    await supabase.rpc('mark_notification_read', { p_notification_id: id });
    setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
    window.dispatchEvent(new CustomEvent('couponloop:notifications-updated'));
  };

  if (!configured) return <p className="text-[15px] text-ink-muted">Connect Supabase to see notifications.</p>;
  if (!user) {
    return (
      <GuestSignInCard
        title="Sign in to see Notifications"
        subtitle="Stay updated on approvals, reports, refunds, and coin rewards."
        benefits={[
          'Know the moment your shared coupon goes live',
          'Get report decisions and coin reward alerts',
          'Receive instant refund updates',
        ]}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Notifications</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">What’s happening</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Updates about your coupons, reports and coins.</p>
      </div>

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}

      {loading ? (
        <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-ink-muted">Loading notifications…</div>
      ) : items.length === 0 ? (
        <div className="rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-10 text-center">
          <p className="font-heading text-xl font-bold text-ink">Nothing new</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((notification) => (
            <li
              key={notification.id}
              className={[
                'rounded-[8px] border-2 px-4 py-4',
                notification.is_read ? 'border-line bg-paper' : 'border-line-dark bg-marigold-soft',
              ].join(' ')}
            >
              <Button
                type="button"
                variant="ghost"
                onClick={() => void markRead(notification.id)}
                className="flex w-full items-start justify-start gap-3 text-left font-normal text-ink hover:bg-transparent"
                aria-label={notification.is_read ? 'Notification' : 'Mark notification as read'}
              >
                <span className={['mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', notification.is_read ? 'bg-line-dark' : 'bg-tomato'].join(' ')} aria-hidden="true" />
                <span>
                  <span className={['block text-[15px] leading-relaxed', notification.is_read ? 'text-ink-muted' : 'font-medium text-ink'].join(' ')}>{notification.message}</span>
                  <span className="mt-1 block text-[12px] text-ink-muted">{formatDate(notification.created_at)}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
