/**
 * API origin. Override with NEXT_PUBLIC_API_URL; defaults to the mock API on the same host as the page,
 * so opening the app from a phone at http://<mac-ip>:3000 reaches the API at http://<mac-ip>:4000.
 * Kept apart from the session client so public pages can use it without loading session code.
 */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window === 'undefined' ? 'http://localhost:4000' : `${window.location.protocol}//${window.location.hostname}:4000`);
