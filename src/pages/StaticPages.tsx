import { Link } from 'react-router-dom';
import { SITE } from '../config/site';

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header eyebrow="Legal" title="Privacy policy" />
      <CommunityBetaBanner />
      <Section title="What we collect">
        <p>When you sign in, we collect your name and email from Google. When you share a coupon, we collect the coupon details you enter and the screenshot you upload. When you report a result, we collect your report and any screenshot you upload.</p>
      </Section>
      <Section title="How we use it">
        <p>We use this information to run the service: show coupons, handle unlocks, review proofs, manage coins, and prevent abuse. We do not sell your personal information.</p>
      </Section>
      <Section title="Screenshots and retention">
        <p>Screenshots are stored in private storage. Only you (the uploader) and the admin can view them. Screenshots are deleted 30 days after a case is closed. For a coupon that expires unused, screenshots are deleted 30 days after expiry.</p>
      </Section>
      <Section title="Optional screenshot auto-fill (Google Gemini)">
        <p>On the Share page, you can optionally choose to auto-fill coupon fields from your screenshot using Google’s Gemini API (free tier). This feature only runs after you explicitly agree to send the selected screenshot(s) to Google, and Google may use or review data submitted to the free tier under its own API terms.</p>
        <p className="mt-2">Please hide your name, address, phone number, email, and payment details before using auto-fill. CouponLoop does not store or log the images, extracted codes, or AI responses from auto-fill—only a daily usage counter (maximum 10 auto-fills per user per day). If you decline, you can always fill out the form manually.</p>
      </Section>
      <Section title="Advertising and cookies">
        <p>The app may show clearly labelled test advertisements. When a real rewarded-ad provider is added, it may set or read cookies, identifiers or advertising preferences depending on that provider’s policy and applicable consent requirements. We do not use advertising cookies by this test-provider setup. A real provider is not active yet.</p>
      </Section>
      <Section title="What to avoid sharing">
        <p>Please hide address, phone number, and payment details in screenshots. Do not share coupons that need an OTP, login, or that are not allowed to be passed on.</p>
      </Section>
      <Section title="Your choices and account deletion">
        <p>
          You can permanently delete your account and associated data at any time from{' '}
          <Link to="/delete-account" className="font-semibold text-tomato underline">
            Account menu → Delete account &amp; data
          </Link>{' '}
          by typing <span className="font-mono font-semibold text-ink">DELETE</span>, or by emailing{' '}
          <a href={`mailto:${SITE.contactEmail}`} className="font-semibold text-ink underline">
            {SITE.contactEmail}
          </a>{' '}
          from your Google account email.
        </p>
        <p className="mt-2">
          Deleting your account permanently removes your profile, coin balance, shared coupons and private codes, unlock history, proofs, notifications, and uploaded screenshots. Admin accounts cannot self-delete to protect audit logs. Once deleted, signing back in with Google later creates a brand-new account. Account blocking is separate and is only used to ban abusive accounts.
        </p>
      </Section>
      <p className="text-[13px] text-ink-muted">Last updated: January 2027.</p>
    </article>
  );
}

