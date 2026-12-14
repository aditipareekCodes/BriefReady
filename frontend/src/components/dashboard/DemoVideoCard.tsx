import { Clock, ExternalLink, PlayCircle } from 'lucide-react';
import { Card } from '../ui/Card';
import { DEMO_VIDEO, DEMO_VIDEO_CONFIGURED } from '../../config/demoVideo';
import { useI18n } from '../../i18n';

const YOUTUBE_URL = 'https://youtu.be/pmLdO1dK_KI?si=WklC7yKKyCswGRq6';

/**
 * "Watch Product Demo" card for the dashboard.
 */
export function DemoVideoCard({ className = '' }: { className?: string }) {
  const { t } = useI18n();

  return (
    <section
      aria-label={t('dashboard.demoTitle')}
      data-demo-video
      className={className}
    >
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 relative overflow-hidden w-full bg-gradient-to-br from-[#26264f] to-[#5148a9] aspect-video md:aspect-auto md:min-h-[200px]">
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
              <a
                href={YOUTUBE_URL}
                target="_blank"
                rel="noreferrer"
                aria-label={
                  DEMO_VIDEO.duration
                    ? t('dashboard.demoPlayWithDuration', {
                        duration: DEMO_VIDEO.duration,
                      })
                    : t('dashboard.demoPlay')
                }
                className="group absolute inset-0 flex items-center justify-center bg-[#171b3c]/25 hover:bg-[#171b3c]/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#c9f26b] transition-colors cursor-pointer"
              >
                <span className="h-14 w-14 rounded-full bg-white/95 text-[#5148a9] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                  <PlayCircle className="h-8 w-8" aria-hidden="true" />
                </span>
              </a>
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

          <div className="md:col-span-7 min-w-0 p-5 flex flex-col justify-center gap-2">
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
                <a
                  href={YOUTUBE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5148a9] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#433a96] transition-colors cursor-pointer"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  {t('dashboard.demoWatch')}
                </a>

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
      </Card>
    </section>
  );
}
