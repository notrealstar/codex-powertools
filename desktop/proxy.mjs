import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { promisify } from 'node:util';
import { atomicWriteFile } from './account-vault.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_PROXY_BYPASS = 'localhost,127.0.0.1,::1';
export const DEFAULT_PROBE_HOST = 'chatgpt.com';
export const DEFAULT_PROBE_PORT = 443;

export const COMMON_PROXY_PORTS = Object.freeze([
  { port: 7897, label: 'Clash Verge / Mihomo', defaultProto: 'http' },
  { port: 7890, label: 'Clash', defaultProto: 'http' },
  { port: 10808, label: 'v2rayN / Nekoray', defaultProto: 'socks5' },
  { port: 10809, label: 'v2rayN HTTP', defaultProto: 'http' },
  { port: 2080, label: 'Nekoray / sing-box', defaultProto: 'socks5' },
  { port: 2081, label: 'Nekoray HTTP', defaultProto: 'http' },
  { port: 1080, label: 'SOCKS5', defaultProto: 'socks5' },
  { port: 20171, label: 'v2rayA', defaultProto: 'http' },
  { port: 10801, label: 'Shadowrocket / Local', defaultProto: 'http' },
  { port: 8080, label: 'HTTP Proxy', defaultProto: 'http' }
]);

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks5h:']);
const UNSAFE_URL_CHARS = /[\x00-\x1f\x7f\s'"`\\;$|&<>]/;
const UNSAFE_BYPASS_CHARS = /[\x00-\x1f\x7f'"`\\$|&<>]/;
const REQUIRED_LOOPBACK = ['localhost', '127.0.0.1', '::1'];
const ENV_PROXY_KEYS = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'];
const WIN_INET_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';

function defaultPortForProtocol(protocol) {
  if (protocol === 'https:') return 443;
  if (protocol === 'socks5:' || protocol === 'socks5h:') return 1080;
  return 80;
}

function safeDecodeUri(raw = '') {
  try {
    return decodeURIComponent(raw);
  } catch {
    return String(raw || '');
  }
}

function formatHost(host) {
  const clean = String(host || '').replace(/^\[|\]$/g, '');
  return clean.includes(':') ? `[${clean}]` : clean;
}

function formatHostPort(host, port) {
  return `${formatHost(host)}:${port}`;
}

export function normalizeProxyUrl(raw = '') {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 256 || UNSAFE_URL_CHARS.test(trimmed)) return null;
  if (/^socks:\/\//i.test(trimmed)) {
    trimmed = 'socks5://' + trimmed.slice(8);
  }
  let parsed;
  try { parsed = new URL(trimmed); } catch { return null; }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null;
  if (!parsed.hostname) return null;
  if (parsed.pathname && parsed.pathname !== '/') return null;
  if (parsed.search || parsed.hash) return null;
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return null;
  }
  const auth = (parsed.username || parsed.password)
    ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ''}@`
    : '';
  const host = formatHost(parsed.hostname);
  const port = parsed.port ? `:${parsed.port}` : '';
  return `${parsed.protocol}//${auth}${host}${port}`;
}

export function maskProxyUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const normalized = normalizeProxyUrl(trimmed);
  const candidate = normalized || trimmed;
  try {
    const parsed = new URL(candidate);
    if (!parsed.username && !parsed.password) return normalized || trimmed;
    const host = formatHost(parsed.hostname);
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//***@${host}${port}`;
  } catch {
    return trimmed.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/?#]+@/i, '$1***@');
  }
}

export function normalizeProxyBypass(raw = '') {
  if (typeof raw !== 'string') return null;
  if (raw.length > 512 || UNSAFE_BYPASS_CHARS.test(raw)) return null;
  const parts = raw
    .split(/[,;\s]+/)
    .map(item => item.trim())
    .filter(Boolean);
  const seen = new Set();
  const ordered = [];
  const push = item => {
    const clean = item === '[::1]' ? '::1' : item;
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };
  for (const required of REQUIRED_LOOPBACK) push(required);
  for (const part of parts) push(part);
  const combined = ordered.join(',');
  if (combined.length > 480) return null;
  return combined;
}

export function proxyConfigPath(codexHome = path.join(homedir(), '.codex')) {
  return path.join(codexHome, 'powertools', 'proxy.json');
}

