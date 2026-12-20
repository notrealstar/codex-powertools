import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { existsSync } from 'node:fs';

// Keep OAuth URLs and accountSession IDs in the native client process.
// No logout, credential snapshots or edits to thread/project storage.
export function browserUrl(raw) {
  const url = new URL(raw);
  if (!['https://auth.openai.com', 'https://chatgpt.com', 'https://auth0.openai.com'].includes(url.origin)
    || url.username || url.password) throw Error('origin');
  return url.href;
}

function openBrowser(url) {
  const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const ps = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference="Stop"; Start-Process -FilePath ([Console]::ReadLine())'],
    { windowsHide:true, stdio:['pipe','ignore','ignore'] });
  ps.stdin.on('error', () => {});
  ps.stdin.end(url + '\n');
  return new Promise((resolve, reject) => {
    ps.once('error', reject);
    ps.once('exit', code => code === 0 ? resolve() : reject(Error('browser')));
  });
}

export function connect(home, binary, signal, managed=false) {
  const env = { ...process.env, CODEX_HOME:home };
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;
  const child = spawn(binary, ['app-server',...(managed ? ['--enable','chatgpt_account_switching'] : []),'--listen','stdio://'], {
    cwd:path.dirname(binary), env, windowsHide:true, stdio:['pipe','pipe','ignore']
  });
  let id = 0, stopped = false;
  const waiting = new Map(), results = new Map();
  function close() {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener('abort', close);
    for (const request of waiting.values()) request.reject(Error('closed'));
    waiting.clear();
    child.kill();
  }
  signal.addEventListener('abort', close, { once:true });
  child.on('error', close).on('close', close);
  child.stdin.on('error', close);
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  createInterface({ input:child.stdout }).on('line', line => {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (m.method === 'account/login/completed') {
      const key = 'login:' + m.params?.loginId;
      results.set(key, m.params?.success === true);
      waiting.get(key)?.resolve(results.get(key));
      waiting.delete(key);
    } else if (!m.method && waiting.has(m.id)) {
      const call = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) call.reject(Error('rpc'));
      else call.resolve(m.result);
    } else if (m.method && m.id != null) {
      send({id:m.id, error:{ code:-32601, message:'Unsupported request' }});
    }
  });
  const wait = key => new Promise((resolve,reject) => {
    if (stopped) reject(Error('closed'));
    else waiting.set(key, {resolve,reject});
  });
  async function rpc(method,params) {
    if (stopped) throw Error('closed');
    const reply = wait(++id);
    send({id,method,params});
    return reply;
  }
  return {
    close, rpc,
    async init() {
      const hello = await rpc('initialize', {clientInfo:{name:'codex-powertools',version:'0.13.0'},capabilities:{experimentalApi:true}});
      if (!hello.codexHome || path.resolve(hello.codexHome).toLowerCase() !== path.resolve(home).toLowerCase()) throw Error('home');
      send({method:'initialized'});
    },
    completed(loginId) {
      const key = 'login:' + loginId;
      return results.has(key) ? results.get(key) : wait(key);
    }
  };
}

export async function readSession(client) {
  const list = await client.rpc('accountSession/list', {refreshWorkspaceMetadata:false});
  const s = list.sessions.find(x => x.isActive && x.sessionId === list.activeSessionId);
  if (!s?.userId || !s.selectedWorkspaceAccountId) throw Error('identity');
  return { userId:s.userId, accountId:s.selectedWorkspaceAccountId };
}
export const sameUser = (a,b) => !!a?.userId && !!a.accountId && a.userId === b?.userId && a.accountId === b?.accountId;

