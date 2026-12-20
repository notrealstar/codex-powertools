import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import {
  createAccountVault,
  defaultLegacyAuthPaths,
  parseAuthJson,
  sanitizeWindow
} from './account-vault.mjs';
import {
  detectLocalProxies,
  inspectProxyRuntime,
  loadProxyConfig,
  probeProxyConnectivity,
  proxyEnvPatch,
  saveProxyConfig
} from './proxy.mjs';

const ALLOWED_AUTH_ORIGINS = new Set([
  'https://auth.openai.com',
  'https://chatgpt.com',
  'https://auth0.openai.com'
]);

const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const MIN_MANUAL_REFRESH_GAP_MS = 4000;

export function browserUrl(raw) {
  const url = new URL(raw);
  if (!ALLOWED_AUTH_ORIGINS.has(url.origin) || url.username || url.password) {
    throw Error('origin');
  }
  return url.href;
}

function openBrowser(url) {
  if (process.platform === 'darwin') {
    return new Promise((resolve, reject) => {
      const child = spawn('/usr/bin/open', [url], { stdio: 'ignore' });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? resolve() : reject(Error('browser')));
    });
  }
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const ps = spawn(
    exe,
    ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference="Stop"; Start-Process -FilePath ([Console]::ReadLine())'],
    { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }
  );
  ps.stdin.on('error', () => {});
  ps.stdin.end(url + '\n');
  return new Promise((resolve, reject) => {
    ps.once('error', reject);
    ps.once('exit', code => code === 0 ? resolve() : reject(Error('browser')));
  });
}

export function loginResult(params) {
  if (params?.success === true) return true;
  const errText = String(params?.error ?? '');
  if (/token_exchange_failed|token exchange failed|error sending request for url/i.test(errText)) {
    return 'exchangeFailed';
  }
  return false;
}

export function extractRateLimitSummary(data) {
  if (!data || typeof data !== 'object') return null;
  const bucket = data.rateLimitsByLimitId?.codex ?? data.rateLimits ?? data;
  if (!bucket || typeof bucket !== 'object') return null;
  const windows = [bucket.primary, bucket.secondary].filter(Boolean);
  const rawFive = windows.find(w => Number(w.windowDurationMins ?? w.window_minutes) === 300) ?? null;
  const rawWeek = windows.find(w => Number(w.windowDurationMins ?? w.window_minutes) === 10080) ?? null;
  const five = sanitizeWindow(rawFive);
  const week = sanitizeWindow(rawWeek);
  const plan = typeof bucket.planType === 'string' && bucket.planType ? bucket.planType.toLowerCase() : undefined;
  const ordinaryUsageAllowed = typeof data.ordinaryUsageAllowed === 'boolean' ? data.ordinaryUsageAllowed : undefined;
  return { five, week, plan, ordinaryUsageAllowed };
}

