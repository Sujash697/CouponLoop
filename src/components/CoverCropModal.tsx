import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';
import { cropCoverFromUrl, type CoverBox } from '../lib/covers';
import { supabase } from '../lib/supabase';

interface CoverCropModalProps {
  open: boolean;
  screenshotPath: string | null;
  brand: string;
  onClose: () => void;
  onSave: (croppedFile: File) => Promise<void>;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
type AspectPreset = 'free' | 'card' | '16:9' | '3:2' | '1:1';

const ASPECT_RATIOS: Record<AspectPreset, number | null> = {
  free: null,
  card: 2.1,
  '16:9': 16 / 9,
  '3:2': 3 / 2,
  '1:1': 1,
};

const ASPECT_LABELS: Array<{ id: AspectPreset; label: string }> = [
  { id: 'card', label: 'Card' },
  { id: '16:9', label: '16:9' },
  { id: '3:2', label: '3:2' },
  { id: '1:1', label: 'Square' },
  { id: 'free', label: 'Free' },
];

const DEFAULT_BOX: CoverBox = {
  xmin: 0.06,
  ymin: 0.06,
  xmax: 0.94,
  ymax: 0.38,
};

const MIN_SIZE = 0.08;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma === -1) reject(new Error('Could not encode image.'));
      else resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(blob);
  });
}

function fitBoxToAspect(box: CoverBox, ratio: number, imgAspect: number): CoverBox {
  // ratio is desired output width / height in pixels.
  // In normalized coords: (nw * imgW) / (nh * imgH) = ratio => nw / nh = ratio / imgAspect.
  const normRatio = ratio / Math.max(imgAspect, 0.01);
  const cx = (box.xmin + box.xmax) / 2;
  const cy = (box.ymin + box.ymax) / 2;
  let w = box.xmax - box.xmin;
  let h = w / normRatio;

  if (h > 1) {
    h = 1;
    w = h * normRatio;
  }
  if (w > 1) {
    w = 1;
    h = w / normRatio;
  }
  if (w < MIN_SIZE) {
    w = MIN_SIZE;
    h = clamp(w / normRatio, MIN_SIZE, 1);
  }
  if (h < MIN_SIZE) {
    h = MIN_SIZE;
    w = clamp(h * normRatio, MIN_SIZE, 1);
  }

  let xmin = cx - w / 2;
  let ymin = cy - h / 2;
  xmin = clamp(xmin, 0, 1 - w);
  ymin = clamp(ymin, 0, 1 - h);
  return { xmin, ymin, xmax: xmin + w, ymax: ymin + h };
}

