
/**
 * Product demo video shown on the freelancer dashboard ("Watch Product Demo").
 *
 * Video is configured through Vite environment variables.
 */

const env = import.meta.env as Record<string, string | undefined>;

const read = (key: string): string => (env[key] ?? '').trim();

const DEFAULT_YOUTUBE_URL =
  'https://youtu.be/pmLdO1dK_KI?si=WklC7yKKyCswGRq6';

const DEFAULT_YOUTUBE_POSTER =
  'https://img.youtube.com/vi/pmLdO1dK_KI/hqdefault.jpg';

export const DEMO_VIDEO = {
  url: read('VITE_DEMO_VIDEO_URL') || DEFAULT_YOUTUBE_URL,
  poster: read('VITE_DEMO_VIDEO_POSTER') || DEFAULT_YOUTUBE_POSTER,
  captions: read('VITE_DEMO_VIDEO_CAPTIONS'),
  duration: read('VITE_DEMO_VIDEO_DURATION'),
} as const;

export const DEMO_VIDEO_CONFIGURED = DEMO_VIDEO.url.length > 0;
