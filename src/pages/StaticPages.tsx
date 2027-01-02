import { Link } from 'react-router-dom';
import { COINS, LIMITS, SITE } from '../config/site';

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header
        eyebrow="Legal"
        title="Privacy policy"
        meta="Effective date: January 2, 2027 · Last updated: January 2, 2027"
      />

      <Section title="What we collect">
        <p>
          When you sign in with Google, we receive your name and email address. When you share a coupon, we collect the coupon details you submit and the screenshot you upload for review. When you report whether an unlocked coupon worked, we collect your report, optional reason or note, and any proof screenshot you upload.
        </p>
        <p className="mt-2">
          We also keep minimal daily usage counters to enforce upload and auto-fill limits, and use privacy-friendly Cloudflare Web Analytics to understand general site traffic. We do not collect payment card details or phone numbers.
        </p>
      </Section>

      <Section title="How we use your information">
        <p>
          We use this information strictly to operate {SITE.name}: display approved coupons, handle unlocks and reservations, review submissions and proofs, manage your coin balance, send in-app notifications, prevent duplicates and abuse, and respond to support or deletion requests. We never sell your personal information.
        </p>
      </Section>

      <Section title="Service providers">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong className="text-ink">Supabase</strong> — database, Google authentication, private screenshot storage, and server functions.</li>
          <li><strong className="text-ink">Google</strong> — Google Sign-In and optional screenshot auto-fill (only when you explicitly consent).</li>
          <li><strong className="text-ink">Cloudflare Pages</strong> — website hosting and privacy-friendly Web Analytics.</li>
        </ul>
      </Section>

      <Section title="Screenshots and retention">
        <p>
          All uploaded screenshots are kept in private storage and can only be viewed by you (the uploader) and the admin for review. Screenshots are deleted {LIMITS.SCREENSHOT_RETENTION_DAYS} days after a case is closed. For a dated coupon that expires unused, its screenshot is deleted {LIMITS.SCREENSHOT_RETENTION_DAYS} days after expiry. Unused no-expiry coupons remain stored until resolved or deleted.
        </p>
      </Section>

      <Section title="Optional screenshot auto-fill (Google Gemini)">
        <p>
          On the Share screen, you may optionally auto-fill coupon fields from your screenshot using Google’s Gemini API (free tier). This feature only runs after you explicitly agree to send the selected screenshot(s) to Google, and Google may use or review data submitted to the free tier under its own API terms.
        </p>
        <p className="mt-2">
          Please hide your name, address, phone number, email, and payment details before using auto-fill. {SITE.name} does not store or log the images, extracted codes, or AI responses from auto-fill — only a daily usage counter (up to 10 auto-fills per day for regular users). If you decline, the manual form works identically.
        </p>
      </Section>

      <Section title="Shared coupon text (Android app)">
        <p>
          When you share text or links from another app (such as Google Pay) into the {SITE.name} Android app, the text is parsed locally on your device to pre-fill form fields. It is not sent to any AI service and is not logged. Shared screenshots are only sent for auto-fill if you opt in, or uploaded when you submit a coupon for review.
        </p>
      </Section>

      <Section title="Advertising and cookies">
        <p>
          {SITE.name} currently uses a clearly labelled 5-second test ad placeholder for ad-based unlocks. No real ad network or advertising cookies are active. If a real rewarded-ad provider is introduced in the future, this policy will be updated beforehand with applicable disclosure and consent details.
        </p>
      </Section>

      <Section title="What to avoid sharing">
        <p>
          Always hide personal details such as your address, phone number, email, order IDs, or payment details in screenshots. Do not submit coupons that require an OTP, account login, or that are restricted from being shared.
        </p>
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

      <Section title="Children’s privacy">
        <p>
          {SITE.name} is intended for a general audience and is not directed at children under 13. If you believe a child has submitted personal data, email us and we will remove it.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          We may update this Privacy Policy as {SITE.name} grows. Material updates will be reflected on this page with a revised &ldquo;Last updated&rdquo; date.
        </p>
      </Section>

      <p className="text-[13px] text-ink-muted">
        Questions? Email{' '}
        <a href={`mailto:${SITE.contactEmail}`} className="font-semibold text-ink underline">
          {SITE.contactEmail}
        </a>.
      </p>
    </article>
  );
}

