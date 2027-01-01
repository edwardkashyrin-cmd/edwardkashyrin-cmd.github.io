import { t, onLanguageChange } from './lib/i18n.js';
import { applyTheme, readTheme } from './lib/theme.js';
import { h, clear } from './lib/dom.js';
import { getPrefs } from './lib/store.js';
import { listWallets, initialWallet, loadPrefs, savePrefs, scopeTo, forgetStoredBalances, nameOf, migrateTrust } from './lib/wallets.js';
import { setScopeOpen } from './lib/wallet_scope.js';
import { wallet } from './lib/wallet.js';
import { backendKind, closeSparkCache } from './lib/chain.js';
import { startOpenWallet, markSetupDone, noteFirstSync } from './lib/session.js';
import { updates, takeJustUpdated } from './lib/update.js';
import { installBack } from './lib/back.js';
import { navHistory } from './lib/nav.js';
import { swSupported, isControlled, clearReloadFlag, installedButBypassed, watchLoader, loaderBehind } from './lib/loader.js';
import { refreshPersistence } from './lib/storage.js';
import { reconcileOwnServer } from './lib/servers.js';
import { BUILT, APP_VERSION } from './lib/version.js';
import { sharedHost } from './lib/shared_host.js';
import { toast, canAutofocus, tabbar } from './lib/ui.js';
import { releasePayments } from './lib/payment_flight.js';
import { oneTab } from './lib/one_tab.js';
import { lockStep, IN_FLIGHT_RETRY_MS, waitForPayment } from './lib/auto_lock.js';

const WAIT_FOR_PAYMENT = new Set(['manual', 'switch', 'server']);

import welcome from './screens/welcome.js';
import backup from './screens/backup.js';
import confirmWords from './screens/confirm_words.js';
import restore from './screens/restore.js';
import restoreFile from './screens/restore_file.js';
import setPassword from './screens/set_password.js';
import passkeySetup from './screens/passkey_setup.js';
import ipNotice from './screens/ip_notice.js';
import unlock from './screens/unlock.js';
import home from './screens/home.js';
import send from './screens/send.js';
import review from './screens/review.js';
import txStatus from './screens/tx_status.js';
import receive from './screens/receive.js';
import addresses from './screens/addresses.js';
import privatize, { makePublic } from './screens/privatize.js';
import activity from './screens/activity.js';
import settings from './screens/settings.js';
import servers from './screens/servers.js';
import rescan from './screens/rescan.js';
import viewKey from './screens/view_key.js';
import names from './screens/names.js';
import nameRegister from './screens/name_register.js';
import watch from './screens/watch.js';
import coins from './screens/coins.js';
import masternodes from './screens/masternodes.js';
import bridge from './screens/bridge.js';
import changePassword from './screens/change_password.js';
import about from './screens/about.js';
import deleteWallet from './screens/delete_wallet.js';
import problem from './screens/problem.js';
import install from './screens/install.js';
import contacts from './screens/contacts.js';
import { ETH_SCREENS } from './screens/eth_screens.js';
import { BUY_SCREENS } from './screens/buy_screens.js';
import { SELL_SCREENS } from './screens/sell_screens.js';
import { installPaymentNotices } from './screens/payment_notices.js';
import { installKeepAwake, keepingAwake } from './lib/keep_awake.js';
import notifications from './screens/notifications.js';
import walletsScreen from './screens/wallets.js';
import addWallet from './screens/add_wallet.js';
import { otherTab, movedTab } from './screens/one_tab.js';

applyTheme(readTheme());

const SCREENS = {
  welcome, watch, backup, confirmWords, restore, restoreFile, setPassword, passkeySetup, ipNotice, unlock,
  home, send, review, txStatus, receive, addresses, privatize, makePublic, bridge, activity, settings, servers, rescan, viewKey, names, nameRegister, coins, masternodes, changePassword, about, deleteWallet, problem, install,
  contacts, notifications,
  ...ETH_SCREENS,
  ...BUY_SCREENS,
  ...SELL_SCREENS,
  wallets: walletsScreen,
  addWallet,
  otherTab,
  movedTab,
};
const SETTINGS_SCREENS = new Set(['servers', 'rescan', 'viewKey', 'names', 'nameRegister', 'coins', 'masternodes', 'changePassword', 'deleteWallet', 'notifications', 'wallets', 'backup']);
const SECTION_OF = { contacts: 'contacts', about: 'about', activity: 'activity' };
const NEEDS_WALLET = new Set(['wallets', 'home', 'send', 'review', 'txStatus', 'receive', 'addresses', 'privatize', 'makePublic', 'bridge', 'activity', 'settings', 'servers', 'rescan', 'viewKey', 'names', 'nameRegister', 'coins', 'masternodes', 'changePassword', 'about', 'contacts', 'notifications', ...Object.keys(ETH_SCREENS), ...Object.keys(BUY_SCREENS), ...Object.keys(SELL_SCREENS)]);