export function connect(home, binary, signal, proxyConfig = null) {
  const env = { ...process.env, CODEX_HOME: home };
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;
  if (proxyConfig?.enabled && proxyConfig.url) {
    Object.assign(env, proxyEnvPatch(proxyConfig));
  }
  const args = [
    'app-server',
    '--listen', 'stdio://',
    '-c', 'web_search="disabled"',
    '-c', 'mcp_servers={}',
    '-c', 'cli_auth_credentials_store="file"'
  ];
  for (const feature of ['hooks', 'plugins', 'apps', 'shell_tool', 'memories', 'multi_agent']) {
    args.push('--disable', feature);
  }
  const child = spawn(binary, args, {
    cwd: existsSync(path.dirname(binary)) ? path.dirname(binary) : undefined,
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore']
  });
  let seq = 0;
  let stopped = false;
  const waiting = new Map();
  const results = new Map();

  function close() {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener('abort', close);
    for (const req of waiting.values()) req.reject(Error('closed'));
    waiting.clear();
    try { child.kill(); } catch {}
  }

  signal?.addEventListener('abort', close, { once: true });
  child.on('error', close).on('close', close);
  child.stdin.on('error', close);

  const send = message => {
    if (!stopped) child.stdin.write(JSON.stringify(message) + '\n');
  };

  createInterface({ input: child.stdout }).on('line', line => {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (m.method === 'account/login/completed') {
      const key = 'login:' + m.params?.loginId;
      results.set(key, loginResult(m.params));
      waiting.get(key)?.resolve(results.get(key));
      waiting.delete(key);
    } else if (!m.method && waiting.has(m.id)) {
      const call = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) {
        const err = Error(m.error.message || 'rpc');
        err.rpcCode = m.error.code;
        call.reject(err);
      } else {
        call.resolve(m.result);
      }
    } else if (m.method && m.id != null) {
      send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } });
    }
  });

  const wait = key => new Promise((resolve, reject) => {
    if (stopped) reject(Error('closed'));
    else waiting.set(key, { resolve, reject });
  });

  async function rpc(method, params) {
    if (stopped) throw Error('closed');
    const id = ++seq;
    const reply = wait(id);
    send({ id, method, params });
    return reply;
  }

  return {
    close,
    rpc,
    async init() {
      const hello = await rpc('initialize', {
        clientInfo: { name: 'codex-powertools', version: '0.18.0' },
        capabilities: { experimentalApi: true }
      });
      if (hello?.codexHome && path.resolve(hello.codexHome).toLowerCase() !== path.resolve(home).toLowerCase()) {
        throw Error('home');
      }
      send({ method: 'initialized' });
    },
    completed(loginId) {
      const key = 'login:' + loginId;
      return results.has(key) ? results.get(key) : wait(key);
    }
  };
}

function resolveBinary(options) {
  if (options.binary) return options.binary;
  if (options.bundled && existsSync(options.bundled)) return options.bundled;
  if (process.platform === 'win32') {
    const fallback = path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe');
    if (existsSync(fallback)) return fallback;
    return null;
  }
  return 'codex';
}