export function sanitizeProxyConfig(raw = {}) {
  const urlNormalized = normalizeProxyUrl(typeof raw?.url === 'string' ? raw.url : '');
  const url = urlNormalized || '';
  const bypass = normalizeProxyBypass(typeof raw?.bypass === 'string' ? raw.bypass : DEFAULT_PROXY_BYPASS) || DEFAULT_PROXY_BYPASS;
  const enabled = Boolean(raw?.enabled && url);
  return {
    version: 1,
    enabled,
    url,
    displayUrl: maskProxyUrl(url),
    bypass,
    hasAuth: Boolean(url && (() => { try { const u = new URL(url); return u.username || u.password; } catch { return false; } })()),
    updatedAt: Number.isFinite(raw?.updatedAt) ? raw.updatedAt : 0
  };
}

export function loadProxyConfig(codexHome) {
  const file = proxyConfigPath(codexHome);
  if (!existsSync(file)) return sanitizeProxyConfig({});
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return sanitizeProxyConfig(parsed);
  } catch {
    return sanitizeProxyConfig({});
  }
}

export function saveProxyConfig(codexHome, patch = {}) {
  const current = loadProxyConfig(codexHome);
  const nextRawUrl = patch.url !== undefined ? String(patch.url ?? '').trim() : current.url;
  if (nextRawUrl && normalizeProxyUrl(nextRawUrl) === null) {
    throw Error('invalid-proxy-url');
  }
  const nextRawBypass = patch.bypass !== undefined ? String(patch.bypass ?? '') : current.bypass;
  if (normalizeProxyBypass(nextRawBypass) === null) {
    throw Error('invalid-proxy-bypass');
  }
  const nextUrl = nextRawUrl ? normalizeProxyUrl(nextRawUrl) : '';
  const nextBypass = normalizeProxyBypass(nextRawBypass) || DEFAULT_PROXY_BYPASS;
  const nextEnabled = patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled;
  const stored = {
    version: 1,
    enabled: Boolean(nextEnabled && nextUrl),
    url: nextUrl,
    bypass: nextBypass,
    updatedAt: Date.now()
  };
  atomicWriteFile(proxyConfigPath(codexHome), JSON.stringify(stored, null, 2) + '\n', { mode: 0o600 });
  return sanitizeProxyConfig(stored);
}

export function chromiumProxyServerValue(rawUrl = '') {
  const normalized = normalizeProxyUrl(rawUrl);
  if (!normalized) return '';
  const parsed = new URL(normalized);
  const scheme = parsed.protocol === 'socks5h:' ? 'socks5:' : parsed.protocol;
  const host = formatHost(parsed.hostname);
  const port = parsed.port ? `:${parsed.port}` : '';
  return `${scheme}//${host}${port}`;
}

export function chromiumProxyArgs(config) {
  if (!config?.enabled || !config.url) return [];
  const server = chromiumProxyServerValue(config.url);
  if (!server) return [];
  const bypassItems = (config.bypass || DEFAULT_PROXY_BYPASS)
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => (item === '::1' ? '[::1]' : item));
  return [
    `--proxy-server=${server}`,
    `--proxy-bypass-list=${bypassItems.join(';')}`
  ];
}

export function proxyEnvPatch(config, { clearWhenDisabled = false } = {}) {
  if (config?.enabled && config.url) {
    const url = normalizeProxyUrl(config.url);
    if (!url) return {};
    const bypass = normalizeProxyBypass(config.bypass || DEFAULT_PROXY_BYPASS) || DEFAULT_PROXY_BYPASS;
    return {
      HTTP_PROXY: url,
      HTTPS_PROXY: url,
      ALL_PROXY: url,
      http_proxy: url,
      https_proxy: url,
      all_proxy: url,
      NO_PROXY: bypass,
      no_proxy: bypass
    };
  }
  if (clearWhenDisabled) {
    return {
      HTTP_PROXY: '',
      HTTPS_PROXY: '',
      ALL_PROXY: '',
      http_proxy: '',
      https_proxy: '',
      all_proxy: ''
    };
  }
  return {};
}

export function extractProcessProxyArg(commandLine = '') {
  const cmd = String(commandLine || '');
  const m = cmd.match(/(?:^|\s)(?:"--proxy-server=([^"]+)"|--proxy-server=(?:"([^"]+)"|(\S+)))/i);
  const val = m?.slice(1).find(Boolean) || '';
  return val.trim();
}

