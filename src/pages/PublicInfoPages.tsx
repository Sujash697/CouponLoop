import { Link } from 'react-router-dom';
import { COINS, LIMITS, SITE } from '../config/site';

export function HowItWorksPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">The basics</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">How {SITE.name} works</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-ink-muted">
          Free for everyone. Browse public coupon previews without signing in — sign in with Google only when you want to share or unlock.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <InfoCard number="1" title="Browse public previews">
          See the brand, offer, terms, expiry and where the coupon can be used. Codes, PINs, redemption links and screenshots stay private until unlocked.
        </InfoCard>
        <InfoCard number="2" title="Share an eligible coupon">
          Upload a screenshot (with optional Gemini auto-fill, or manual entry). If the coupon has a &ldquo;Redeem now&rdquo; or &ldquo;Shop now&rdquo; button, paste its link. An admin reviews it and either approves it as Protected or Common, requests a quick update, or rejects it.
        </InfoCard>
        <InfoCard number="3" title="Fix a small mistake easily">
          If an admin marks your submission as <strong>Needs update</strong>, open <strong>My coupons → Shared → Edit &amp; resubmit</strong> to fix just that detail without re-typing everything.
        </InfoCard>
        <InfoCard number="4" title="Unlock when you need one">
          Normal coupons unlock with {COINS.NORMAL_UNLOCK_COST} coins or the 5-second test ad. Premium coupons cost {COINS.PREMIUM_UNLOCK_COST} coins. Protected coupons reserve for {LIMITS.RESERVATION_MINUTES} minutes.
        </InfoCard>
        <InfoCard number="5" title="Report honestly">
          Report every unlocked coupon as <em>Worked</em> (with proof), <em>Didn’t work</em> (with a reason and proof), or <em>Not used yet</em>. For Protected coupons, sharers earn {COINS.SHARE_REWARD} coins once proof is approved.
        </InfoCard>
        <InfoCard number="6" title="Common coupons">
          Public or widely shareable codes are listed as Common so many people can unlock them. Each unlock costs {COINS.NORMAL_UNLOCK_COST} coins or a 5-second test ad, with no reservation. No coins are awarded for sharing Common coupons.
        </InfoCard>
      </section>

      <div className="rounded-[8px] border-2 border-marigold/50 bg-marigold-soft px-5 py-4 text-[14px] leading-relaxed text-[#5a3e00]">
        <strong>Important:</strong> &ldquo;Checked&rdquo; means listing details were reviewed — it does not guarantee that a code works. Never share OTPs, passwords, account access, or payment details.
      </div>

      <div className="flex flex-wrap gap-3">
        <Link className="app-button-base app-button-primary px-6 no-underline" to="/">Browse coupons</Link>
        <Link className="app-button-base app-button-secondary px-6 no-underline" to="/share">Share a coupon</Link>
        <Link className="app-button-base app-button-secondary px-6 no-underline" to="/faq">Read FAQ</Link>
      </div>
    </article>
  );
}

