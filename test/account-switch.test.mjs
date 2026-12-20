import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createAccountVault,
  makeAccountId,
  parseAuthJson,
  selectBestAutoSwitchCandidate
} from '../desktop/account-vault.mjs';
import {
  browserUrl,
  createAccountSwitch,
  extractRateLimitSummary
} from '../desktop/account-switch.mjs';
import { installAccountPanel } from '../desktop/account-panel.mjs';
import {
  findWindowsCodexProcesses,
  stopAndRelaunchWindowsCodex
} from '../desktop/win32.mjs';

function makeJwt(claims) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${header}.${payload}.sig`;
}

function makeAuthJson({ userId, accountId, email, plan = 'plus', refresh = 'rt_1', access = 'at_1', lastRefresh = '2026-12-20T10:00:00Z' }) {
  const idToken = makeJwt({
    email,
    'https://api.openai.com/auth': {
      chatgpt_user_id: userId,
      chatgpt_account_id: accountId,
      chatgpt_plan_type: plan
    }
  });
  return JSON.stringify({
    auth_mode: 'chatgpt',
    OPENAI_API_KEY: null,
    tokens: {
      id_token: idToken,
      access_token: access,
      refresh_token: refresh,
      account_id: accountId
    },
    last_refresh: lastRefresh
  }, null, 2);
}

const acctA = { userId: 'user-AAA', accountId: 'acct-uuid-aaa', email: 'alpha@example.com', plan: 'plus' };
const acctB = { userId: 'user-BBB', accountId: 'acct-uuid-bbb', email: 'beta@example.com', plan: 'pro' };
const acctC = { userId: 'user-CCC', accountId: 'acct-uuid-ccc', email: 'gamma@example.com', plan: 'plus' };

test('parseAuthJson extracts JWT identity and rejects invalid payloads', () => {
  const raw = makeAuthJson(acctA);
  const parsed = parseAuthJson(raw);
  assert.equal(parsed.id, makeAccountId(acctA.userId, acctA.accountId));
  assert.equal(parsed.userId, acctA.userId);
  assert.equal(parsed.accountId, acctA.accountId);
  assert.equal(parsed.email, acctA.email);
  assert.equal(parsed.plan, 'plus');
  assert.ok(parsed.credHash);
  assert.ok(parsed.refreshHash);

  assert.equal(parseAuthJson(''), null);
  assert.equal(parseAuthJson('{}'), null);
  assert.equal(parseAuthJson('not-json'), null);
});

test('vault syncs active auth.json, migrates legacy profiles, and swaps atomically preserving rotated tokens', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'pt-vault-test-'));
  try {
    const codexHome = path.join(root, 'codex');
    const legacyAuth = path.join(root, 'legacy-auth.json');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(codexHome, { recursive: true });

    const authA1 = makeAuthJson({ ...acctA, refresh: 'rt_a1' });
    const authB1 = makeAuthJson({ ...acctB, refresh: 'rt_b1' });
    await writeFile(path.join(codexHome, 'auth.json'), authA1);
    await writeFile(legacyAuth, authB1);

    const vault = createAccountVault(codexHome);
    vault.syncActiveFromDisk();
    assert.equal(vault.migrateLegacyProfiles([legacyAuth]), true);
    assert.equal(vault.migrateLegacyProfiles([legacyAuth]), false);

    const snap = vault.snapshot();
    assert.equal(snap.accounts.length, 2);
    const idA = makeAccountId(acctA.userId, acctA.accountId);
    const idB = makeAccountId(acctB.userId, acctB.accountId);
    assert.equal(snap.activeId, idA);

    // Simulate Codex rotating Account A's refresh token right before exit.
    const authA2 = makeAuthJson({ ...acctA, refresh: 'rt_a2_rotated' });
    await writeFile(path.join(codexHome, 'auth.json'), authA2);

    // Switch A -> B: must preserve authA2 in slot A, backup authA2, and write authB1 to active auth.json.
    vault.prepareSwitchTo(idB);
    const switched = vault.applySwitchTo(idB, {
      switchId: '11111111-1111-4111-8111-111111111111',
      fromId: idA,
      fromUserId: acctA.userId,
      fromAccountId: acctA.accountId,
      targetId: idB,
      targetUserId: acctB.userId,
      targetAccountId: acctB.accountId
    });
    assert.equal(switched.id, idB);

    const activeNow = parseAuthJson(await readFile(path.join(codexHome, 'auth.json'), 'utf8'));
    assert.equal(activeNow.id, idB);
    assert.equal(parseAuthJson(vault.readSlotRaw(idA)).refreshHash, parseAuthJson(authA2).refreshHash);
    assert.equal(parseAuthJson(vault.readBackupRaw()).refreshHash, parseAuthJson(authA2).refreshHash);

    // Alias, disable, remove guards.
    assert.equal(vault.setAlias(idB, 'Work Pro'), true);
    assert.equal(vault.setDisabled(idA, true), true);
    assert.throws(() => vault.removeAccount(idB), /cannot-remove-active/);
    assert.equal(vault.removeAccount(idA), true);
    assert.equal(vault.snapshot().accounts.length, 1);
    assert.equal(vault.snapshot().accounts[0].alias, 'Work Pro');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('selectBestAutoSwitchCandidate ranks enabled valid accounts by remaining quota', () => {
  const accounts = [
    { id: 'acct-000000000001', hasCredential: true, disabled: false, authError: null, five: { used: 100 }, week: { used: 20 }, lastUsedAt: 100 },
    { id: 'acct-000000000002', hasCredential: true, disabled: true, authError: null, five: { used: 0 }, week: { used: 0 }, lastUsedAt: 50 },
    { id: 'acct-000000000003', hasCredential: true, disabled: false, authError: 'expired', five: { used: 0 }, week: { used: 0 }, lastUsedAt: 50 },
    { id: 'acct-000000000004', hasCredential: true, disabled: false, authError: null, five: { used: 60 }, week: { used: 10 }, lastUsedAt: 80 },
    { id: 'acct-000000000005', hasCredential: true, disabled: false, authError: null, five: { used: 15 }, week: { used: 40 }, lastUsedAt: 90 }
  ];
  const best = selectBestAutoSwitchCandidate(accounts, 'acct-000000000001', '5h', Date.now());
  assert.equal(best?.id, 'acct-000000000005');

  const bestWeekly = selectBestAutoSwitchCandidate(accounts, 'acct-000000000001', '7d', Date.now());
  assert.equal(bestWeekly?.id, 'acct-000000000004');
});

test('addAccount runs OAuth in isolated temp CODEX_HOME without touching live auth.json', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'pt-add-test-'));
  try {
    const codexHome = path.join(root, 'codex');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(codexHome, { recursive: true });
    const liveRaw = makeAuthJson(acctA);
    await writeFile(path.join(codexHome, 'auth.json'), liveRaw);

    let openedUrl = '';
    let loginHomeUsed = '';
    const runner = createAccountSwitch(codexHome, {
      binary: 'fake-codex',
      migrateLegacy: false,
      connect(tempHome) {
        loginHomeUsed = tempHome;
        return {
          async init() {},
          async rpc(method) {
            if (method === 'account/login/start') {
              return { type: 'chatgpt', loginId: 'login-1', authUrl: 'https://auth.openai.com/oauth/authorize?state=secret123' };
            }
            if (method === 'account/read') {
              return { account: { type: 'chatgpt', email: acctB.email, planType: acctB.plan } };
            }
            if (method === 'account/rateLimits/read') {
              return {
                ordinaryUsageAllowed: true,
                rateLimits: {
                  limitId: 'codex',
                  primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1800000000 },
                  secondary: { usedPercent: 10, windowDurationMins: 10080, resetsAt: 1800500000 },
                  planType: 'pro'
                }
              };
            }
            throw Error('unexpected ' + method);
          },
          async completed() {
            await writeFile(path.join(tempHome, 'auth.json'), makeAuthJson(acctB));
            return true;
          },
          close() {}
        };
      },
      open(url) { openedUrl = url; }
    });

    const reqId = '11111111-1111-4111-8111-111111111111';
    await runner.handle({ id: reqId, action: 'add', alias: 'Second Pro' });

    assert.match(openedUrl, /^https:\/\/auth\.openai\.com\//);
    assert.notEqual(path.resolve(loginHomeUsed), path.resolve(codexHome));
    assert.equal(runner.state.status, 'added');
    assert.ok(!JSON.stringify(runner.state).includes('secret123'));
    // Live auth.json remained untouched!
    assert.equal(await readFile(path.join(codexHome, 'auth.json'), 'utf8'), liveRaw);

    const accounts = runner.directory.accounts;
    assert.equal(accounts.length, 2);
    const added = accounts.find(a => a.email === acctB.email);
    assert.equal(added.alias, 'Second Pro');
    assert.equal(added.five.used, 25);
    assert.equal(added.week.used, 10);
    runner.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('refreshQuotas probes saved accounts in temp dirs, saves rotated tokens, and flags expired tokens', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'pt-refresh-test-'));
  try {
    const codexHome = path.join(root, 'codex');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(codexHome, { recursive: true });
    await writeFile(path.join(codexHome, 'auth.json'), makeAuthJson(acctA));

    const vault = createAccountVault(codexHome);
    vault.syncActiveFromDisk();
    vault.saveSlotFromAuthText(makeAuthJson(acctB));
    const idA = makeAccountId(acctA.userId, acctA.accountId);
    const idB = makeAccountId(acctB.userId, acctB.accountId);

    const runner = createAccountSwitch(codexHome, {
      binary: 'fake-codex',
      vault,
      migrateLegacy: false,
      connect(tempHome) {
        return {
          async init() {},
          async rpc(method) {
            const raw = await readFile(path.join(tempHome, 'auth.json'), 'utf8');
            const parsed = parseAuthJson(raw);
            if (parsed.id === idB) {
              if (method === 'account/read') return { account: null };
            }
            if (method === 'account/read') {
              await writeFile(path.join(tempHome, 'auth.json'), makeAuthJson({ ...acctA, refresh: 'rt_refreshed', lastRefresh: '2026-12-20T11:00:00Z' }));
              return { account: { type: 'chatgpt', email: acctA.email, planType: 'plus' } };
            }
            if (method === 'account/rateLimits/read') {
              return {
                ordinaryUsageAllowed: true,
                rateLimits: {
                  primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1800001000 },
                  secondary: { usedPercent: 18, windowDurationMins: 10080, resetsAt: 1800600000 }
                }
              };
            }
            return {};
          },
          close() {}
        };
      }
    });

    await runner.refreshQuotas({ force: true });
    const a = runner.directory.accounts.find(x => x.id === idA);
    const b = runner.directory.accounts.find(x => x.id === idB);
    assert.equal(a.five.used, 42);
    assert.equal(a.week.used, 18);
    assert.equal(a.authError, null);
    assert.equal(parseAuthJson(vault.readSlotRaw(idA)).refreshHash, parseAuthJson(makeAuthJson({ ...acctA, refresh: 'rt_refreshed', lastRefresh: '2026-12-20T11:00:00Z' })).refreshHash);
    assert.equal(b.authError, 'expired');
    runner.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('switch swaps auth.json via performSwitch and confirms via syncDesktop with thread return', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'pt-switch-test-'));
  try {
    const codexHome = path.join(root, 'codex');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(codexHome, { recursive: true });
    await writeFile(path.join(codexHome, 'auth.json'), makeAuthJson(acctA));

    const vault = createAccountVault(codexHome);
    vault.syncActiveFromDisk();
    vault.saveSlotFromAuthText(makeAuthJson(acctB));
    const idB = makeAccountId(acctB.userId, acctB.accountId);
    const threadId = '22222222-2222-4222-8222-222222222222';

    const steps = [];
    const runner = createAccountSwitch(codexHome, {
      binary: 'fake-codex',
      vault,
      migrateLegacy: false,
      async performSwitch({ applyAuthSwap }) {
        steps.push('stop-app');
        applyAuthSwap();
        steps.push('relaunch-app');
        return true;
      }
    });

    const switchId = '33333333-3333-4333-8333-333333333333';
    await runner.handle({ id: switchId, action: 'switch', targetId: idB, thread: threadId });
    assert.deepEqual(steps, ['stop-app', 'relaunch-app']);
    assert.equal(runner.state.status, 'verifying');
    assert.equal(parseAuthJson(await readFile(path.join(codexHome, 'auth.json'), 'utf8')).id, idB);

    // Desktop reconnects and reports the new identity.
    await runner.handle({
      action: 'syncDesktop',
      userId: acctB.userId,
      accountId: acctB.accountId,
      email: acctB.email,
      plan: acctB.plan,
      five: { used: 12, minutes: 300, resetsAt: 1800000000 },
      week: { used: 5, minutes: 10080, resetsAt: 1800500000 },
      running: false
    });
    assert.equal(runner.state.status, 'done');
    assert.equal(runner.state.threadId, threadId);
    assert.equal(vault.snapshot().pendingSwitch, null);
    runner.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('reject external or insecure browser targets and extractRateLimitSummary parses windows', () => {
  for (const url of ['file:///tmp', 'http://auth.openai.com', 'https://auth.openai.com.example.org', 'https://bad@chatgpt.com']) {
    assert.throws(() => browserUrl(url));
  }
  assert.equal(browserUrl('https://auth.openai.com/oauth/authorize?a=1'), 'https://auth.openai.com/oauth/authorize?a=1');

  const summary = extractRateLimitSummary({
    ordinaryUsageAllowed: false,
    rateLimitsByLimitId: {
      codex: {
        primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: 1797784596 },
        secondary: { usedPercent: 33, windowDurationMins: 10080, resetsAt: 1798330578 },
        planType: 'plus'
      }
    }
  });
  assert.equal(summary.five.used, 100);
  assert.equal(summary.week.used, 33);
  assert.equal(summary.ordinaryUsageAllowed, false);
});

test('installAccountPanel handles 1-click switch, busy confirmation, and post-switch thread resume', () => {
  const items = new Map();
  const els = {};
  const view = { querySelector: sel => els[sel.slice(9)] ??= { dataset: {} } };
  let busy = false;
  let closed = false;
  let clickedRow = false;
  const threadId = '44444444-4444-4444-8444-444444444444';
  const row = {
    getAttribute: k => k.endsWith('host-id') ? 'local' : 'local:' + threadId,
    click() { clickedRow = true; }
  };
  const doc = {
    querySelector: sel => {
      if (sel.includes('stop-button')) return busy ? {} : null;
      if (sel.includes('thread-active')) return clickedRow ? row : row;
      if (sel.includes(threadId)) return row;
      return null;
    }
  };
  const storage = {
    getItem: k => items.get(k),
    setItem: (k, v) => items.set(k, v),
    removeItem: k => items.delete(k)
  };
  const factory = Function('document', 'localStorage', 'return (' + installAccountPanel.toString() + ')')(doc, storage);
  const panel = factory(
    view,
    { t: k => k },
    { cycleAccount: () => ({ userId: acctA.userId, accountId: acctA.accountId }), desktopProfile: () => ({ email: acctA.email, plan: 'plus' }) },
    () => { closed = true; },
    true,
    () => {}
  );

  // When generating, switchTo shows busy confirmation instead of immediate switch.
  busy = true;
  assert.equal(panel.switchTo({ isTrusted: true }, { id: 'acct-bbbbbbbbbbbb', alias: 'Beta' }), false);
  assert.equal(els.status.textContent, 'account.busy');
  assert.equal(els.force.hidden, false);

  // Confirming "Switch anyway" sends force switch.
  els.force.onclick({ isTrusted: true });
  const req = panel.sync();
  assert.equal(req.action, 'switch');
  assert.equal(req.targetId, 'acct-bbbbbbbbbbbb');
  assert.equal(req.force, true);
  assert.equal(req.thread, threadId);

  // Server confirms switch done -> closes panel and restores local thread.
  busy = false;
  panel.sync({ id: req.id, action: 'switch', status: 'done', threadId, at: Date.now() });
  assert.equal(closed, true);
});

test('findWindowsCodexProcesses excludes --user-data-dir by default and stopAndRelaunchWindowsCodex swaps strictly after exit', async () => {
  const homeDir = 'C:\\Users\\Alice';
  const exe = 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe';
  const raw = JSON.stringify([
    { pid: 10, name: 'ChatGPT.exe', executablePath: exe, commandLine: `"${exe}" --remote-debugging-port=0`, creationMs: 1000 },
    { pid: 11, name: 'ChatGPT.exe', executablePath: exe, commandLine: `"${exe}" --user-data-dir=C:\\Users\\Alice\\.powertools-profiles\\paired-v1\\electron --remote-debugging-port=0`, creationMs: 2000 },
    { pid: 12, name: 'ChatGPT.exe', executablePath: exe, commandLine: `"${exe}" --user-data-dir=C:\\Temp\\preview`, creationMs: 3000 }
  ]);
  const normal = findWindowsCodexProcesses(raw, null, 5000, { homeDir });
  assert.deepEqual(normal.map(p => p.pid), [10]);

  const withLegacy = findWindowsCodexProcesses(raw, null, 5000, { homeDir, includeLegacyProfiles: true });
  assert.deepEqual(withLegacy.map(p => p.pid), [10, 11]);

  const events = [];
  let runningPids = [10, 11];
  let launched = false;
  const ok = await stopAndRelaunchWindowsCodex({
    target: { kind: 'exe', executablePath: exe, exeName: 'ChatGPT.exe' },
    port: '0',
    codexHome: 'C:\\Users\\Alice\\.codex',
    listProcessesImpl: async ({ includeLegacyProfiles } = {}) => {
      if (launched) return [{ pid: 99, hasCdp: true, executablePath: exe }];
      return runningPids
        .filter(pid => includeLegacyProfiles || pid === 10)
        .map(pid => ({ pid, hasCdp: true, executablePath: exe }));
    },
    listAppServersImpl: async () => [],
    closeImpl: async pid => {
      events.push('close:' + pid);
      runningPids = runningPids.filter(x => x !== pid);
      return true;
    },
    applyAuthSwap: async () => {
      assert.equal(runningPids.length, 0, 'auth swap must only run after all desktop instances exit');
      events.push('swap');
    },
    launchImpl: async () => {
      events.push('launch');
      launched = true;
    },
    delayImpl: async () => {}
  });
  assert.equal(ok, true);
  assert.deepEqual(events, ['close:10', 'close:11', 'swap', 'launch']);
});
