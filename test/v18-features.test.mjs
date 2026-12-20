import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createAccountVault,
  sanitizeExpiresAt,
  sanitizeNote
} from '../desktop/account-vault.mjs';
import { createAccountSwitch } from '../desktop/account-switch.mjs';
import {
  PROTECTED_FORMAT,
  createCredentialProtector,
  isProtectedEnvelopeText
} from '../desktop/credential-protect.mjs';
import {
  chromiumProxyArgs,
  detectLocalProxies,
  extractProcessProxyArg,
  inspectProxyRuntime,
  loadProxyConfig,
  maskProxyUrl,
  normalizeProxyBypass,
  normalizeProxyUrl,
  parseMacScutilProxy,
  parseWindowsRegProxy,
  probeProxyConnectivity,
  proxyEnvPatch,
  saveProxyConfig
} from '../desktop/proxy.mjs';
import {
  appendCurveSample,
  buildBurnCurveGeometry,
  computeExpiryStatus,
  computeWeeklyPace
} from '../desktop/quota-analytics.mjs';
import { findWindowsCodexProcesses, launchWindowsCodexWithCdp } from '../desktop/win32.mjs';

function makeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

function makeAuthJson({ userId, accountId, email, name = 'Tester', plan = 'plus', refresh = 'rt-1', lastRefresh = '2026-12-20T10:00:00Z' }) {
  const authClaim = {
    chatgpt_user_id: userId,
    chatgpt_account_id: accountId,
    chatgpt_plan_type: plan
  };
  return JSON.stringify({
    auth_mode: 'chatgpt',
    OPENAI_API_KEY: null,
    tokens: {
      id_token: makeJwt({ email, name, 'https://api.openai.com/auth': authClaim }),
      access_token: makeJwt({ email, 'https://api.openai.com/auth': authClaim }),
      refresh_token: refresh,
      account_id: accountId
    },
    last_refresh: lastRefresh
  }, null, 2);
}

test('credential-protect: Windows DPAPI round-trips, hides plaintext, binds entropy to slotId', { skip: process.platform !== 'win32' }, () => {
  const protector = createCredentialProtector({ platform: 'win32' });
  const avail = protector.checkAvailability();
  assert.equal(avail.available, true);
  assert.equal(avail.backend, 'win32-dpapi');

  const secret = makeAuthJson({ userId: 'u-dpapi', accountId: 'a-dpapi', email: 'secret-dpapi@example.com', refresh: 'SUPER_SECRET_REFRESH_TOKEN_12345' });
  const enc = protector.protectSlot('acct-111122223333', secret);
  assert.equal(enc.protected, true);
  assert.equal(enc.backend, 'win32-dpapi');
  assert.equal(isProtectedEnvelopeText(enc.storageText), true);
  assert.ok(!enc.storageText.includes('SUPER_SECRET_REFRESH_TOKEN_12345'));
  assert.ok(!enc.storageText.includes('secret-dpapi@example.com'));

  const dec = protector.unprotectSlot('acct-111122223333', enc.storageText);
  assert.equal(dec?.plainText, secret);
  assert.equal(dec?.protected, true);

  // Wrong slot entropy must fail decryption
  const wrong = protector.unprotectSlot('acct-999988887777', enc.storageText);
  assert.equal(wrong, null);
});

test('credential-protect: graceful file fallback on constrained language or disabled mode', () => {
  const disabled = createCredentialProtector({ enabled: false });
  assert.equal(disabled.checkAvailability().available, false);
  const res = disabled.protectSlot('acct-111122223333', '{"ok":true}');
  assert.equal(res.protected, false);
  assert.equal(res.backend, 'file');
  assert.equal(res.storageText, '{"ok":true}');

  const constrained = createCredentialProtector({
    platform: 'win32',
    spawnSyncImpl: () => ({ status: 1, stdout: '{"ok":false,"reason":"constrained-language"}', stderr: '' })
  });
  const avail = constrained.checkAvailability();
  assert.equal(avail.available, false);
  assert.equal(avail.reason, 'constrained-language');
});

