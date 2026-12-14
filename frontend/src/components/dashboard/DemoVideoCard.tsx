
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, ExternalLink, PlayCircle, X } from 'lucide-react';
import { Card } from '../ui/Card';
import { DEMO_VIDEO, DEMO_VIDEO_CONFIGURED } from '../../config/demoVideo';
import { useI18n } from '../../i18n';

const YOUTUBE_URL = 'https://youtu.be/pmLdO1dK_KI?si=WklC7yKKyCswGRq6';
const YOUTUBE_EMBED_URL = 'https://www.youtube.com/embed/pmLdO1dK_KI?autoplay=1';

/**
 * "Watch Product Demo" card for the dashboard.
 * The video element is only mounted when the modal is opened.
 */
export function DemoVideoCard({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }

      if (e.key !== 'Tab' || !dialogRef.current) return;

      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button, video, [href], [tabindex]:not([tabindex="-1"])'
      );

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  return (
    <section
      aria-label={t('dashboard.demoTitle')}
      data-demo-video
      className={className}
    >
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 relative bg-gradient-to-br from-[#26264f] to-[#5148a9] aspect-video">
            {DEMO_VIDEO_CONFIGURED && DEMO_VIDEO.poster && (
              <img
                src={DEMO_VIDEO.poster}
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}

            {DEMO_VIDEO_CONFIGURED ? (
              <button
                ref={triggerRef}
                type="button"
                onClick={() => setOpen(true)}
                aria-label={
                  DEMO_VIDEO.duration
                    ? t('dashboard.demoPlayWithDuration', {
                        duration: DEMO_VIDEO.duration,
                      })
                    : t('dashboard.demoPlay')
                }
                aria-haspopup="dialog"
                className="group absolute inset-0 flex items-center justify-center bg-[#171b3c]/25 hover:bg-[#171b3c]/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#c9f26b] transition-colors cursor-pointer"
              >
                <span className="h-14 w-14 rounded-full bg-white/95 text-[#5148a9] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                  <PlayCircle className="h-8 w-8" aria-hidden="true" />
                </span>
              </button>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-[#d5d0ff]">
                <PlayCircle className="h-10 w-10 opacity-60" aria-hidden="true" />
              </div>
            )}

            {DEMO_VIDEO_CONFIGURED && DEMO_VIDEO.duration && (
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-[#171b3c]/80 px-2 py-0.5 text-[11.5px] font-semibold text-white pointer-events-none">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {DEMO_VIDEO.duration}
              </span>
            )}
          </div>

          <div className="md:col-span-7 p-5 flex flex-col justify-center gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#5148a9]">
              {t('dashboard.demoEyebrow')}
            </span>

            <h2 className="text-[17px] font-semibold text-[#171b3c]">
              {t('dashboard.demoTitle')}
            </h2>

            <p className="text-[13px] text-[#66708f] leading-relaxed">
              {DEMO_VIDEO_CONFIGURED
                ? t('dashboard.demoDescription')
                : t('dashboard.demoUnavailable')}
            </p>

            {DEMO_VIDEO_CONFIGURED && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  aria-haspopup="dialog"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5148a9] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#433a96] transition-colors cursor-pointer"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  {t('dashboard.demoWatch')}
                </button>

                <a
                  href={YOUTUBE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e9f7] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#171b3c] hover:bg-[#f6f7fc] transition-colors"
                >
                  YouTube Tutorial
                  <ExternalLink
                    className="h-3.5 w-3.5 text-[#66708f]"
                    aria-hidden="true"
                  />
                </a>
              </div>
            )}
          </div>
        </div>

        {open &&
          createPortal(
            <div
              className="fixed inset-0 z-[120] flex items-center justify-center bg-[#0d0f24]/80 p-3 sm:p-6"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) close();
              }}
            >
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={descId}
                className="w-full max-w-5xl rounded-2xl bg-[#171b3c] shadow-2xl overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
                  <div className="min-w-0">
                    <h2
                      id={titleId}
                      className="text-[15px] font-semibold text-white truncate"
                    >
                      {t('dashboard.demoTitle')}
                    </h2>

                    <p
                      id={descId}
                      className="text-[12px] text-[#b9bfe0] truncate"
                    >
                      {DEMO_VIDEO.captions
                        ? t('dashboard.demoCaptionsHint')
                        : t('dashboard.demoControlsHint')}
                    </p>
                  </div>

                  <button
                    ref={closeRef}
                    type="button"
                    onClick={close}
                    aria-label={t('dashboard.demoClose')}
                    className="h-9 w-9 shrink-0 rounded-lg flex items-center justify-center text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f26b] cursor-pointer"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {/(youtu\.be|youtube\.com)/i.test(DEMO_VIDEO.url) ? (
                  <div className="aspect-video w-full bg-black">
                    <iframe
                      src={YOUTUBE_EMBED_URL}
                      title={t('dashboard.demoTitle')}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full"
                    />
                  </div>
                ) : (
                  <video
                    className="block w-full max-h-[78vh] bg-black"
                    controls
                    playsInline
                    preload="none"
                    poster={DEMO_VIDEO.poster || undefined}
                    crossOrigin={
                      DEMO_VIDEO.captions &&
                      /^https?:/i.test(DEMO_VIDEO.captions)
                        ? 'anonymous'
                        : undefined
                    }
                  >
                    <source src={DEMO_VIDEO.url} type="video/mp4" />

                    {DEMO_VIDEO.captions && (
                      <track
                        kind="captions"
                        src={DEMO_VIDEO.captions}
                        srcLang="en"
                        label="English"
                      />
                    )}

                    {t('dashboard.demoUnsupported')}
                  </video>
                )}
              </div>
            </div>,
            document.body
          )}
      </Card>
    </section>
  );
}
