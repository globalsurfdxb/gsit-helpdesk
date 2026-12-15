import { createApiClient } from '@helpdesk/api';
import { API_URL } from './api-url';

export { API_URL };

const TOKEN_KEY = 'helpdesk.session';
type Listener = () => void;
const listeners = new Set<Listener>();

/** Session token in localStorage, observable so the app reacts to sign-in/out (also across tabs). */
export const session = {
  get(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(TOKEN_KEY);
  },
  set(token: string) {
    window.localStorage.setItem(TOKEN_KEY, token);
    listeners.forEach((l) => l());
  },
  clear() {
    window.localStorage.removeItem(TOKEN_KEY);
    listeners.forEach((l) => l());
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => e.key === TOKEN_KEY && listener();
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  },
};

export const api = createApiClient({
  baseUrl: API_URL,
  getToken: session.get,
  // An expired or revoked session signs the agent out everywhere
  onUnauthorized: () => session.get() && session.clear(),
});

/** Absolute URL for a file path returned by the API (attachments, signature images). */
export const fileUrl = (path: string) => `${API_URL}${path}`;
