import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { CustomSelect } from '../components/CustomSelect';
import { Modal } from '../components/Modal';
import { GuestSignInCard } from '../components/SignInPrompt';
import { CATEGORIES, LIMITS } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { cropCoverFromFile, type CoverBox } from '../lib/covers';
import { prepareCouponImage } from '../lib/image';
import { supabase } from '../lib/supabase';

const CONSENT_KEY = 'couponloop:gemini-autofill-consent';
const MAX_AUTOFILL_IMAGES = 3;

type ShareFieldKey =
  | 'brand'
  | 'category'
  | 'expiresOn'
  | 'hasNoExpiry'
  | 'source'
  | 'offerType'
  | 'whereToUse'
  | 'discount'
  | 'minOrder'
  | 'terms'
  | 'code'
  | 'pin'
  | 'redeemLink';

interface AutofillResponse {
  fields?: Partial<{
    brand: string;
    category: string;
    discountText: string;
    minOrder: string;
    terms: string;
    expiresOn: string;
    hasNoExpiry: boolean;
    source: string;
    whereToUse: string;
    offerType: string;
    code: string;
    pin: string;
    redeemLink: string;
  }>;
  codeHidden?: boolean;
  coverBox?: CoverBox | null;
  unlimited?: boolean;
  remaining?: number | null;
  limit?: number | null;
  error?: string;
}

const ACCEPTED_SET = new Set<string>(LIMITS.ACCEPTED_IMAGE_TYPES);

function isBareHomepageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.pathname.replace(/\/+$/, '') === '' && !parsed.search;
  } catch {
    return false;
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not read screenshot.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Could not read screenshot.'));
    reader.readAsDataURL(file);
  });
}

function hasStoredConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}