const root = document.getElementById('app');
export const app = {
  prefs: null,
  _record: null,
  _dbPass: null,
  get record() {
    return this._record;
  },
  set record(r) {
    this._record = r || null;
    scopeTo(this._record);
  },
  get dbPass() {
    return this._dbPass;
  },
  set dbPass(v) {
    this._dbPass = v || null;
    setScopeOpen(Boolean(this._dbPass));
  },
  setup: null,
  current: null,
  currentName: null,
  params: null,
  lastActivity: Date.now(),
  hiddenAt: null,
  wallet,
  updates,
  persisted: null,
  lockHooks: new Set(),
  nav: navHistory(),

  runLockHooks() {
    for (const f of this.lockHooks) {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    }
  },

  go(name, params = {}, opts = {}) {
    if (!SCREENS[name]) throw new Error(t('no screen {name}', { name }));
    if (this.intrusion) {
      name = 'problem';
      params = { kind: 'tripwire', detail: this.intrusion };
    } else {
      const tab = oneTab();
      if (tab.spent && name !== 'movedTab') {
        name = 'movedTab';
        params = { how: tab.how };
      } else if (!tab.spent && (tab.state === 'busy' || tab.state === 'asking') && name !== 'otherTab') name = 'otherTab';
    }
    if (NEEDS_WALLET.has(name) && !this.dbPass) name = this.record ? 'unlock' : 'welcome';
    this.nav.move(this.currentName ? { name: this.currentName, params: this.params } : null, { name, params }, opts);
    if (this.current && this.current.destroy) {
      try {
        this.current.destroy();
      } catch (e) {
        console.error(e);
      }
    }
    document.querySelectorAll('.overlay').forEach((o) => {
      o.dispatchEvent(new Event('campfire:dismiss'));
      o.remove();
    });
    clear(root);
    this.currentName = name;
    this.params = params;
    const r = SCREENS[name](this, params) || {};
    this.current = r;
    const el = r.el || r;
    if (NEEDS_WALLET.has(name) && el.classList && el.classList.contains('screen') && !el.classList.contains('has-tabs')) {
      el.classList.add('has-tabs');
      el.appendChild(tabbar(this, SECTION_OF[name] || (SETTINGS_SCREENS.has(name) ? 'settings' : 'home')));
    }
    root.appendChild(el);
    root.dataset.screen = name;
    window.scrollTo(0, 0);
    const focus = root.querySelector('[data-autofocus]');
    if (focus && canAutofocus()) focus.focus();
  },

  has(name) {
    return Object.prototype.hasOwnProperty.call(SCREENS, name);
  },

  back(fallback = 'home', fallbackParams = {}) {
    const item = this.nav.backTarget(fallback, fallbackParams);
    return this.go(item.name, item.params, item.opts);
  },

  async setPrefs(patch) {
    this.prefs = await savePrefs(this.record, patch);
    return this.prefs;
  },

  async openWallet({ go = true } = {}) {
    try {
      await startOpenWallet(this);
    } catch (e) {
      console.error('[campfire] start', e);
      this.dbPass = null;
      this.nav.clear();
      this.runLockHooks();
      await wallet.stop().catch(() => {});
      this.go('unlock', { reason: 'failed', error: String((e && e.message) || e) });
      return false;
    }
    if (!this.record.setupDone) await markSetupDone(this);
    if (go) this.go('home', {}, { reset: true });
    return true;
  },

  async lock(reason, { beforeUnlock = null, params = {} } = {}) {
    if (WAIT_FOR_PAYMENT.has(reason) && wallet.paymentUnderWay()) {
      if (this._lockWaiting) return this._lockWaiting;
      toast(t('Your payment is still being sent. Firo PWA locks as soon as it has left.'), 6000);
      this._lockWaiting = waitForPayment(() => wallet.paymentUnderWay());
      try {
        await this._lockWaiting;
      } finally {
        this._lockWaiting = null;
      }
    }
    const wasOpen = Boolean(this.dbPass);
    this.dbPass = null;
    if (this.setup) this.setup = null;
    this.nav.clear();
    this.runLockHooks();
    await wallet.stop();
    releasePayments();
    this.sendDraft = null;
    this.uniDraft = null;
    this.bscSwapDraft = null;
    document.querySelectorAll('.toast').forEach((item) => item.remove());
    if (beforeUnlock) await beforeUnlock();
    if (wasOpen || this.currentName !== 'unlock') this.go('unlock', { ...params, reason });
  },

  async intruded(reason) {
    if (this.intrusion) return;
    this.intrusion = reason || 'unsigned code';
    console.warn('[campfire] tripwire:', this.intrusion);
    this.dbPass = null;
    this.setup = null;
    this.nav.clear();
    this.runLockHooks();
    this.go('problem', { kind: 'tripwire', detail: this.intrusion });
    await wallet.stop().catch(() => {});
  },

  async letGoToOtherTab() {
    this.dbPass = null;
    this.setup = null;
    this.nav.clear();
    this.runLockHooks();
    await wallet.stop().catch((e) => console.warn('[campfire] stopping for the other tab', e && e.message));
    await closeSparkCache().catch(() => {});
  },

  leftForOtherTab(how) {
    if (how === 'away') return location.reload();
    this.dbPass = null;
    this.setup = null;
    if (how !== 'handed') {
      this.nav.clear();
      this.runLockHooks();
      wallet.stop().catch(() => {});
    }
    if (!this.intrusion) this.go('movedTab', { how });
  },

  touch() {
    this.lastActivity = Date.now();
  },

  autoLockMs() {
    return (Number(this.prefs && this.prefs.autoLockMin) || 5) * 60000;
  },
};
oneTab().onLetGo(() => app.letGoToOtherTab());
oneTab().onLeft((how) => app.leftForOtherTab(how));

