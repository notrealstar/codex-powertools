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
    :host{display:block;flex:none;min-width:0;--surface:light-dark(#fff,#141416);--line:light-dark(#1018271c,#ffffff1c);--raised:light-dark(#10182709,#ffffff0b);--muted:light-dark(#636976,#979aa4);--accent:light-dark(#225ed1,#629cff)}
    .ptdir{font:12px/1.35 "Segoe UI",system-ui,sans-serif;color:light-dark(#181a20,#f2f3f6);font-variant-numeric:tabular-nums}
    .ptdir svg{display:block;flex:none}
    .ptdir button{display:flex;align-items:center;gap:8px;color:inherit;font:inherit;border:1px solid transparent;border-radius:8px;background:transparent;text-align:left;transition:background .12s,border-color .12s}
    .ptdir button:hover{background:var(--raised)}
    .ptdir .launch{width:28px;height:32px;justify-content:center;padding:0;margin:0;cursor:pointer;-webkit-app-region:no-drag}
    .ptdir .launch[aria-expanded=true]{background:var(--raised)}
    .ptdir .launch:is(:hover,[aria-expanded=true]) svg{color:var(--accent)}
    .ptdir .launch svg{color:var(--muted)}
    .ptdir .avatar{width:27px;height:27px;font-size:13px;font-weight:500;background:#008fa4;color:white}
    .ptdir .active .avatar{background:#455a64}
    .ptdir .profile{display:flex;align-items:center;gap:9px;min-width:0;width:100%}
    .ptdir .who{display:flex;align-items:center;gap:5px;min-width:0}
    .ptdir .name{font-size:13px;font-weight:600}
    .ptdir .email{display:block;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;margin-top:1px}
    .ptdir .tag{font-size:10px;padding:1px 5px;color:light-dark(#145466,#ccf0ff);background:light-dark(#dcf4f8,#203f48);border:1px solid light-dark(#b1dce4,#387480);line-height:1.3}
    .popup{box-sizing:border-box;position:fixed;inset:auto;margin:0;padding:8px;width:min(320px,calc(100vw - 16px));overflow:auto;overscroll-behavior:contain;background:var(--surface);border:1px solid var(--line);border-radius:13px;box-shadow:0 10px 32px #0003,0 2px 6px #0002;scrollbar-width:thin}
    .popup .tools{display:flex;gap:6px;align-items:center;margin:1px 2px 8px}
    .popup .tools button{height:24px;min-width:24px;padding:4px;justify-content:center;color:var(--muted);border:1px solid var(--line);border-radius:6px;font-size:10.5px}
    .popup .tools .period{padding:3px 7px;background:var(--raised)}
    .popup .tools button[aria-pressed=true]{color:var(--accent);border-color:#458fff61;background:#458fff1a}
    .popup .tools .refresh{margin-left:auto;border-color:transparent}
    .popup .card{display:block;width:100%;padding:9px 10px;margin-bottom:3px}
    .popup .card.active{background:light-dark(#eef4ff,#242a36);border-color:light-dark(#acc9ff,#34538a)}
    .popup .check{color:var(--accent)}
    .popup .caption{color:var(--muted);font-size:10px;align-self:flex-end;max-width:38%;overflow:hidden;text-overflow:ellipsis}
    .popup .limits{display:flex;gap:9px;margin-top:8px}
    .popup .meter{flex:1;min-width:0}
    .popup .stat{display:flex;align-items:center;color:var(--muted);gap:4px;font-size:11px}
    .popup .stat i{background:var(--raised);font-style:normal;font-size:10px;border-radius:4px;padding:0 4px}
    .popup .stat b{margin-left:auto;color:light-dark(#20242b,#f1f3f8);font-weight:600}
    .popup .track{height:4px;margin:4px 0 0;background:light-dark(#dfe3e9,#ffffff1c)}
    .popup .fill{background:#3278ec}
    .popup .clock{display:flex;gap:4px;justify-content:center;align-items:center;font-size:10.5px;color:var(--muted);margin-top:4px}
    .popup .commands{border-top:1px solid var(--line);padding-top:5px;margin-top:6px}
    .popup .menu{width:100%;font-weight:500;padding:7px 8px;gap:9px}
    .popup .menu svg{color:inherit}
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
    const rail = document.querySelector('#app-shell-sidebar');
    if (!data.quick || !rail || rail.clientWidth < 190) { sidebar.remove(); return; }
    const meter = rail.querySelector('button[aria-haspopup="menu"]:has(path[stroke="var(--color-usage-meter-track)"])');
    // The native account button stays intact. Insert a compact sibling before
    // the quota/settings group only when we recognise the horizontal footer.
    let anchor = meter || [...rail.querySelectorAll('button')].at(-1);
    while (anchor && anchor !== rail) {
      const row = anchor.parentElement;
      const profile = row?.firstElementChild;
      if (row && profile && profile !== anchor && profile !== sidebar &&
          row.offsetHeight >= 32 && row.offsetHeight <= 64 &&
          row.offsetWidth >= rail.clientWidth * .8 && anchor.offsetWidth <= 110 &&
          getComputedStyle(row).display === 'flex' && getComputedStyle(row).flexDirection === 'row' &&
          row.getBoundingClientRect().bottom >= rail.getBoundingClientRect().bottom - 24) {
        if (sidebar.nextSibling !== anchor) anchor.before(sidebar);
        return;
      }
      anchor = row;
    }
    sidebar.remove();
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
  function renderRows(parent,list) {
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
      if(!row.active && savedOnly(row)) node(actions,'span','sub',tr('Вход сохранён','Saved','已保存'));
      else if(!row.active) button(actions,available(row)?tr('С перезапуском ↻','Restart ↻','重启 ↻'):browserNeeded(row)?i18n.t('account.browserSwitch'):tr('Проверить вход','Check login','检查登录'),event=>selectRow(row,event));
      {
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
  const icons = {
    toggle:'M8 9l4-4 4 4M8 15l4 4 4-4',
    plus:'M12 4v16M4 12h16',
    done:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7.5 12l3 3 6-6',
    clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
    refresh:'M20 4v6h-6M20 10a8 8 0 1 0-1 7',
    mask:'M3 3l18 18M9 5a12 12 0 0 1 13 7l-3 4M6 6l-4 6q5 9 15 6M9 9a4 4 0 0 0 6 6',
    eye:'M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
    users:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 3a4 4 0 0 1 0 8M17 14q5 1 5 7',
    settings:'M10 2h4l1 3 2 1 3-.3 2 3.5-2 2v2l2 2-2 3.5-3-.4-2 1-1 3h-4l-1-3-2-1-3 .4-2-3.5 2-2v-2l-2-2 2-3.5 3 .3 2-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'
  };
  function icon(parent,key,size=14) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for (const [attr,value] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(attr,value);
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',icons[key]);svg.append(path);parent.append(svg);
  }
  function compactProfile(parent,row) {
    const line=node(parent,'span','profile');
    const label=row.label===row.email ? (row.email.split('@')[0].replace(/\*+/g,'') || tr('Аккаунт','Account','账号')) : row.label;
    const name=label.charAt(0).toUpperCase()+label.slice(1);
    node(line,'span','avatar',Array.from(name)[0]);
    const detail=node(line,'span','grow');
    const who=node(detail,'span','who');
    node(who,'span','name',name);
    if(row.plan)node(who,'span','tag',row.plan);
    if(row.email)node(detail,'span','email',row.email);
    return line;
  }
  const available = row => !row.active && !!users?.some(u=>u.cli) &&
    users.some(u=>(u.cli || u.switchable) && JSON.stringify([u.userId,u.accountId])===row.id);
  const savedOnly = row => users?.some(u=>!u.cli && !u.switchable && JSON.stringify([u.userId,u.accountId])===row.id);
  const browserNeeded = row => !(users?.length>1 && users.some(u=>u.managed)) && !row.active && !!users?.some(u=>u.cli) && !available(row) && !savedOnly(row);
  function selectRow(row,event) {
    selected=row.active?null:row.id;
    sync();
    if (available(row) || browserNeeded(row)) panel?.quick(event);
    show('accounts',!row.active);
  }
  function compactCard(row) {
    const card=button(pop,'',event=>selectRow(row,event),'card'+(row.active?' active':''));
    const line=compactProfile(card,row);
    if(row.active) {
      card.setAttribute('aria-current','true');
      icon(node(line,'span','check'),'done',13);
    } else {
      node(line,'span','caption',available(row)?tr('С перезапуском ↻','Restart ↻','重启 ↻'):savedOnly(row)?tr('Сохранён','Saved','已保存'):browserNeeded(row)?tr('Через браузер','Browser','浏览器'):tr('Проверить вход','Check login','检查登录'));
    }
    const limits=node(card,'span','limits');
    for (const [id,w,label] of [['five',row.five,tr('5ч','5h','5时')],['week',row.week,tr('7д','7d','7天')]]) {
      if(data.period && data.period!==id)continue;
      const meter=node(limits,'span','meter');
      const stat=node(meter,'span','stat','Codex');
      node(stat,'i','',label);
      const value=Number.isFinite(w?.used)?Math.round(Math.max(0,Math.min(100,100-w.used))):null;
      node(stat,'b','',value===null?'—':(row.active?'':'≈')+value+'%');
      const fill=node(node(meter,'div','track'),'div','fill');
      fill.style.width=(value??0)+'%';
      if(w?.resetsAt && value<100 && value!==null){
        const clock=node(meter,'span','clock');
        icon(clock,'clock',10);
        node(clock,'span','').dataset.reset=w.resetsAt;
        clock.title=date(w.resetsAt*1000);
      }
    }
  }
  function updateTimes() {
    for(const el of pop.querySelectorAll('[data-reset]')){
      const minutes=Math.ceil((Number(el.dataset.reset)*1000-Date.now())/60000);
      const text=minutes<=0?'—':minutes>=1440?Math.floor(minutes/1440)+tr('д ','d ','天 ')+Math.floor(minutes%1440/60)+tr('ч','h','时'):
        (minutes>=60?Math.floor(minutes/60)+tr('ч ','h ','时 '):'')+(minutes%60)+tr('м','m','分');
      if(el.textContent!==text)el.textContent=text;
    }
  }
  function drawQuick(current,title,add,manage,reload) {
    const launch=button(quick,'',()=>{
      const r=launch.getBoundingClientRect();
      const left=sidebar.closest('#app-shell-sidebar')?.getBoundingClientRect().left ?? 0;
      pop.style.left=Math.max(4,Math.min(left+8,innerWidth-328))+'px';
      const above=r.top>=Math.min(360,innerHeight/2);
      pop.style.bottom=above?Math.max(4,innerHeight-r.top+5)+'px':'auto';
      pop.style.top=above?'auto':(r.bottom+5)+'px';
      pop.style.maxHeight=Math.max(80,(above?r.top:innerHeight-r.bottom)-14)+'px';
      updateTimes();
      pop.togglePopover();
    },'launch active');
    launch.setAttribute('aria-label',title);
    icon(launch,'toggle',17);
    launch.title=title;
    launch.setAttribute('aria-expanded',String(pop.matches(':popover-open')));
    pop.ontoggle=()=>launch.setAttribute('aria-expanded',String(pop.matches(':popover-open')));
    const tools=node(pop,'div','tools');
    const periods=['','five','week'];
    const index=Math.max(0,periods.indexOf(data.period));
    const period=button(tools,[tr('5ч + 7д','5h + 7d','5时 + 7天'),tr('5ч','5h','5时'),tr('7д','7d','7天')][index],()=>{
      data.period=periods[(index+1)%3];save();signature=null;sync();
    },'period');
    period.title=tr('Период лимита','Quota window','额度周期');
    const mask=button(tools,'',()=>{data.mask=!data.mask;filter='';save();signature=null;sync();});
    mask.title=tr('Скрывать почту','Mask email','隐藏邮箱');
    mask.setAttribute('aria-label',mask.title);
    mask.setAttribute('aria-pressed',String(data.mask));
    icon(mask,data.mask?'mask':'eye');
    const refreshButton=button(tools,'',refresh,'refresh');
    refreshButton.title=reload;refreshButton.setAttribute('aria-label',reload);
    icon(refreshButton,'refresh');
    for(const row of [...rows].sort((a,b)=>Number(a.active)-Number(b.active)))compactCard(row);
    updateTimes();
    const commands=node(pop,'div','commands');
    for(const [symbol,text,fn] of [
      ...(users?.some(u=>u.managed) ? [] : [['plus',tr('Вход в CLI','CLI sign-in','添加账号'),add]]),
      ['users',manage,()=>show('accounts')],
      ['settings',i18n.t('nav.settings'),()=>show('settings')]
    ]){
      const item=button(commands,'',fn,'menu');
      icon(item,symbol);node(item,'span','',text);
    }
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
    if (signature===sig) { if (pop.matches(':popover-open')) updateTimes(); return; }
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
    const login=tr('＋ Вход в CLI','＋ CLI sign-in','＋ 添加账号');
    const manage=tr('Управление аккаунтами и квотами','Manage accounts','管理账号');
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
    const native = !!target && !!cli && target.id!==cli.id && users?.some(u=>u.switchable && key(u)===target.id);
    const desktop = !!target && !target.active && !native;
    const label = desktop ? tr('Вход в приложении · ','Desktop sign-in · ','应用登录 · ') + target.label : target ? (native ? tr('Сменить вход CLI · ','Switch CLI · ','切换至 ') :
      tr('Вход в CLI · ','CLI sign-in · ','浏览器登录 · ')) + target.label : null;
    view.querySelector('#account-login').dataset.mismatch = String(mismatch);
    panel?.choose({managed:!!cli?.managed,fromLabel:current?.label,toLabel:target?.label,browser:!!target && browserNeeded(target),quick:!!target && (available(target)||browserNeeded(target)),expectedCli:ids(cli),target:ids(target),native:!!native,desktop,label});
    if (mismatch) {
      const note=node(root,'div','notice');
      const text=node(note,'div','grow');
      node(text,'b','',tr('В окне и CLI разные аккаунты','Desktop and CLI differ','窗口和 CLI 账号不同'));
      node(text,'div','sub',tr('Если после перезапуска профиль не изменится, войдите через меню ChatGPT. Проверьте аккаунт перед отправкой сообщений.','Sign in to the CLI with the desktop account.','请使用窗口账号登录 CLI。'));
      if (!(cli.managed && users.length>1)) button(note,tr('Войти в CLI','Sign in to CLI','同步登录'),()=>{selected=current.id;sync();show('accounts',true);});
    }
    const head=node(root,'div','bar');
    node(head,'strong','',i18n.t('nav.accounts')+' ('+rows.length+')');
    const add=()=>{selected=null;sync();show('accounts',true);};
    if(cli?.managed && users.length===1) {
      button(head,tr('＋ Сохранить второй вход','＋ Save second login','＋ 添加第二个账号'),event=>{
        if (!event.isTrusted) return;
        selected=null;
        sync();
        show('accounts',true);
        panel?.addAccount(event,ids(cli));
      });
    } else if (!cli?.managed) button(head,login,add);
    if (cli?.managed && !cli.switchable) node(root,'div','notice',i18n.t(users.length>1?'account.savedOnly':'account.addHint'));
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
    drawQuick(current,title,add,manage,reload);
    settings();mount();
  }
  sync();
  return {sync,mount,take(){const a=action;action=null;return a;},dispose(){sidebar.remove();}};
}
