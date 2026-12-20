import test from 'node:test';
import assert from 'node:assert/strict';
import { browserUrl, createAccountSwitch } from '../desktop/account-switch.mjs';
import { installAccountPanel } from '../desktop/account-panel.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const req = { action:'login', id, userId:'first', accountId:'local' };
function fixture(initial='first', next='second', wait, options={}) {
  const calls = [];
  let closed = false;
  const runner = createAccountSwitch('shared', {
    binary:'fake', ...options,
    connect(home, _, signal) {
      assert.equal(home,'shared');
      return {
        async init() {},
        async rpc(method,params) {
          calls.push(method);
          if (method === 'account/login/start') {
            assert.deepEqual(params, {type:'chatgpt'});
            return {type:'chatgpt',loginId:'test',authUrl:'https://auth.openai.com/authorize?state=private'};
          }
          assert.equal(method,'accountSession/list');
          return {activeSessionId:'s',sessions:[{sessionId:'s',isActive:true,userId:calls.length === 1 ? initial : next,selectedWorkspaceAccountId:'local'}]};
        },
        completed: () => wait ? wait(signal) : true,
        close() {closed = true;}
      };
    },
    open(url) {assert.match(url,/^https:\/\/auth\.openai\.com\//);}
  });
  return {runner, calls, closed:()=>closed};
}
test('switch uses browser auth, retains same home and never publishes URLs',async()=>{
  const f = fixture();
  await f.runner.handle(req);
  assert.equal(f.runner.state.status,'signed');
  assert.equal(f.runner.state.after.userId,'second');
  assert.ok(!JSON.stringify(f.runner.state).includes('private'));
  assert.ok(f.closed());
  await f.runner.handle(req);
  assert.deepEqual(f.calls,['accountSession/list','account/login/start','accountSession/list']);
});
test('account mismatch aborts before login',async()=>{
  const f = fixture('other');
  await f.runner.handle(req);
  assert.equal(f.runner.state.status,'mismatch');
  assert.equal(f.calls.length,1);
});
test('same account is not counted as a switch',async()=>{
  const f = fixture('first','first');
  await f.runner.handle(req);
  assert.equal(f.runner.state.status,'same');
});
test('cancellation releases client and prevents simultaneous login',async()=>{
  const f = fixture('first','second',signal=>new Promise((_,reject)=>signal.addEventListener('abort',reject)));
  const task = f.runner.handle(req);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.runner.state.status,'browser');
  f.runner.handle({...req,id:id.replace('1','2')});
  f.runner.handle({...req,action:'cancel'});
  await task;
  assert.equal(f.runner.state.status,'cancelled');
  assert.ok(f.closed());
  assert.equal(f.calls.length,2);
});
test('reject external or insecure browser targets',()=>{
  for (const url of ['file:///tmp','http://auth.openai.com','https://auth.openai.com.example.org','https://bad@chatgpt.com']) assert.throws(()=>browserUrl(url));
});
test('local chat shortcut survives reload; verify desktop separately from CLI',()=>{
  const items = new Map(), buttons = {};
  const view = {querySelector:sel=>buttons[sel.slice(9)]??={}};
  let active = req, closed = false, busy = false;
  const row={getAttribute:k=>k.endsWith('host-id')?'local':'local:'+id};
  const doc={querySelector:s=>s.includes('thread-active')?row:busy?{}:null};
  const storage={getItem:k=>items.get(k), setItem:(k,v)=>items.set(k,v), removeItem:k=>items.delete(k)};
  const factory = Function('document','localStorage','return ('+installAccountPanel.toString()+')')(doc,storage);
  const mount=()=>factory(view,{t:s=>s},{cycleAccount:()=>active},()=>{closed=true;},true);
  const panel=mount();
  const click=()=>buttons.login.onclick({isTrusted:true});
  buttons.login.onclick({isTrusted:false});
  assert.equal(panel.sync(),undefined);
  busy=true;click();assert.equal(panel.sync(),null);busy=false;
  click();assert.equal(buttons.status.textContent,'account.warning');click();
  const request=panel.sync();
  assert.equal(request.action,'login');
  assert.ok(items.size);
  const result={id:request.id, status:'signed',at:Date.now()-20000,after:{userId:'second',accountId:'local'}};
  panel.sync(result);
  assert.equal(buttons.status.textContent,'account.restart');
  active=result.after;
  panel.sync(result);
  assert.equal(buttons.status.textContent,'account.done');
  mount();
  assert.equal(buttons.resume.hidden,false);
  buttons.resume.onclick({isTrusted:true});
  assert.ok(closed);
  buttons.forget.onclick();
  assert.equal(items.size,0);
  const guided=mount();
  guided.choose({desktop:true,target:{userId:'first',accountId:'local'}});
  click();
  assert.equal(buttons.status.textContent,'account.savedGuide');
  assert.ok(!guided.sync(), 'Desktop selection never launches CLI login');
  assert.equal(buttons.resume.disabled,true);
  mount();
  assert.equal(buttons.resume.disabled,true);
  active=req;
  mount();
  assert.equal(buttons.status.textContent,'account.done');
  assert.equal(buttons.resume.disabled,false);
  const target=result.after;
  const restart=mount();
  restart.choose({quick:true,desktop:true,expectedCli:target,target});
  restart.quick({isTrusted:true});
  const action=restart.sync();
  assert.equal(action.action,'switchRestart');
  const prepared={id:action.id,status:'prepared',after:target};
  assert.deepEqual(restart.sync(prepared),{id:action.id,action:'restart'});
  closed=false;
  active=target;
  const launched={...prepared,status:'launched'};
  mount().sync(launched);
  assert.ok(closed);
  closed=false;
  mount().sync(launched);
  assert.ok(!closed);
  active=req;
  const browserPanel=mount();
  browserPanel.choose({quick:true,browser:true,desktop:true,expectedCli:req,target});
  assert.equal(buttons.login.textContent,'account.browserSwitch');
  click();
  const signIn=browserPanel.sync();
  assert.equal(signIn.browser,true);
  browserPanel.sync({id:signIn.id,status:'browser'});
  assert.equal(buttons.cancel.hidden,false);
  buttons.cancel.onclick({isTrusted:true});
  assert.deepEqual(browserPanel.sync({id:signIn.id,status:'browser'}),{id:signIn.id,action:'cancel'});
  browserPanel.sync({id:signIn.id,status:'cancelled'});
  assert.equal(buttons.status.textContent,'account.cancelled');
  const retry=mount();
  retry.choose({quick:true,desktop:true,expectedCli:target,target});
  retry.quick({isTrusted:true});
  const second=retry.sync();
  retry.sync({...prepared,id:second.id});
  mount().sync({...launched,id:second.id});
  assert.ok(!closed);
  assert.equal(buttons.resume.disabled,true);
  assert.equal(buttons.status.textContent,'account.restart');
});

test('directory returns only account metadata and respects one refresh per interval', async () => {
  let count = 0;
  const client = {
    async init() { count++; },
    async rpc(method) {
      if (method === 'account/read') return {account:{planType:'plus'}};
      assert.equal(method, 'accountSession/list');
      return {sessions:[
        {sessionId:'private',isActive:true,userId:'a',selectedWorkspaceAccountId:'x',email:'example@example.org'},
        {sessionId:'private2',isActive:false,userId:'b',selectedWorkspaceAccountId:'y'},
        {sessionId:'empty'}
      ]};
    },
    close(){}
  };
  const runner = createAccountSwitch('shared',{binary:'fake',connect:()=>client});
  assert.equal(runner.directory,undefined);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(runner.directory.length,2);
  assert.equal(runner.directory[0].plan,'plus');
  assert.equal(runner.directory[1].plan,'');
  assert.ok(!JSON.stringify(runner.directory).includes('private'));
  runner.handle({action:'refresh',id});
  assert.equal(count,1);
  runner.close();
});

test('explicit CLI alignment permits browser login for the desktop user', async () => {
  const f = fixture('cli','first');
  await f.runner.handle({...req,expectedCli:{...req,userId:'cli'},target:req});
  assert.equal(f.runner.state.status,'signed');
  assert.equal(f.runner.state.after.userId,'first');
});
test('a different browser selection does not confirm the requested user', async () => {
  const f = fixture('first','unexpected');
  await f.runner.handle({...req,target:{...req,userId:'second'}});
  assert.equal(f.runner.state.status,'wrong');
});
test('native selection requires an existing login and verifies the new selection', async () => {
  const calls=[];
  let active='a';
  const runner=createAccountSwitch('shared',{binary:'fake',connect:()=>({
    async init(){}, close(){},
    async rpc(method,params){
      calls.push(method);
      if(method==='accountSession/switch'){
        assert.deepEqual(params,{sessionId:'b',accountId:'local',allowBrowserLogin:false});
        active='b'; return {};
      }
      return {activeSessionId:active,sessions:['a','b'].map(sessionId=>({
        sessionId,isActive:active===sessionId,userId:sessionId,selectedWorkspaceAccountId:'local'
      }))};
    }
  })});
  await runner.handle({...req,userId:'a',native:true,target:{userId:'b',accountId:'local'}});
  assert.equal(runner.state.status,'signed');
  assert.equal(runner.state.after.userId,'b');
  assert.equal(calls.filter(x=>x==='accountSession/switch').length,1);
  assert.ok(!calls.includes('account/login/start'));
});

test('a saved CLI login needs a fresh restart request and cannot restart twice', async()=>{
  let count=0;
  const runner=createAccountSwitch('shared',{
    binary:'fake',confirmRestart:async()=>true,restartApp:async()=>{count++;return true;},
    connect:()=>({init(){},close(){},rpc(method){
      assert.equal(method,'accountSession/list');
      return {activeSessionId:'s',sessions:[{sessionId:'s',isActive:true,userId:'second',selectedWorkspaceAccountId:'local'}]};
    }})
  });
  const target={userId:'second',accountId:'local'};
  await runner.handle({...req,action:'switchRestart',expectedCli:target,target});
  assert.equal(runner.state.status,'prepared');
  assert.equal(count,0);
  await runner.handle({action:'restart',id});
  await runner.handle({action:'restart',id});
  assert.equal(count,1);
  assert.equal(runner.state.status,'launched');
});

test('account restart never forces a tray process to exit',async()=>{
  const {relaunchWindowsCodexProcess}=await import('../desktop/win32.mjs');
  const calls=[];
  const ok=await relaunchWindowsCodexProcess(42,{},'0',{
    gracefulOnly:true,graceTimeoutMs:0,isAliveImpl:()=>true,
    execFileImpl:async(cmd,args)=>calls.push(args),killImpl:()=>calls.push('kill'),launchImpl:()=>calls.push('launch')
  });
  assert.equal(ok,false);
  assert.deepEqual(calls,[['/PID','42']]);
});

test('cancel in Windows leaves login and app untouched',async()=>{
  const calls=[];
  const runner=createAccountSwitch('shared',{
    binary:'fake',confirmRestart:async()=>false,restartApp:()=>calls.push('restart'),
    connect:()=>calls.push('connect')
  });
  await runner.handle({...req,action:'switchRestart',target:{userId:'second',accountId:'local'}});
  assert.equal(runner.state.status,'cancelled');
  assert.deepEqual(calls,[]);
});

test('restart rechecks stuck PID, never kills the process tree and waits before launch',async()=>{
  const {relaunchWindowsCodexProcess}=await import('../desktop/win32.mjs');
  for(const same of [false,true]) {
    let alive=true;
    const calls=[];
    const ok=await relaunchWindowsCodexProcess(42,{},'0',{
      verifyForce:async()=>same,graceTimeoutMs:0,isAliveImpl:()=>alive,
      execFileImpl:async(cmd,args)=>{calls.push(args); if(args.includes('/F')) alive=false;},
      delayImpl:async()=>{},launchImpl:()=>{assert.equal(alive,false);calls.push('launch');}
    });
    assert.equal(ok,same);
    assert.deepEqual(calls,same?[['/PID','42'],['/PID','42','/F'],'launch']:[['/PID','42']]);
  }
});

test('confirmed recovery closes both instances once and rejects changed or extra processes',async()=>{
  const {restartConfirmedWindowsApps}=await import('../desktop/win32.mjs');
  const snapshot=[1,2].map(pid=>({pid,started:pid*100,executablePath:'app.exe',hasCdp:pid===2}));
  for (const mode of ['normal','reused','extra','late']) {
    let rows=snapshot.slice(), launches=0;
    if(mode==='reused') rows[0]={...rows[0],started:999};
    if(mode==='extra') rows.push({...rows[0],pid:3});
    const ok=await restartConfirmedWindowsApps(snapshot,{},'0',()=>{},{
      list:async()=>rows,
      close:async(pid,t,p,opts)=>{
        assert.equal(opts.closeOnly,true);
        assert.equal(await opts.verifyForce(),true);
        rows=rows.filter(r=>r.pid!==pid);
        return true;
      },
      wait:async()=>{ if(mode==='late') rows.push(snapshot[0]); },
      launch:async()=>{assert.equal(rows.length,0);launches++;}
    });
    assert.equal(ok,mode==='normal');
    assert.equal(launches,Number(ok));
  }
});

test('history card requires browser sign-in and matching user and workspace before restart',async()=>{
  for (const [next,accountId,expected] of [['second','local','prepared'],['first','local','wrong'],['second','other','wrong']]) {
    let starts=0, browser;
    const f=fixture('first',next,undefined,{
      confirmRestart:async(a,b,needed)=>{browser=needed;return true;},
      restartApp:async()=>{starts++;return true;}
    });
    await f.runner.handle({...req,action:'switchRestart',browser:true,target:{userId:'second',accountId}});
    assert.equal(browser,true);
    assert.deepEqual(f.calls,['accountSession/list','account/login/start','accountSession/list']);
    assert.equal(f.runner.state.status,expected);
    assert.equal(starts,0);
    await f.runner.handle({id,action:'restart'});
    assert.equal(starts,Number(expected==='prepared'));
  }
});

test('add keeps current user and verifies two logins in a fresh process without replacing login',async()=>{
  for(const [supported,persisted,status] of [[false,true,'savedOnly'],[true,true,'added'],[true,false,'addFailed']]){
    let clients=0,added=0,opened=0;
    const runner=createAccountSwitch('shared',{binary:'fake',open(){opened++},connect(){
      const n=++clients;
      return {init(){},close(){},completed:async id=>id==='ok',async rpc(method,args){
        if(method==='accountSession/add'){assert.deepEqual(args,{});added++;return {loginId:'ok',authUrl:'https://auth.openai.com/authorize'}}
        assert.equal(method,'accountSession/list');
        const sessions=[{sessionId:'A',isActive:true,userId:'first',selectedWorkspaceAccountId:'local'}];
        if(n===2 && persisted) sessions.push({sessionId:'B',userId:'second',selectedWorkspaceAccountId:'other'});
        return {activeSessionId:'A',sessions,supportsChatgptAccountSwitching:supported};
      }};
    }});
    await runner.handle({...req,action:'add'});
    assert.equal(runner.state.status,status);
    assert.deepEqual([clients,added,opened],[2,1,1]);
  }
});