installPaymentNotices(app);
installKeepAwake(app, wallet);

wallet.onChange((s) => {
  if (app.dbPass && app.record && app.record.newWallet && app.record.birthday == null && s.sync.state === 'synced' && wallet.run && wallet.run.walletId === app.record.id) noteFirstSync(app, s.sync.height).catch(() => {});
});

window.addEventListener('pointerdown', () => app.touch(), { passive: true });
window.addEventListener('keydown', () => app.touch(), { passive: true });
let hiddenLock = null;
let waitingSince = null;
let lockOwed = false;
const lockIfIdle = () => {
  if (!app.dbPass) {
    waitingSince = null;
    lockOwed = false;
    return;
  }
  if (!lockOwed && keepingAwake()) app.touch();
  const now = Date.now();
  const since = document.visibilityState === 'visible' ? app.lastActivity : app.hiddenAt || app.lastActivity;
  const step = lockStep({ due: lockOwed || now - since >= app.autoLockMs(), inFlight: wallet.paymentUnderWay(), waitingSince, now });
  if (step === 'wait') {
    if (waitingSince === null) waitingSince = now;
    clearTimeout(hiddenLock);
    hiddenLock = setTimeout(lockIfIdle, IN_FLIGHT_RETRY_MS);
    return;
  }
  waitingSince = null;
  if (step === 'lock') {
    lockOwed = false;
    app.lock('timeout');
  }
};
document.addEventListener('visibilitychange', () => {
  clearTimeout(hiddenLock);
  hiddenLock = null;
  if (document.visibilityState === 'hidden') {
    app.hiddenAt = Date.now();
    hiddenLock = setTimeout(lockIfIdle, app.autoLockMs() + 50);
  } else {
    if (app.hiddenAt && app.dbPass && Date.now() - app.hiddenAt >= app.autoLockMs()) {
      lockOwed = true;
      lockIfIdle();
    }
    app.hiddenAt = null;
    app.touch();
  }
});
setInterval(lockIfIdle, 15000);

export function browserSupport(g = globalThis) {
  const problems = [];
  if (!g.crypto || !g.crypto.subtle) problems.push(t('WebCrypto (a secure https:// page)'));
  if (!g.indexedDB) problems.push(t('IndexedDB storage'));
  if (typeof g.WebSocket !== 'function') problems.push('WebSockets');
  if (typeof g.BigInt !== 'function') problems.push('BigInt');
  return { ok: problems.length === 0, problems };
}

async function boot() {
  return app.continueBoot();
}

app.continueBoot = async function continueBoot() {
  const sup = browserSupport();
  if (!sup.ok) {
    return app.go('problem', { kind: 'unsupported', detail: sup.problems });
  }
  const tab = await oneTab().claim();
  if (tab === 'busy') return app.go('otherTab');
  if (tab === 'gone') return app.go('movedTab', { how: oneTab().how });
  app.prefs = await getPrefs();
  if (BUILT && (await reconcileOwnServer(app))) return;
  await migrateTrust().catch(() => {});
  app.record = initialWallet(await listWallets(), app.prefs);
  app.prefs = await loadPrefs(app.record);
  forgetStoredBalances().catch(() => {});
  refreshPersistence(app, { request: Boolean(app.record) });
  backendKind().then((k) => k === 'fake' && console.info('[campfire] engine: the stand-in (lib/backend_fake.js); no network, no real funds'));

  const updated = takeJustUpdated(APP_VERSION);
  app.go(app.record ? 'unlock' : 'welcome', updated ? { updated } : {});
  if (updated && !app.record) toast(updated, 6000);
};

