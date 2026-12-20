import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  createCredentialProtector,
  isProtectedEnvelopeText,
  parseProtectedEnvelope
} from './credential-protect.mjs';
import { appendCurveSample, sanitizeCurvePoints } from './quota-analytics.mjs';

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));
const PENDING_SWITCH_TTL_MS = 5 * 60 * 1000;
const AUTO_SWITCH_COOLDOWN_MS = 120 * 1000;

function sleepSync(ms) {
  try {
    Atomics.wait(SLEEP_BUFFER, 0, 0, Math.max(1, ms));
  } catch {}
}

export function atomicWriteFile(filePath, content, { mode = 0o600 } = {}) {
  mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  let renamed = false;
  try {
    writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx', mode });
    const maxAttempts = process.platform === 'win32' ? 8 : 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        renameSync(tmpPath, filePath);
        renamed = true;
        break;
      } catch (err) {
        if (attempt < maxAttempts && RETRYABLE_RENAME_CODES.has(err?.code)) {
          sleepSync(25 * attempt);
          continue;
        }
        throw err;
      }
    }
  } finally {
    if (!renamed) {
      try { unlinkSync(tmpPath); } catch {}
    }
  }
}

export function sha256Short(text) {
  return createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
}

export function makeAccountId(userId, accountId) {
  const digest = createHash('sha256')
    .update(`${String(userId)}\0${String(accountId)}`)
    .digest('hex')
    .slice(0, 12);
  return `acct-${digest}`;
}