export function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header
        eyebrow="Legal"
        title="Terms of use"
        meta="Effective date: January 2, 2027 · Last updated: January 2, 2027"
      />

      <Section title="Acceptance of terms">
        <p>
          By accessing or using {SITE.name} (website or mobile app), you agree to these Terms of Use and our{' '}
          <Link to="/privacy" className="font-semibold text-tomato underline">
            Privacy Policy
          </Link>. If you do not agree, please do not use the service.
        </p>
      </Section>

      <Section title="Not affiliated with brands">
        <p>
          {SITE.name} is an independent community platform and is not affiliated with, endorsed by, or sponsored by any brand (including Google, Google Pay, PhonePe, Paytm, Amazon, Swiggy, Zomato, or others). Brand names and trademarks belong to their respective owners and are used solely to describe coupons.
        </p>
      </Section>

      <Section title="Coupons are not guaranteed">
        <p>
          Coupons are shared by community members. Admin review checks that listing details look complete — it does <strong>not</strong> guarantee that a code will work. A coupon may be invalid, expired, already redeemed, region-limited, or subject to brand terms.
        </p>
      </Section>

      <Section title="Eligible and prohibited coupons">
        <p>
          You may only submit coupons you have the right to share. Personal, unused, one-time transferable coupons may be listed as Protected. Public or widely shareable codes are allowed and may be listed as Common coupons by the admin.
        </p>
        <p className="mt-2">
          Do <strong>not</strong> share gift cards, cashback offers, account-linked offers, personal referral links, or anything requiring an OTP, password, or private account access.
        </p>
      </Section>

      <Section title="Sharing, redeem links, and review">
        <p>
          Regular accounts can submit up to {LIMITS.MAX_UPLOADS_PER_DAY} coupons per day. Duplicate coupons (same brand and code, or the same active specific redemption link) are automatically rejected.
        </p>
        <p className="mt-2">
          If a coupon has a &ldquo;Redeem now&rdquo; or &ldquo;Shop now&rdquo; button that opens a specific offer page, you must provide that link so receivers can redeem the coupon properly. An admin may approve your submission as Protected or Common, mark it <strong>Needs update</strong> so you can fix a small issue and resubmit without re-typing everything, or reject it with a reason.
        </p>
      </Section>

      <Section title="Coins and rewards">
        <p>
          Coins have <strong>no monetary value</strong>. They cannot be bought, sold, transferred, or withdrawn for cash. For Protected coupons, sharers earn {COINS.SHARE_REWARD} coins only after a receiver’s proof of use is approved by an admin.
        </p>
        <p className="mt-2">
          <strong>No coins are awarded for sharing Common coupons</strong>, even if a receiver reports that a Common coupon worked and an admin approves the proof.
        </p>
      </Section>

      <Section title="Protected vs Common coupons and reporting">
        <p>
          <strong>Protected coupons</strong> are reserved for {LIMITS.RESERVATION_MINUTES} minutes during unlock so only one person receives the code. Normal-tier unlocks cost {COINS.NORMAL_UNLOCK_COST} coins or a completed 5-second test ad; Premium-tier unlocks cost {COINS.PREMIUM_UNLOCK_COST} coins (no ad option).
        </p>
        <p className="mt-2">
          <strong>Common coupons</strong> have no reservation and can be unlocked by many people. Each unlock costs {COINS.NORMAL_UNLOCK_COST} coins or a completed 5-second test ad.
        </p>
        <p className="mt-2">
          You must report each unlocked coupon as <em>Worked</em> (with proof), <em>Didn’t work</em> (with a valid reason and proof), or <em>Not used yet</em>. Unreported and &ldquo;Not used yet&rdquo; holds count toward your limit of {LIMITS.MAX_HELD_UNUSED_COUPONS} unused coupons (expired coupons and unused no-expiry coupons older than 30 days stop counting). Receivers who paid coins for a failed or invalid coupon may receive a refund after admin review.
        </p>
      </Section>

      <Section title="Rewarded unlocks and test ads">
        <p>
          Normal coupons may offer a clearly labelled 5-second test ad option. An unlock completes only after the full countdown finishes on the server. Closing early or encountering an error does not unlock anything or spend coins. Real rewarded-ad networks are not currently active.
        </p>
      </Section>

      <Section title="Fair use, blocking, and account deletion">
        <p>
          Do not submit fake, already-used, or duplicate coupons, submit fake proofs, attempt to bypass platform limits, or abuse other users. Admins may block accounts that violate these Terms — blocked accounts cannot share, unlock, or earn coins.
        </p>
        <p className="mt-2">
          You may permanently delete your account at any time from{' '}
          <Link to="/delete-account" className="font-semibold text-tomato underline">
            Delete account &amp; data
          </Link>. Account blocking is separate from deletion and is used strictly to prevent abuse.
        </p>
      </Section>

      <Section title="Service availability and disclaimer">
        <p>
          {SITE.name} is provided &ldquo;as is&rdquo; without warranties of any kind. We may modify, suspend, or remove any listing or feature at any time to keep the community safe and working reliably. To the extent permitted by law, {SITE.name} is not liable for losses caused by invalid coupons, third-party websites, or temporary downtime.
        </p>
      </Section>

      <Section title="Listing removals and updates">
        <p>
          If you believe a listing should be removed or have a question about these Terms, contact{' '}
          <a href={`mailto:${SITE.contactEmail}`} className="font-semibold text-ink underline">
            {SITE.contactEmail}
          </a>. Continued use of {SITE.name} after updates to these Terms means you accept the revised Terms.
        </p>
      </Section>
    </article>
  );
}

