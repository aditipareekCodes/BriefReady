import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Clock, PauseCircle, Search, UserRound } from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import type { TranscriptSegment } from '../../types/meetings';

interface TranscriptViewerProps {
  segments: TranscriptSegment[];
  rawTranscript: string;
  hasTimestamps: boolean;
  focusSegmentId: string | null;
  focusQuote: string | null;
  focusNonce: number;
  /** Live capture: keep the newest phrase in view and show what the recogniser is still hearing. */
  live?: boolean;
  interim?: string;
  /** Mark stretches with no captured speech (pauses or silence) between timestamped phrases. */
  showGaps?: boolean;
}

/** Minimum silence between two captured phrases that is shown as a gap. */
const GAP_SECONDS = 60;

function formatGap(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds));
  const h = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return h > 0 ? [h, m, s].join(':') : [m, s].join(':');
}

function highlight(text: string, needle: string, className: string): ReactNode {
  const n = needle.trim();
  if (!n) return text;
  const idx = text.toLowerCase().indexOf(n.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className={className}>{text.slice(idx, idx + n.length)}</mark>
      {text.slice(idx + n.length)}
    </>
  );
}

export function TranscriptViewer({
  segments,
  rawTranscript,
  hasTimestamps,
  focusSegmentId,
  focusQuote,
  focusNonce,
  live = false,
  interim = '',
  showGaps = false,
}: TranscriptViewerProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const listRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) => s.text.toLowerCase().includes(q) || (s.speaker ?? '').toLowerCase().includes(q)
    );
  }, [segments, query]);

  useEffect(() => {
    if (!focusSegmentId) return;
    let scrollHandle = 0;
    const handle = window.setTimeout(() => {
      // Leave raw/search mode so the focused segment is rendered, then scroll to it.
      setShowRaw(false);
      setQuery('');
      scrollHandle = window.setTimeout(() => {
        refs.current[focusSegmentId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }, 0);
    return () => {
      window.clearTimeout(handle);
      window.clearTimeout(scrollHandle);
    };
  }, [focusSegmentId, focusNonce]);

  // While live, follow the growing transcript unless the reader scrolled up to look at something.
  useEffect(() => {
    if (!live || !stickToBottomRef.current || query.trim() || showRaw) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [live, segments.length, interim, query, showRaw]);

  const gapBefore = (index: number): number | null => {
    if (!showGaps || query.trim() || index === 0) return null;
    const prev = filtered[index - 1];
    const cur = filtered[index];
    if (typeof prev?.startSeconds !== 'number' || typeof cur?.startSeconds !== 'number') return null;
    const gap = cur.startSeconds - prev.startSeconds;
    return gap >= GAP_SECONDS ? gap : null;
  };

  return (
    <div className="rounded-xl bg-white border border-[#d5daf0] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#171b3c]">{t('meetings.wsTranscriptTitle')}</h3>
        <Button size="sm" variant="ghost" onClick={() => setShowRaw((v) => !v)}>
          {showRaw ? t('meetings.wsShowSegments') : t('meetings.wsShowRaw')}
        </Button>
      </div>

      {!hasTimestamps && (
        <p className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-3 py-2 text-[12.5px] text-[#9E6814]">
          {t('meetings.wsNoTimestampsBanner')}
        </p>
      )}

      {showRaw ? (
        <pre className="max-h-[480px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 text-[13px] text-[#171b3c] font-mono">
          {rawTranscript}
        </pre>
      ) : (
        <>
          <div className="relative">
            <Search className="h-4 w-4 text-[#66708f] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('meetings.wsSearch')}
              aria-label={t('meetings.wsSearch')}
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
          </div>
          {query.trim() && (
            <div className="text-[12px] text-[#66708f]">{t('meetings.wsMatches', { count: filtered.length })}</div>
          )}
          <div
            ref={listRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            }}
            className="max-h-[480px] overflow-y-auto space-y-1.5 pr-1"
            aria-live={live ? 'polite' : undefined}
          >
            {live && segments.length === 0 && !interim && (
              <p className="text-[13px] text-[#66708f]">{t('meetings.liveTranscriptEmpty')}</p>
            )}
            {filtered.map((seg, index) => {
              const focused = seg.id === focusSegmentId;
              const gap = gapBefore(index);
              return (
                <div key={seg.id}>
                {gap !== null && (
                  <div className="flex items-center gap-2 py-1 text-[12px] text-[#66708f]">
                    <span className="h-px flex-1 bg-[#e6e9f7]" />
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>{t('meetings.wsGap', { duration: formatGap(gap) })}</span>
                    <span className="h-px flex-1 bg-[#e6e9f7]" />
                  </div>
                )}
                <div
                  ref={(el) => {
                    refs.current[seg.id] = el;
                  }}
                  className={`rounded-lg border px-3 py-2 transition-colors ${
                    focused ? 'border-[#7769d8] bg-[#eef1ff]/75 ring-2 ring-[#7769d8]' : 'border-[#e6e9f7] bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#66708f]">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3" />
                      {seg.hasTimestamp ? seg.timestampLabel : t('meetings.wsTimestampUnavailable')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3 w-3" />
                      {seg.speaker ? (
                        <strong className="text-[#171b3c] font-semibold">{seg.speaker}</strong>
                      ) : (
                        t('meetings.wsSpeakerUnknown')
                      )}
                    </span>
                  </div>
                  <p className="text-[13.5px] text-[#171b3c] mt-1 leading-relaxed">
                    {focused && focusQuote
                      ? highlight(seg.text, focusQuote, 'bg-[#ece9ff] text-[#4e44a6] border border-[#c8c4f5] rounded px-1')
                      : query.trim()
                      ? highlight(seg.text, query, 'bg-[#FDF5E8] text-[#171b3c] rounded px-0.5')
                      : seg.text}
                  </p>
                </div>
                </div>
              );
            })}
            {live && interim && (
              <p className="rounded-lg border border-dashed border-[#d5daf0] px-3 py-2 text-[13px] text-[#66708f] italic">
                {t('meetings.liveHearing', { text: interim })}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
