// Injected into the desktop renderer. Authentication remains in Codex.
export function installAccountPanel(view, i18n, quota, close, enabled) {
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
      if (!['restart','done','wrong'].includes(status)) status = '';
    }
    render();
  }
  function render() {
    const resume = restore();
    const a = quota.cycleAccount?.();
    const busy = !!pending;
    const saved = savedTarget();
    const desktop = choice?.desktop;
    const target = desktop ? choice.target : saved;
    const verified = matches(a,target);
    const mismatch = el('login').dataset?.mismatch === 'true' && !choice?.expectedCli;
    const message = !enabled ? 'unavailable' : status || (mismatch && 'mismatch') || (!a ? 'unknown' : running() ? 'busy' : 'ready');
    const guided = !busy && !confirm && (desktop || (saved && !choice?.target && !status));
    el('status').textContent = t(guided ? (status==='storage' ? 'storage' : verified ? 'done' : 'desktopGuide') : message);
    el('identity').textContent = choice?.label || t('login');
    if (el('reload')) el('reload').hidden = true;
    el('login').disabled = busy || !a || (desktop ? false : (!enabled || mismatch || running()));
    el('login').textContent = t(desktop ? 'prepare' : confirm ? (choice?.native ? 'switchNow' : 'confirm') : 'login');
    el('cancel').hidden = !confirm && !busy;
    el('cancel').disabled = status === 'checking' || status === 'waiting';
    el('resume').hidden = !resume;
    el('resume').disabled = !!pending || status === 'restart' || (!!target && !verified);
    el('forget').hidden = !resume || busy;
  }
  el('login').onclick = event => {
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
    if (request?.action === 'login') {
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
    if (status === 'restart' && last?.after) {
      const a = quota.cycleAccount?.();
      if (a?.userId === last.after.userId && a.accountId === last.after.accountId) status = 'done';
    }
    const out = request;
    request = null;
    if (out?.action === 'login' && running()) {
      pending = null;
      status = '';
      render();
      return;
    }
    render();
    return out;
  }
  render();
  return {sync, render, choose, reset() { if (confirm) { confirm = false; status = ''; } }};
}