export function CoverCropModal({
  open,
  screenshotPath,
  brand,
  onClose,
  onSave,
}: CoverCropModalProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startBox: CoverBox;
    rectW: number;
    rectH: number;
  } | null>(null);

  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [imgAspect, setImgAspect] = useState(0.56);
  const [loading, setLoading] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [aspect, setAspect] = useState<AspectPreset>('free');
  const [box, setBox] = useState<CoverBox>(DEFAULT_BOX);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!open || !screenshotPath || !client) return;
    let active = true;
    const init = async () => {
      setLoading(true);
      setError(null);
      setStatusNote(null);
      setAspect('free');
      setBox(DEFAULT_BOX);
      setSignedUrl(null);

      const { data, error: urlError } = await client.storage
        .from('coupon-screenshots')
        .createSignedUrl(screenshotPath, 300);

      if (!active) return;
      if (urlError || !data?.signedUrl) {
        setError('Could not load private screenshot for cropping.');
      } else {
        setSignedUrl(data.signedUrl);
      }
      setLoading(false);
    };
    void init();

    return () => {
      active = false;
    };
  }, [open, screenshotPath]);

  // Keep a live cropped preview URL synchronized with box changes.
  useEffect(() => {
    if (!open || !signedUrl) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void cropCoverFromUrl(signedUrl, box)
        .then((file) => {
          if (!active) return;
          const nextUrl = URL.createObjectURL(file);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return nextUrl;
          });
        })
        .catch(() => {
          // Keep previous preview if a fast drag interrupted canvas encode.
        });
    }, 90);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, signedUrl, box]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const applyAspect = (nextAspect: AspectPreset) => {
    setAspect(nextAspect);
    const ratio = ASPECT_RATIOS[nextAspect];
    if (ratio !== null) {
      setBox((prev) => fitBoxToAspect(prev, ratio, imgAspect));
    }
  };

  const handleAutoDetect = async () => {
    if (!signedUrl || !supabase || detecting) return;
    setDetecting(true);
    setError(null);
    setStatusNote(null);
    try {
      const res = await fetch(signedUrl);
      if (!res.ok) throw new Error('Could not read private screenshot.');
      const blob = await res.blob();
      const mimeType =
        blob.type === 'image/png' || blob.type === 'image/webp' ? blob.type : 'image/jpeg';
      const base64 = await blobToBase64(blob);

      const { data, error: fnError } = await supabase.functions.invoke<{
        coverBox?: CoverBox | null;
        error?: string;
      }>('autofill-coupon', {
        body: { images: [{ mimeType, data: base64 }], coverOnly: true },
      });

      if (fnError) {
        let friendly = 'Auto-detect could not reach Gemini right now.';
        try {
          const ctx = (fnError as { context?: Response }).context;
          if (ctx) {
            const body = (await ctx.json()) as { error?: string };
            if (body?.error) friendly = body.error;
          }
        } catch {
          // Keep friendly fallback message.
        }
        throw new Error(friendly);
      }
      if (!data?.coverBox) {
        setStatusNote('AI could not find a clear photo area — drag the corners to crop manually.');
        return;
      }

      const detected = data.coverBox;
      setAspect('free');
      setBox({
        xmin: clamp(detected.xmin, 0, 0.92),
        ymin: clamp(detected.ymin, 0, 0.92),
        xmax: clamp(detected.xmax, 0.08, 1),
        ymax: clamp(detected.ymax, 0.08, 1),
      });
      setStatusNote('Auto-cropped around the detected photo! Drag edges to fine-tune.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Auto-detect failed. Drag the corners manually.');
    } finally {
      setDetecting(false);
    }
  };

  const startDrag = (handle: DragHandle) => (event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startBox: box,
      rectW: rect.width,
      rectH: rect.height,
    };
  };

  const onDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    event.preventDefault();

    const dx = (event.clientX - drag.startX) / drag.rectW;
    const dy = (event.clientY - drag.startY) / drag.rectH;
    const s = drag.startBox;
    const lockedRatio = ASPECT_RATIOS[aspect];

    if (drag.handle === 'move') {
      const w = s.xmax - s.xmin;
      const h = s.ymax - s.ymin;
      const xmin = clamp(s.xmin + dx, 0, 1 - w);
      const ymin = clamp(s.ymin + dy, 0, 1 - h);
      setBox({ xmin, ymin, xmax: xmin + w, ymax: ymin + h });
      return;
    }

    let xmin = s.xmin;
    let ymin = s.ymin;
    let xmax = s.xmax;
    let ymax = s.ymax;

    if (drag.handle.includes('w')) xmin = clamp(s.xmin + dx, 0, s.xmax - MIN_SIZE);
    if (drag.handle.includes('e')) xmax = clamp(s.xmax + dx, s.xmin + MIN_SIZE, 1);
    if (drag.handle.includes('n')) ymin = clamp(s.ymin + dy, 0, s.ymax - MIN_SIZE);
    if (drag.handle.includes('s')) ymax = clamp(s.ymax + dy, s.ymin + MIN_SIZE, 1);

    if (lockedRatio !== null) {
      const normRatio = lockedRatio / Math.max(imgAspect, 0.01);
      if (drag.handle === 'n' || drag.handle === 's') {
        const h = ymax - ymin;
        const w = clamp(h * normRatio, MIN_SIZE, 1);
        const cx = (s.xmin + s.xmax) / 2;
        xmin = clamp(cx - w / 2, 0, 1 - w);
        xmax = xmin + w;
      } else {
        const w = xmax - xmin;
        let h = w / normRatio;
        if (drag.handle.includes('n')) {
          h = Math.min(h, s.ymax);
          ymin = s.ymax - h;
          const adjW = h * normRatio;
          if (drag.handle.includes('w')) xmin = s.xmax - adjW;
          else xmax = s.xmin + adjW;
        } else {
          h = Math.min(h, 1 - ymin);
          ymax = ymin + h;
          const adjW = h * normRatio;
          if (drag.handle.includes('w')) xmin = s.xmax - adjW;
          else xmax = s.xmin + adjW;
        }
      }
      xmin = clamp(xmin, 0, 1 - MIN_SIZE);
      ymin = clamp(ymin, 0, 1 - MIN_SIZE);
      xmax = clamp(xmax, xmin + MIN_SIZE, 1);
      ymax = clamp(ymax, ymin + MIN_SIZE, 1);
    }

    setBox({ xmin, ymin, xmax, ymax });
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer was already released.
    }
  };

  const handleSave = async () => {
    if (!signedUrl || saving) return;
    setSaving(true);
    setError(null);
    try {
      const file = await cropCoverFromUrl(signedUrl, box);
      await onSave(file);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save cropped cover.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={`Crop cover — ${brand}`}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" variant="success" onClick={() => void handleSave()} disabled={saving || !signedUrl}>
            {saving ? 'Saving crop…' : 'Save cover'}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {ASPECT_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyAspect(item.id)}
                className={[
                  'min-h-8 rounded-full border px-3 py-1 text-[12px] font-bold transition-colors',
                  aspect === item.id
                    ? 'border-tomato bg-tomato text-white'
                    : 'border-line-dark bg-paper text-ink hover:bg-cream-deep',
                ].join(' ')}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={detecting || !signedUrl}
              onClick={() => void handleAutoDetect()}
              className="min-h-8 border-marigold bg-marigold-soft px-3 py-1 text-[12px] text-[#5a3e00] hover:bg-marigold/35"
            >
              {detecting ? 'Detecting…' : 'Auto-detect'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={!signedUrl}
              onClick={() => {
                setAspect('free');
                setBox(DEFAULT_BOX);
                setStatusNote(null);
              }}
              className="min-h-8 border border-line-dark px-2.5 py-1 text-[12px] text-ink hover:bg-cream"
            >
              Reset
            </Button>
          </div>
        </div>

        {statusNote ? (
          <p className="rounded-[6px] border border-success/35 bg-success-soft px-3 py-2 text-[12px] font-medium text-ink" role="status">
            {statusNote}
          </p>
        ) : null}

        {error ? (
          <p className="rounded-[6px] border border-danger/40 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="py-10 text-center text-[14px] text-ink-muted">Loading private screenshot…</p>
        ) : signedUrl ? (
          <div className="space-y-3.5">
            {/* Interactive phone-style crop stage */}
            <div className="flex justify-center rounded-[12px] bg-[#1e1511] p-3 sm:p-4">
              <div
                ref={stageRef}
                className="relative w-fit select-none overflow-hidden rounded-[6px] touch-none"
              >
                <img
                  src={signedUrl}
                  alt="Drag corners to crop cover"
                  className="block max-h-[420px] w-auto max-w-full select-none"
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setImgAspect(img.naturalWidth / img.naturalHeight);
                    }
                  }}
                />

                {/* Crop selection box */}
                <div
                  role="presentation"
                  onPointerDown={startDrag('move')}
                  onPointerMove={onDragMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(18,12,9,0.62)]"
                  style={{
                    left: `${box.xmin * 100}%`,
                    top: `${box.ymin * 100}%`,
                    width: `${(box.xmax - box.xmin) * 100}%`,
                    height: `${(box.ymax - box.ymin) * 100}%`,
                  }}
                >
                  {/* Rule-of-thirds grid */}
                  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
                  </div>

                  {/* Corner L-bracket handles */}
                  <div
                    onPointerDown={startDrag('nw')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -left-2.5 -top-2.5 h-8 w-8 cursor-nwse-resize touch-none"
                    aria-label="Resize top-left"
                  >
                    <span className="absolute left-2 top-2 h-4 w-1 rounded-full bg-white shadow" />
                    <span className="absolute left-2 top-2 h-1 w-4 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('ne')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -right-2.5 -top-2.5 h-8 w-8 cursor-nesw-resize touch-none"
                    aria-label="Resize top-right"
                  >
                    <span className="absolute right-2 top-2 h-4 w-1 rounded-full bg-white shadow" />
                    <span className="absolute right-2 top-2 h-1 w-4 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('sw')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -bottom-2.5 -left-2.5 h-8 w-8 cursor-nesw-resize touch-none"
                    aria-label="Resize bottom-left"
                  >
                    <span className="absolute bottom-2 left-2 h-4 w-1 rounded-full bg-white shadow" />
                    <span className="absolute bottom-2 left-2 h-1 w-4 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('se')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -bottom-2.5 -right-2.5 h-8 w-8 cursor-nwse-resize touch-none"
                    aria-label="Resize bottom-right"
                  >
                    <span className="absolute bottom-2 right-2 h-4 w-1 rounded-full bg-white shadow" />
                    <span className="absolute bottom-2 right-2 h-1 w-4 rounded-full bg-white shadow" />
                  </div>

                  {/* Edge bar handles */}
                  <div
                    onPointerDown={startDrag('n')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -top-2 left-1/2 flex h-5 w-12 -translate-x-1/2 cursor-ns-resize items-center justify-center touch-none"
                    aria-label="Resize top edge"
                  >
                    <span className="h-1 w-7 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('s')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -bottom-2 left-1/2 flex h-5 w-12 -translate-x-1/2 cursor-ns-resize items-center justify-center touch-none"
                    aria-label="Resize bottom edge"
                  >
                    <span className="h-1 w-7 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('w')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -left-2 top-1/2 flex h-12 w-5 -translate-y-1/2 cursor-ew-resize items-center justify-center touch-none"
                    aria-label="Resize left edge"
                  >
                    <span className="h-7 w-1 rounded-full bg-white shadow" />
                  </div>
                  <div
                    onPointerDown={startDrag('e')}
                    onPointerMove={onDragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute -right-2 top-1/2 flex h-12 w-5 -translate-y-1/2 cursor-ew-resize items-center justify-center touch-none"
                    aria-label="Resize right edge"
                  >
                    <span className="h-7 w-1 rounded-full bg-white shadow" />
                  </div>
                </div>
              </div>
            </div>

            <p className="text-center text-[12px] text-ink-muted">
              Drag inside to move · Drag corners or edges to resize · Tap <strong>Auto-detect</strong> to snap to the photo
            </p>

            {/* Live card-cover preview */}
            {previewUrl ? (
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                  How it will look on the coupon card
                </p>
                <div className="mx-auto h-32 max-w-xs overflow-hidden rounded-[14px] border border-line-dark bg-paper shadow-xs">
                  <img src={previewUrl} alt="Card cover preview" className="h-full w-full object-cover" />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