app.bscNote = function bscNote() {
  if (app.bscNoteOpening || app.bscNoteShown) return;
  app.bscNoteOpening = import('./screens/eth_server_note.js')
    .then((m) => m.showBscServerNote(app))
    .catch((e) => console.warn('[campfire] BNB Chain server note', e && e.message))
    .finally(() => {
      app.bscNoteOpening = null;
    });
};

installBack(app);

const REDRAWN_ON_LANGUAGE = new Set(['welcome', 'settings']);
onLanguageChange(() => {
  if (!app.currentName || app.intrusion || !REDRAWN_ON_LANGUAGE.has(app.currentName)) return;
  if (document.querySelector('.overlay')) return;
  const y = window.scrollY;
  const active = document.activeElement;
  const testid = active && active.dataset ? active.dataset.testid : null;
  const top = testid ? active.getBoundingClientRect().top : null;
  app.go(app.currentName, app.params, { replace: true });
  window.scrollTo(0, y);
  const again = testid ? root.querySelector(`[data-testid="${CSS.escape(testid)}"]`) : null;
  if (!again) return;
  if (typeof again.focus === 'function') again.focus({ preventScroll: true });
  const keep = () => again.isConnected && window.scrollBy(0, again.getBoundingClientRect().top - top);
  keep();
  for (const ms of) setTimeout(keep, ms);
});

boot().catch((e) => {
  console.error(e);
  clear(root);
  root.appendChild(h('main', { class: 'screen' }, h('div', { class: 'content' }, h('h2', { class: 'title', text: t('Firo PWA could not start') }), h('p', { class: 'lead', text: String(e && e.message) }), h('button', { class: 'btn btn-primary', onclick: () => location.reload() }, t('Reload')))));
});

window.__campfire = Object.freeze({
  screen: () => app.currentName,
  backStack: () => app.nav.names(),
  sync: () => wallet.state.sync,
  height: () => (wallet.state.tip ? wallet.state.tip.height : null),
  connected: () => wallet.state.connected,
  server: () => wallet.state.server,
  balance: () => ({ private: { available: String(wallet.state.balance.private.available), pending: String(wallet.state.balance.private.pending) }, public: { available: String(wallet.state.balance.public.available), pending: String(wallet.state.balance.public.pending) } }),
  txs: () => wallet.state.txs.map((tx) => ({ txid: tx.txid, kind: tx.kind, direction: tx.direction, amount: String(tx.amount), fee: String(tx.fee), confirmations: tx.confirmations, memo: tx.memo })),
  receive: () => ({ ...wallet.state.receive }),
  engine: () => backendKind(),
  version: () => (updates.available ? { available: updates.available.version } : null),
  oneTab: () => ({ state: oneTab().state, how: oneTab().how, mode: oneTab().mode, spent: oneTab().spent, clientId: oneTab().clientId }),
  writeProbe: async (walletId) => {
    const { rawStore } = await import('./lib/store.js');
    const { openWalletStore } = await import('./lib/wallet_store.js');
    const tryIt = (f) => f().then(() => 'ok', (e) => (e && e.code) || String(e));
    const ws = openWalletStore(walletId);
    const key = (await ws.keys(''))[0];
    const out = { app: await tryIt(async () => rawStore.set('prefs', await rawStore.get('prefs'))), engine: await tryIt(async () => ws.put(key, await ws.get(key))) };
    await ws.close();
    return out;
  },
  intrusion: () => app.intrusion || null,
  running: () => Boolean(wallet.session),
  persisted: () => app.persisted,
  loaderBehind: () => loaderBehind(),
  go: (name, params) => app.go(name, params),
  classify: (text) => wallet.classifyAddress(text),
  wallets: async () => (await listWallets()).map((r) => ({ id: r.id, name: nameOf(r), slot0: Boolean(r.slot0), selected: Boolean(app.record && app.record.id === r.id), open: Boolean(app.dbPass && app.record && app.record.id === r.id), running: Boolean(wallet.run && wallet.run.walletId === r.id), restored: Boolean(r.restored), words: r.words, passkey: Boolean(r.envelopes && r.envelopes.passkey) })),
  record: () => (app.record ? { restored: Boolean(app.record.restored), words: app.record.words, passphrase: Boolean(app.record.passphrase), birthday: app.record.birthday, setupDone: Boolean(app.record.setupDone), passkey: Boolean(app.record.envelopes && app.record.envelopes.passkey) } : null),
});