export function inspectProxyRuntime(config, runningProxyServer = '') {
  const clean = sanitizeProxyConfig(config);
  const running = String(runningProxyServer || '').trim();
  const expected = clean.enabled ? chromiumProxyServerValue(clean.url) : '';

  if (!clean.enabled) {
    if (running) {
      return {
        ...clean,
        runningProxy: running,
        applied: false,
        needsRestart: true,
        reason: 'needs-disable'
      };
    }
    return {
      ...clean,
      runningProxy: '',
      applied: false,
      needsRestart: false,
      reason: 'disabled'
    };
  }

  if (running && running.toLowerCase() === expected.toLowerCase()) {
    return {
      ...clean,
      runningProxy: running,
      applied: true,
      needsRestart: false,
      reason: 'active'
    };
  }

  return {
    ...clean,
    runningProxy: running,
    applied: false,
    needsRestart: true,
    reason: running ? 'config-changed' : 'not-applied'
  };
}

export function parseWindowsRegProxy(output = '') {
  const text = String(output || '');
  const enableMatch = text.match(/^[ \t]+ProxyEnable[ \t]+REG_\w+[ \t]+([^\r\n]+?)[ \t]*$/im);
  if (!enableMatch) return [];
  const rawEnable = enableMatch[1].trim();
  const enabled = /^0x/i.test(rawEnable) ? Number.parseInt(rawEnable, 16) : Number.parseInt(rawEnable, 10);
  if (enabled !== 1) return [];

  const server = text.match(/^[ \t]+ProxyServer[ \t]+REG_\w+[ \t]+([^\r\n]+?)[ \t]*$/im)?.[1]?.trim() || '';
  if (!server) return [];

  const toCandidate = (raw, defaultProto) => {
    const withProto = raw.includes('://') ? raw : `${defaultProto}//${raw}`;
    const url = normalizeProxyUrl(withProto);
    if (!url) return null;
    const parsed = new URL(url);
    return {
      url,
      displayUrl: maskProxyUrl(url),
      protocol: parsed.protocol.slice(0, -1),
      host: parsed.hostname.replace(/^\[|\]$/g, ''),
      port: parsed.port ? Number(parsed.port) : defaultPortForProtocol(parsed.protocol),
      source: 'system',
      label: 'System Proxy'
    };
  };

  if (!server.includes('=')) {
    const one = toCandidate(server, 'http:');
    return one ? [one] : [];
  }

  const out = [];
  for (const part of server.split(';')) {
    const m = part.trim().match(/^([a-z0-9]+)\s*=\s*(.+)$/i);
    if (!m) continue;
    const scheme = m[1].toLowerCase();
    const proto = scheme.startsWith('socks') ? 'socks5:' : 'http:';
    const item = toCandidate(m[2].trim(), proto);
    if (item) out.push(item);
  }
  return out;
}

export function parseMacScutilProxy(output = '') {
  const map = Object.create(null);
  for (const line of String(output || '').split(/\r?\n/)) {
    const m = line.match(/^[ \t]*([A-Za-z][A-Za-z0-9_]*)[ \t]*:[ \t]*(.+?)[ \t]*$/);
    if (m && !m[2].startsWith('<')) map[m[1]] = m[2];
  }
  const make = (host, port, proto) => {
    if (!host || !port) return null;
    const url = normalizeProxyUrl(`${proto}//${formatHost(host)}:${port}`);
    if (!url) return null;
    return {
      url,
      displayUrl: maskProxyUrl(url),
      protocol: proto.slice(0, -1),
      host: String(host),
      port: Number(port),
      source: 'system',
      label: 'System Proxy'
    };
  };
  return [
    map.HTTPSEnable === '1' ? make(map.HTTPSProxy, map.HTTPSPort, 'http:') : null,
    map.HTTPEnable === '1' ? make(map.HTTPProxy, map.HTTPPort, 'http:') : null,
    map.SOCKSEnable === '1' ? make(map.SOCKSProxy, map.SOCKSPort, 'socks5:') : null
  ].filter(Boolean);
}

export function readEnvProxyCandidates(env = process.env) {
  const out = [];
  for (const key of ENV_PROXY_KEYS) {
    const raw = env?.[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const url = normalizeProxyUrl(raw);
    if (!url) continue;
    const parsed = new URL(url);
    out.push({
      url,
      displayUrl: maskProxyUrl(url),
      protocol: parsed.protocol.slice(0, -1),
      host: parsed.hostname.replace(/^\[|\]$/g, ''),
      port: parsed.port ? Number(parsed.port) : defaultPortForProtocol(parsed.protocol),
      source: 'env',
      label: key
    });
  }
  return out;
}

function tcpProbe(host, port, timeoutMs = 450) {
  return new Promise(resolve => {
    let settled = false;
    const started = Date.now();
    const finish = (ok, err = '') => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve({ ok, latencyMs: Date.now() - started, error: err });
    };
    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'timeout'));
    socket.once('error', err => finish(false, err.code || err.message));
  });
}