export function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header eyebrow="Legal" title="Terms of use" />
      <CommunityBetaBanner />
      <Section title="Not affiliated with brands">
        <p>{SITE.name} is not affiliated with, endorsed by, or sponsored by any brand (including Google, Google Pay, Amazon, Swiggy, Zomato, or others). Brand names are used only to describe the coupon.</p>
      </Section>
      <Section title="Coupons are not guaranteed">
        <p>Coupons are shared by other users. Admin review checks that details look complete — it does <strong>not</strong> guarantee a code will work. A coupon may be invalid, expired, already used, or subject to conditions.</p>
      </Section>
      <Section title="Only allowed coupons">
        <p>Share only coupons you have the right to pass on. Personal, unused, one-time transferable coupons may be listed as Protected. Public or widely shareable codes are allowed and may be listed as Common coupons by the admin. Do not share gift cards, cashback, account-linked offers, or anything needing an OTP or login.</p>
      </Section>
      <Section title="Coins">
        <p>Coins have no money value. They cannot be bought, transferred, or withdrawn. For Protected coupons, sharers earn coins only when use of their coupon is proven and approved by the admin.</p>
        <p className="mt-3"><strong>No coins will be awarded for sharing Common coupons.</strong> This applies even if a receiver reports that a Common coupon worked and an admin approves the proof. Common coupon approval and proof decisions never award coins to the sharer.</p>
      </Section>
      <Section title="Common coupons">
        <p>An admin may approve a coupon as Common instead of Protected. Common coupons can be unlocked by many people, with no 2-minute reservation. Every unlock costs a completed 5-second test ad or 5 coins, and each unlock must be reported before starting another.</p>
        <p className="mt-3">Sharing a Common coupon never earns coins. A receiver unlocking a Common coupon still follows the usual reporting rules and may be refunded coins for a failed or invalid coupon after admin review.</p>
      </Section>
      <Section title="Advertising and rewarded unlocks">
        <p>Normal coupons may offer a test ad or coin option. A coupon unlock happens only after the ad provider reports that the rewarded action completed. Closing or an ad error does not grant or unlock anything. Ad availability is not guaranteed. Real rewarded-ad providers require separate policy review and approval before use.</p>
      </Section>
      <Section title="Fair use">
        <p>Do not submit fake, used, or duplicate coupons, or fake proofs. The admin may block users who abuse the service. Blocked users cannot upload, unlock, or earn.</p>
      </Section>
      <Section title="Removal requests">
        <p>If you believe a listing should be removed (for example, it should not have been shared), contact us and we will review it.</p>
      </Section>
      <p className="text-[13px] text-ink-muted">Last updated: January 2027.</p>
    </article>
  );
}

export function ContactPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header eyebrow="Help" title="Contact" />
      <div className="rounded-[8px] border-2 border-line-dark bg-paper p-5 sm:p-6">
        <p className="text-[15px] leading-relaxed text-ink">
          Need help, want to report a problem, or request removal of a listing? Reach out.
        </p>
        <div className="mt-4 rounded-[6px] border border-line bg-cream px-4 py-4">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Email</p>
          <p className="mt-1 text-[16px] font-semibold text-ink">
            <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
          </p>

        </div>
        <div className="mt-5 space-y-2 text-[14px] text-ink-muted">
          <p><strong className="text-ink">Advertising questions:</strong> The current ad is a clearly labelled test ad, not a real advertiser or tracking network.</p>
          <p><strong className="text-ink">For removal requests</strong>, include the coupon brand, what was wrong, and any link/screenshot that helps us find it.</p>
          <p><strong className="text-ink">For account issues</strong>, include the email you signed in with.</p>
        </div>
      </div>
    </article>
  );
}

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-14 text-center">
      <p className="font-heading text-[56px] font-extrabold leading-none text-tomato">404</p>
      <h1 className="mt-3 font-heading text-3xl font-bold text-ink">This page isn’t here</h1>
      <p className="mt-2 text-[15px] text-ink-muted">The link may be wrong, or the page moved.</p>
      <a href="/" className="mt-5 inline-block font-semibold text-tomato">Go to the coupon bazaar</a>
    </div>
  );
}

function Header({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">{eyebrow}</p>
      <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">{title}</h1>
    </div>
  );
}

function CommunityBetaBanner() {
  return (
    <div className="rounded-[6px] border border-marigold/50 bg-marigold-soft px-4 py-3 text-[13px] leading-relaxed text-[#5a3e00]">
      <strong>Community beta:</strong> CouponLoop is an independent project. Please review these policies before using the service.
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[8px] border-2 border-line bg-paper p-5">
      <h2 className="font-heading text-[20px] font-bold text-ink">{title}</h2>
      <div className="mt-2 text-[15px] leading-relaxed text-ink-muted">{children}</div>
    </section>
  );
}
