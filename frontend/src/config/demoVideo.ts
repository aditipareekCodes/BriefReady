/**
 * Product demo video shown on the freelancer dashboard ("Watch Product Demo").
 *
 * Everything is configured through Vite env variables so the video can live outside the repository
 * (large media should not be committed). When VITE_DEMO_VIDEO_URL is empty the dashboard shows a
 * small "coming soon" note instead of a player, so there is never a broken video element.
 *
 *   VITE_DEMO_VIDEO_URL       MP4 URL, e.g. /demo/BriefReady_Product_Demo.mp4 (local) or a CDN URL (production)
 *   VITE_DEMO_VIDEO_POSTER    Thumbnail image URL (optional)
 *   VITE_DEMO_VIDEO_CAPTIONS  WebVTT captions URL (optional, English)
 *   VITE_DEMO_VIDEO_DURATION  Display duration, e.g. "6:30" (optional)
 */
const env = import.meta.env as Record<string, string | undefined>;

const read = (key: string): string => (env[key] ?? '').trim();

export const DEMO_VIDEO = {
  url: read('VITE_DEMO_VIDEO_URL'),
  poster: read('VITE_DEMO_VIDEO_POSTER'),
  captions: read('VITE_DEMO_VIDEO_CAPTIONS'),
  duration: read('VITE_DEMO_VIDEO_DURATION'),
} as const;

export const DEMO_VIDEO_CONFIGURED = DEMO_VIDEO.url.length > 0;