export function FaqPage() {
  const questions: Array<[string, string]> = [
    [
      'Is CouponLoop free to use?',
      'Yes. Browsing, sharing, and unlocking coupons on CouponLoop are completely free. Coins have no real-money value and cannot be bought, sold, or withdrawn.',
    ],
    [
      'Can I browse without an account?',
      'Yes. Public pages and coupon previews are open to everyone without signing in. You only need to sign in with Google to share or unlock coupons.',
    ],
    [
      'Can I see a coupon code in a preview?',
      'No. Public previews hide the code, PIN, redemption link, and screenshot. Those details are returned only to the account that completes an unlock.',
    ],
    [
      'Does “Checked” mean the coupon is guaranteed?',
      'No. It means an admin reviewed the listing details for completeness. A code may still be invalid, expired, already used, or subject to brand conditions.',
    ],
    [
      'Which coupons may I share?',
      'Personal unused one-time transferable coupons (listed as Protected) and public or widely shareable codes (listed as Common). Do not share gift cards, account-linked offers, cashback, personal referral links, or offers requiring an OTP or login.',
    ],
    [
      'Can I share a public code?',
      'Yes. Public codes are allowed and may be approved as Common coupons, which many people can unlock. No coins are awarded for sharing Common coupons.',
    ],
    [
      'Why does the Share form ask about a “Redeem now” or “Shop now” button?',
      'Many reward-app coupons (such as Google Pay, PhonePe, or Paytm) only work on the specific landing page opened by that button. Choosing “Yes” lets you paste that link so receivers can redeem the code cleanly without failed reports.',
    ],
    [
      'What does “Needs update” mean on a coupon I shared?',
      'Instead of rejecting a mostly valid coupon over one small mistake, the admin can request an update with a note. Go to My coupons → Shared → Edit & resubmit to fix it without re-typing everything. Resubmitting does not count toward your daily upload limit.',
    ],
    [
      'How does screenshot auto-fill work, and is it required?',
      'Auto-fill is completely optional. After you explicitly agree, your selected screenshot(s) are sent through our server to Google’s Gemini API (free tier) to fill empty fields. Hide personal details before using it, and always verify the extracted code. Regular users get up to 10 auto-fills per day; manual entry always works.',
    ],
    [
      'Is there a daily sharing limit?',
      `Yes. Regular accounts can submit up to ${LIMITS.MAX_UPLOADS_PER_DAY} coupons per day. Coupons that are already on CouponLoop (same brand and code, or same active specific redemption link) are rejected automatically.`,
    ],
    [
      'How do I unlock a normal or premium coupon?',
      `Normal coupons unlock with ${COINS.NORMAL_UNLOCK_COST} coins or a completed 5-second test ad. Premium coupons cost ${COINS.PREMIUM_UNLOCK_COST} coins and have no ad option. Protected coupons are reserved for ${LIMITS.RESERVATION_MINUTES} minutes during unlock.`,
    ],
    [
      'When do sharers earn coins?',
      `For Protected coupons, sharers earn ${COINS.SHARE_REWARD} coins only after a receiver submits proof of use and an admin approves it. Listing approval alone does not award coins. No coins are awarded for sharing Common coupons.`,
    ],
    [
      'How are Common coupons different from Protected coupons?',
      `Common coupons have no ${LIMITS.RESERVATION_MINUTES}-minute reservation and can be unlocked by many people (or again after reporting your previous unlock). Every unlock costs ${COINS.NORMAL_UNLOCK_COST} coins or a 5-second test ad. Sharing a Common coupon never earns coins.`,
    ],
    [
      'What are the reporting rules and hold limit?',
      `Report each unlock as Worked (with proof), Didn’t work (with a reason and proof), or Not used yet. Unreported and “Not used yet” coupons count toward your limit of ${LIMITS.MAX_HELD_UNUSED_COUPONS} unused coupons; expired coupons and unused no-expiry coupons older than 30 days stop counting.`,
    ],
    [
      'Can I share a coupon that is already on CouponLoop?',
      'No. A coupon with the same brand and code is rejected with “This coupon is already on CouponLoop.”, as is the same specific redemption link (ignoring http/https, www., and tracking parameters). Plain homepage links may be shared again.',
    ],
    [
      'Does CouponLoop use a real ad network?',
      'No. The current unlock ad is a clearly labelled 5-second test ad placeholder. No real ad network or advertising cookies are active.',
    ],
    [
      'How do I delete my account and data?',
      `Open Account menu → Delete account & data (or visit /delete-account), type DELETE, and confirm. You can also email ${SITE.contactEmail} from your Google account email. Once deleted, signing in with Google again later creates a brand-new account — account blocking is separate and is only used to ban abusive users.`,
    ],
    [
      'How do I request removal of a listing or contact support?',
      `Email ${SITE.contactEmail} with the coupon brand, what was wrong, and any helpful link or screenshot.`,
    ],
  ];

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Help</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Frequently asked questions</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Clear answers about sharing, auto-fill, unlocks, coins, privacy, and account deletion.</p>
      </header>
      <div className="space-y-3">
        {questions.map(([question, answer]) => (
          <details key={question} className="rounded-[8px] border-2 border-line bg-paper p-4 open:border-line-dark">
            <summary className="cursor-pointer font-heading text-[18px] font-bold text-ink">{question}</summary>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{answer}</p>
          </details>
        ))}
      </div>
      <div className="rounded-[8px] border-2 border-line bg-paper px-5 py-4 text-[14px] text-ink-muted">
        Need more help? Visit{' '}
        <Link to="/contact" className="font-semibold text-tomato underline">Contact</Link>
        {' · '}
        <Link to="/privacy" className="font-semibold text-ink underline">Privacy policy</Link>
        {' · '}
        <Link to="/terms" className="font-semibold text-ink underline">Terms of use</Link>
        {' · '}
        <Link to="/delete-account" className="font-semibold text-ink underline">Delete account &amp; data</Link>.
      </div>
    </article>
  );
}

function InfoCard({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[8px] border-2 border-line bg-paper p-5">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-marigold-soft font-heading font-extrabold text-ink">{number}</span>
        <h2 className="font-heading text-[20px] font-bold text-ink">{title}</h2>
      </div>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{children}</p>
    </section>
  );
}