export function decodeJwtPayload(jwt) {
  if (typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseAuthJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(rawText.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const tokens = parsed.tokens;
  if (!tokens || typeof tokens !== 'object') return null;
  const idClaims = decodeJwtPayload(tokens.id_token);
  const accessClaims = decodeJwtPayload(tokens.access_token);
  const idAuth = idClaims?.['https://api.openai.com/auth'] || {};
  const accessAuth = accessClaims?.['https://api.openai.com/auth'] || {};

  const userId = String(idAuth.chatgpt_user_id || accessAuth.chatgpt_user_id || '').trim();
  const accountId = String(tokens.account_id || idAuth.chatgpt_account_id || accessAuth.chatgpt_account_id || '').trim();
  if (!userId || !accountId) return null;

  const email = String(idClaims?.email || accessClaims?.email || '').trim().toLowerCase();
  const name = String(idClaims?.name || accessClaims?.name || '').trim();
  const plan = String(idAuth.chatgpt_plan_type || accessAuth.chatgpt_plan_type || '').trim().toLowerCase();
  const refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : '';
  const accessToken = typeof tokens.access_token === 'string' ? tokens.access_token : '';
  if (!accessToken && !refreshToken) return null;

  return {
    id: makeAccountId(userId, accountId),
    userId,
    accountId,
    email,
    name,
    plan,
    authMode: String(parsed.auth_mode || 'chatgpt'),
    credHash: sha256Short(rawText),
    refreshHash: refreshToken ? sha256Short(refreshToken) : '',
    lastRefresh: typeof parsed.last_refresh === 'string' ? parsed.last_refresh : null
  };
}

export function sanitizeAlias(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
}

export function sanitizeNote(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function sanitizeExpiresAt(raw) {
  if (raw == null || raw === '') return null;
  const text = String(raw).trim();
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function sanitizeWindow(w) {
  if (!w || typeof w !== 'object') return null;
  const used = Number(w.used ?? w.usedPercent ?? w.used_percent);
  if (!Number.isFinite(used)) return null;
  const minutesRaw = w.minutes ?? w.windowDurationMins ?? w.window_minutes;
  const minutes = Number.isFinite(Number(minutesRaw)) ? Number(minutesRaw) : null;
  const resetsRaw = w.resetsAt ?? w.resets_at ?? w.reset_at;
  const resetsAt = Number.isFinite(Number(resetsRaw)) && Number(resetsRaw) > 0 ? Number(resetsRaw) : null;
  return {
    used: Math.max(0, Math.min(100, Math.round(used * 10) / 10)),
    minutes,
    resetsAt
  };
}

export function remainingPercent(win) {
  if (!win || !Number.isFinite(win.used)) return null;
  return Math.max(0, Math.min(100, Math.round((100 - win.used) * 10) / 10));
}

function isRegularFile(filePath) {
  try {
    return lstatSync(filePath).isFile();
  } catch {
    return false;
  }
}

export function selectBestAutoSwitchCandidate(accounts, activeId, windowMode = '5h', nowMs = Date.now()) {
  const candidates = [];
  for (const acct of accounts || []) {
    if (!acct || acct.id === activeId) continue;
    if (acct.disabled || !acct.hasCredential || acct.authError) continue;
    if (acct.ordinaryUsageAllowed === false) continue;

    const fiveResetPassed = acct.five?.resetsAt && acct.five.resetsAt * 1000 <= nowMs;
    const weekResetPassed = acct.week?.resetsAt && acct.week.resetsAt * 1000 <= nowMs;
    const fiveLeft = fiveResetPassed ? 100 : remainingPercent(acct.five);
    const weekLeft = weekResetPassed ? 100 : remainingPercent(acct.week);

    if (fiveLeft !== null && fiveLeft <= 0) continue;
    if (weekLeft !== null && weekLeft <= 0) continue;

    const primaryScore = windowMode === '7d'
      ? (weekLeft ?? 50)
      : (fiveLeft ?? 50);
    const secondaryScore = windowMode === '7d'
      ? (fiveLeft ?? 50)
      : (weekLeft ?? 50);

    candidates.push({
      acct,
      hasQuota: fiveLeft !== null || weekLeft !== null,
      primaryScore,
      secondaryScore
    });
  }

  candidates.sort((a, b) => {
    if (a.hasQuota !== b.hasQuota) return a.hasQuota ? -1 : 1;
    if (b.primaryScore !== a.primaryScore) return b.primaryScore - a.primaryScore;
    if (b.secondaryScore !== a.secondaryScore) return b.secondaryScore - a.secondaryScore;
    return (a.acct.lastUsedAt || 0) - (b.acct.lastUsedAt || 0);
  });

  return candidates[0]?.acct ?? null;
}

export function createAccountVault(codexHome, options = {}) {
  const home = codexHome || path.join(homedir(), '.codex');
  const vaultRoot = options.vaultRoot || path.join(home, 'powertools', 'accounts');
  const slotsDir = path.join(vaultRoot, 'slots');
  const indexPath = path.join(vaultRoot, 'index.json');
  const historyPath = path.join(vaultRoot, 'quota-history.json');
  const authPath = path.join(home, 'auth.json');
  const backupPath = path.join(vaultRoot, 'auth.json.bak');
  const now = options.now ?? (() => Date.now());
  const protector = options.protector ?? createCredentialProtector({
    enabled: options.encrypt !== false
  });

  function slotPath(id) {
    if (!/^acct-[a-f0-9]{12}$/i.test(String(id || ''))) {
      throw Error('invalid-account-id');
    }
    return path.join(slotsDir, `${id}.json`);
  }

  function detectSlotProtection(id) {
    const file = slotPath(id);
    if (!isRegularFile(file)) return { hasCredential: false, slotProtected: false, slotBackend: 'none' };
    try {
      const raw = readFileSync(file, 'utf8');
      const env = parseProtectedEnvelope(raw);
      if (env) return { hasCredential: true, slotProtected: true, slotBackend: env.backend };
      return { hasCredential: true, slotProtected: false, slotBackend: 'file' };
    } catch {
      return { hasCredential: false, slotProtected: false, slotBackend: 'none' };
    }
  }

  function loadHistory() {
    if (!isRegularFile(historyPath)) return {};
    try {
      const parsed = JSON.parse(readFileSync(historyPath, 'utf8').replace(/^\uFEFF/, ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const out = {};
      for (const [id, entry] of Object.entries(parsed)) {
        if (!/^acct-[a-f0-9]{12}$/i.test(id) || !entry || typeof entry !== 'object') continue;
        out[id] = {
          five: {
            resetsAt: Number.isFinite(Number(entry.five?.resetsAt)) ? Number(entry.five.resetsAt) : null,
            points: sanitizeCurvePoints(entry.five?.points)
          },
          week: {
            resetsAt: Number.isFinite(Number(entry.week?.resetsAt)) ? Number(entry.week.resetsAt) : null,
            points: sanitizeCurvePoints(entry.week?.points)
          }
        };
      }
      return out;
    } catch {
      return {};
    }
  }

  function saveHistory(history) {
    atomicWriteFile(historyPath, JSON.stringify(history, null, 2) + '\n', { mode: 0o600 });
  }

  function recordQuotaCurves(id, { five, week, atMs = now() } = {}) {
    if (!five && !week) return;
    const history = loadHistory();
    const entry = history[id] || {
      five: { resetsAt: null, points: [] },
      week: { resetsAt: null, points: [] }
    };
    const prevJson = JSON.stringify(entry);
    if (five && Number.isFinite(five.used)) {
      entry.five = appendCurveSample(entry.five, {
        atMs,
        left: remainingPercent(five),
        resetsAt: five.resetsAt
      });
    }
    if (week && Number.isFinite(week.used)) {
      entry.week = appendCurveSample(entry.week, {
        atMs,
        left: remainingPercent(week),
        resetsAt: week.resetsAt
      });
    }
    if (JSON.stringify(entry) !== prevJson) {
      history[id] = entry;
      saveHistory(history);
    }
  }

  function curvesForAccount(id, history, acct) {
    const entry = history[id];
    const fivePts = entry?.five?.points?.length
      ? entry.five.points
      : (acct?.five && Number.isFinite(acct.five.used)
        ? [{ atMs: acct.quotaAt || acct.addedAt || now(), left: remainingPercent(acct.five) }]
        : []);
    const weekPts = entry?.week?.points?.length
      ? entry.week.points
      : (acct?.week && Number.isFinite(acct.week.used)
        ? [{ atMs: acct.quotaAt || acct.addedAt || now(), left: remainingPercent(acct.week) }]
        : []);
    return { five: fivePts, week: weekPts };
  }

  function defaultState() {
    return {
      version: 1,
      activeId: '',
      pendingSwitch: null,
      autoSwitch: {
        enabled: false,
        window: '5h',
        lastAutoSwitchAt: 0
      },
      accounts: []
    };
  }

  function sanitizePendingSwitch(value) {
    if (!value || typeof value !== 'object') return null;
    if (typeof value.targetId !== 'string' || typeof value.targetUserId !== 'string' || typeof value.targetAccountId !== 'string') {
      return null;
    }
    if (!Number.isFinite(value.atMs) || now() - value.atMs > PENDING_SWITCH_TTL_MS) return null;
    return {
      switchId: String(value.switchId || ''),
      fromId: String(value.fromId || ''),
      fromUserId: String(value.fromUserId || ''),
      fromAccountId: String(value.fromAccountId || ''),
      targetId: value.targetId,
      targetUserId: value.targetUserId,
      targetAccountId: value.targetAccountId,
      threadId: /^[0-9a-f-]{36}$/i.test(String(value.threadId || '')) ? String(value.threadId) : null,
      auto: value.auto === true,
      atMs: value.atMs
    };
  }

  function loadState() {
    if (!isRegularFile(indexPath)) return defaultState();
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8').replace(/^\uFEFF/, ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaultState();
      const accounts = Array.isArray(parsed.accounts)
        ? parsed.accounts
            .filter(a => a && typeof a.id === 'string' && typeof a.userId === 'string' && typeof a.accountId === 'string')
            .map(a => {
              const info = detectSlotProtection(a.id);
              return {
                id: a.id,
                userId: a.userId,
                accountId: a.accountId,
                email: typeof a.email === 'string' ? a.email : '',
                name: typeof a.name === 'string' ? a.name : '',
                alias: sanitizeAlias(a.alias),
                note: sanitizeNote(a.note),
                expiresAt: sanitizeExpiresAt(a.expiresAt),
                plan: typeof a.plan === 'string' ? a.plan : '',
                five: sanitizeWindow(a.five),
                week: sanitizeWindow(a.week),
                ordinaryUsageAllowed: typeof a.ordinaryUsageAllowed === 'boolean' ? a.ordinaryUsageAllowed : null,
                quotaAt: Number.isFinite(a.quotaAt) ? a.quotaAt : null,
                addedAt: Number.isFinite(a.addedAt) ? a.addedAt : now(),
                lastUsedAt: Number.isFinite(a.lastUsedAt) ? a.lastUsedAt : 0,
                disabled: Boolean(a.disabled),
                hasCredential: info.hasCredential,
                slotProtected: info.slotProtected,
                slotBackend: info.slotBackend,
                credHash: typeof a.credHash === 'string' ? a.credHash : '',
                refreshHash: typeof a.refreshHash === 'string' ? a.refreshHash : '',
                lastRefresh: typeof a.lastRefresh === 'string' ? a.lastRefresh : null,
                authError: typeof a.authError === 'string' && a.authError ? a.authError : null
              };
            })
        : [];
      const activeId = accounts.some(a => a.id === parsed.activeId) ? parsed.activeId : '';
      const rawAuto = parsed.autoSwitch && typeof parsed.autoSwitch === 'object' ? parsed.autoSwitch : {};
      return {
        version: 1,
        activeId,
        pendingSwitch: sanitizePendingSwitch(parsed.pendingSwitch),
        autoSwitch: {
          enabled: Boolean(rawAuto.enabled),
          window: rawAuto.window === '7d' || rawAuto.window === 'any' ? rawAuto.window : '5h',
          lastAutoSwitchAt: Number.isFinite(rawAuto.lastAutoSwitchAt) ? rawAuto.lastAutoSwitchAt : 0
        },
        accounts
      };
    } catch {
      return defaultState();
    }
  }

  function saveState(state) {
    atomicWriteFile(indexPath, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  }

  function publicAccount(acct, activeId, history = null) {
    return {
      id: acct.id,
      userId: acct.userId,
      accountId: acct.accountId,
      email: acct.email,
      name: acct.name,
      alias: acct.alias,
      note: acct.note || '',
      expiresAt: acct.expiresAt || null,
      plan: acct.plan,
      five: acct.five,
      week: acct.week,
      ordinaryUsageAllowed: acct.ordinaryUsageAllowed,
      quotaAt: acct.quotaAt,
      addedAt: acct.addedAt,
      lastUsedAt: acct.lastUsedAt,
      disabled: acct.disabled,
      hasCredential: acct.hasCredential,
      slotProtected: Boolean(acct.slotProtected),
      slotBackend: acct.slotBackend || (acct.hasCredential ? 'file' : 'none'),
      authError: acct.authError,
      ...(history ? { curves: curvesForAccount(acct.id, history, acct) } : {}),
      cli: acct.id === activeId
    };
  }

  function writeSlotProtected(id, rawText) {
    const targetSlot = slotPath(id);
    const res = protector.protectSlot(id, rawText);
    atomicWriteFile(targetSlot, res.storageText, { mode: 0o600 });
    return { protected: res.protected, backend: res.backend };
  }

  function upsertParsed(state, parsed, rawText, extra = {}) {
    const ts = now();
    let acct = state.accounts.find(a => a.id === parsed.id);
    if (!acct) {
      acct = {
        id: parsed.id,
        userId: parsed.userId,
        accountId: parsed.accountId,
        email: extra.email || parsed.email || '',
        name: extra.name || parsed.name || '',
        alias: sanitizeAlias(extra.alias),
        note: sanitizeNote(extra.note),
        expiresAt: sanitizeExpiresAt(extra.expiresAt),
        plan: extra.plan || parsed.plan || '',
        five: sanitizeWindow(extra.five),
        week: sanitizeWindow(extra.week),
        ordinaryUsageAllowed: typeof extra.ordinaryUsageAllowed === 'boolean' ? extra.ordinaryUsageAllowed : null,
        quotaAt: (extra.five || extra.week) ? (extra.quotaAt || ts) : null,
        addedAt: ts,
        lastUsedAt: extra.markUsed ? ts : 0,
        disabled: false,
        hasCredential: false,
        slotProtected: false,
        slotBackend: 'none',
        credHash: '',
        refreshHash: '',
        lastRefresh: null,
        authError: null
      };
      state.accounts.push(acct);
    } else {
      if (extra.email || parsed.email) acct.email = extra.email || parsed.email;
      if (extra.name || parsed.name) acct.name = extra.name || parsed.name;
      if (extra.plan || parsed.plan) acct.plan = extra.plan || parsed.plan;
      if (typeof extra.alias === 'string' && extra.alias.trim()) acct.alias = sanitizeAlias(extra.alias);
      if (typeof extra.note === 'string' && extra.note.trim()) acct.note = sanitizeNote(extra.note);
      if (extra.expiresAt !== undefined && extra.expiresAt !== null && extra.expiresAt !== '') {
        acct.expiresAt = sanitizeExpiresAt(extra.expiresAt);
      }
      if (extra.five !== undefined) acct.five = sanitizeWindow(extra.five);
      if (extra.week !== undefined) acct.week = sanitizeWindow(extra.week);
      if (typeof extra.ordinaryUsageAllowed === 'boolean') acct.ordinaryUsageAllowed = extra.ordinaryUsageAllowed;
      if (extra.five || extra.week) acct.quotaAt = extra.quotaAt || ts;
      if (extra.markUsed) acct.lastUsedAt = ts;
    }

    if (extra.five || extra.week) {
      recordQuotaCurves(acct.id, { five: acct.five, week: acct.week, atMs: extra.quotaAt || ts });
    }

    if (typeof rawText === 'string' && rawText.trim()) {
      const targetSlot = slotPath(parsed.id);
      const slotMissing = !isRegularFile(targetSlot);
      const existingRefreshMs = acct.lastRefresh ? Date.parse(acct.lastRefresh) : 0;
      const incomingRefreshMs = parsed.lastRefresh ? Date.parse(parsed.lastRefresh) : 0;
      const isDowngrade = !slotMissing && !extra.forceWrite
        && Number.isFinite(existingRefreshMs) && existingRefreshMs > 0
        && Number.isFinite(incomingRefreshMs) && incomingRefreshMs > 0
        && incomingRefreshMs < existingRefreshMs;
      if (!isDowngrade && (slotMissing || acct.credHash !== parsed.credHash || extra.forceWrite)) {
        const stored = writeSlotProtected(parsed.id, rawText);
        acct.credHash = parsed.credHash;
        acct.slotProtected = stored.protected;
        acct.slotBackend = stored.backend;
        if (parsed.refreshHash) acct.refreshHash = parsed.refreshHash;
        if (parsed.lastRefresh) acct.lastRefresh = parsed.lastRefresh;
      }
      acct.hasCredential = isRegularFile(targetSlot);
      if (!isDowngrade) acct.authError = null;
    }
    return acct;
  }

  function readActiveAuthRaw() {
    if (!isRegularFile(authPath)) return null;
    try {
      return readFileSync(authPath, 'utf8');
    } catch {
      return null;
    }
  }

  function syncActiveFromDisk() {
    const state = loadState();
    const raw = readActiveAuthRaw();
    if (!raw) return state;
    const parsed = parseAuthJson(raw);
    if (!parsed) return state;
    const acct = upsertParsed(state, parsed, raw, { markUsed: state.activeId !== parsed.id });
    state.activeId = acct.id;
    saveState(state);
    return state;
  }

  function migrateLegacyProfiles(legacyAuthPaths = []) {
    const state = loadState();
    let changed = false;
    for (const file of legacyAuthPaths) {
      if (!file || !isRegularFile(file)) continue;
      let raw;
      try { raw = readFileSync(file, 'utf8'); } catch { continue; }
      const parsed = parseAuthJson(raw);
      if (!parsed) continue;
      const existing = state.accounts.find(a => a.id === parsed.id);
      if (existing && existing.hasCredential) continue;
      upsertParsed(state, parsed, raw, {});
      changed = true;
    }
    if (changed) saveState(state);
    return changed;
  }

  function readSlotRaw(id) {
    const file = slotPath(id);
    if (!isRegularFile(file)) return null;
    try {
      const storageText = readFileSync(file, 'utf8');
      const res = protector.unprotectSlot(id, storageText);
      return res?.plainText ?? null;
    } catch {
      return null;
    }
  }

  function readBackupRaw() {
    if (!isRegularFile(backupPath)) return null;
    try {
      const storageText = readFileSync(backupPath, 'utf8');
      const res = protector.unprotectSlot('active-backup', storageText);
      return res?.plainText ?? null;
    } catch {
      return null;
    }
  }

  function migrateSlotsToProtected() {
    if (protector.mode === 'file') return { migrated: 0, backend: 'file' };
    const avail = protector.checkAvailability();
    if (!avail.available) return { migrated: 0, backend: 'file', reason: avail.reason };

    const state = loadState();
    let migrated = 0;
    for (const acct of state.accounts) {
      const file = slotPath(acct.id);
      if (!isRegularFile(file)) continue;
      let raw;
      try { raw = readFileSync(file, 'utf8'); } catch { continue; }
      if (isProtectedEnvelopeText(raw)) continue;
      const parsed = parseAuthJson(raw);
      if (!parsed || parsed.id !== acct.id) continue;
      const stored = writeSlotProtected(acct.id, raw);
      if (stored.protected) {
        acct.slotProtected = true;
        acct.slotBackend = stored.backend;
        migrated++;
      }
    }
    if (isRegularFile(backupPath)) {
      try {
        const bakRaw = readFileSync(backupPath, 'utf8');
        if (!isProtectedEnvelopeText(bakRaw) && parseAuthJson(bakRaw)) {
          const res = protector.protectSlot('active-backup', bakRaw);
          if (res.protected) atomicWriteFile(backupPath, res.storageText, { mode: 0o600 });
        }
      } catch {}
    }
    if (migrated > 0) saveState(state);
    return { migrated, backend: avail.backend };
  }

  function saveSlotFromAuthText(rawText, extra = {}) {
    const parsed = parseAuthJson(rawText);
    if (!parsed) throw Error('invalid-auth-json');
    const state = loadState();
    const acct = upsertParsed(state, parsed, rawText, { ...extra, forceWrite: true });
    saveState(state);
    return publicAccount(acct, state.activeId, loadHistory());
  }

  function syncRotatedSlot(id, rawText) {
    const parsed = parseAuthJson(rawText);
    if (!parsed || parsed.id !== id) return false;
    const state = loadState();
    const acct = state.accounts.find(a => a.id === id);
    if (!acct) return false;
    if (acct.credHash === parsed.credHash && isRegularFile(slotPath(id))) return false;
    const stored = writeSlotProtected(id, rawText);
    acct.hasCredential = true;
    acct.slotProtected = stored.protected;
    acct.slotBackend = stored.backend;
    acct.credHash = parsed.credHash;
    if (parsed.refreshHash) acct.refreshHash = parsed.refreshHash;
    if (parsed.lastRefresh) acct.lastRefresh = parsed.lastRefresh;
    if (parsed.email) acct.email = parsed.email;
    if (parsed.plan) acct.plan = parsed.plan;
    acct.authError = null;
    saveState(state);
    return true;
  }

  function prepareSwitchTo(targetId) {
    const state = syncActiveFromDisk();
    const target = state.accounts.find(a => a.id === targetId);
    if (!target || !target.hasCredential) throw Error('target-missing');
    const targetRaw = readSlotRaw(targetId);
    const parsed = parseAuthJson(targetRaw);
    if (!parsed || parsed.id !== target.id || parsed.userId !== target.userId || parsed.accountId !== target.accountId) {
      throw Error('target-credential-corrupt');
    }
    const from = state.accounts.find(a => a.id === state.activeId) || null;
    return { from: from ? publicAccount(from, state.activeId) : null, target: publicAccount(target, state.activeId) };
  }

  function applySwitchTo(targetId, pendingMeta = null) {
    const state = loadState();
    const target = state.accounts.find(a => a.id === targetId);
    if (!target) throw Error('target-missing');
    const targetRaw = readSlotRaw(targetId);
    const targetParsed = parseAuthJson(targetRaw);
    if (!targetParsed || targetParsed.id !== target.id || targetParsed.userId !== target.userId || targetParsed.accountId !== target.accountId) {
      throw Error('target-credential-corrupt');
    }

    // Re-snapshot live auth.json AFTER the app exited to preserve any last-moment token rotation.
    const liveRaw = readActiveAuthRaw();
    if (liveRaw) {
      const bak = protector.protectSlot('active-backup', liveRaw);
      atomicWriteFile(backupPath, bak.storageText, { mode: 0o600 });
      const liveParsed = parseAuthJson(liveRaw);
      if (liveParsed) {
        upsertParsed(state, liveParsed, liveRaw, {});
      }
    }

    // Atomically swap <codexHome>/auth.json.
    atomicWriteFile(authPath, targetRaw, { mode: 0o600 });

    // Read back and verify written identity.
    const written = parseAuthJson(readActiveAuthRaw());
    if (!written || written.id !== target.id) {
      if (liveRaw) {
        try { atomicWriteFile(authPath, liveRaw, { mode: 0o600 }); } catch {}
      }
      throw Error('auth-swap-verify-failed');
    }

    state.activeId = target.id;
    target.lastUsedAt = now();
    target.authError = null;
    state.pendingSwitch = pendingMeta ? sanitizePendingSwitch({ ...pendingMeta, atMs: now() }) : null;
    saveState(state);
    return publicAccount(target, state.activeId);
  }

  function updateQuota(id, patch = {}) {
    const state = loadState();
    const acct = state.accounts.find(a => a.id === id);
    if (!acct) return null;
    const ts = patch.quotaAt || now();
    if (patch.email) acct.email = String(patch.email).trim().toLowerCase();
    if (patch.name) acct.name = String(patch.name).trim();
    if (patch.plan) acct.plan = String(patch.plan).trim().toLowerCase();
    if (patch.five !== undefined) acct.five = sanitizeWindow(patch.five);
    if (patch.week !== undefined) acct.week = sanitizeWindow(patch.week);
    if (typeof patch.ordinaryUsageAllowed === 'boolean') acct.ordinaryUsageAllowed = patch.ordinaryUsageAllowed;
    if (patch.five || patch.week || patch.quotaAt) acct.quotaAt = ts;
    if (patch.authError !== undefined) acct.authError = patch.authError || null;
    if (patch.five || patch.week) {
      recordQuotaCurves(acct.id, { five: acct.five, week: acct.week, atMs: ts });
    }
    saveState(state);
    return publicAccount(acct, state.activeId, loadHistory());
  }

  function syncDesktopObservation(obs) {
    if (!obs?.userId || !obs?.accountId) return { state: loadState(), switchOutcome: null };
    const state = syncActiveFromDisk();
    const id = makeAccountId(obs.userId, obs.accountId);
    let acct = state.accounts.find(a => a.id === id);
    const ts = now();
    let changed = false;
    if (acct) {
      if (obs.email && acct.email !== obs.email.toLowerCase()) { acct.email = obs.email.toLowerCase(); changed = true; }
      if (obs.plan && acct.plan !== obs.plan.toLowerCase()) { acct.plan = obs.plan.toLowerCase(); changed = true; }
      const five = sanitizeWindow(obs.five);
      const week = sanitizeWindow(obs.week);
      if (five && JSON.stringify(acct.five) !== JSON.stringify(five)) { acct.five = five; acct.quotaAt = obs.observed || ts; changed = true; }
      if (week && JSON.stringify(acct.week) !== JSON.stringify(week)) { acct.week = week; acct.quotaAt = obs.observed || ts; changed = true; }
      if (five || week) {
        recordQuotaCurves(acct.id, { five: acct.five, week: acct.week, atMs: obs.observed || ts });
        const exhausted = (five && five.used >= 100) || (week && week.used >= 100);
        const nextAllowed = !exhausted;
        if (acct.ordinaryUsageAllowed !== nextAllowed) {
          acct.ordinaryUsageAllowed = nextAllowed;
          changed = true;
        }
      }
    }

    let switchOutcome = null;
    if (state.pendingSwitch) {
      const p = state.pendingSwitch;
      if (obs.userId === p.targetUserId && obs.accountId === p.targetAccountId) {
        state.activeId = id;
        state.pendingSwitch = null;
        if (acct) acct.lastUsedAt = ts;
        changed = true;
        switchOutcome = { status: 'done', switchId: p.switchId, targetId: p.targetId, threadId: p.threadId, auto: p.auto, at: ts };
      } else if (ts - p.atMs > 25000) {
        state.pendingSwitch = null;
        changed = true;
        switchOutcome = { status: 'wrong', switchId: p.switchId, targetId: p.targetId, expectedUserId: p.targetUserId, actualUserId: obs.userId, at: ts };
      }
    }
    if (changed) saveState(state);
    return { state, switchOutcome };
  }

  function setAlias(id, alias) {
    const state = loadState();
    const acct = state.accounts.find(a => a.id === id);
    if (!acct) return false;
    acct.alias = sanitizeAlias(alias);
    saveState(state);
    return true;
  }

  function updateAccountMeta(id, patch = {}) {
    const state = loadState();
    const acct = state.accounts.find(a => a.id === id);
    if (!acct) return false;
    if (patch.alias !== undefined) acct.alias = sanitizeAlias(patch.alias);
    if (patch.note !== undefined) acct.note = sanitizeNote(patch.note);
    if (patch.expiresAt !== undefined) acct.expiresAt = sanitizeExpiresAt(patch.expiresAt);
    saveState(state);
    return true;
  }

  function setDisabled(id, disabled) {
    const state = loadState();
    const acct = state.accounts.find(a => a.id === id);
    if (!acct) return false;
    acct.disabled = Boolean(disabled);
    saveState(state);
    return true;
  }

  function removeAccount(id) {
    const state = syncActiveFromDisk();
    const idx = state.accounts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    if (state.activeId === id) throw Error('cannot-remove-active');
    state.accounts.splice(idx, 1);
    try { unlinkSync(slotPath(id)); } catch {}
    try { protector.deleteSlot(id); } catch {}
    try {
      const history = loadHistory();
      if (history[id]) {
        delete history[id];
        saveHistory(history);
      }
    } catch {}
    if (state.pendingSwitch?.targetId === id) state.pendingSwitch = null;
    saveState(state);
    return true;
  }

  function setAutoSwitch(patch = {}) {
    const state = loadState();
    if (typeof patch.enabled === 'boolean') state.autoSwitch.enabled = patch.enabled;
    if (patch.window === '5h' || patch.window === '7d' || patch.window === 'any') state.autoSwitch.window = patch.window;
    if (Number.isFinite(patch.lastAutoSwitchAt)) state.autoSwitch.lastAutoSwitchAt = patch.lastAutoSwitchAt;
    saveState(state);
    return { ...state.autoSwitch };
  }

  function clearPendingSwitch() {
    const state = loadState();
    if (!state.pendingSwitch) return;
    state.pendingSwitch = null;
    saveState(state);
  }

  function snapshot() {
    const state = loadState();
    const history = loadHistory();
    const withCred = state.accounts.filter(a => a.hasCredential);
    const encryptedCount = withCred.filter(a => a.slotProtected).length;
    return {
      activeId: state.activeId,
      pendingSwitch: state.pendingSwitch,
      autoSwitch: { ...state.autoSwitch },
      protection: {
        mode: protector.mode,
        encryptedCount,
        totalCount: withCred.length,
        allEncrypted: withCred.length > 0 && encryptedCount === withCred.length
      },
      accounts: state.accounts.map(a => publicAccount(a, state.activeId, history))
    };
  }

  function canAutoSwitchNow(state = loadState()) {
    if (!state.autoSwitch?.enabled) return false;
    return now() - (state.autoSwitch.lastAutoSwitchAt || 0) >= AUTO_SWITCH_COOLDOWN_MS;
  }

  return {
    vaultRoot,
    authPath,
    backupPath,
    historyPath,
    slotPath,
    loadState,
    snapshot,
    syncActiveFromDisk,
    migrateLegacyProfiles,
    migrateSlotsToProtected,
    readSlotRaw,
    readBackupRaw,
    saveSlotFromAuthText,
    syncRotatedSlot,
    prepareSwitchTo,
    applySwitchTo,
    updateQuota,
    syncDesktopObservation,
    setAlias,
    updateAccountMeta,
    setDisabled,
    removeAccount,
    setAutoSwitch,
    clearPendingSwitch,
    canAutoSwitchNow,
    selectBestCandidate(activeId = loadState().activeId, windowMode = loadState().autoSwitch.window) {
      const state = loadState();
      return selectBestAutoSwitchCandidate(state.accounts, activeId, windowMode, now());
    }
  };
}

export function defaultLegacyAuthPaths(homeDir = homedir()) {
  const base = path.join(homeDir, '.powertools-profiles');
  return [
    path.join(base, 'paired-v1', 'codex', 'auth.json'),
    path.join(base, 'second', 'codex', 'auth.json'),
    path.join(base, 'shared-second', 'codex', 'auth.json')
  ];
}
