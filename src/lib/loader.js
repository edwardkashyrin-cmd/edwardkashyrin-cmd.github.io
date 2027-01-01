import { LOADER, LOADER_COMPAT, BUILT } from './version.js';
import { t } from './i18n.js';

const META_CACHE = 'campfire-meta';
const PROGRESS_KEY = '__campfire_install';
const RELOAD_KEY = 'campfire-sw-reload';
const MOVE_CHECK_KEY = 'campfire-loader-check';
const DAY_MS = 86400000;

export const INTEGRITY_CODES = new Set(['bad_signature', 'manifest_mismatch', 'file_mismatch', 'malformed', 'downgrade', 'test_build']);

export function swSupported() {
  return 'serviceWorker' in navigator;
}

const early = typeof window !== 'undefined' && window.__campfireLoaderWatch ? window.__campfireLoaderWatch : null;
const servedBy = early ? early.initial : typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null;
const RELEASE_COMPAT = BUILT ? LOADER_COMPAT : null;
let servedCompat = null;

export function isLoaderBehind({ servedBy: by, loader, servedCompat: sc, releaseCompat }) {
  if (!by) return false;
  if (String(by).split('?')[0].endsWith(`/${loader}`)) return false;
  return !(sc && releaseCompat && sc === releaseCompat);
}

export function loaderBehind() {
  return isLoaderBehind({ servedBy, loader: LOADER, servedCompat, releaseCompat: RELEASE_COMPAT });
}

export async function checkServedLoader() {
  return false;
}

export function isControlled() {
  return true;
}

export function askLoader(msg, { timeoutMs = 120000, onProgress = null, slowMessage = t('The update check took too long.') } = {}) {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw) return Promise.reject(new Error(t('The app is not running from its verified copy yet.')));
  return new Promise((resolve, reject) => {
    const ch = new MessageChannel();
    let timer = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reject(new Error(slowMessage)), timeoutMs);
    };
    ch.port1.onmessage = (e) => {
      if (e.data && e.data.progress) {
        arm();
        if (onProgress) onProgress(e.data.progress);
        return;
      }
      clearTimeout(timer);
      resolve(e.data);
    };
    arm();
    sw.postMessage(msg, [ch.port2]);
  });
}

export async function loaderBytes() {
  return 'same';
}

export async function loaderServed() {
  return true;
}

export async function checkMovedLoader() {
  return 'same';
}

export function registerLoader() {
  if (!navigator.serviceWorker) return Promise.resolve(null);
  return navigator.serviceWorker.register(LOADER, { scope: './', updateViaCache: 'none' }).catch(() => null);
}

export async function readInstallProgress() {
  try {
    const c = await caches.open(META_CACHE);
    const r = await c.match(new URL(PROGRESS_KEY, document.baseURI).href);
    return r ? await r.json() : null;
  } catch {
    return null;
  }
}

export function reloadOnceIntoVerifiedCopy() {
  return false;
}

export function clearReloadFlag() {
  sessionStorage.removeItem(RELOAD_KEY);
}

export async function installedButBypassed() {
  return true;
}

export async function watchLoader() {
  return;
}

export async function moveToLoader() {
  return 'current';
}
