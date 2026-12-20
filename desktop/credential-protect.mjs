import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const PROTECTED_FORMAT = 'codex-powertools-protected-v1';

const WIN32_POLICY_ERROR_RE = /ConstrainedLanguage|CannotDefineNewType|MethodInvocationNotSupportedInConstrainedLanguage|PermissionDenied.*Add-Type/i;
const SLOT_ID_RE = /^[a-zA-Z0-9._:-]{1,96}$/;
const DARWIN_SERVICE = 'codex-powertools-account';

const WIN32_DPAPI_SCRIPT = `
$ErrorActionPreference = 'Stop'
if ($ExecutionContext.SessionState.LanguageMode -eq 'ConstrainedLanguage') {
  Write-Output '{"ok":false,"reason":"constrained-language"}'
  exit 1
}
$inputBytes = $null
$outputBytes = $null
try {
  Add-Type -AssemblyName System.Security
  $raw = [Console]::In.ReadToEnd().Trim()
  if ([string]::IsNullOrEmpty($raw)) {
    Write-Output '{"ok":false,"error":"empty-input"}'
    exit 1
  }
  $inputBytes = [Convert]::FromBase64String($raw)
  $entropy = [Text.Encoding]::UTF8.GetBytes($env:PT_DPAPI_ENTROPY)
  $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
  if ($env:PT_DPAPI_OP -eq 'protect') {
    $outputBytes = [Security.Cryptography.ProtectedData]::Protect($inputBytes, $entropy, $scope)
  } elseif ($env:PT_DPAPI_OP -eq 'unprotect') {
    $outputBytes = [Security.Cryptography.ProtectedData]::Unprotect($inputBytes, $entropy, $scope)
  } else {
    Write-Output '{"ok":false,"error":"unknown-op"}'
    exit 1
  }
  Write-Output ('{"ok":true,"data":"' + [Convert]::ToBase64String($outputBytes) + '"}')
} catch {
  $msg = $_.Exception.Message -replace '[\\r\\n]+', ' '
  Write-Output ('{"ok":false,"error":' + ($msg | ConvertTo-Json -Compress) + '}')
  exit 1
} finally {
  if ($inputBytes -ne $null) { [Array]::Clear($inputBytes, 0, $inputBytes.Length) }
  if ($outputBytes -ne $null) { [Array]::Clear($outputBytes, 0, $outputBytes.Length) }
}
`;

function resolvePowerShellExe(env = process.env) {
  const sysRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
  const full = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return existsSync(full) ? full : 'powershell.exe';
}

export function isProtectedEnvelopeText(rawText) {
  if (typeof rawText !== 'string') return false;
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed?.format === PROTECTED_FORMAT && typeof parsed.backend === 'string';
  } catch {
    return false;
  }
}