export function createAccountSwitch(home, options = {}) {
  const binary = resolveBinary(options);
  if (!options.binary && !binary) return null;

  const vault = options.vault ?? createAccountVault(home, {
    vaultRoot: options.vaultRoot,
    now: options.now,
    encrypt: options.encrypt,
    protector: options.protector
  });
  const connectImpl = options.connect ?? connect;
  const openImpl = options.open ?? openBrowser;
  const log = stage => options.log?.(stage);
  const now = options.now ?? (() => Date.now());
  const getRunningProxy = options.getRunningProxy ?? (() => '');
  const detectProxiesImpl = options.detectProxies ?? detectLocalProxies;
  const probeProxyImpl = options.probeProxy ?? probeProxyConnectivity;

  // Initialize vault from current auth.json, migrate legacy profile logins, and upgrade slots to OS encryption.
  try {
    vault.syncActiveFromDisk();
    if (options.migrateLegacy !== false) {
      const legacyPaths = options.legacyAuthPaths ?? defaultLegacyAuthPaths();
      vault.migrateLegacyProfiles(legacyPaths);
    }
    if (options.autoEncrypt !== false) {
      vault.migrateSlotsToProtected?.();
    }
  } catch {}

  function getProxyStatus() {
    const cfg = loadProxyConfig(home);
    return inspectProxyRuntime(cfg, getRunningProxy());
  }

  let activeOp = null; // { kind: 'add'|'switch', id, controller }
  let refreshPromise = null;
  let lastRefreshAt = 0;
  let lastHandledId = null;
  let state = null;
  let closed = false;

  function setState(next) {
    state = next;
    if (next?.status) log(next.status);
    options.onUpdate?.();
  }

  async function withTempHome(prefix, initialAuthRaw, fn) {
    const dir = await mkdtemp(path.join(tmpdir(), prefix));
    try {
      await writeFile(path.join(dir, 'config.toml'), 'cli_auth_credentials_store = "file"\n', { mode: 0o600 });
      if (typeof initialAuthRaw === 'string') {
        await writeFile(path.join(dir, 'auth.json'), initialAuthRaw, { mode: 0o600 });
      }
      return await fn(dir);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function probeSingleAccount(acct, signal) {
    const raw = vault.readSlotRaw(acct.id);
    if (!raw) {
      vault.updateQuota(acct.id, { authError: 'missing' });
      return false;
    }
    const controller = new AbortController();
    const onParentAbort = () => controller.abort('cancel');
    signal?.addEventListener('abort', onParentAbort, { once: true });
    const timer = setTimeout(() => controller.abort('timeout'), options.probeTimeoutMs ?? 15000);
    let client;
    try {
      return await withTempHome('pt-codex-quota-', raw, async tmpHome => {
        client = connectImpl(tmpHome, binary, controller.signal, loadProxyConfig(home));
        await client.init();
        const acctRes = await client.rpc('account/read', { refreshToken: false });
        if (!acctRes?.account || acctRes.account.type !== 'chatgpt') {
          vault.updateQuota(acct.id, { authError: 'expired' });
          return false;
        }
        let rlRes = null;
        try {
          rlRes = await client.rpc('account/rateLimits/read', { excludeResetCreditDetails: true });
        } catch (err) {
          if (/401|unauth|expired|login|token/i.test(String(err?.message || ''))) {
            vault.updateQuota(acct.id, { authError: 'expired' });
            return false;
          }
          throw err;
        }
        const summary = extractRateLimitSummary(rlRes);
        vault.updateQuota(acct.id, {
          email: acctRes.account.email || acct.email,
          plan: acctRes.account.planType || summary?.plan || acct.plan,
          five: summary?.five,
          week: summary?.week,
          ordinaryUsageAllowed: summary?.ordinaryUsageAllowed,
          quotaAt: now(),
          authError: null
        });
        // Persist rotated tokens if codex refreshed auth.json inside tmpHome.
        try {
          const updatedRaw = await readFile(path.join(tmpHome, 'auth.json'), 'utf8');
          if (updatedRaw && updatedRaw !== raw) {
            vault.syncRotatedSlot(acct.id, updatedRaw);
          }
        } catch {}
        return true;
      });
    } catch (err) {
      if (!controller.signal.aborted && /401|unauth|expired|token/i.test(String(err?.message || ''))) {
        vault.updateQuota(acct.id, { authError: 'expired' });
      }
      return false;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
      client?.close();
    }
  }

  async function refreshQuotas({ targetId = null, force = false } = {}) {
    if (closed || activeOp) return false;
    if (refreshPromise) return refreshPromise;
    const ts = now();
    if (!force && !targetId && ts - lastRefreshAt < MIN_MANUAL_REFRESH_GAP_MS) return false;
    lastRefreshAt = ts;

    refreshPromise = (async () => {
      try { vault.syncActiveFromDisk(); } catch {}
      const snap = vault.snapshot();
      const targets = targetId
        ? snap.accounts.filter(a => a.id === targetId && a.hasCredential)
        : snap.accounts.filter(a => a.hasCredential);
      if (!targets.length) return true;

      const controller = new AbortController();
      const concurrency = Math.max(1, Math.min(2, targets.length));
      let idx = 0;
      async function worker() {
        while (!closed && !activeOp && idx < targets.length) {
          const acct = targets[idx++];
          await probeSingleAccount(acct, controller.signal);
          options.onUpdate?.();
        }
      }
      await Promise.all(Array.from({ length: concurrency }, worker));
      return true;
    })().finally(() => {
      refreshPromise = null;
      options.onUpdate?.();
    });
    return refreshPromise;
  }

  async function runAddAccount(req) {
    const controller = new AbortController();
    activeOp = { kind: 'add', id: req.id, controller };
    let timer = setTimeout(() => controller.abort('timeout'), 20000);
    setState({ id: req.id, action: 'add', status: 'starting', targetId: req.targetId || null });
    let client;
    try {
      await withTempHome('pt-codex-login-', null, async tmpHome => {
        client = connectImpl(tmpHome, binary, controller.signal, loadProxyConfig(home));
        await client.init();
        const login = await client.rpc('account/login/start', { type: 'chatgpt' });
        if (login?.type !== 'chatgpt' || !login.loginId || !login.authUrl) throw Error('login-start');
        controller.signal.throwIfAborted();
        const safeUrl = browserUrl(login.authUrl);
        await openImpl(safeUrl);
        controller.signal.throwIfAborted();

        clearTimeout(timer);
        timer = setTimeout(() => controller.abort('timeout'), 600000);
        setState({ id: req.id, action: 'add', status: 'browser', targetId: req.targetId || null });

        const outcome = await client.completed(login.loginId);
        controller.signal.throwIfAborted();
        if (outcome !== true) {
          setState({ id: req.id, action: 'add', status: outcome === 'exchangeFailed' ? 'exchangeFailed' : 'addFailed' });
          return;
        }

        clearTimeout(timer);
        timer = setTimeout(() => controller.abort('timeout'), 20000);
        setState({ id: req.id, action: 'add', status: 'checking', targetId: req.targetId || null });

        const rawAuth = await readFile(path.join(tmpHome, 'auth.json'), 'utf8');
        const parsed = parseAuthJson(rawAuth);
        if (!parsed) throw Error('invalid-auth');

        let acctRead = null;
        let rlRead = null;
        try { acctRead = await client.rpc('account/read', { refreshToken: false }); } catch {}
        try { rlRead = await client.rpc('account/rateLimits/read', { excludeResetCreditDetails: true }); } catch {}
        const summary = extractRateLimitSummary(rlRead);

        const saved = vault.saveSlotFromAuthText(rawAuth, {
          alias: typeof req.alias === 'string' ? req.alias : undefined,
          note: typeof req.note === 'string' ? req.note : undefined,
          expiresAt: typeof req.expiresAt === 'string' ? req.expiresAt : undefined,
          email: acctRead?.account?.email || parsed.email,
          plan: acctRead?.account?.planType || summary?.plan || parsed.plan,
          five: summary?.five,
          week: summary?.week,
          ordinaryUsageAllowed: summary?.ordinaryUsageAllowed,
          quotaAt: (summary?.five || summary?.week) ? now() : undefined
        });

        setState({
          id: req.id,
          action: 'add',
          status: 'added',
          accountId: saved.id,
          email: saved.email,
          at: now()
        });
      });
    } catch {
      const reason = controller.signal.reason === 'cancel' ? 'cancelled' : 'addFailed';
      setState({ id: req.id, action: 'add', status: reason });
    } finally {
      clearTimeout(timer);
      client?.close();
      if (activeOp?.id === req.id) activeOp = null;
      options.onUpdate?.();
    }
  }

  async function runSwitchAccount(req) {
    if (!options.performSwitch) {
      setState({ id: req.id, action: 'switch', status: 'unavailable' });
      return;
    }
    const controller = new AbortController();
    activeOp = { kind: 'switch', id: req.id, controller };
    try {
      const { from, target } = vault.prepareSwitchTo(req.targetId);
      if (from && from.id === target.id && !req.force) {
        setState({ id: req.id, action: 'switch', status: 'same', targetId: target.id });
        return;
      }

      const threadId = /^[0-9a-f-]{36}$/i.test(String(req.thread || '')) ? String(req.thread) : null;
      setState({
        id: req.id,
        action: 'switch',
        status: 'restarting',
        targetId: target.id,
        targetLabel: target.alias || target.email || target.id,
        auto: req.auto === true
      });

      const pendingMeta = {
        switchId: req.id,
        fromId: from?.id || '',
        fromUserId: from?.userId || '',
        fromAccountId: from?.accountId || '',
        targetId: target.id,
        targetUserId: target.userId,
        targetAccountId: target.accountId,
        threadId,
        auto: req.auto === true
      };

      let swapped = false;
      const ok = await options.performSwitch({
        from,
        target,
        threadId,
        auto: req.auto === true,
        signal: controller.signal,
        applyAuthSwap() {
          const applied = vault.applySwitchTo(target.id, pendingMeta);
          swapped = true;
          return applied;
        }
      });

      if (ok && swapped) {
        setState({
          id: req.id,
          action: 'switch',
          status: 'verifying',
          targetId: target.id,
          targetUserId: target.userId,
          targetAccountId: target.accountId,
          threadId,
          auto: req.auto === true,
          at: now()
        });
      } else if (ok === null) {
        vault.clearPendingSwitch();
        setState({ id: req.id, action: 'switch', status: 'cancelled' });
      } else {
        vault.clearPendingSwitch();
        setState({ id: req.id, action: 'switch', status: swapped ? 'restartFailed' : 'switchFailed' });
      }
    } catch (err) {
      vault.clearPendingSwitch();
      const status = err?.message === 'target-missing' || err?.message === 'target-credential-corrupt'
        ? 'missingCredential'
        : 'switchFailed';
      setState({ id: req.id, action: 'switch', status });
    } finally {
      if (activeOp?.id === req.id) activeOp = null;
      options.onUpdate?.();
    }
  }

  let autoSwitchInFlight = false;
  async function maybeAutoSwitch(obs) {
    if (closed || activeOp || autoSwitchInFlight || obs.running) return;
    const currentState = vault.loadState();
    if (!vault.canAutoSwitchNow(currentState)) return;
    if (currentState.pendingSwitch) return;

    const win = currentState.autoSwitch.window;
    const fiveHit = obs.five && obs.five.used >= 100;
    const weekHit = obs.week && obs.week.used >= 100;
    const triggered = win === '7d' ? weekHit : win === 'any' ? (fiveHit || weekHit) : fiveHit;
    if (!triggered) return;

    autoSwitchInFlight = true;
    try {
      log('auto-switch-triggered');
      await refreshQuotas({ force: true });
      const activeId = vault.loadState().activeId;
      const candidate = vault.selectBestCandidate(activeId, win);
      vault.setAutoSwitch({ lastAutoSwitchAt: now() });
      if (!candidate) {
        log('auto-switch-no-candidate');
        return;
      }
      log(`auto-switch-target:${candidate.id}`);
      await runSwitchAccount({
        id: randomUUID(),
        action: 'switch',
        targetId: candidate.id,
        thread: obs.thread || null,
        auto: true
      });
    } finally {
      autoSwitchInFlight = false;
    }
  }

  function getDirectory() {
    try { vault.syncActiveFromDisk(); } catch {}
    if (!closed && !activeOp && !refreshPromise && now() - lastRefreshAt > AUTO_REFRESH_INTERVAL_MS) {
      void refreshQuotas();
    }
    const snap = vault.snapshot();
    return {
      activeId: snap.activeId,
      autoSwitch: snap.autoSwitch,
      pendingSwitch: snap.pendingSwitch,
      protection: snap.protection,
      proxy: getProxyStatus(),
      refreshing: Boolean(refreshPromise),
      accounts: snap.accounts
    };
  }

  async function handle(req) {
    if (!req || typeof req !== 'object' || typeof req.action !== 'string') return null;

    if (req.action === 'syncDesktop') {
      const { switchOutcome } = vault.syncDesktopObservation(req);
      if (switchOutcome) {
        setState({
          id: switchOutcome.switchId || state?.id || randomUUID(),
          action: 'switch',
          status: switchOutcome.status,
          targetId: switchOutcome.targetId,
          threadId: switchOutcome.threadId || null,
          auto: switchOutcome.auto === true,
          at: switchOutcome.at
        });
      }
      if (!switchOutcome) {
        void maybeAutoSwitch(req);
      }
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'refresh') {
      void refreshQuotas({ targetId: req.targetId || null, force: true });
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'cancel') {
      if (activeOp && (!req.id || activeOp.id === req.id)) {
        activeOp.controller.abort('cancel');
      }
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'setAlias') {
      vault.setAlias(req.targetId, req.alias ?? '');
      options.onUpdate?.();
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'setMeta') {
      vault.updateAccountMeta(req.targetId, {
        ...(req.alias !== undefined ? { alias: req.alias } : {}),
        ...(req.note !== undefined ? { note: req.note } : {}),
        ...(req.expiresAt !== undefined ? { expiresAt: req.expiresAt } : {})
      });
      options.onUpdate?.();
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'migrateEncryption') {
      const result = vault.migrateSlotsToProtected?.() || { migrated: 0, backend: 'file' };
      options.onUpdate?.();
      return { ok: true, result, directory: getDirectory(), state };
    }

    if (req.action === 'proxyGet') {
      return { ok: true, proxy: getProxyStatus(), directory: getDirectory(), state };
    }

    if (req.action === 'proxySave') {
      try {
        saveProxyConfig(home, {
          ...(typeof req.enabled === 'boolean' ? { enabled: req.enabled } : {}),
          ...(req.url !== undefined ? { url: req.url } : {}),
          ...(req.bypass !== undefined ? { bypass: req.bypass } : {})
        });
        options.onUpdate?.();
        return { ok: true, proxy: getProxyStatus(), directory: getDirectory(), state };
      } catch (err) {
        return { ok: false, error: err?.message || 'proxy-save-failed', proxy: getProxyStatus(), directory: getDirectory(), state };
      }
    }

    if (req.action === 'proxyDetect') {
      const candidates = await detectProxiesImpl();
      return { ok: true, candidates, proxy: getProxyStatus(), directory: getDirectory(), state };
    }

    if (req.action === 'proxyTest') {
      const urlToTest = typeof req.url === 'string' && req.url.trim()
        ? req.url.trim()
        : loadProxyConfig(home).url;
      const result = await probeProxyImpl(urlToTest);
      return { ok: result.ok, result, proxy: getProxyStatus(), directory: getDirectory(), state };
    }

    if (req.action === 'proxyApplyRestart') {
      if (activeOp) return { ok: false, busy: true, proxy: getProxyStatus(), directory: getDirectory(), state };
      try {
        if (req.url !== undefined || typeof req.enabled === 'boolean' || req.bypass !== undefined) {
          saveProxyConfig(home, {
            ...(typeof req.enabled === 'boolean' ? { enabled: req.enabled } : {}),
            ...(req.url !== undefined ? { url: req.url } : {}),
            ...(req.bypass !== undefined ? { bypass: req.bypass } : {})
          });
        }
      } catch (err) {
        return { ok: false, error: err?.message || 'proxy-save-failed', proxy: getProxyStatus(), directory: getDirectory(), state };
      }
      if (!options.performProxyRestart) {
        return { ok: false, error: 'restart-unavailable', proxy: getProxyStatus(), directory: getDirectory(), state };
      }
      const opId = randomUUID();
      activeOp = { kind: 'proxy', id: opId, controller: new AbortController() };
      try {
        log('proxy-restart');
        const ok = await options.performProxyRestart();
        return { ok: Boolean(ok), restarted: Boolean(ok), proxy: getProxyStatus(), directory: getDirectory(), state };
      } finally {
        if (activeOp?.id === opId) activeOp = null;
        options.onUpdate?.();
      }
    }

    if (req.action === 'setDisabled') {
      vault.setDisabled(req.targetId, Boolean(req.disabled));
      options.onUpdate?.();
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'remove') {
      try {
        vault.removeAccount(req.targetId);
        options.onUpdate?.();
        return { ok: true, directory: getDirectory(), state };
      } catch (err) {
        return { ok: false, error: err?.message || 'remove-failed', directory: getDirectory(), state };
      }
    }

    if (req.action === 'setAutoSwitch') {
      vault.setAutoSwitch({
        ...(typeof req.enabled === 'boolean' ? { enabled: req.enabled } : {}),
        ...(req.window ? { window: req.window } : {})
      });
      options.onUpdate?.();
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'clearStatus') {
      if (!activeOp) setState(null);
      return { ok: true, directory: getDirectory(), state };
    }

    if (typeof req.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.id)) return null;
    if (req.id === lastHandledId || activeOp) return { ok: false, busy: true, directory: getDirectory(), state };
    lastHandledId = req.id;

    if (req.action === 'add' || req.action === 'reauth') {
      await runAddAccount(req);
      return { ok: true, directory: getDirectory(), state };
    }

    if (req.action === 'switch') {
      await runSwitchAccount(req);
      return { ok: true, directory: getDirectory(), state };
    }

    return null;
  }

  return {
    vault,
    get directory() { return getDirectory(); },
    get state() { return state; },
    get busy() { return Boolean(activeOp); },
    get refreshing() { return Boolean(refreshPromise); },
    refreshQuotas,
    handle,
    close() {
      closed = true;
      activeOp?.controller.abort('cancel');
    }
  };
}
