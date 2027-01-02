import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

export function HowItWorksPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">The basics</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">How {SITE.name} works</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-ink-muted">Browse public coupon previews without signing in. Sign in only when you want to share or unlock.</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <InfoCard number="1" title="Browse public previews">
          See the brand, offer, terms, expiry and where the coupon can be used. Codes, PINs, redemption links and screenshots stay private.
        </InfoCard>
        <InfoCard number="2" title="Share an eligible coupon">
          Signed-in users can submit a personal unused one-time coupon or a public, widely shareable code. An admin reviews the details and lists it as Protected or Common. Gift cards, cashback, OTP/login and account-linked offers are not allowed.
        </InfoCard>
        <InfoCard number="3" title="Unlock when you need one">
          A normal coupon can be unlocked with 5 coins or the test rewarded-ad flow. A premium coupon costs 50 coins. A reservation lasts two minutes.
        </InfoCard>
        <InfoCard number="4" title="Report honestly">
          After unlocking, report whether it worked, failed, or is not used yet. For Protected coupons, proof is reviewed by the admin before the sharer can earn coins.
        </InfoCard>
        <InfoCard number="5" title="Common coupons">
          An admin can list a coupon as Common so many people can unlock it. Each unlock costs 5 coins or a completed 5-second test ad, and each unlock must be reported before starting another. No coins will be awarded for sharing Common coupons.
        </InfoCard>
      </section>

      <div className="rounded-[8px] border-2 border-marigold/50 bg-marigold-soft px-5 py-4 text-[14px] leading-relaxed text-[#5a3e00]">
        <strong>Important:</strong> “Checked” means listing details were reviewed. It does not guarantee that the coupon works. Never share OTPs, passwords, account access or payment details.
      </div>

      <div className="flex flex-wrap gap-3">
        <Link className="app-button-base app-button-primary px-6 no-underline" to="/">Browse coupons</Link>
        <Link className="app-button-base app-button-secondary px-6 no-underline" to="/share">Share a coupon</Link>
      </div>
    </article>
  );
}

export function FaqPage() {
  const questions = [
    ['Can I browse without an account?', 'Yes. Public pages and coupon previews are viewable without signing in. You need to sign in to share or unlock.'],
    ['Can I see a coupon code in a preview?', 'No. The preview intentionally hides the code, PIN, redemption link and screenshot. A secret is returned only to the account that completes an unlock.'],
    ['Does “Checked” mean the coupon is guaranteed?', 'No. It means an admin reviewed the listing details. The code may still be invalid, expired, used or subject to conditions.'],
    ['Which coupons may I share?', 'Personal unused one-time transferable coupons (listed as Protected) and public or widely shareable codes (listed as Common). Do not share gift cards, account-linked offers, cashback, or offers requiring an OTP or login. An admin decides whether a submission is Protected or Common.'],
    ['Can I share a public code?', 'Yes. Public codes are allowed and may be approved as Common coupons, which many people can unlock. No coins will be awarded for sharing Common coupons.'],
    ['How do I unlock a normal coupon?', 'Use 5 coins or the clearly labelled test ad. The coupon is reserved for two minutes. It unlocks only after the coin transaction or rewarded-completed event succeeds.'],
    ['How do premium coupons work?', 'Premium coupons cost 50 coins and have no ad option.'],
    ['When do sharers earn coins?', 'For Protected coupons, only after the receiver submits proof of use and an admin approves it. Coupon listing approval alone does not award coins. No coins will be awarded for sharing Common coupons.'],
    ['Do I earn coins for sharing a Common coupon?', 'No. No coins will be awarded for sharing Common coupons, even if a receiver reports that one worked and an admin approves the proof. Common coupons can be unlocked by many people, and each unlock costs 5 coins or a completed 5-second test ad.'],
    ['How are Common coupons different from Protected coupons?', 'Common coupons have no 2-minute reservation and can be unlocked repeatedly by different people, or by the same person again after reporting their previous unlock. Every unlock costs 5 coins or a 5-second test ad. Protected coupons are reserved for two minutes for one unlock.'],
    ['What are the reporting rules for Common coupons?', 'Report each Common unlock as Worked (with proof), Didn’t work (with a reason and proof), or Not used yet. Unreported and “Not used yet” coupons count toward your limit of 2 unused coupons; unused no-expiry coupons stop counting 30 days after unlock.'],
    ['Can I share a coupon that is already on CouponLoop?', 'No. A coupon with the same brand and code is rejected with “This coupon is already on CouponLoop.”, as is the same specific redemption link. Plain home page links may be shared again.'],
    ['Does CouponLoop use a real ad network?', 'No. The current provider is a clearly labelled test ad. No real ad network is connected.'],
    ['How do I delete my account and data?', `Open the account menu (Profile) → Delete account & data, type DELETE, and confirm. You can also request deletion by emailing ${SITE.contactEmail}. Once deleted, signing in with Google again later creates a brand-new account — account blocking is separate and is only used to ban abusive users.`],
    ['How do I request removal or contact support?', `Email ${SITE.contactEmail} with the coupon brand and reason for your request.`],
  ];

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Help</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Frequently asked questions</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Clear answers about previews, unlocks, coins and ads.</p>
      </header>
      <div className="space-y-3">
        {questions.map(([question, answer]) => (
          <details key={question} className="rounded-[8px] border-2 border-line bg-paper p-4 open:border-line-dark">
            <summary className="cursor-pointer font-heading text-[18px] font-bold text-ink">{question}</summary>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{answer}</p>
          </details>
        ))}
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
