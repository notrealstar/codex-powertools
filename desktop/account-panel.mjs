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
    const mismatch = el('login').dataset?.mismatch === 'true' && !choice?.expectedCli;
    const message = !enabled ? 'unavailable' : status || (mismatch && 'mismatch') || (!a ? 'unknown' : running() ? 'busy' : 'ready');
    el('status').textContent = t(message);
    el('identity').textContent = choice?.label || t('login');
    if (el('reload')) {
      el('reload').hidden = status !== 'restart' && el('login').dataset?.mismatch !== 'true';
      el('reload').disabled = busy || running();
    }
    el('login').disabled = !enabled || mismatch || !a || busy || running();
    el('login').textContent = t(confirm ? (choice?.native ? 'switchNow' : 'confirm') : 'login');
    el('cancel').hidden = !confirm && !busy;
    el('cancel').disabled = status === 'checking' || status === 'waiting';
    el('resume').hidden = !resume;
    el('resume').disabled = !!pending || status === 'restart';
    el('forget').hidden = !resume || busy;
  }
  if (el('reload')) el('reload').onclick = event => {
    if (!event.isTrusted || pending || running()) return;
    if (!window.confirm(t('reloadWarning'))) return;
    const id = thread();
    if (id) {
      try { localStorage.setItem(key,JSON.stringify({thread:id,expires:Date.now()+86400000})); }
      catch { status='storage'; render(); return; }
    }
    window.location.reload();
  };
  el('login').onclick = event => {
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
      try { localStorage.setItem(key, JSON.stringify({thread:current,expires:Date.now()+86400000})); }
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
    try { localStorage.removeItem(key); } catch {}
    render();
  };
  el('resume').onclick = event => {
    const resume = restore();
    if (!event.isTrusted || !resume || pending || status === 'restart') return;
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
