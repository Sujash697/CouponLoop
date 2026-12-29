import { useEffect, useState } from 'react';
import { CoinBadge } from '../components/CoinBadge';
import { GuestSignInCard } from '../components/SignInPrompt';
import { COINS } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';

interface TransactionRow {
  id: string;
  amount: number;
  reason: string;
  created_at: string;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function WalletPage() {
  const { configured, user, profile, refreshProfile } = useAuth();
  const [entries, setEntries] = useState<TransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWallet = async (silent = false) => {
    if (!configured || !supabase || !user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError(null);
    await refreshProfile();
    const { data, error: dbError } = await supabase
      .from('coin_transactions')
      .select('id,amount,reason,created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (dbError) setError(dbError.message);
    else setEntries((data ?? []) as TransactionRow[]);
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    if (!configured || !supabase || !user) {
      setLoading(false);
      return;
    }
    void loadWallet(false);
  }, [configured, user]);

  useLiveRefresh(() => {
    void loadWallet(true);
  }, Boolean(configured && supabase && user));

  if (!configured) return <p className="text-[15px] text-ink-muted">Connect Supabase to view your wallet.</p>;
  if (!user) {
    return (
      <GuestSignInCard
        title="Sign in to view your Wallet"
        subtitle="Track every coin you earn from sharing and spend when unlocking coupons."
        benefits={[
          'See your live coin balance at a glance',
          'View every +10 reward, unlock spend, and refund',
          'Spend coins on Normal (5) or Premium (50) coupons',
        ]}
      />
    );
  }

  const balance = profile?.coin_balance ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Wallet</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Your coins</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Earn coins when your shared Protected coupons are used and approved. No coins will be awarded for sharing Common coupons. Spend coins to unlock coupons.</p>
      </div>

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Current balance</p>
          <div className="mt-3 flex items-center gap-3">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-marigold font-heading text-[22px] font-bold text-[#5a3e00]" aria-hidden="true">₹</span>
            <p className="font-heading text-[42px] font-extrabold leading-none text-ink">{balance}</p>
            <p className="self-end pb-1 text-[15px] font-medium text-ink-muted">coins</p>
          </div>
          <p className="mt-4 text-[13px] text-ink-muted">Coins cannot be bought, transferred or withdrawn.</p>
        </div>

        <div className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Share reward</p>
          <p className="mt-3 font-heading text-[24px] font-bold text-ink">
            Earn <CoinBadge amount={COINS.SHARE_REWARD} size="sm" /> per approved proof
          </p>
          <p className="mt-3 text-[13px] text-ink-muted">Coins are awarded only after the admin approves proof of use.</p>
        </div>
      </div>

      <section className="rounded-[8px] border-2 border-line-dark bg-paper">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-heading text-[20px] font-bold text-ink">Coin history</h2>
        </div>
        {loading ? (
          <p className="px-5 py-6 text-[14px] text-ink-muted">Loading history…</p>
        ) : entries.length ? (
          <ul className="divide-y divide-line">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="text-[15px] font-medium text-ink">{entry.reason}</p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">{formatDate(entry.created_at)}</p>
                </div>
                <span className={['shrink-0 rounded-full px-2.5 py-1 text-[14px] font-bold', entry.amount > 0 ? 'bg-success-soft text-success' : 'bg-tomato-soft text-tomato'].join(' ')}>
                  {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-[14px] text-ink-muted">No coin transactions yet.</p>
        )}
      </section>
    </div>
  );
}
