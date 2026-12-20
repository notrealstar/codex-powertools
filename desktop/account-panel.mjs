// Injected into the desktop renderer. Authentication remains in Codex.
export function installAccountPanel(view, i18n, quota, close, enabled, showStatus) {
  const el = id => view.querySelector('#account-' + id);
  const t = key => i18n.t('account.' + key);
  const key = 'codex-powertools.resume-local.v1';
  const valid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const activeRow = '[data-app-action-sidebar-thread-active="true"][data-app-action-sidebar-thread-id]';
  function thread() {
    const row = document.querySelector(activeRow);
    if (row?.getAttribute('data-app-action-sidebar-thread-host-id') !== 'local') return null;
    const id = row.getAttribute('data-app-action-sidebar-thread-id')?.replace(/^local:/,'');
    return valid.test(id) ? id : null;
  }
  function running() {
    return !!document.querySelector('[data-app-action-sidebar-thread-row] [role="status"][aria-label],button[data-testid="stop-button"],button[aria-label="Stop"],button[aria-label="Остановить"],button[aria-label="停止生成"]');
  }
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (valid.test(saved?.thread) && Date.now() < saved.expires) return saved.thread;
    } catch {}
    return null;
  }
  let pending, request, status = '', last, confirm = false, requestedAt;
  let choice, confirmed;
  const targetKey = key + '.target';
  function savedTarget() {
    try {
      const record = JSON.parse(localStorage.getItem(targetKey));
      if (record && record.expires > Date.now()) return record;
    } catch {}
    return null;
  }
  function matches(a,b) {
    return !!a?.userId && !!a.accountId && a.userId===b?.userId && a.accountId===b?.accountId;
  }
  function choose(next) {
    if (pending) return;
    if (JSON.stringify(choice) !== JSON.stringify(next)) {
      choice = next;
      confirm = false;
      if (!['restart','done','wrong','savedOnly','added','addFailed','addUnavailable'].includes(status)) status = '';
    }
    render();
  }
  let switching;
  function addAccount(event,expectedCli) {
    if (!event.isTrusted || !enabled || pending || !expectedCli) return;
    const a=quota.cycleAccount?.();
    if (!a || running()) { status='busy'; render(); return; }
    confirm=false;
    requestedAt=Date.now();
    pending=crypto.randomUUID();
    request={id:pending,action:'add',userId:a.userId,accountId:a.accountId,expectedCli};
    status='starting';
    render();
  }
  function quick(event) {
    if (!event.isTrusted || pending || !enabled || !choice?.quick) return;
    const a = quota.cycleAccount?.();
    if (!a || matches(a,choice.target) || running()) { status='busy'; render(); return; }
    requestedAt=Date.now();
    pending=crypto.randomUUID();
    switching={...choice,from:a,thread:thread()};
    request={id:pending,action:'switchRestart',browser:choice.browser,fromLabel:choice.fromLabel,toLabel:choice.toLabel,userId:a.userId,accountId:a.accountId,
      expectedCli:choice.expectedCli,target:choice.target,native:choice.native};
    confirm=false;
    status='checking';
    render();
  }
  function render() {
    const resume = restore();
    const a = quota.cycleAccount?.();
    const busy = !!pending;
    const saved = savedTarget();
    const desktop = choice?.desktop;
    const target = switching?.target || (choice?.quick || desktop ? choice.target : saved);
    const verified = matches(a,target);
    const mismatch = el('login').dataset?.mismatch === 'true' && !choice?.expectedCli;
    const message = !enabled ? 'unavailable' : status || (mismatch && 'mismatch') || (!a ? 'unknown' : running() ? 'busy' : 'ready');
    const guided = !choice?.quick && !busy && !confirm && !status && (desktop || (saved && !choice?.target && !status));
    el('status').textContent = t(guided ? (status==='storage' ? 'storage' : verified ? 'done' : 'desktopGuide') : message);
    el('identity').textContent = choice?.managed && !choice?.target ? i18n.t('nav.accounts') : switching?.label || choice?.label || t('login');
    if (el('reload')) el('reload').hidden = true;
    el('login').hidden = !!choice?.managed && !choice?.target;
    el('login').disabled = busy || !a || (desktop ? false : (!enabled || mismatch || running()));
    el('login').textContent = t(choice?.browser ? 'browserSwitch' : choice?.quick ? 'quick' : desktop ? 'prepare' : confirm ? (choice?.native ? 'switchNow' : 'confirm') : 'login');
    el('cancel').hidden = switching ? status!=='browser' : !confirm && !busy;
    el('cancel').disabled = status === 'checking' || status === 'waiting';
    el('resume').hidden = !resume;
    el('resume').disabled = !!pending || status === 'restart' || (!!target && !verified);
    el('forget').hidden = !resume || busy;
  }
  el('login').onclick = event => {
    if (choice?.quick) return quick(event);
    if (event.isTrusted && choice?.desktop && !pending) {
      const id = thread();
      if (!id) { el('status').textContent = t('noThread'); return; }
      const expires = Date.now()+86400000;
      try {
        localStorage.setItem(targetKey,JSON.stringify({...choice.target,expires}));
        localStorage.setItem(key,JSON.stringify({thread:id,expires}));
      } catch { status='storage'; render(); return; }
      render();
      el('status').textContent=t('savedGuide');
      return;
    }
    if (!event.isTrusted || !enabled || (el('login').dataset?.mismatch === 'true' && !choice?.expectedCli) || pending || running()) return;
    const a = quota.cycleAccount?.();
    if (!a) return;
    if (!confirm) {
      confirmed = {userId:a.userId,accountId:a.accountId};
      confirm = true; status = choice?.native ? 'nativeWarning' : 'warning'; render(); return;
    }
    if (confirmed.userId !== a.userId || confirmed.accountId !== a.accountId) {
      confirm=false; status='mismatch'; render(); return;
    }
    confirm = false;
    const current = thread();
    if (current) {
      try { localStorage.removeItem(targetKey); localStorage.setItem(key, JSON.stringify({thread:current,expires:Date.now()+86400000})); }
      catch { status = 'storage'; render(); return; }
    }
    requestedAt = Date.now();
    pending = crypto.randomUUID();
    request = {id:pending, action:'login', ...confirmed, expectedCli:choice?.expectedCli,
      target:choice?.target, native:choice?.native};
    status = 'starting';
    render();
  };
  el('cancel').onclick = event => {
    if (!event.isTrusted) return;
    confirm = false;
    if (['login','add'].includes(request?.action)) {
      request = pending = null;
      status = 'cancelled';
    } else if (pending) request = {id:pending, action:'cancel'};
    else status = '';
    render();
  };
  el('forget').onclick = () => {
    try { localStorage.removeItem(key); localStorage.removeItem(targetKey); } catch {}
    render();
  };
  el('resume').onclick = event => {
    const resume = restore();
    if (!event.isTrusted || el('resume').disabled || !resume || pending || status === 'restart') return;
    openLocal(resume);
  };
  function openLocal(resume) {
    const row = document.querySelector('[data-app-action-sidebar-thread-host-id="local"][data-app-action-sidebar-thread-id="local:' + resume + '"],[data-app-action-sidebar-thread-host-id="local"][data-app-action-sidebar-thread-id="' + resume + '"]');
    if (thread() === resume) return close();
    if (row) { close(); row.click(); }
    else {
      const link = document.createElement('a');
      link.href = 'codex://threads/' + resume;
      link.click();
    }
  };
  function sync(result) {
    const saved=savedTarget();
    if (saved?.requestId && result?.status==='launched' && saved.requestId===result.id &&
        saved.autoUntil>Date.now() && quota.cycleAccount?.()) {
      try {
        localStorage.setItem(targetKey,JSON.stringify({...saved,autoUntil:0}));
        status=matches(quota.cycleAccount(),saved) ? 'done' : 'restart';
        if (status==='done' && restore() && !running()) openLocal(restore());
        if (status==='restart') showStatus?.();
      } catch { status='storage'; }
    }
    if (switching) {
      const a=quota.cycleAccount?.();
      if (result?.id===pending && ['restarting','restartFailed'].includes(result.status)) {
        status=result.status;
      } else if (running() || !matches(a,switching.from) || thread()!==switching.thread) {
        status='busy';
        const cancel={id:pending,action:'cancel'};
        switching=pending=request=null;
        render();
        return cancel;
      } else if (result?.id===pending && result.status==='prepared' && matches(result.after,switching.target)) {
        const expires=Date.now()+86400000;
        try {
          localStorage.setItem(targetKey,JSON.stringify({...switching.target,expires,requestId:pending,autoUntil:Date.now()+120000}));
          if (switching.thread) localStorage.setItem(key,JSON.stringify({thread:switching.thread,expires}));
          else localStorage.removeItem(key);
          status='restarting';
          render();
          return {id:pending,action:'restart'};
        } catch { status='storage'; }
      } else if (result?.id===pending) status=result.status;
      else if (Date.now()-requestedAt>30000) status='failed';
      if (!['checking','starting','confirmRestart','browser','restarting'].includes(status)) {
        switching=pending=request=null;
        render();
        return;
      }
      const out=request;
      request=null;
      render();
      return out;
    }
    if (pending && result?.id !== pending && Date.now() - requestedAt > 20000) {
      pending = request = null;
      status = 'failed';
    }
    if (result && result.id === pending) {
      if (result.status === 'signed' && (last?.id !== result.id || last?.status !== 'signed')) {
        quota.refreshIdentity?.()?.catch(() => {});
      }
      last = result;
      status = result.status;
      if (status === 'signed') {
        const a = quota.cycleAccount?.();
        status = a && a.userId === result.after.userId && a.accountId === result.after.accountId
          ? 'done' : Date.now() - result.at > 15000 ? 'restart' : 'waiting';
      }
      if (!['browser','starting','checking','waiting'].includes(status)) pending = null;
    }
    if (status === 'done' && last?.after) {
      const now = quota.cycleAccount?.();
      if (now?.userId !== last.after.userId || now?.accountId !== last.after.accountId) status='';
    }
    if (status === 'restart' && saved && matches(quota.cycleAccount?.(),saved)) status='done';
    if (status === 'restart' && last?.after) {
      const a = quota.cycleAccount?.();
      if (a?.userId === last.after.userId && a.accountId === last.after.accountId) status = 'done';
    }
    const out = request;
    request = null;
    if (['login','add'].includes(out?.action) && running()) {
      pending = null;
      status = '';
      render();
      return;
    }
    render();
    return out;
  }
  render();
  return {sync, render, choose, quick, addAccount, reset() { if (confirm) { confirm = false; status = ''; } }};
}