export function SharePage() {
  const { configured, user, profile } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraFilesInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Screenshot files (primary is uploaded for admin review; extras are read-only for auto-fill)
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);

  // Form fields (controlled so auto-fill fills ONLY empty fields)
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [hasNoExpiry, setHasNoExpiry] = useState(false);
  const [source, setSource] = useState('');
  const [offerType, setOfferType] = useState('');
  const [whereToUse, setWhereToUse] = useState('');
  const [discount, setDiscount] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [terms, setTerms] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [hasRedeemButton, setHasRedeemButton] = useState<'' | 'yes' | 'no'>('');
  const [redeemLink, setRedeemLink] = useState('');

  // Auto-fill UI state
  const [consentOpen, setConsentOpen] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillRan, setAutoFillRan] = useState(false);
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);
  const [autoFillError, setAutoFillError] = useState<string | null>(null);
  const [codeHiddenHint, setCodeHiddenHint] = useState(false);
  const [quotaText, setQuotaText] = useState<string | null>(null);
  const [autoFilled, setAutoFilled] = useState<Partial<Record<ShareFieldKey, boolean>>>({});
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  const clearAutoFilled = (field: ShareFieldKey) => {
    setAutoFilled((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validateImageFile = (file: File): string | null => {
    if (!ACCEPTED_SET.has(file.type)) return 'Use JPG, PNG, or WebP screenshots only.';
    if (file.size > LIMITS.MAX_IMAGE_BYTES) {
      return `Each screenshot must be smaller than ${LIMITS.MAX_IMAGE_BYTES / (1024 * 1024)} MB.`;
    }
    return null;
  };

  const clearAutoCover = () => {
    setCoverFile(null);
    setCoverPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  const handlePrimaryFileChange = (file: File | null) => {
    setAutoFillError(null);
    clearAutoCover();
    if (!file) {
      setPrimaryFile(null);
      return;
    }
    const invalid = validateImageFile(file);
    if (invalid) {
      setAutoFillError(invalid);
      setPrimaryFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setPrimaryFile(file);
  };

  const handleExtraFilesChange = (files: FileList | null) => {
    setAutoFillError(null);
    if (!files || files.length === 0) {
      setExtraFiles([]);
      return;
    }
    const maxExtras = primaryFile ? MAX_AUTOFILL_IMAGES - 1 : MAX_AUTOFILL_IMAGES;
    const picked = Array.from(files).slice(0, maxExtras);
    for (const file of picked) {
      const invalid = validateImageFile(file);
      if (invalid) {
        setAutoFillError(invalid);
        if (extraFilesInputRef.current) extraFilesInputRef.current.value = '';
        return;
      }
    }
    setExtraFiles(picked);
  };

  const runAutofill = async () => {
    if (!supabase || !user || autoFilling) return;
    const filesToRead = [primaryFile, ...extraFiles].filter((f): f is File => Boolean(f)).slice(0, MAX_AUTOFILL_IMAGES);
    if (filesToRead.length === 0) {
      setAutoFillError('Choose at least one screenshot first.');
      return;
    }

    setAutoFilling(true);
    setAutoFillError(null);
    setAutoFillNotice(null);
    setCodeHiddenHint(false);

    try {
      const images = await Promise.all(
        filesToRead.map(async (file) => ({
          mimeType: file.type,
          data: await readFileAsBase64(file),
        })),
      );

      const { data, error: fnError } = await supabase.functions.invoke<AutofillResponse>('autofill-coupon', {
        body: { images },
      });

      if (fnError) {
        let friendly = 'Auto-fill could not read this screenshot. Please type the details manually.';
        try {
          const ctx = (fnError as { context?: Response }).context;
          if (ctx) {
            const body = (await ctx.json()) as { error?: string; unlimited?: boolean; remaining?: number | null; limit?: number | null };
            if (body.error) friendly = body.error;
            if (body.unlimited) {
              setQuotaText('Unlimited auto-fills (admin)');
            } else if (typeof body.remaining === 'number' && typeof body.limit === 'number') {
              setQuotaText(`${body.remaining} of ${body.limit} auto-fills left today`);
            }
          }
        } catch {
          // Use generic friendly error message.
        }
        setAutoFillError(friendly);
        return;
      }

      if (!data || !data.fields) {
        setAutoFillError(data?.error || 'Auto-fill did not return details. Please type them manually.');
        return;
      }

      if (data.unlimited) {
        setQuotaText('Unlimited auto-fills (admin)');
      } else if (typeof data.remaining === 'number' && typeof data.limit === 'number') {
        setQuotaText(`${data.remaining} of ${data.limit} auto-fills left today`);
      }

      const f = data.fields;
      const marked: Partial<Record<ShareFieldKey, boolean>> = {};
      let filledCount = 0;

      // Never overwrite anything the user has already typed.
      if (!brand.trim() && f.brand) { setBrand(f.brand); marked.brand = true; filledCount += 1; }
      if (!category && f.category) { setCategory(f.category); marked.category = true; filledCount += 1; }
      if (!source && f.source) { setSource(f.source); marked.source = true; filledCount += 1; }
      if (!offerType && f.offerType) { setOfferType(f.offerType); marked.offerType = true; filledCount += 1; }
      if (!whereToUse.trim() && f.whereToUse) { setWhereToUse(f.whereToUse); marked.whereToUse = true; filledCount += 1; }
      if (!discount.trim() && f.discountText) { setDiscount(f.discountText); marked.discount = true; filledCount += 1; }
      if (!minOrder.trim() && f.minOrder) { setMinOrder(f.minOrder); marked.minOrder = true; filledCount += 1; }
      if (!terms.trim() && f.terms) { setTerms(f.terms); marked.terms = true; filledCount += 1; }
      if (!code.trim() && f.code) { setCode(f.code); marked.code = true; filledCount += 1; }
      if (!pin.trim() && f.pin) { setPin(f.pin); marked.pin = true; filledCount += 1; }
      if (!redeemLink.trim() && f.redeemLink) {
        setRedeemLink(f.redeemLink);
        setHasRedeemButton('yes');
        marked.redeemLink = true;
        filledCount += 1;
      }

      if (!expiresOn && !hasNoExpiry) {
        if (f.hasNoExpiry) {
          setHasNoExpiry(true);
          marked.hasNoExpiry = true;
          filledCount += 1;
        } else if (f.expiresOn) {
          setExpiresOn(f.expiresOn);
          marked.expiresOn = true;
          filledCount += 1;
        }
      }

      setAutoFilled((prev) => ({ ...prev, ...marked }));
      setAutoFillRan(true);

      // Automatically crop the brand/product photo from the primary screenshot if Gemini found a clear box.
      if (primaryFile && data.coverBox) {
        try {
          const cropped = await cropCoverFromFile(primaryFile, data.coverBox);
          const preview = URL.createObjectURL(cropped);
          setCoverFile(cropped);
          setCoverPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return preview;
          });
        } catch {
          clearAutoCover();
        }
      } else if (primaryFile) {
        clearAutoCover();
      }

      const finalCodeEmpty = !code.trim() && !f.code;
      if (data.codeHidden || finalCodeEmpty) {
        setCodeHiddenHint(true);
      }

      setAutoFillNotice(
        filledCount > 0
          ? `Auto-filled ${filledCount} empty field${filledCount === 1 ? '' : 's'}. Please review everything carefully before submitting.`
          : 'No clear fields could be read automatically. Please type the details manually.',
      );
    } catch {
      setAutoFillError('Auto-fill could not read this screenshot. Please type the details manually.');
    } finally {
      setAutoFilling(false);
    }
  };

  const handleAutofillClick = () => {
    setAutoFillError(null);
    if (!primaryFile && extraFiles.length === 0) {
      setAutoFillError('Choose a screenshot first to auto-fill.');
      return;
    }
    if (hasStoredConsent()) {
      void runAutofill();
    } else {
      setConsentOpen(true);
    }
  };

  const acceptConsentAndRun = () => {
    try {
      localStorage.setItem(CONSENT_KEY, 'accepted');
    } catch {
      // Proceed for this session even if storage is unavailable.
    }
    setConsentOpen(false);
    void runAutofill();
  };

  const resetForm = (form: HTMLFormElement) => {
    form.reset();
    setPrimaryFile(null);
    setExtraFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (extraFilesInputRef.current) extraFilesInputRef.current.value = '';
    setBrand('');
    setCategory('');
    setExpiresOn('');
    setHasNoExpiry(false);
    setSource('');
    setOfferType('');
    setWhereToUse('');
    setDiscount('');
    setMinOrder('');
    setTerms('');
    setCode('');
    setPin('');
    setHasRedeemButton('');
    setRedeemLink('');
    setAutoFilled({});
    setAutoFillRan(false);
    setAutoFillNotice(null);
    setAutoFillError(null);
    setCodeHiddenHint(false);
    clearAutoCover();
  };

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

    if (!primaryFile || primaryFile.size === 0) {
      setError('Choose a screenshot of the coupon.');
      fileInputRef.current?.focus();
      return;
    }

    const requiredTextChecks = [
      ['brand', brand, 'Enter a brand name, not only spaces.'],
      ['whereToUse', whereToUse, 'Enter where the coupon can be used, not only spaces.'],
      ['discount', discount, 'Enter what you get, not only spaces.'],
      ['terms', terms, 'Enter the terms, not only spaces.'],
      ['code', code, 'Enter a coupon code, not only spaces.'],
    ] as const;

    for (const [fieldName, value, message] of requiredTextChecks) {
      if (value.trim().length === 0) {
        setError(message);
        document.getElementById(fieldName)?.focus();
        return;
      }
    }

    if (!category.trim()) {
      setError('Choose a category.');
      document.getElementById('category')?.focus();
      return;
    }
    if (!source.trim()) {
      setError('Choose a source.');
      document.getElementById('source')?.focus();
      return;
    }
    if (!offerType.trim()) {
      setError('Choose an offer type.');
      document.getElementById('offerType')?.focus();
      return;
    }
    if (!hasNoExpiry && !expiresOn) {
      setError('Choose an expiry date or tick "This coupon has no expiry".');
      document.getElementById('expiresOn')?.focus();
      return;
    }
    if (!hasRedeemButton) {
      setError('Choose whether this coupon has a "Redeem now" or "Shop now" button.');
      document.getElementById('redeem-btn-yes')?.focus();
      return;
    }
    if (hasRedeemButton === 'yes') {
      const trimmedLink = redeemLink.trim();
      if (!trimmedLink) {
        setError('Paste the link from the coupon’s Redeem / Shop now button, or choose "No".');
        document.getElementById('redeemLink')?.focus();
        return;
      }
      try {
        const parsed = new URL(trimmedLink);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new Error('bad_protocol');
        }
      } catch {
        setError('Enter a valid link starting with https:// or http://.');
        document.getElementById('redeemLink')?.focus();
        return;
      }
    }

    setSubmitting(true);
    try {
      const prepared = await prepareCouponImage(primaryFile);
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
        p_brand: brand,
        p_category: category,
        p_discount_text: discount,
        p_min_order: minOrder,
        p_terms: terms,
        p_expires_on: hasNoExpiry ? null : expiresOn,
        p_code: code,
        p_pin: pin,
        p_redeem_link: hasRedeemButton === 'yes' ? redeemLink.trim() : '',
        p_screenshot_path: path,
        p_source: source,
        p_where_to_use: whereToUse,
        p_offer_type: offerType,
        p_has_no_expiry: hasNoExpiry,
      });

      if (rpc.error) {
        // Submission failed after upload; remove orphaned private image.
        await supabase.storage.from('coupon-screenshots').remove([path]);
        throw new Error(rpc.error.message);
      }

      // Upload the auto-cropped cover privately (kept private until admin approves).
      const createdCouponId = rpc.data as string | null;
      if (createdCouponId && coverFile) {
        const coverPath = `${user.id}/covers/${crypto.randomUUID()}.jpg`;
        const coverUpload = await supabase.storage
          .from('coupon-screenshots')
          .upload(coverPath, coverFile, {
            cacheControl: '3600',
            contentType: 'image/jpeg',
            upsert: false,
          });
        if (!coverUpload.error) {
          const coverRpc = await supabase.rpc('set_my_pending_cover', {
            p_coupon_id: createdCouponId,
            p_pending_cover_path: coverPath,
          });
          if (coverRpc.error) {
            await supabase.storage.from('coupon-screenshots').remove([coverPath]);
          }
        }
      }

      resetForm(form);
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

  const missingHighlight = (isEmpty: boolean) =>
    autoFillRan && isEmpty ? 'border-marigold bg-marigold-soft/40' : '';

  const totalSelected = (primaryFile ? 1 : 0) + extraFiles.length;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Share a coupon</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Pass on a coupon you won’t use</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
          Upload a screenshot to optionally auto-fill details, or fill in the form manually. An admin will review it before it goes live as Protected (personal one-time coupon) or Common (public or widely shareable code). No coins will be awarded for sharing Common coupons.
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
      >
        {/* Top section: screenshot upload & optional Gemini auto-fill */}
        <section className="rounded-[12px] border-2 border-dashed border-marigold bg-marigold-soft/45 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-heading text-[18px] font-extrabold text-ink">Upload screenshot to auto-fill</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
                This screenshot is also attached for admin review. Hide your name, phone number, address, and payment details before uploading.
              </p>
            </div>
            {quotaText ? (
              <span className="rounded-full border border-marigold bg-paper px-2.5 py-1 text-[12px] font-semibold text-[#5a3e00]">
                {quotaText}
              </span>
            ) : null}
          </div>

          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="screenshot" className="mb-1.5 block text-[14px] font-semibold text-ink">
                Coupon screenshot <span className="text-tomato">*</span>
              </label>
              <input
                ref={fileInputRef}
                id="screenshot"
                name="screenshot"
                type="file"
                accept={LIMITS.ACCEPTED_IMAGE_TYPES.join(',')}
                required
                onChange={(e) => handlePrimaryFileChange(e.target.files?.[0] ?? null)}
                className="block w-full text-[14px] text-ink file:mr-3 file:rounded-[6px] file:border-2 file:border-line-dark file:bg-paper file:px-3 file:py-2 file:text-[14px] file:font-semibold file:text-ink hover:file:bg-cream-deep"
              />
              <p className="mt-1 text-[12px] text-ink-muted">
                JPG, PNG or WebP. Max {LIMITS.MAX_IMAGE_BYTES / (1024 * 1024)} MB (compressed before saving).
              </p>
            </div>

            <div>
              <label htmlFor="extraScreenshots" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Extra screenshot(s) for auto-fill only <span className="font-normal text-ink-muted">(optional, e.g. terms page)</span>
              </label>
              <input
                ref={extraFilesInputRef}
                id="extraScreenshots"
                type="file"
                multiple
                accept={LIMITS.ACCEPTED_IMAGE_TYPES.join(',')}
                onChange={(e) => handleExtraFilesChange(e.target.files)}
                className="block w-full text-[13px] text-ink file:mr-3 file:rounded-[6px] file:border border-line-dark file:bg-paper file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-ink hover:file:bg-cream-deep"
              />
              <p className="mt-1 text-[12px] text-ink-muted">
                Up to {MAX_AUTOFILL_IMAGES} screenshots total can be read. Only the main screenshot above is uploaded for admin review.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={autoFilling || totalSelected === 0}
                onClick={handleAutofillClick}
              >
                {autoFilling ? 'Reading screenshot…' : 'Auto-fill with Google Gemini'}
              </Button>
              <span className="text-[12px] text-ink-muted">
                Optional · max 10/day · fills empty fields only
              </span>
            </div>

            {autoFillError ? (
              <p className="rounded-[6px] border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
                {autoFillError}
              </p>
            ) : null}
            {autoFillNotice ? (
              <p className="rounded-[6px] border border-success/30 bg-success-soft px-3 py-2 text-[13px] text-success" role="status">
                {autoFillNotice}
              </p>
            ) : null}

            {coverPreviewUrl ? (
              <div className="rounded-[8px] border border-line-dark bg-paper p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink">
                      Auto-cropped cover photo
                    </p>
                    <p className="text-[12px] text-ink-muted">
                      Kept private until an admin approves this coupon. The full screenshot stays private forever.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={clearAutoCover}
                    className="min-h-8 border border-line-dark px-2.5 py-1 text-[12px] text-ink hover:bg-cream"
                  >
                    Remove cover
                  </Button>
                </div>
                <div className="mt-2.5 h-28 overflow-hidden rounded-[6px] border border-line bg-cream sm:h-32">
                  <img
                    src={coverPreviewUrl}
                    alt="Auto-cropped coupon cover preview"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <Field
          label="Brand name"
          htmlFor="brand"
          required
          autoFilled={autoFilled.brand}
          missing={autoFillRan && !brand.trim()}
        >
          <input
            id="brand"
            name="brand"
            type="text"
            required
            maxLength={80}
            value={brand}
            onChange={(e) => { setBrand(e.target.value); clearAutoFilled('brand'); }}
            placeholder="e.g. Swiggy, Myntra"
            className={[inputClass, missingHighlight(!brand.trim())].join(' ')}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Category"
            htmlFor="category"
            required
            autoFilled={autoFilled.category}
            missing={autoFillRan && !category}
          >
            <CustomSelect
              id="category"
              name="category"
              required
              value={category}
              onChange={(val) => { setCategory(val); clearAutoFilled('category'); }}
              placeholder="Choose a category"
              ariaLabel="Category"
              triggerClassName={['py-3 text-[15px] rounded-[6px]', missingHighlight(!category)].join(' ')}
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
          </Field>
          <Field
            label="Expiry date"
            htmlFor="expiresOn"
            required={!hasNoExpiry}
            autoFilled={autoFilled.expiresOn || autoFilled.hasNoExpiry}
            missing={autoFillRan && !hasNoExpiry && !expiresOn}
          >
            <input
              id="expiresOn"
              name={hasNoExpiry ? undefined : 'expiresOn'}
              type="date"
              required={!hasNoExpiry}
              disabled={hasNoExpiry}
              value={hasNoExpiry ? '' : expiresOn}
              onChange={(e) => { setExpiresOn(e.target.value); clearAutoFilled('expiresOn'); }}
              className={[inputClass, missingHighlight(!hasNoExpiry && !expiresOn)].join(' ')}
            />
            <label className="mt-2 flex items-center gap-2 text-[13px] text-ink-muted">
              <input
                type="checkbox"
                checked={hasNoExpiry}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setHasNoExpiry(checked);
                  clearAutoFilled('hasNoExpiry');
                  if (checked) {
                    setExpiresOn('');
                    clearAutoFilled('expiresOn');
                  }
                }}
                className="h-4 w-4 accent-[#c93a2b]"
              />
              This coupon has no expiry
            </label>
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Source"
            htmlFor="source"
            required
            autoFilled={autoFilled.source}
            missing={autoFillRan && !source}
          >
            <CustomSelect
              id="source"
              name="source"
              required
              value={source}
              onChange={(val) => { setSource(val); clearAutoFilled('source'); }}
              placeholder="Choose a source"
              ariaLabel="Source"
              triggerClassName={['py-3 text-[15px] rounded-[6px]', missingHighlight(!source)].join(' ')}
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
          <Field
            label="Offer type"
            htmlFor="offerType"
            required
            autoFilled={autoFilled.offerType}
            missing={autoFillRan && !offerType}
          >
            <CustomSelect
              id="offerType"
              name="offerType"
              required
              value={offerType}
              onChange={(val) => { setOfferType(val); clearAutoFilled('offerType'); }}
              placeholder="Choose an offer type"
              ariaLabel="Offer type"
              triggerClassName={['py-3 text-[15px] rounded-[6px]', missingHighlight(!offerType)].join(' ')}
              options={[
                { value: 'Discount', label: 'Discount' },
                { value: 'Fixed price', label: 'Fixed price' },
                { value: 'Free item', label: 'Free item' },
              ]}
            />
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Where to use"
            htmlFor="whereToUse"
            required
            hint="Example: Amazon app, Swiggy website, a store"
            autoFilled={autoFilled.whereToUse}
            missing={autoFillRan && !whereToUse.trim()}
          >
            <input
              id="whereToUse"
              name="whereToUse"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={whereToUse}
              onChange={(e) => { setWhereToUse(e.target.value); clearAutoFilled('whereToUse'); }}
              placeholder="e.g. Amazon app or BrandName store"
              className={[inputClass, missingHighlight(!whereToUse.trim())].join(' ')}
            />
          </Field>
          <Field
            label="What you get"
            htmlFor="discount"
            required
            hint="What the coupon gives"
            autoFilled={autoFilled.discount}
            missing={autoFillRan && !discount.trim()}
          >
            <input
              id="discount"
              name="discount"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={discount}
              onChange={(e) => { setDiscount(e.target.value); clearAutoFilled('discount'); }}
              placeholder="e.g. ₹100 off, 20% off"
              className={[inputClass, missingHighlight(!discount.trim())].join(' ')}
            />
          </Field>
          <Field
            label="Minimum order"
            htmlFor="minOrder"
            hint="If none, write “No minimum”"
            autoFilled={autoFilled.minOrder}
          >
            <input
              id="minOrder"
              name="minOrder"
              type="text"
              maxLength={120}
              value={minOrder}
              onChange={(e) => { setMinOrder(e.target.value); clearAutoFilled('minOrder'); }}
              placeholder="e.g. Min. order ₹399"
              className={inputClass}
            />
          </Field>
        </div>

        <Field
          label="Terms / conditions"
          htmlFor="terms"
          required
          hint="Any limits the next person should know"
          autoFilled={autoFilled.terms}
          missing={autoFillRan && !terms.trim()}
        >
          <textarea
            id="terms"
            name="terms"
            required
            minLength={10}
            maxLength={2000}
            rows={3}
            value={terms}
            onChange={(e) => { setTerms(e.target.value); clearAutoFilled('terms'); }}
            placeholder="e.g. Food delivery only. One-time use. Not valid on dining out."
            className={[inputClass, missingHighlight(!terms.trim())].join(' ')}
          />
        </Field>

        <div className="border-t border-dashed border-line pt-5">
          <p className="font-heading text-[18px] font-bold text-ink">The coupon code</p>
          <p className="mt-1 text-[13px] text-ink-muted">The code is hidden from everyone until a person unlocks it.</p>
        </div>

        <Field
          label="Coupon code"
          htmlFor="code"
          required
          autoFilled={autoFilled.code}
          missing={autoFillRan && !code.trim()}
          hint={
            codeHiddenHint
              ? 'Code appears hidden (for example behind "Get code") — please type it manually. Double-check 0/O and 1/l/I.'
              : autoFilled.code
                ? 'Please confirm every character carefully — 0/O and 1/l/I are easy to confuse.'
                : undefined
          }
        >
          <input
            id="code"
            name="code"
            type="text"
            required
            minLength={4}
            maxLength={200}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              clearAutoFilled('code');
              if (e.target.value.trim()) setCodeHiddenHint(false);
            }}
            placeholder="Enter the exact code"
            className={[inputClass, 'font-mono', missingHighlight(!code.trim())].join(' ')}
            autoComplete="off"
          />
        </Field>

        <Field
          label="PIN (if any)"
          htmlFor="pin"
          hint="Only if the coupon needs a PIN"
          autoFilled={autoFilled.pin}
        >
          <input
            id="pin"
            name="pin"
            type="text"
            maxLength={100}
            value={pin}
            onChange={(e) => { setPin(e.target.value); clearAutoFilled('pin'); }}
            placeholder="Optional"
            className={inputClass}
            autoComplete="off"
          />
        </Field>

        <div
          className={[
            'rounded-[8px] border-2 p-4 transition-colors',
            hasRedeemButton === '' && autoFillRan
              ? 'border-marigold bg-marigold-soft/40'
              : 'border-line bg-cream/70',
          ].join(' ')}
        >
          <p className="text-[14px] font-bold text-ink">
            Does this coupon have a “Redeem now” or “Shop now” button? <span className="text-tomato">*</span>
          </p>
          <p className="mt-1 text-[12px] text-ink-muted">
            Many reward-app coupons only work on the page opened by that button.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Does this coupon have a Redeem now or Shop now button?">
            <button
              id="redeem-btn-yes"
              type="button"
              role="radio"
              aria-checked={hasRedeemButton === 'yes'}
              onClick={() => {
                setHasRedeemButton('yes');
                setError(null);
              }}
              className={[
                'min-h-[44px] rounded-[6px] border-2 px-4 py-2.5 text-left text-[13px] font-semibold transition-all',
                hasRedeemButton === 'yes'
                  ? 'border-tomato bg-tomato/10 text-ink shadow-[0_2px_0_0_rgba(201,58,43,0.18)]'
                  : 'border-line-dark bg-paper text-ink-muted hover:border-ink hover:text-ink',
              ].join(' ')}
            >
              <span className="block text-[14px] font-bold text-ink">Yes, it has a button</span>
              <span className="block text-[12px] font-normal text-ink-muted">I’ll paste the link it opens</span>
            </button>

            <button
              id="redeem-btn-no"
              type="button"
              role="radio"
              aria-checked={hasRedeemButton === 'no'}
              onClick={() => {
                setHasRedeemButton('no');
                setError(null);
              }}
              className={[
                'min-h-[44px] rounded-[6px] border-2 px-4 py-2.5 text-left text-[13px] font-semibold transition-all',
                hasRedeemButton === 'no'
                  ? 'border-common-green bg-common-green/10 text-ink shadow-[0_2px_0_0_rgba(31,92,70,0.18)]'
                  : 'border-line-dark bg-paper text-ink-muted hover:border-ink hover:text-ink',
              ].join(' ')}
            >
              <span className="block text-[14px] font-bold text-ink">No, type code directly</span>
              <span className="block text-[12px] font-normal text-ink-muted">Works in the app or checkout</span>
            </button>
          </div>

          {hasRedeemButton === 'yes' ? (
            <div className="mt-4">
              <Field
                label="Redeem button link"
                htmlFor="redeemLink"
                required
                hint="Tap Redeem → open in browser → copy the link from the address bar and paste it here."
                autoFilled={autoFilled.redeemLink}
              >
                <input
                  id="redeemLink"
                  name="redeemLink"
                  type="url"
                  required
                  maxLength={500}
                  value={redeemLink}
                  onChange={(e) => { setRedeemLink(e.target.value); clearAutoFilled('redeemLink'); }}
                  placeholder="https://..."
                  className={[inputClass, missingHighlight(!redeemLink.trim())].join(' ')}
                />
              </Field>
              {isBareHomepageUrl(redeemLink) ? (
                <p className="mt-2 rounded-[6px] border border-marigold bg-marigold-soft px-3 py-2 text-[12px] font-medium text-[#5a3e00]">
                  That looks like a homepage. If the Redeem button opens a specific offer page, paste that full page link instead.
                </p>
              ) : null}
              <p className="mt-2 text-[12px] leading-relaxed text-ink-muted">
                Don’t paste a personal account URL. Without the right redeem link, the code may fail for the receiver — and you won’t earn coins if it’s rejected or marked failed.
              </p>
            </div>
          ) : hasRedeemButton === 'no' ? (
            <p className="mt-3 text-[12px] text-ink-muted">
              No link needed — the receiver will enter the code directly in the app or website.
            </p>
          ) : null}
        </div>

        <label className="flex items-start gap-3 rounded-[6px] border border-line bg-cream px-4 py-3 text-[14px] leading-relaxed text-ink">
          <input type="checkbox" required className="mt-1 h-4 w-4 accent-[#c93a2b]" />
          <span>
            <span className="font-semibold">I confirm this coupon is valid and its terms allow me to share it.</span>
            <span className="block text-ink-muted">Public codes are allowed and may be listed as Common coupons; personal one-time coupons may be listed as Protected. No gift cards, cashback, account-linked offers, or anything needing an OTP/login.</span>
          </span>
        </label>

        <div className="flex flex-col gap-3 border-t border-dashed border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-ink-muted">
            {profile?.role === 'admin'
              ? 'Admin account: unlimited coupon uploads per day.'
              : `You can submit up to ${LIMITS.MAX_UPLOADS_PER_DAY} coupons per day.`}
          </p>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit for review'}
          </Button>
        </div>
      </form>

      <Modal
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        title="Send screenshot to Google Gemini?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setConsentOpen(false)}>
              Decline &amp; type manually
            </Button>
            <Button onClick={acceptConsentAndRun}>
              I agree &amp; auto-fill
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[14px] leading-relaxed text-ink">
          <p>
            To auto-fill the form, your selected screenshot{totalSelected > 1 ? 's' : ''} will be sent through our server to <strong>Google’s Gemini API (free tier)</strong>.
          </p>
          <p className="text-ink-muted">
            Google may use and review data submitted to the free tier under its API terms. CouponLoop does not store or log the images, codes, or responses from auto-fill (we only count up to 10 uses per day).
          </p>
          <p className="rounded-[8px] border border-marigold bg-marigold-soft px-3 py-2.5 font-semibold text-[#5a3e00]">
            Please hide your name, phone number, address, email, and payment details before continuing.
          </p>
          <p className="text-[13px] text-ink-muted">
            If you decline, you can still fill in the form manually as before.
          </p>
        </div>
      </Modal>
    </div>
  );
}

const inputClass = 'w-full rounded-[6px] border-2 border-line bg-cream px-3.5 py-3 text-[15px] text-ink placeholder:text-[#9a8f82]';

function Field({
  label,
  htmlFor,
  required,
  hint,
  autoFilled,
  missing,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  autoFilled?: boolean;
  missing?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="block text-[14px] font-semibold text-ink">
          {label} {required ? <span className="text-tomato">*</span> : <span className="font-normal text-ink-muted">(optional)</span>}
        </label>
        {autoFilled ? (
          <span className="rounded-full border border-marigold bg-marigold-soft px-2 py-0.5 text-[11px] font-bold text-[#5a3e00]">
            Auto-filled, please check
          </span>
        ) : missing ? (
          <span className="rounded-full border border-tomato/40 bg-tomato-soft px-2 py-0.5 text-[11px] font-bold text-tomato">
            Required — please fill
          </span>
        ) : null}
      </div>
      {children}
      {hint ? <p className="mt-1.5 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}