function sniffSocks5(host, port, timeoutMs = 450) {
  return new Promise(resolve => {
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(ok);
    };
    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });
    socket.once('data', chunk => {
      finish(chunk.length >= 2 && chunk[0] === 0x05);
    });
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.once('end', () => finish(false));
  });
}

export async function detectLocalProxies({
  platform = process.platform,
  env = process.env,
  ports = COMMON_PROXY_PORTS,
  timeoutMs = 450,
  execFileImpl = execFileAsync,
  tcpProbeImpl = tcpProbe,
  sniffSocks5Impl = sniffSocks5
} = {}) {
  const candidates = [];

  // 1. System proxy
  try {
    if (platform === 'win32') {
      const sysRoot = String(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows');
      const regExe = path.win32.join(sysRoot, 'System32', 'reg.exe');
      const { stdout } = await execFileImpl(regExe, ['query', WIN_INET_KEY], { timeout: 1500, windowsHide: true, encoding: 'utf8' });
      candidates.push(...parseWindowsRegProxy(stdout));
    } else if (platform === 'darwin') {
      const { stdout } = await execFileImpl('/usr/sbin/scutil', ['--proxy'], { timeout: 1500, encoding: 'utf8' });
      candidates.push(...parseMacScutilProxy(stdout));
    }
  } catch {}

  // 2. Environment variables
  candidates.push(...readEnvProxyCandidates(env));

  // 3. Common local proxy ports probed in parallel
  const portProbes = await Promise.all(ports.map(async spec => {
    const res = await tcpProbeImpl('127.0.0.1', spec.port, timeoutMs);
    if (!res.ok) return null;
    let proto = spec.defaultProto;
    if (proto === 'socks5') {
      const isSocks = await sniffSocks5Impl('127.0.0.1', spec.port, timeoutMs);
      if (!isSocks) proto = 'http';
    }
    const url = `${proto}://127.0.0.1:${spec.port}`;
    return {
      url,
      displayUrl: url,
      protocol: proto,
      host: '127.0.0.1',
      port: spec.port,
      source: 'port',
      label: spec.label,
      latencyMs: res.latencyMs
    };
  }));
  for (const hit of portProbes) {
    if (hit) candidates.push(hit);
  }

  // Deduplicate by canonical url
  const seen = new Set();
  const deduped = [];
  for (const item of candidates) {
    const key = `${item.protocol === 'socks5h' ? 'socks5' : item.protocol}://${item.host === 'localhost' ? '127.0.0.1' : item.host}:${item.port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function buildSocks5ConnectPacket(targetHost, targetPort) {
  const clean = String(targetHost || '').replace(/^\[|\]$/g, '');
  if (net.isIP(clean) === 4) {
    const parts = clean.split('.').map(n => Number(n) & 0xff);
    const req = Buffer.alloc(10);
    req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x01;
    for (let i = 0; i < 4; i++) req[4 + i] = parts[i];
    req.writeUInt16BE(targetPort, 8);
    return req;
  }
  const domainBytes = Buffer.from(clean, 'ascii');
  const req = Buffer.alloc(7 + domainBytes.length);
  req[0] = 0x05;
  req[1] = 0x01;
  req[2] = 0x00;
  req[3] = 0x03;
  req[4] = domainBytes.length;
  domainBytes.copy(req, 5);
  req.writeUInt16BE(targetPort, 5 + domainBytes.length);
  return req;
}

function upgradeTlsProbe(socket, targetHost, timeoutMs) {
  return new Promise(resolve => {
    let settled = false;
    let tlsSock;
    const finish = result => {
      if (settled) return;
      settled = true;
      try { tlsSock?.destroy(); } catch {}
      try { socket?.destroy(); } catch {}
      resolve(result);
    };
    const opts = {
      socket,
      ...(net.isIP(targetHost) === 0 ? { servername: targetHost } : {})
    };
    tlsSock = tls.connect(opts, () => finish({ tlsOk: true }));
    tlsSock.setTimeout(timeoutMs);
    tlsSock.once('timeout', () => finish({ tlsOk: false, error: 'TLS handshake timeout' }));
    tlsSock.once('error', err => finish({ tlsOk: false, error: `TLS error: ${err.code || err.message}` }));
  });
}

function openHttpConnect(parsed, { host, port, targetHost, targetPort, timeoutMs }) {
  return new Promise(resolve => {
    let settled = false;
    const started = Date.now();
    const socket = parsed.protocol === 'https:'
      ? tls.connect({ host, port, ...(net.isIP(host) === 0 ? { servername: host } : {}) })
      : net.createConnection({ host, port });
    const finish = (result, keepSocket = false) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      if (!keepSocket) {
        try { socket.destroy(); } catch {}
      }
      resolve({ ...result, latencyMs: Date.now() - started, ...(keepSocket ? { socket } : {}) });
    };
    socket.setTimeout(timeoutMs);
    const onConnected = () => {
      const target = formatHostPort(targetHost, targetPort);
      const headers = [
        `CONNECT ${target} HTTP/1.1`,
        `Host: ${target}`,
        'Proxy-Connection: keep-alive'
      ];
      if (parsed.username || parsed.password) {
        const creds = `${safeDecodeUri(parsed.username)}:${safeDecodeUri(parsed.password)}`;
        headers.push(`Proxy-Authorization: Basic ${Buffer.from(creds, 'utf8').toString('base64')}`);
      }
      socket.write(headers.join('\r\n') + '\r\n\r\n');
    };
    if (parsed.protocol === 'https:') socket.once('secureConnect', onConnected);
    else socket.once('connect', onConnected);

    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk.toString('latin1');
      const endHeaders = buffer.indexOf('\r\n\r\n');
      if (endHeaders === -1) {
        if (buffer.length > 8192) finish({ ok: false, reachable: true, tunnelOk: false, error: 'Invalid proxy response' });
        return;
      }
      const statusLine = buffer.slice(0, buffer.indexOf('\r\n')).trim();
      const match = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})(?:\s+(.*))?$/i);
      if (!match) {
        finish({ ok: false, reachable: true, tunnelOk: false, error: `Unexpected response: ${statusLine.slice(0, 64)}` });
        return;
      }
      const code = Number(match[1]);
      if (code >= 200 && code < 300) {
        finish({ ok: true, reachable: true, tunnelOk: true, statusCode: code }, true);
      } else if (code === 407) {
        finish({ ok: false, reachable: true, tunnelOk: false, statusCode: code, error: 'Proxy auth required (HTTP 407)' });
      } else {
        finish({ ok: false, reachable: true, tunnelOk: false, statusCode: code, error: `Proxy rejected CONNECT (HTTP ${code})` });
      }
    });
    socket.once('timeout', () => finish({ ok: false, reachable: false, tunnelOk: false, error: `Timeout (${host}:${port})` }));
    socket.once('error', err => finish({ ok: false, reachable: false, tunnelOk: false, error: `${host}:${port} (${err.code || err.message})` }));
    socket.once('end', () => finish({ ok: false, reachable: true, tunnelOk: false, error: 'Proxy closed connection' }));
  });
}

function openSocks5Connect(parsed, { host, port, targetHost, targetPort, timeoutMs }) {
  return new Promise(resolve => {
    let settled = false;
    const started = Date.now();
    const hasAuth = Boolean(parsed.username || parsed.password);
    const socket = net.createConnection({ host, port });
    const finish = (result, keepSocket = false) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      if (!keepSocket) {
        try { socket.destroy(); } catch {}
      }
      resolve({ ...result, latencyMs: Date.now() - started, ...(keepSocket ? { socket } : {}) });
    };
    socket.setTimeout(timeoutMs);

    let stage = 'greeting';
    let buf = Buffer.alloc(0);

    const sendConnect = () => {
      stage = 'connect';
      socket.write(buildSocks5ConnectPacket(targetHost, targetPort));
    };

    socket.once('connect', () => {
      const methods = hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
      socket.write(methods);
    });

    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 'greeting' && buf.length >= 2) {
        const ver = buf[0], method = buf[1];
        buf = buf.subarray(2);
        if (ver !== 0x05) {
          finish({ ok: false, reachable: true, tunnelOk: false, error: 'Not a SOCKS5 proxy' });
          return;
        }
        if (method === 0x00) {
          sendConnect();
        } else if (method === 0x02 && hasAuth) {
          stage = 'auth';
          const u = Buffer.from(safeDecodeUri(parsed.username), 'utf8');
          const p = Buffer.from(safeDecodeUri(parsed.password), 'utf8');
          socket.write(Buffer.concat([Buffer.from([0x01, u.length]), u, Buffer.from([p.length]), p]));
        } else {
          finish({ ok: false, reachable: true, tunnelOk: false, error: 'SOCKS5 auth required or unsupported' });
          return;
        }
      }
      if (stage === 'auth' && buf.length >= 2) {
        const status = buf[1];
        buf = buf.subarray(2);
        if (status !== 0x00) {
          finish({ ok: false, reachable: true, tunnelOk: false, error: 'SOCKS5 auth failed' });
          return;
        }
        sendConnect();
      }
      if (stage === 'connect' && buf.length >= 4) {
        const ver = buf[0], rep = buf[1], atyp = buf[3];
        if (ver !== 0x05) {
          finish({ ok: false, reachable: true, tunnelOk: false, error: 'Malformed SOCKS5 reply' });
          return;
        }
        if (rep !== 0x00) {
          finish({ ok: false, reachable: true, tunnelOk: false, error: `SOCKS5 error 0x${rep.toString(16).padStart(2, '0')}` });
          return;
        }
        let needed = 4;
        if (atyp === 0x01) needed = 10;
        else if (atyp === 0x04) needed = 22;
        else if (atyp === 0x03) needed = buf.length >= 5 ? 7 + buf[4] : 999;
        if (buf.length >= needed) {
          finish({ ok: true, reachable: true, tunnelOk: true }, true);
        }
      }
    });
    socket.once('timeout', () => finish({ ok: false, reachable: false, tunnelOk: false, error: `Timeout (${host}:${port})` }));
    socket.once('error', err => finish({ ok: false, reachable: false, tunnelOk: false, error: `${host}:${port} (${err.code || err.message})` }));
    socket.once('end', () => finish({ ok: false, reachable: true, tunnelOk: false, error: 'SOCKS5 closed connection' }));
  });
}

export async function probeProxyConnectivity(rawUrl, {
  timeoutMs = 5000,
  targetHost = DEFAULT_PROBE_HOST,
  targetPort = DEFAULT_PROBE_PORT,
  verifyTls = true
} = {}) {
  const normalized = normalizeProxyUrl(rawUrl);
  if (!normalized) {
    return {
      ok: false,
      reachable: false,
      tunnelOk: false,
      tlsOk: false,
      error: 'invalid-proxy-url',
      displayUrl: ''
    };
  }
  const parsed = new URL(normalized);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const port = parsed.port ? Number(parsed.port) : defaultPortForProtocol(parsed.protocol);
  const started = Date.now();
  const isSocks = parsed.protocol === 'socks5:' || parsed.protocol === 'socks5h:';
  const tunnel = isSocks
    ? await openSocks5Connect(parsed, { host, port, targetHost, targetPort, timeoutMs })
    : await openHttpConnect(parsed, { host, port, targetHost, targetPort, timeoutMs });

  if (!tunnel.ok || !tunnel.socket) {
    return {
      ok: false,
      reachable: Boolean(tunnel.reachable),
      tunnelOk: false,
      tlsOk: false,
      latencyMs: tunnel.latencyMs,
      target: `${targetHost}:${targetPort}`,
      displayUrl: maskProxyUrl(normalized),
      error: tunnel.error || 'tunnel-failed'
    };
  }

  if (!verifyTls) {
    try { tunnel.socket.destroy(); } catch {}
    return {
      ok: true,
      reachable: true,
      tunnelOk: true,
      tlsOk: true,
      latencyMs: Date.now() - started,
      target: `${targetHost}:${targetPort}`,
      displayUrl: maskProxyUrl(normalized)
    };
  }

  const remainingMs = Math.max(1000, timeoutMs - (Date.now() - started));
  const tlsRes = await upgradeTlsProbe(tunnel.socket, targetHost, remainingMs);
  return {
    ok: Boolean(tlsRes.tlsOk),
    reachable: true,
    tunnelOk: true,
    tlsOk: Boolean(tlsRes.tlsOk),
    latencyMs: Date.now() - started,
    target: `${targetHost}:${targetPort}`,
    displayUrl: maskProxyUrl(normalized),
    ...(tlsRes.error ? { error: tlsRes.error } : {})
  };
}