export function parseProtectedEnvelope(rawText) {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed?.format !== PROTECTED_FORMAT || typeof parsed.backend !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createCredentialProtector({
  platform = process.platform,
  env = process.env,
  enabled = true,
  spawnSyncImpl = spawnSync
} = {}) {
  const mode = !enabled
    ? 'file'
    : platform === 'win32'
      ? 'win32-dpapi'
      : platform === 'darwin'
        ? 'darwin-keychain'
        : 'file';

  let availability = mode === 'file' ? { available: false, backend: 'file', reason: enabled ? 'unsupported-os' : 'disabled' } : null;

  function validateSlotId(slotId) {
    const clean = String(slotId || '').trim();
    if (!SLOT_ID_RE.test(clean)) throw Error('invalid-slot-id');
    return clean;
  }

  function runWin32Dpapi(op, slotId, base64Payload) {
    const entropy = `codex-powertools:v1:${validateSlotId(slotId)}`;
    const exe = resolvePowerShellExe(env);
    const res = spawnSyncImpl(
      exe,
      ['-NoProfile', '-NonInteractive', '-NoLogo', '-Command', WIN32_DPAPI_SCRIPT],
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
        input: base64Payload + '\n',
        env: {
          ...env,
          PT_DPAPI_OP: op,
          PT_DPAPI_ENTROPY: entropy
        }
      }
    );
    const line = String(res.stdout || '').trim().split(/\r?\n/).filter(Boolean).at(-1) || '';
    let parsed = null;
    try { parsed = JSON.parse(line); } catch {}
    if (res.status === 0 && parsed?.ok && typeof parsed.data === 'string') {
      return { ok: true, data: parsed.data };
    }
    const stderr = String(res.stderr || '');
    const reason = parsed?.reason === 'constrained-language' || WIN32_POLICY_ERROR_RE.test(stderr)
      ? 'constrained-language'
      : (res.error?.code || parsed?.error || 'dpapi-failed');
    return { ok: false, reason: String(reason) };
  }

  function runDarwinKeychain(op, slotId, payloadBase64 = '') {
    const account = validateSlotId(slotId);
    if (op === 'write') {
      const res = spawnSyncImpl(
        '/usr/bin/security',
        ['add-generic-password', '-U', '-s', DARWIN_SERVICE, '-a', account, '-w', payloadBase64],
        { encoding: 'utf8', timeout: 10000 }
      );
      return res.status === 0 ? { ok: true } : { ok: false, reason: String(res.stderr || res.error?.message || 'keychain-write-failed').trim() };
    }
    if (op === 'read') {
      const res = spawnSyncImpl(
        '/usr/bin/security',
        ['find-generic-password', '-s', DARWIN_SERVICE, '-a', account, '-w'],
        { encoding: 'utf8', timeout: 10000 }
      );
      if (res.status === 0) {
        return { ok: true, data: String(res.stdout || '').trim() };
      }
      return { ok: false, reason: String(res.stderr || res.error?.message || 'keychain-read-failed').trim() };
    }
    if (op === 'delete') {
      const res = spawnSyncImpl(
        '/usr/bin/security',
        ['delete-generic-password', '-s', DARWIN_SERVICE, '-a', account],
        { encoding: 'utf8', timeout: 10000 }
      );
      return { ok: res.status === 0 || /could not be found/i.test(String(res.stderr || '')) };
    }
    return { ok: false, reason: 'unknown-op' };
  }

  function checkAvailability() {
    if (availability) return availability;
    if (mode === 'win32-dpapi') {
      const probePayload = Buffer.from('codex-powertools-probe', 'utf8').toString('base64');
      const enc = runWin32Dpapi('protect', 'probe-check', probePayload);
      if (!enc.ok) {
        availability = { available: false, backend: 'file', reason: enc.reason };
        return availability;
      }
      const dec = runWin32Dpapi('unprotect', 'probe-check', enc.data);
      if (!dec.ok || dec.data !== probePayload) {
        availability = { available: false, backend: 'file', reason: dec.reason || 'dpapi-verify-failed' };
        return availability;
      }
      availability = { available: true, backend: 'win32-dpapi', reason: '' };
      return availability;
    }
    if (mode === 'darwin-keychain') {
      const res = spawnSyncImpl('/usr/bin/security', ['default-keychain'], { encoding: 'utf8', timeout: 5000 });
      availability = res.status === 0
        ? { available: true, backend: 'darwin-keychain', reason: '' }
        : { available: false, backend: 'file', reason: 'keychain-unavailable' };
      return availability;
    }
    availability = { available: false, backend: 'file', reason: 'unsupported-os' };
    return availability;
  }

  function protectSlot(slotId, plainText) {
    if (typeof plainText !== 'string' || !plainText) {
      throw Error('empty-secret');
    }
    if (mode === 'file') {
      return { protected: false, backend: 'file', storageText: plainText };
    }
    const cleanId = validateSlotId(slotId);
    const plainBuf = Buffer.from(plainText, 'utf8');
    const b64 = plainBuf.toString('base64');
    plainBuf.fill(0);

    if (mode === 'win32-dpapi') {
      const res = runWin32Dpapi('protect', cleanId, b64);
      if (!res.ok) {
        if (res.reason === 'constrained-language') {
          availability = { available: false, backend: 'file', reason: res.reason };
        }
        return { protected: false, backend: 'file', reason: res.reason, storageText: plainText };
      }
      availability = { available: true, backend: 'win32-dpapi', reason: '' };
      const envelope = {
        format: PROTECTED_FORMAT,
        backend: 'win32-dpapi',
        data: res.data
      };
      return {
        protected: true,
        backend: 'win32-dpapi',
        storageText: JSON.stringify(envelope, null, 2) + '\n'
      };
    }

    if (mode === 'darwin-keychain') {
      const res = runDarwinKeychain('write', cleanId, b64);
      if (!res.ok) {
        return { protected: false, backend: 'file', reason: res.reason, storageText: plainText };
      }
      availability = { available: true, backend: 'darwin-keychain', reason: '' };
      const envelope = {
        format: PROTECTED_FORMAT,
        backend: 'darwin-keychain',
        ref: cleanId
      };
      return {
        protected: true,
        backend: 'darwin-keychain',
        storageText: JSON.stringify(envelope, null, 2) + '\n'
      };
    }

    return { protected: false, backend: 'file', storageText: plainText };
  }

  function unprotectSlot(slotId, storageText) {
    if (typeof storageText !== 'string' || !storageText.trim()) return null;
    const envelope = parseProtectedEnvelope(storageText);
    if (!envelope) {
      return { plainText: storageText, protected: false, backend: 'file' };
    }
    const cleanId = validateSlotId(slotId);
    if (envelope.backend === 'win32-dpapi') {
      if (platform !== 'win32' || typeof envelope.data !== 'string' || !envelope.data) return null;
      const res = runWin32Dpapi('unprotect', cleanId, envelope.data);
      if (!res.ok) return null;
      const buf = Buffer.from(res.data, 'base64');
      try {
        return { plainText: buf.toString('utf8'), protected: true, backend: 'win32-dpapi' };
      } finally {
        buf.fill(0);
      }
    }
    if (envelope.backend === 'darwin-keychain') {
      if (platform !== 'darwin') return null;
      const res = runDarwinKeychain('read', envelope.ref || cleanId);
      if (!res.ok || !res.data) return null;
      const buf = Buffer.from(res.data, 'base64');
      try {
        return { plainText: buf.toString('utf8'), protected: true, backend: 'darwin-keychain' };
      } finally {
        buf.fill(0);
      }
    }
    return null;
  }

  function deleteSlot(slotId) {
    if (mode !== 'darwin-keychain') return true;
    try {
      return runDarwinKeychain('delete', slotId).ok;
    } catch {
      return false;
    }
  }

  return {
    mode,
    checkAvailability,
    protectSlot,
    unprotectSlot,
    deleteSlot
  };
}