export function ContactPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Header eyebrow="Help" title="Contact" />
      <div className="rounded-[8px] border-2 border-line-dark bg-paper p-5 sm:p-6">
        <p className="text-[15px] leading-relaxed text-ink">
          Need help, want to report a problem, or request removal of a listing? Reach out anytime.
        </p>
        <div className="mt-4 rounded-[6px] border border-line bg-cream px-4 py-4">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Email</p>
          <p className="mt-1 text-[16px] font-semibold text-ink">
            <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
          </p>
        </div>
        <div className="mt-5 space-y-2 text-[14px] text-ink-muted">
          <p><strong className="text-ink">For listing removal requests</strong>, include the coupon brand, what was wrong, and any link or screenshot that helps us locate it.</p>
          <p><strong className="text-ink">For account issues</strong>, include the Google email you signed in with.</p>
          <p>
            <strong className="text-ink">To delete your account</strong>, visit{' '}
            <Link to="/delete-account" className="font-semibold text-tomato underline">
              Delete account &amp; data
            </Link>{' '}
            or email us from your Google account email.
          </p>
          <p><strong className="text-ink">Advertising questions:</strong> Unlock ads are currently a clearly labelled 5-second test ad placeholder — no real ad network is active.</p>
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
      <Link to="/" className="mt-5 inline-block font-semibold text-tomato">Go to the coupon bazaar</Link>
    </div>
  );
}

function Header({ eyebrow, title, meta }: { eyebrow: string; title: string; meta?: string }) {
  return (
    <div>
      <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">{eyebrow}</p>
      <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">{title}</h1>
      {meta ? <p className="mt-2 text-[13px] font-medium text-ink-muted">{meta}</p> : null}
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
