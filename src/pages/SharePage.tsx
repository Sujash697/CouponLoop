import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { CustomSelect } from '../components/CustomSelect';
import { GuestSignInCard } from '../components/SignInPrompt';
import { CATEGORIES, LIMITS } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { prepareCouponImage } from '../lib/image';
import { supabase } from '../lib/supabase';

export function SharePage() {
  const { configured, user, profile } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [hasNoExpiry, setHasNoExpiry] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    if (!configured || !supabase) {
      setError('Supabase is not configured yet.');
      return;
    }
    if (!user) {
      setError('Sign in with Google before sharing a coupon.');
      return;
    }
    if (profile?.is_blocked) {
      setError('This account is blocked and cannot share coupons.');
      return;
    }

    const form = event.currentTarget;

    const requiredTextFields = [
      ['brand', 'Enter a brand name, not only spaces.'],
      ['whereToUse', 'Enter where the coupon can be used, not only spaces.'],
      ['discount', 'Enter what you get, not only spaces.'],
      ['terms', 'Enter the terms, not only spaces.'],
      ['code', 'Enter a coupon code, not only spaces.'],
    ] as const;

    for (const [name, message] of requiredTextFields) {
      const control = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
      if (control && control.value.trim().length === 0) {
        control.setCustomValidity(message);
        control.reportValidity();
        control.focus();
        return;
      }
    }

    const data = new FormData(form);
    const requiredSelectFields = [
      ['category', 'Choose a category.'],
      ['source', 'Choose a source.'],
      ['offerType', 'Choose an offer type.'],
    ] as const;

    for (const [name, message] of requiredSelectFields) {
      if (!String(data.get(name) ?? '').trim()) {
        setError(message);
        document.getElementById(name)?.focus();
        return;
      }
    }

    const file = data.get('screenshot') as File | null;

    if (!file || file.size === 0) {
      setError('Choose a screenshot of the coupon.');
      return;
    }

    setSubmitting(true);
    try {
      const prepared = await prepareCouponImage(file);
      const ext = prepared.type === 'image/png' ? 'png' : 'jpg';
      const safeName = `${crypto.randomUUID()}.${ext}`;
      const path = `${user.id}/coupons/${safeName}`;

      const upload = await supabase.storage
        .from('coupon-screenshots')
        .upload(path, prepared, {
          cacheControl: '3600',
          contentType: prepared.type,
          upsert: false,
        });

      if (upload.error) throw new Error(upload.error.message);

      const rpc = await supabase.rpc('submit_coupon', {
        p_brand: String(data.get('brand') ?? ''),
        p_category: String(data.get('category') ?? ''),
        p_discount_text: String(data.get('discount') ?? ''),
        p_min_order: String(data.get('minOrder') ?? ''),
        p_terms: String(data.get('terms') ?? ''),
        p_expires_on: hasNoExpiry ? null : String(data.get('expiresOn') ?? ''),
        p_code: String(data.get('code') ?? ''),
        p_pin: String(data.get('pin') ?? ''),
        p_redeem_link: String(data.get('redeemLink') ?? ''),
        p_screenshot_path: path,
        p_source: String(data.get('source') ?? ''),
        p_where_to_use: String(data.get('whereToUse') ?? ''),
        p_offer_type: String(data.get('offerType') ?? ''),
        p_has_no_expiry: hasNoExpiry,
      });

      if (rpc.error) {
        // Submission failed after upload; remove orphaned private image.
        await supabase.storage.from('coupon-screenshots').remove([path]);
        throw new Error(rpc.error.message);
      }

      form.reset();
      setHasNoExpiry(false);
      setSuccess(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit this coupon. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!configured) {
    return (
      <div className="mx-auto max-w-2xl rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-10 text-center">
        <h1 className="font-heading text-2xl font-bold text-ink">Connect Supabase first</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Add the Supabase environment values to use real sharing.</p>
      </div>
    );
  }

  if (!user) {
    return (
      <GuestSignInCard
        title="Sign in to share a coupon"
        subtitle="Pass on an unused coupon to someone who needs it and earn rewards when your Protected coupon works."
        benefits={[
          'Upload a coupon screenshot in under a minute',
          'Earn 10 coins when a Protected coupon proof is approved',
          'Track approval status and updates in My coupons',
        ]}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Share a coupon</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Pass on a coupon you won’t use</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
          Fill in the details. An admin will review it before it goes live and decide whether to list it as Protected (personal one-time coupon) or Common (public or widely shareable code). No coins will be awarded for sharing Common coupons.
        </p>
      </div>

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}
      {success ? (
        <div className="rounded-[8px] border-2 border-success/40 bg-success-soft px-5 py-5" role="status">
          <p className="font-heading text-[20px] font-bold text-success">Submitted for review</p>
          <p className="mt-1 text-[14px] text-ink-muted">An admin will check the details. You’ll receive an in-app notification.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => navigate('/my-coupons')}>View my coupons</Button>
            <Button variant="secondary" onClick={() => setSuccess(false)}>Share another</Button>
          </div>
        </div>
      ) : null}

      <form
        className="space-y-5 rounded-[8px] border-2 border-line-dark bg-paper p-5 sm:p-6"
        onSubmit={submit}
        onInput={(event) => {
          const control = event.target as HTMLInputElement | HTMLTextAreaElement;
          if ('setCustomValidity' in control) control.setCustomValidity('');
        }}
      >
        <Field label="Brand name" htmlFor="brand" required>
          <input id="brand" name="brand" type="text" required maxLength={80} placeholder="e.g. Swiggy, Myntra" className={inputClass} />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Category" htmlFor="category" required>
            <CustomSelect
              id="category"
              name="category"
              required
              defaultValue=""
              placeholder="Choose a category"
              ariaLabel="Category"
              triggerClassName="py-3 text-[15px] rounded-[6px]"
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
          </Field>
          <Field label="Expiry date" htmlFor="expiresOn" required={!hasNoExpiry}>
            <input
              id="expiresOn"
              name={hasNoExpiry ? undefined : 'expiresOn'}
              type="date"
              required={!hasNoExpiry}
              disabled={hasNoExpiry}
              className={inputClass}
            />
            <label className="mt-2 flex items-center gap-2 text-[13px] text-ink-muted">
              <input
                type="checkbox"
                checked={hasNoExpiry}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setHasNoExpiry(checked);
                  if (checked) {
                    const dateInput = document.getElementById('expiresOn') as HTMLInputElement | null;
                    if (dateInput) dateInput.value = '';
                  }
                }}
                className="h-4 w-4 accent-[#c93a2b]"
              />
              This coupon has no expiry
            </label>
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Source" htmlFor="source" required>
            <CustomSelect
              id="source"
              name="source"
              required
              defaultValue=""
              placeholder="Choose a source"
              ariaLabel="Source"
              triggerClassName="py-3 text-[15px] rounded-[6px]"
              options={[
                { value: 'Google Pay', label: 'Google Pay' },
                { value: 'PhonePe', label: 'PhonePe' },
                { value: 'Paytm', label: 'Paytm' },
                { value: 'Amazon', label: 'Amazon' },
                { value: 'Brand/Store', label: 'Brand/Store' },
                { value: 'Other', label: 'Other' },
              ]}
            />
          </Field>
          <Field label="Offer type" htmlFor="offerType" required>
            <CustomSelect
              id="offerType"
              name="offerType"
              required
              defaultValue=""
              placeholder="Choose an offer type"
              ariaLabel="Offer type"
              triggerClassName="py-3 text-[15px] rounded-[6px]"
              options={[
                { value: 'Discount', label: 'Discount' },
                { value: 'Fixed price', label: 'Fixed price' },
                { value: 'Free item', label: 'Free item' },
              ]}
            />
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Where to use" htmlFor="whereToUse" required hint="Example: Amazon app, Swiggy website, a store">
            <input id="whereToUse" name="whereToUse" type="text" required minLength={2} maxLength={200} placeholder="e.g. Amazon app or BrandName store" className={inputClass} />
          </Field>
          <Field label="What you get" htmlFor="discount" required hint="What the coupon gives">
            <input id="discount" name="discount" type="text" required minLength={2} maxLength={120} placeholder="e.g. ₹100 off, 20% off" className={inputClass} />
          </Field>
          <Field label="Minimum order" htmlFor="minOrder" hint="If none, write “No minimum”">
            <input id="minOrder" name="minOrder" type="text" maxLength={120} placeholder="e.g. Min. order ₹399" className={inputClass} />
          </Field>
        </div>

        <Field label="Terms / conditions" htmlFor="terms" required hint="Any limits the next person should know">
          <textarea id="terms" name="terms" required minLength={10} maxLength={2000} rows={3} placeholder="e.g. Food delivery only. One-time use. Not valid on dining out." className={inputClass} />
        </Field>

        <div className="border-t border-dashed border-line pt-5">
          <p className="font-heading text-[18px] font-bold text-ink">The coupon code</p>
          <p className="mt-1 text-[13px] text-ink-muted">The code is hidden from everyone until a person unlocks it.</p>
        </div>

        <Field label="Coupon code" htmlFor="code" required>
          <input id="code" name="code" type="text" required minLength={4} maxLength={200} placeholder="Enter the exact code" className={inputClass} autoComplete="off" />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="PIN (if any)" htmlFor="pin" hint="Only if the coupon needs a PIN">
            <input id="pin" name="pin" type="text" maxLength={100} placeholder="Optional" className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Redemption link (if any)" htmlFor="redeemLink" hint="Only if the coupon is redeemed by link">
            <input id="redeemLink" name="redeemLink" type="url" maxLength={500} placeholder="https://..." className={inputClass} />
          </Field>
        </div>

        <Field label="Screenshot of the coupon" htmlFor="screenshot" required hint={`JPG, PNG or WebP. Max ${LIMITS.MAX_IMAGE_BYTES / (1024 * 1024)} MB (we compress it). Hide your personal details before uploading.`}>
          <input id="screenshot" name="screenshot" type="file" accept={LIMITS.ACCEPTED_IMAGE_TYPES.join(',')} required className="block w-full text-[14px] text-ink file:mr-3 file:rounded-[6px] file:border-2 file:border-line-dark file:bg-cream file:px-3 file:py-2 file:text-[14px] file:font-semibold file:text-ink hover:file:bg-cream-deep" />
        </Field>

        <label className="flex items-start gap-3 rounded-[6px] border border-line bg-cream px-4 py-3 text-[14px] leading-relaxed text-ink">
          <input type="checkbox" required className="mt-1 h-4 w-4 accent-[#c93a2b]" />
          <span>
            <span className="font-semibold">I confirm this coupon is valid and its terms allow me to share it.</span>
            <span className="block text-ink-muted">Public codes are allowed and may be listed as Common coupons; personal one-time coupons may be listed as Protected. No gift cards, cashback, account-linked offers, or anything needing an OTP/login.</span>
          </span>
        </label>

        <div className="flex flex-col gap-3 border-t border-dashed border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-ink-muted">You can submit up to {LIMITS.MAX_UPLOADS_PER_DAY} coupons per day.</p>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit for review'}
          </Button>
        </div>
      </form>
    </div>
  );
}

const inputClass = 'w-full rounded-[6px] border-2 border-line bg-cream px-3.5 py-3 text-[15px] text-ink placeholder:text-[#9a8f82]';

function Field({ label, htmlFor, required, hint, children }: { label: string; htmlFor: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[14px] font-semibold text-ink">
        {label} {required ? <span className="text-tomato">*</span> : <span className="font-normal text-ink-muted">(optional)</span>}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}
