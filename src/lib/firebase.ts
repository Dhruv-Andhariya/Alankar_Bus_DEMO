import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const logOut = () => signOut(auth);

const ADMIN_SESSION_TOKEN_KEY = 'alankar.admin.session';

export function getAdminSessionToken(): string | null {
  return typeof window === 'undefined'
    ? null
    : window.localStorage.getItem(ADMIN_SESSION_TOKEN_KEY);
}

export function saveAdminSessionToken(token: string): void {
  window.localStorage.setItem(ADMIN_SESSION_TOKEN_KEY, token);
}

export function clearAdminSessionToken(): void {
  window.localStorage.removeItem(ADMIN_SESSION_TOKEN_KEY);
}

export async function getAuthToken(): Promise<string | null> {
  await auth.authStateReady();
  const adminToken = getAdminSessionToken();
  if (adminToken) return adminToken;
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function authFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  await auth.authStateReady();
  const headers = new Headers(init.headers);
  const adminToken = getAdminSessionToken();
  const user = adminToken ? null : auth.currentUser;
  if (adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  } else if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