export function createAccountSwitch(home, options = {}) {
  const bundled = options.bundled && existsSync(options.bundled) ? options.bundled : null;
  const binary = options.binary || bundled || path.join(process.env.LOCALAPPDATA ?? '', 'Programs','OpenAI','Codex','bin','codex.exe');
  if (!options.binary && (process.platform !== 'win32' || !existsSync(binary))) return null;
  let current, state, lastId, directory, reading, checked = 0;
  async function refresh() {
    if (current || reading) return;
    checked = Date.now();
    const controller = reading = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let client;
    try {
      client = (options.connect ?? connect)(home, binary, controller.signal, !!bundled);
      await client.init();
      const list = await client.rpc('accountSession/list', {refreshWorkspaceMetadata:false});
      const { account } = await client.rpc('account/read', {refreshToken:false});
      directory = list.sessions.filter(s => s.userId && s.selectedWorkspaceAccountId).map(s => ({
        userId:s.userId, accountId:s.selectedWorkspaceAccountId,
        email:s.email || '', name:s.displayName || '',
        managed:typeof list.supportsChatgptAccountSwitching==='boolean',
        switchable:list.supportsChatgptAccountSwitching===true,
        cli:!!s.isActive, plan:s.isActive ? account?.planType || '' : ''
      }));
    } catch { directory = null; }
    finally { clearTimeout(timer); client?.close(); reading = null; }
  }
  async function run(req) {
    const controller = new AbortController();
    reading?.abort();
    current = controller;
    let timer = setTimeout(() => controller.abort('timeout'), 20000);
    const set = (status, extra = {}) => {
      state = {id:req.id,status,...extra};
      if (['switchRestart','add'].includes(req.action)) options.log?.(status);
    };
    set('starting');
    let client;
    try {
      if (req.action==='switchRestart') {
        if (!options.confirmRestart || !options.restartApp || !req.target?.userId || !req.target.accountId) return set('failed');
        clearTimeout(timer);
        set('confirmRestart');
        const approved=await options.confirmRestart(req.fromLabel,req.toLabel,req.browser===true);
        controller.signal.throwIfAborted();
        if (!approved) return set('cancelled');
        set('checking');
        timer=setTimeout(()=>controller.abort('timeout'),20000);
      }
      client = (options.connect ?? connect)(home, binary, controller.signal, !!bundled);
      await client.init();
      const before = await readSession(client);
      // Recheck the CLI selection shown at confirmation. The window may legitimately differ.
      if (!sameUser(before, req.expectedCli ?? req)) return set('mismatch');
      if (req.action==='add') {
        const list=await client.rpc('accountSession/list',{refreshWorkspaceMetadata:false});
        if (typeof list.supportsChatgptAccountSwitching!=='boolean' || list.sessions.length!==1) return set('addUnavailable');
        let login;
        try { login=await client.rpc('accountSession/add',{}); }
        catch { return set('addUnavailable'); }
        if (!login.loginId) return set('failed');
        controller.signal.throwIfAborted();
        await (options.open ?? openBrowser)(browserUrl(login.authUrl));
        clearTimeout(timer);
        timer=setTimeout(()=>controller.abort('timeout'),600000);
        set('browser');
        if (!await client.completed(login.loginId)) return set('addFailed');
        set('checking');
        clearTimeout(timer);
        timer=setTimeout(()=>controller.abort('timeout'),20000);
        // Verify persistence in a new client, independently of the login callback.
        client.close();
        client=(options.connect ?? connect)(home,binary,controller.signal,!!bundled);
        await client.init();
        const saved=await client.rpc('accountSession/list',{refreshWorkspaceMetadata:false});
        const active=saved.sessions.find(s=>s.isActive && s.sessionId===saved.activeSessionId);
        if (active?.userId!==before.userId || active.selectedWorkspaceAccountId!==before.accountId) return set('mismatch');
        if (!saved.sessions.some(s=>!s.isActive && s.userId && s.userId!==before.userId)) return set('addFailed');
        return set(saved.supportsChatgptAccountSwitching ? 'added' : 'savedOnly');
      }
      if (req.action === 'switchRestart') {
        if (!options.restartApp || !req.target?.userId || !req.target.accountId) return set('failed');
        if (sameUser(before, req.target)) return set('prepared',{after:before,at:Date.now()});
        if (!req.native && req.browser!==true) return set('mismatch');
      }
      if (req.native && req.target && !sameUser(before, req.target)) {
        const list = await client.rpc('accountSession/list', {refreshWorkspaceMetadata:false});
        if (list.supportsChatgptAccountSwitching===false) return set('savedOnly');
        const match = list.sessions.find(s => s.userId === req.target.userId &&
          s.selectedWorkspaceAccountId === req.target.accountId && s.sessionId);
        if (!match || list.activeSessionId === match.sessionId) return set('mismatch');
        set('checking');
        await client.rpc('accountSession/switch', {
          sessionId:match.sessionId, accountId:match.selectedWorkspaceAccountId, allowBrowserLogin:false
        });
        const after = await readSession(client);
        if (!sameUser(after,req.target)) return set('wrong');
        return set(req.action === 'switchRestart' ? 'prepared' : 'signed', {after,at:Date.now()});
      }
      if (bundled) {
        const latest=await client.rpc('accountSession/list',{refreshWorkspaceMetadata:false});
        if (latest.sessions.length>1) return set('mismatch');
      }
      const login = await client.rpc('account/login/start', {type:'chatgpt'});
      if (login.type !== 'chatgpt' || !login.loginId) throw Error('login');
      controller.signal.throwIfAborted();
      await (options.open ?? openBrowser)(browserUrl(login.authUrl));
      controller.signal.throwIfAborted();
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort('timeout'), 600000);
      set('browser');
      if (!await client.completed(login.loginId)) throw Error('login');
      set('checking');
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort('timeout'), 20000);
      const after = await readSession(client);
      if (req.target && !sameUser(after,req.target)) return set('wrong');
      if (sameUser(req,after) && sameUser(before,after)) return set('same');
      set(req.action==='switchRestart' ? 'prepared' : 'signed', {after, at:Date.now()});
    } catch {
      set(controller.signal.reason === 'cancel' ? 'cancelled' : 'failed');
    } finally {
      clearTimeout(timer);
      client?.close();
      current = null;
      checked = 0;
    }
  }
  return {
    get directory() {
      if (Date.now() - checked > 300000) void refresh();
      return directory;
    },
    get state() { return state; },
    get busy() { return !!current; },
    handle(req) {
      if (!req || typeof req.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.id)) return;
      if (req.action === 'refresh' && Date.now() - checked > 5000) return refresh();
      if (req.action === 'cancel' && state?.id === req.id) return current?.abort('cancel');
      if (req.action === 'restart' && state?.id === req.id && state.status === 'prepared' && !current) {
        if (Date.now()-state.at > 20000) { state.status='failed'; return; }
        state.status='restarting';
        options.log?.('restarting');
        return Promise.resolve().then(options.restartApp).catch(()=>false).then(ok=>{
          if (state.id === req.id) state.status = ok ? 'launched' : 'restartFailed';
          options.log?.(state.status);
        });
      }
      if (state?.status === 'restarting') return;
      if (!['login','switchRestart','add'].includes(req.action) || req.id === lastId || !req.userId || !req.accountId) return;
      if (current) return;
      lastId = req.id;
      return run(req);
    },
    close() { reading?.abort(); current?.abort('cancel'); }
  };
}
