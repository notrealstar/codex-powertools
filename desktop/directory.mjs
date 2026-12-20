// Self-contained because this function also runs in the Electron renderer.
export function installDirectory(view, i18n, quota, initial, navigate, panel) {
  const root = view.querySelector('#account-directory');
  const prefs = view.querySelector('#account-settings');
  const storageKey = 'codex-powertools.directory.v1';
  let data = {mask:true, quick:true, remember:true, cards:false, records:{}};
  try { Object.assign(data, JSON.parse(localStorage.getItem(storageKey))); } catch {}
  let users = initial, signature, filter = '', plan = '', action, selected, rows = [];
  const tr = (ru,en,zh) => i18n.locale === 'ru' ? ru : i18n.locale === 'zh-CN' ? zh : en;
  const css = `
    .ptdir{color:inherit;font-size:13px;line-height:1.4;text-align:left}
    .ptdir *{box-sizing:border-box}
    .ptdir .bar,.ptdir .line{display:flex;align-items:center;gap:9px;min-width:0}
    .ptdir .bar{justify-content:space-between;flex-wrap:wrap;margin:16px 0 10px}
    .ptdir strong{font-size:14px;font-weight:600}
    .ptdir .box{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--surface)}
    .ptdir .item{padding:13px 15px;display:grid;grid-template-columns:minmax(140px,1fr) minmax(185px,1fr) auto;gap:16px;align-items:center}
    .ptdir .item+.item{border-top:1px solid var(--line)}
    .ptdir .current{background:color-mix(in srgb,#4285f4 10%,transparent)}
    .ptdir .avatar{width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:#226d80;color:#fff;flex:none;font-weight:600}
    .ptdir .tag{font-size:11px;font-weight:600;padding:3px 8px;border-radius:12px;color:var(--mint);background:color-mix(in srgb,var(--mint) 12%,transparent)}
    .ptdir .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ptdir .sub{display:block;color:var(--muted);font-size:11px;margin-top:3px}
    .ptdir .grow{flex:1;min-width:0}
    .ptdir .meters{display:grid;grid-template-columns:1fr 1fr;gap:14px}
    .ptdir .track{height:5px;background:var(--line);border-radius:6px;margin:7px 0 4px;overflow:hidden}
    .ptdir .fill{height:100%;background:#4285ef;border-radius:6px}
    .ptdir button,.ptdir input{font:inherit;color:inherit;border:1px solid var(--line);background:var(--raised);border-radius:20px;padding:6px 11px;min-width:0}
    .ptdir button{cursor:pointer;white-space:nowrap}
    .ptdir button:hover,.ptdir button[aria-pressed=true]{background:color-mix(in srgb,#4285ef 18%,var(--raised))}
    .ptdir .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr));gap:10px}
    .ptdir .cards .item{grid-template-columns:1fr;border-radius:13px;border:1px solid var(--line)}
    .ptdir .cards.box{border:none;background:transparent}
    .ptdir .title{display:flex;justify-content:space-between;gap:6px}
    .ptdir .empty{padding:15px;color:var(--muted)}
    #accounts{max-width:900px;margin:0 auto;padding-bottom:22px}
    #accounts>article{padding:16px 18px;border-radius:14px}
    #accounts>article h2{font-size:14px}
    #accounts .account-buttons:empty,#accounts .account-buttons:not(:has(button:not([hidden]))){display:none}
    #accounts .account-buttons{margin-top:10px}
    #accounts #account-status{color:var(--muted);font-size:12px;margin-top:10px}
    .ptdir .hero{padding:18px 20px;background:linear-gradient(120deg,color-mix(in srgb,#3575da 8%,var(--surface)),var(--surface) 70%)}
    .ptdir .hero .meters{gap:32px;padding-top:17px;margin-top:16px;border-top:1px solid var(--line)}
    .ptdir .hero b{font-size:17px;font-variant-numeric:tabular-nums}
    .ptdir .hero .track{height:7px}
    .ptdir .hero .title{align-items:center}
    .ptdir .hero .avatar{width:38px;height:38px;font-size:16px}
    .ptdir .hero .tag{padding:5px 12px}
    .ptdir .avatar{background:linear-gradient(140deg,#466bd5,#34539e)}
    .ptdir .item:not(.current) .avatar{background:linear-gradient(140deg,#32877f,#17675d)}
    .ptdir .name{font-weight:550}
    .ptdir .sub{font-weight:400}
    .ptdir .notice{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:12px 0 22px;padding:12px 14px;border-radius:12px;background:color-mix(in srgb,#d89b36 9%,var(--surface));border:1px solid color-mix(in srgb,#d89b36 27%,var(--line))}
    .ptdir .notice .grow{min-width:min(220px,100%)}
    .ptdir .item .line{min-width:0}
    .ptdir .item .line:last-child{gap:5px}
    .ptdir .item button{padding:5px 9px;border-radius:9px}
    .ptdir .item .icon{border:none;background:transparent;color:var(--muted);font-size:16px}
    .ptdir .item .icon:hover{color:var(--text);background:var(--raised)}
    .ptdir .item.chosen{outline:1px solid #4285ef;outline-offset:-2px}
    .ptdir .bar input{padding:8px 13px;min-width:min(100%,205px)}
    .ptdir .bar button[aria-pressed=true]{border-color:#4285ef77}
    .ptdir .meters{font-variant-numeric:tabular-nums}
    .ptdir .item .meters{font-size:12px}
    .ptdir .item .track{height:4px}
    .ptdir .item .sub{margin-top:5px}
    .ptdir .current .sub{color:var(--blue)}
    .ptdir button:focus-visible{outline:2px solid #4285ef}
    .ptdir .item .tag{flex:none}
    .ptdir .muted{color:var(--muted);font-size:12px}
    @container(max-width:740px){.ptdir .item{grid-template-columns:1fr;gap:10px}}
  `;
  const sidebar = document.createElement('div');
  sidebar.id = 'pt-account-shortcut';
  const shadow = sidebar.attachShadow({mode:'open'});
  function node(parent,tag,cls,text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    parent.append(n);
    return n;
  }
  node(view,'style','',css);
  node(shadow,'style','',css + `
    :host{display:block;flex:none;min-width:0;--surface:light-dark(#fff,#1c1c1f);--line:light-dark(#0002,#fff2);--raised:light-dark(#00000008,#ffffff09);--muted:light-dark(#62656a,#acadb3);--mint:light-dark(#116453,#97decf)}
    .ptdir button.launch{display:flex;width:calc(100% - 16px);margin:3px 8px;align-items:center;gap:9px;text-align:left;border:none;border-radius:10px;padding:7px 9px;background:transparent}
    .ptdir button.launch:hover{background:var(--raised)}
    .popup{position:fixed;inset:auto;margin:0;padding:10px;width:min(330px,96vw);max-height:75vh;overflow:auto;background:var(--surface);color:inherit;border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 40px #0003}
    .popup .item{grid-template-columns:1fr;gap:7px;padding:10px;border-radius:10px}
    .popup .bar{margin:3px 4px 10px}
    .popup .menu{display:block;width:100%;text-align:left;border:0;border-radius:8px;background:transparent;margin-top:4px}
    .popup .menu:hover{background:var(--raised)}
  `);
  const quick = node(shadow,'div','ptdir');
  const pop = node(shadow,'div','ptdir popup');
  pop.popover = 'auto';
  root.className = 'ptdir';
  function button(parent,title,fn,cls) {
    const b = node(parent,'button',cls,title);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify(data)); }
    catch { view.querySelector('#account-status').textContent = i18n.t('account.storage'); }
  }
  function show(tab, login=false) {
    if (pop.matches(':popover-open')) pop.hidePopover();
    navigate(tab);
    if (login) {
      const b = view.querySelector('#account-login');
      b.scrollIntoView({block:'center'});
      b.focus();
    }
  }
  function mount() {
    if (!data.quick) { sidebar.remove(); return; }
    const rail = document.querySelector('#app-shell-sidebar');
    if (!rail || rail.clientWidth < 160) { sidebar.remove(); return; }
    const footer = rail.querySelector('button[aria-haspopup="menu"]:has(path[stroke="var(--color-usage-meter-track)"])') ||
      [...rail.querySelectorAll('button')].at(-1);
    let target = footer;
    while (target && target !== rail && target.parentElement !== rail) {
      if (target.offsetHeight >= 34 && target.offsetHeight <= 96 &&
          target.offsetWidth >= rail.clientWidth * .8 && getComputedStyle(target.parentElement).flexDirection === 'column'
          && target.parentElement.offsetHeight > 220) {
        if (sidebar.nextSibling !== target) target.before(sidebar);
        return;
      }
      target = target.parentElement;
    }
  }
  function identity(parent,row) {
    const line = node(parent,'div','line');
    node(line,'span','avatar',row.label[0].toUpperCase());
    const details=node(line,'div','grow');
    node(details,'div','name',row.label);
    if (row.email && row.email !== row.label) node(details,'span','sub name',row.email);
    if(row.cli && !row.active) node(line,'span','tag','CLI');
    if(row.plan) node(line,'span','tag',row.plan);
    return line;
  }
  const date = ms => new Date(ms).toLocaleString(i18n.intlLocale,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  function meters(parent,row,large=false) {
    const group=node(parent,'div','meters');
    for (const [w,title] of [[row.week,large?i18n.t('quota.windowWeekly'):tr('7 д','7d','7天')],[row.five,large?tr('5 часов','5 hours','5小时'):tr('5 ч','5h','5小时')]]) {
      const cell=node(group,'div');
      const top=node(cell,'div','title');
      node(top,'span','',title);
      const left=Number.isFinite(w?.used) ? Math.round(Math.max(0,Math.min(100,100-w.used))*10)/10 : null;
      node(top,'b','',left==null?'—':left+'%');
      node(node(cell,'div','track'),'div','fill').style.width=(left??0)+'%';
      if (w?.resetsAt) {
        cell.title=date(w.resetsAt*1000);
        if (large) node(cell,'span','sub',tr('Сброс ','Reset ','重置 ')+date(w.resetsAt*1000));
      }
    }
  }
  function refresh() {
    action = {action:'refresh',id:crypto.randomUUID()};
    quota.refreshIdentity?.()?.catch(()=>{});
    signature = null;
  }
  function renderRows(parent,list,mini=false) {
    parent.replaceChildren();
    if(!list.length) node(parent,'div','empty',tr('Нет совпадений','No matches','无匹配'));
    for(const row of list) {
      const item=node(parent,'div','item'+(row.active?' current':'')+(selected===row.id?' chosen':''));
      const meta=node(item,'div');
      identity(meta,row);
      node(meta,'span','sub', row.active ? tr('✓ В окне','✓ Desktop','✓ 当前窗口') :
        row.at ? tr('Замер · ','Snapshot · ','记录 · ')+date(row.at) : tr('Нет замера','No snapshot','暂无数据'));
      if(row.five||row.week) meters(item,row);
      else node(item,'div','muted',tr('Лимиты появятся после входа','Limits available after sign-in','登录后可查看额度'));
      const actions=node(item,'div','line');
      if(!row.active) button(actions,tr('Выбрать','Select','选择'),()=>{selected=row.id; sync(); show('accounts',true);});
      if (!mini) {
        const edit = button(actions,'✎',()=>{
          const input=document.createElement('input');
          input.maxLength=32;
          input.placeholder=tr('Псевдоним','Alias','昵称');
          input.value=data.records[row.id]?.alias || '';
          input.style.width='110px';
          actions.replaceChildren(input);
          button(actions,'✓',()=>{
            data.records[row.id]={...data.records[row.id],alias:input.value.trim()};
            save(); signature=null;sync();
          });
          input.onkeydown=e=>{ if(e.key==='Enter') actions.lastChild.click(); if(e.key==='Escape') drawList(); };
          input.focus();
        });
        edit.className='icon';
        edit.title=tr('Изменить псевдоним','Edit alias','修改昵称');
        if(!row.active && !row.userId && data.records[row.id]) {
          const clear=button(actions,'×',()=>{ delete data.records[row.id];save();signature=null;sync(); });
          clear.className='icon';
          clear.title=tr('Убрать локальную запись','Forget local record','删除本地记录');
        }
      }
    }
  }
  let table;
  function drawList() {
    renderRows(table,rows.filter(r=>(!plan||plan===r.plan) && (r.label+' '+r.email).toLowerCase().includes(filter.toLowerCase())));
  }
  function settings() {
    prefs.replaceChildren();
    for(const [key,label] of [
      ['quick',tr('Быстрое меню аккаунтов в боковой панели','Account shortcut in sidebar','侧栏账号切换')],
      ['mask',tr('Маскировать адреса электронной почты','Mask email addresses','隐藏邮箱')],
      ['remember',tr('Запоминать последние замеры лимитов на этом устройстве','Remember quota snapshots on this device','在本机保存额度快照')]
    ]) {
      const line=node(prefs,'label','setting-head');
      node(line,'span','',label);
      const input=node(line,'input','switch');
      input.type='checkbox';input.checked=data[key];input.setAttribute('role','switch');
      input.onchange=()=>{
        data[key]=input.checked;
        if (!data.remember) for(const [id,r] of Object.entries(data.records)) {
          if(r.alias) data.records[id]={alias:r.alias}; else delete data.records[id];
        }
        save();signature=null;filter='';sync();
      };
    }
  }
  function sync(list) {
    if (list !== undefined) users=list;
    const a=quota.cycleAccount?.();
    const profile=quota.desktopProfile?.();
    const sig=JSON.stringify([a,profile,users,i18n.locale,selected]);
    if (signature===sig) return;
    signature=sig;
    const key = x=>JSON.stringify([x.userId,x.accountId]);
    const active=a && key(a);
    const map=new Map(Object.entries(data.records));
    for (const user of users??[]) {
      const id=key(user);
      map.set(id,{...map.get(id),...user,plan:user.plan||map.get(id)?.plan});
    }
    // Keep a masked shortcut for the previously selected CLI account, even without a quota sample.
    if(data.remember && users) {
      let changed=false;
      for(const u of users) {
        const id=key(u);
        if(!u.email || data.records[id]?.masked) continue;
        data.records[id]={...data.records[id],masked:u.email.replace(/^([^@]{1,2})[^@]*@/,'$1***@'),plan:u.plan};
        changed=true;
      }
      if(changed) save();
    }
    if(active) {
      const old=map.get(active)||{};
      const record={...old,email:profile?.email||old.email,plan:profile?.plan||old.plan, five:a.five,week:a.week,at:a.observed};
      map.set(active,record);
      if(data.remember && (a.five||a.week)) {
        data.records[active]={alias:old.alias,plan:record.plan,five:a.five,week:a.week,at:a.observed||Date.now(),
          masked:record.email?.replace(/^([^@]{1,2})[^@]*@/,'$1***@')||old.masked};
        save();
      }
    }
    rows=[...map].map(([id,r])=>{
      const email=(data.mask?r.email?.replace(/^([^@]{1,2})[^@]*@/,'$1***@'):r.email)||r.masked||'';
      const label=r.alias||(!data.mask&&r.name)||email||tr('Аккаунт','Account','账号')+' · '+JSON.parse(id)[0].slice(-5);
      return {...r,id,active:id===active,email,label,plan:r.plan?.replace(/^./,c=>c.toUpperCase())};
    }).sort((x,y)=>Number(y.active)-Number(x.active)||(y.at||0)-(x.at||0));
    if(!rows.some(x=>x.plan===plan))plan='';
    const current=rows.find(x=>x.active);
    const title=tr('Аккаунты и лимиты','Accounts and quota','账号与额度');
    const login=tr('＋ Добавить аккаунт','＋ Add account','＋ 添加账号');
    const manage=tr('Управление аккаунтами','Manage accounts','管理账号');
    const reload=tr('Обновить','Refresh','刷新');

    root.replaceChildren();quick.replaceChildren();pop.replaceChildren();
    const top=node(root,'div','bar');
    node(top,'strong','',tr('Лимиты текущего аккаунта','Current account quota','当前账号额度'));
    button(top,'↻',refresh).title=reload;
    if(current) {
      const summary=node(root,'div','box hero');
      identity(summary,current);
      meters(summary,current,true);
    }
    const cli = rows.find(r=>r.cli);
    const mismatch = !!current && !!cli && !cli.active;
    const target = rows.find(r=>r.id===selected);
    const ids = r => r && ({userId: r.userId || JSON.parse(r.id)[0], accountId:r.accountId || JSON.parse(r.id)[1]});
    const native = !!target && !!cli && target.id!==cli.id && users?.some(u=>key(u)===target.id);
    const label = target ? (native ? tr('Переключиться на ','Switch to ','切换至 ') :
      tr('Войти через браузер · ','Browser sign-in · ','浏览器登录 · ')) + target.label : null;
    view.querySelector('#account-login').dataset.mismatch = String(mismatch);
    panel?.choose({expectedCli:ids(cli),target:ids(target),native:!!native,label});
    if (mismatch) {
      const note=node(root,'div','notice');
      const text=node(note,'div','grow');
      node(text,'b','',tr('В окне и CLI разные аккаунты','Desktop and CLI differ','窗口和 CLI 账号不同'));
      node(text,'div','sub',tr('Для синхронизации войдите в CLI под аккаунтом окна.','Sign in to the CLI with the desktop account.','请使用窗口账号登录 CLI。'));
      button(note,tr('Согласовать вход','Align sign-in','同步登录'),()=>{selected=current.id;sync();show('accounts',true);});
    }
    const head=node(root,'div','bar');
    node(head,'strong','',i18n.t('nav.accounts')+' ('+rows.length+')');
    const add=()=>{selected=null;sync();show('accounts',true);};
    button(head,login,add);
    const tools=node(root,'div','bar');
    const search=node(tools,'input','grow');
    search.type='search';search.placeholder=tr('Поиск по аккаунту или псевдониму','Search accounts or aliases','搜索账号或昵称');
    search.value=filter;search.oninput=()=>{filter=search.value;drawList();};
    for (const p of new Set(['',...rows.map(r=>r.plan).filter(Boolean)])) {
      const b=button(tools,(p||tr('Все','All','全部'))+' '+rows.filter(x=>!p||x.plan===p).length,()=>{
        plan=p;signature=null;sync();
      });
      b.setAttribute('aria-pressed',String(plan===p));
    }
    button(tools,data.cards?'☰':'⊞',()=>{data.cards=!data.cards;save();signature=null;sync();}).title=tr('Сменить вид','Change layout','切换视图');
    table=node(root,'div','box'+(data.cards?' cards':''));
    drawList();

    if(users===null) node(root,'div','sub',tr('Список Codex временно недоступен','Codex list unavailable','暂时无法读取账号'));
    const launch=button(quick,'',()=>{
      const r=launch.getBoundingClientRect();
      pop.style.left=Math.max(4,Math.min(r.left,innerWidth-336))+'px';
      pop.style.bottom=Math.max(4,innerHeight-r.top+4)+'px';
      pop.togglePopover();
    },'launch');
    if(current) {
      node(launch,'span','avatar',current.label[0].toUpperCase());
      const meta=node(launch,'div','grow name',current.label);
      node(meta,'span','sub',current.plan||title);
      node(launch,'span','','⌃');
    } else launch.textContent=title;
    launch.title=title;
    const header=node(pop,'div','bar');
    node(header,'strong','',title);
    button(header,'↻',refresh).title=reload;
    renderRows(node(pop,'div',''),rows,true);
    button(pop,login,add,'menu');
    button(pop,manage,()=>show('accounts'),'menu');
    button(pop,i18n.t('nav.settings'),()=>show('settings'),'menu');

    settings();mount();
  }
  sync();
  return {sync,mount,take(){const a=action;action=null;return a;},dispose(){sidebar.remove();}};
}