test('account-vault: migrates plaintext slots to DPAPI, preserves notes/expiry, tracks burn curves', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pt-v18-vault-'));
  try {
    const authA = makeAuthJson({ userId: 'u-1', accountId: 'a-1', email: 'one@example.com', name: 'One', plan: 'plus', refresh: 'rt-one-secret' });
    const authB = makeAuthJson({ userId: 'u-2', accountId: 'a-2', email: 'two@example.com', name: 'Two', plan: 'plus', refresh: 'rt-two-secret' });
    await writeFile(path.join(dir, 'auth.json'), authA);

    // 1. Create plaintext vault first (simulating v0.17.0 upgrade)
    let fakeNow = Date.UTC(2026, 11, 20, 12, 0, 0);
    const plainVault = createAccountVault(dir, { encrypt: false, now: () => fakeNow });
    plainVault.syncActiveFromDisk();
    const acctB = plainVault.saveSlotFromAuthText(authB, { alias: 'Projects', note: '500 RUB monthly', expiresAt: '2027-01-20' });
    const acctA = plainVault.snapshot().accounts.find(a => a.email === 'one@example.com');

    assert.equal(sanitizeNote('  hello\nworld  '), 'hello world');
    assert.equal(sanitizeExpiresAt('2027-01-20'), '2027-01-20');
    assert.equal(sanitizeExpiresAt('2026-02-30'), null);
    assert.equal(sanitizeExpiresAt(''), null);

    // Update meta on account A
    plainVault.updateAccountMeta(acctA.id, { alias: 'Main Plus', note: 'Daily driver', expiresAt: '2026-12-23' });

    // Record several quota points over time for burn curves
    const resetFive = Math.floor(fakeNow / 1000) + 3 * 3600;
    const resetWeek = Math.floor(fakeNow / 1000) + 5 * 86400;
    plainVault.updateQuota(acctA.id, {
      five: { used: 10, minutes: 300, resetsAt: resetFive },
      week: { used: 20, minutes: 10080, resetsAt: resetWeek },
      quotaAt: fakeNow
    });
    fakeNow += 30 * 60_000;
    plainVault.updateQuota(acctA.id, {
      five: { used: 35, minutes: 300, resetsAt: resetFive },
      week: { used: 28, minutes: 10080, resetsAt: resetWeek },
      quotaAt: fakeNow
    });

    // 2. Re-open with encryption enabled (real DPAPI on Windows, mock on non-Windows)
    const mockProtector = process.platform === 'win32' ? undefined : {
      mode: 'mock-enc',
      checkAvailability: () => ({ available: true, backend: 'mock-enc', reason: '' }),
      protectSlot: (id, txt) => ({
        protected: true,
        backend: 'mock-enc',
        storageText: JSON.stringify({ format: PROTECTED_FORMAT, backend: 'mock-enc', data: Buffer.from(txt).toString('base64') })
      }),
      unprotectSlot: (id, txt) => {
        const env = JSON.parse(txt);
        return env.format === PROTECTED_FORMAT
          ? { plainText: Buffer.from(env.data, 'base64').toString('utf8'), protected: true, backend: 'mock-enc' }
          : { plainText: txt, protected: false, backend: 'file' };
      },
      deleteSlot: () => true
    };
    const encVault = createAccountVault(dir, { protector: mockProtector, now: () => fakeNow });
    const mig = encVault.migrateSlotsToProtected();
    assert.equal(mig.migrated, 2);

    // Verify encrypted on disk (raw token not in file!)
    const rawDiskB = await readFile(encVault.slotPath(acctB.id), 'utf8');
    assert.equal(isProtectedEnvelopeText(rawDiskB), true);
    assert.ok(!rawDiskB.includes('rt-two-secret'));

    // Verify snapshot exposes encryption status, meta, and burn curve points
    const snap = encVault.snapshot();
    assert.equal(snap.protection.allEncrypted, true);
    assert.equal(snap.protection.encryptedCount, 2);
    const snapA = snap.accounts.find(a => a.id === acctA.id);
    const snapB = snap.accounts.find(a => a.id === acctB.id);
    assert.equal(snapA.alias, 'Main Plus');
    assert.equal(snapA.note, 'Daily driver');
    assert.equal(snapA.expiresAt, '2026-12-23');
    assert.equal(snapA.curves.five.length, 2);
    assert.equal(snapA.curves.five[0].left, 90);
    assert.equal(snapA.curves.five[1].left, 65);
    assert.equal(snapB.note, '500 RUB monthly');
    assert.equal(snapB.expiresAt, '2027-01-20');

    // Verify atomic switch decrypts slot B and writes valid plaintext auth.json for Codex
    encVault.applySwitchTo(acctB.id);
    const liveAuth = await readFile(path.join(dir, 'auth.json'), 'utf8');
    assert.ok(liveAuth.includes('rt-two-secret'));
    // And backup file is also protected!
    const rawBak = await readFile(encVault.backupPath, 'utf8');
    assert.equal(isProtectedEnvelopeText(rawBak), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('quota-analytics: weekly pace, expiry countdown, and burn curve geometry', () => {
  const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
  const DAY = 86_400_000;

  // 3.5 days elapsed (50% remaining expected), 70% actual remaining -> +20% surplus
  const surplus = computeWeeklyPace({
    used: 30,
    minutes: 10080,
    resetsAt: Math.floor((nowMs + 3.5 * DAY) / 1000)
  }, nowMs);
  assert.equal(surplus.status, 'surplus');
  assert.equal(surplus.expectedLeftPct, 50);
  assert.equal(surplus.deltaPct, 20);
  assert.equal(surplus.dailyBudgetPct, 20);

  // 3.5 days elapsed (50% expected), 25% actual remaining -> -25% fast burning!
  const fast = computeWeeklyPace({
    used: 75,
    minutes: 10080,
    resetsAt: Math.floor((nowMs + 3.5 * DAY) / 1000)
  }, nowMs);
  assert.equal(fast.status, 'fast');
  assert.equal(fast.deltaPct, -25);
  assert.equal(fast.willLastUntilReset, false);
  assert.ok(fast.projectedDaysLeft > 1 && fast.projectedDaysLeft < 2);

  // Expiry statuses
  assert.equal(computeExpiryStatus('2026-12-19', nowMs).tone, 'expired');
  assert.equal(computeExpiryStatus('2026-12-20', nowMs).tone, 'today');
  assert.equal(computeExpiryStatus('2026-12-22', nowMs).tone, 'soon');
  assert.equal(computeExpiryStatus('2027-01-20', nowMs).tone, 'ok');

  // Burn curve cycle-reset slicing + Bezier + dashed pace path
  let bucket = { resetsAt: null, points: [] };
  bucket = appendCurveSample(bucket, { atMs: nowMs - 6 * 3600_000, left: 20, resetsAt: Math.floor((nowMs + DAY) / 1000) });
  // Quota jumps back to 100% -> new cycle segment
  bucket = appendCurveSample(bucket, { atMs: nowMs - 2 * 3600_000, left: 100, resetsAt: Math.floor((nowMs + 3.5 * DAY) / 1000) });
  bucket = appendCurveSample(bucket, { atMs: nowMs - 1 * 3600_000, left: 82, resetsAt: Math.floor((nowMs + 3.5 * DAY) / 1000) });
  bucket = appendCurveSample(bucket, { atMs: nowMs, left: 70, resetsAt: Math.floor((nowMs + 3.5 * DAY) / 1000) });
  assert.equal(bucket.points.length, 3);

  const geom = buildBurnCurveGeometry(bucket.points, { weekPace: surplus });
  assert.equal(geom.hasCurve, true);
  assert.equal(geom.consumedPct, 30);
  assert.ok(geom.linePath.startsWith('M '));
  assert.ok(geom.areaPath.endsWith(' Z'));
  assert.ok(geom.pacePath.startsWith('M '));
});

test('proxy: URL validation, masking, bypass loopback preservation, Chromium args, and runtime diff', () => {
  assert.equal(normalizeProxyUrl('http://127.0.0.1:7890'), 'http://127.0.0.1:7890');
  assert.equal(normalizeProxyUrl('socks://127.0.0.1:10808'), 'socks5://127.0.0.1:10808');
  assert.equal(normalizeProxyUrl('socks5h://user:pass@127.0.0.1:1080'), 'socks5h://user:pass@127.0.0.1:1080');
  assert.equal(normalizeProxyUrl('ftp://127.0.0.1:21'), null);
  assert.equal(normalizeProxyUrl('http://127.0.0.1:7890/badpath'), null);
  assert.equal(maskProxyUrl('http://alice:secret@127.0.0.1:7890'), 'http://***@127.0.0.1:7890');

  const bypass = normalizeProxyBypass('*.internal.corp, 10.0.0.0/8');
  assert.equal(bypass, 'localhost,127.0.0.1,::1,*.internal.corp,10.0.0.0/8');

  const args = chromiumProxyArgs({ enabled: true, url: 'socks5h://user:pass@127.0.0.1:10808', bypass });
  assert.deepEqual(args, [
    '--proxy-server=socks5://127.0.0.1:10808',
    '--proxy-bypass-list=localhost;127.0.0.1;[::1];*.internal.corp;10.0.0.0/8'
  ]);

  const env = proxyEnvPatch({ enabled: true, url: 'http://127.0.0.1:7890', bypass });
  assert.equal(env.HTTPS_PROXY, 'http://127.0.0.1:7890');
  assert.equal(env.NO_PROXY, bypass);

  assert.equal(extractProcessProxyArg('"ChatGPT.exe" --remote-debugging-port=9222 --proxy-server=http://127.0.0.1:7890'), 'http://127.0.0.1:7890');

  const active = inspectProxyRuntime({ enabled: true, url: 'http://127.0.0.1:7890', bypass }, 'http://127.0.0.1:7890');
  assert.equal(active.applied, true);
  assert.equal(active.needsRestart, false);

  const notApplied = inspectProxyRuntime({ enabled: true, url: 'http://127.0.0.1:7890', bypass }, '');
  assert.equal(notApplied.needsRestart, true);
  assert.equal(notApplied.reason, 'not-applied');

  const needsDisable = inspectProxyRuntime({ enabled: false, url: 'http://127.0.0.1:7890', bypass }, 'http://127.0.0.1:7890');
  assert.equal(needsDisable.needsRestart, true);
  assert.equal(needsDisable.reason, 'needs-disable');

  const winParsed = parseWindowsRegProxy(`
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    127.0.0.1:7897
`);
  assert.equal(winParsed[0]?.url, 'http://127.0.0.1:7897');

  const macParsed = parseMacScutilProxy(`
<dictionary> {
  HTTPEnable : 1
  HTTPPort : 7890
  HTTPProxy : 127.0.0.1
}
`);
  assert.equal(macParsed[0]?.url, 'http://127.0.0.1:7890');
});

test('proxy: real HTTP CONNECT & SOCKS5 probe + local port detection', async () => {
  // Spin up an ephemeral HTTP CONNECT mock server
  const httpProxy = net.createServer(socket => {
    let data = '';
    socket.on('data', chunk => {
      data += chunk.toString('latin1');
      if (data.includes('\r\n\r\n')) {
        if (data.startsWith('CONNECT chatgpt.com:443 HTTP/1.1')) {
          socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        } else {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        }
      }
    });
  });
  await new Promise(resolve => httpProxy.listen(0, '127.0.0.1', resolve));
  const httpPort = httpProxy.address().port;

  // Spin up an ephemeral SOCKS5 mock server
  const socksProxy = net.createServer(socket => {
    let stage = 0;
    socket.on('data', chunk => {
      if (stage === 0 && chunk[0] === 0x05) {
        stage = 1;
        socket.write(Buffer.from([0x05, 0x00]));
      } else if (stage === 1 && chunk[0] === 0x05 && chunk[1] === 0x01) {
        stage = 2;
        socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0x01, 0xbb]));
      }
    });
  });
  await new Promise(resolve => socksProxy.listen(0, '127.0.0.1', resolve));
  const socksPort = socksProxy.address().port;

  try {
    const httpRes = await probeProxyConnectivity(`http://127.0.0.1:${httpPort}`, {
      targetHost: 'chatgpt.com',
      targetPort: 443,
      verifyTls: false,
      timeoutMs: 2000
    });
    assert.equal(httpRes.ok, true);
    assert.equal(httpRes.tunnelOk, true);

    const socksRes = await probeProxyConnectivity(`socks5://127.0.0.1:${socksPort}`, {
      targetHost: 'chatgpt.com',
      targetPort: 443,
      verifyTls: false,
      timeoutMs: 2000
    });
    assert.equal(socksRes.ok, true);
    assert.equal(socksRes.tunnelOk, true);

    const detected = await detectLocalProxies({
      platform: 'linux',
      env: {},
      ports: [
        { port: httpPort, label: 'MockHTTP', defaultProto: 'http' },
        { port: socksPort, label: 'MockSOCKS', defaultProto: 'socks5' }
      ],
      timeoutMs: 800
    });
    assert.equal(detected.length, 2);
    assert.equal(detected[0].url, `http://127.0.0.1:${httpPort}`);
    assert.equal(detected[1].url, `socks5://127.0.0.1:${socksPort}`);
  } finally {
    httpProxy.close();
    socksProxy.close();
  }
});

test('account-switch & win32: proxySave, proxyApplyRestart, setMeta, and launch proxy args/env', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pt-v18-sw-'));
  try {
    const authA = makeAuthJson({ userId: 'u-sw1', accountId: 'a-sw1', email: 'sw1@example.com', plan: 'plus' });
    await writeFile(path.join(dir, 'auth.json'), authA);

    let restartCount = 0;
    let runningProxy = '';
    const sw = createAccountSwitch(dir, {
      binary: 'codex',
      encrypt: false,
      migrateLegacy: false,
      getRunningProxy: () => runningProxy,
      performProxyRestart: async () => {
        restartCount++;
        const cfg = loadProxyConfig(dir);
        runningProxy = cfg.enabled ? cfg.url : '';
        return true;
      }
    });

    const acctId = sw.directory.accounts[0].id;
    const metaRes = await sw.handle({ action: 'setMeta', targetId: acctId, alias: 'Plus #1', note: '500r/mo', expiresAt: '2027-01-20' });
    assert.equal(metaRes.ok, true);
    assert.equal(metaRes.directory.accounts[0].note, '500r/mo');
    assert.equal(metaRes.directory.accounts[0].expiresAt, '2027-01-20');

    const saveRes = await sw.handle({ action: 'proxySave', enabled: true, url: 'http://127.0.0.1:7897', bypass: 'localhost' });
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.proxy.needsRestart, true);
    assert.equal(saveRes.proxy.bypass, 'localhost,127.0.0.1,::1');

    const applyRes = await sw.handle({ action: 'proxyApplyRestart' });
    assert.equal(applyRes.ok, true);
    assert.equal(restartCount, 1);
    assert.equal(applyRes.proxy.applied, true);
    assert.equal(applyRes.proxy.needsRestart, false);

    // Verify win32 launcher injects proxy args + envPatch
    let spawnedArgs = [];
    let spawnedEnv = null;
    await launchWindowsCodexWithCdp(
      { kind: 'exe', executablePath: 'C:\\Apps\\ChatGPT.exe', exeName: 'ChatGPT.exe' },
      '0',
      {
        proxyConfig: loadProxyConfig(dir),
        spawnImpl: (cmd, args, opts) => {
          spawnedArgs = args;
          spawnedEnv = opts.env;
          return {
            once(ev, cb) { if (ev === 'spawn') queueMicrotask(cb); },
            removeListener() {},
            unref() {}
          };
        }
      }
    );
    assert.ok(spawnedArgs.includes('--proxy-server=http://127.0.0.1:7897'));
    assert.ok(spawnedArgs.some(a => a.startsWith('--proxy-bypass-list=localhost;127.0.0.1;[::1]')));
    assert.equal(spawnedEnv.HTTPS_PROXY, 'http://127.0.0.1:7897');

    // Verify findWindowsCodexProcesses extracts running --proxy-server
    const procs = findWindowsCodexProcesses([
      {
        ProcessId: 4242,
        Name: 'ChatGPT.exe',
        ExecutablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.0_x64__abc\\app\\ChatGPT.exe',
        CommandLine: '"ChatGPT.exe" --remote-debugging-port=55555 --proxy-server=http://127.0.0.1:7897'
      }
    ]);
    assert.equal(procs[0]?.proxyServer, 'http://127.0.0.1:7897');

    // Cleanly verify saveProxyConfig rejects invalid URL
    assert.throws(() => saveProxyConfig(dir, { enabled: true, url: 'not-a-proxy' }), /invalid-proxy-url/);
    sw.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
