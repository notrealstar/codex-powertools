// Injected into the desktop renderer. Keep fully self-contained (no module-scope references).
export function installAccountPanel(view, i18n, quota, close, enabled, showStatus) {
  const el = id => view.querySelector('#account-' + id);
  const t = key => i18n.t('account.' + key);
  const resumeKey = 'codex-powertools.resume-local.v1';
  const validUuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const activeRowSelector = '[data-app-action-sidebar-thread-active="true"][data-app-action-sidebar-thread-id]';

  function currentThread() {
    const row = document.querySelector(activeRowSelector);
    if (row?.getAttribute('data-app-action-sidebar-thread-host-id') !== 'local') return null;
    const id = row.getAttribute('data-app-action-sidebar-thread-id')?.replace(/^local:/, '');
    return validUuid.test(id) ? id : null;
  }

  function isGenerating() {
    return Boolean(document.querySelector(
      '[data-app-action-sidebar-thread-row] [role="status"][aria-label],' +
      'button[data-testid="stop-button"],' +
      'button[aria-label="Stop"],' +
      'button[aria-label="Остановить"],' +
      'button[aria-label="停止生成"]'
    ));
  }

  function readSavedThread() {
    try {
      const saved = JSON.parse(localStorage.getItem(resumeKey));
      if (validUuid.test(saved?.thread) && Date.now() < saved.expires) return saved.thread;
    } catch {}
    return null;
  }

  function writeSavedThread(threadId) {
    try {
      if (threadId && validUuid.test(threadId)) {
        localStorage.setItem(resumeKey, JSON.stringify({ thread: threadId, expires: Date.now() + 86400000 }));
      } else {
        localStorage.removeItem(resumeKey);
      }
      return true;
    } catch {
      return false;
    }
  }

  // Real-time CDP WebSocket channel (falls back to sync() polling when not attached).
  const queue = [];
  const waiters = new Map();
  let nextPull = null;
  let channelConnected = false;
  let disposed = false;
  let pollAction = null;
  let directoryListener = null;

  function applyChannelReply(reply) {
    if (!reply || typeof reply !== 'object') return;
    if (reply.directory) directoryListener?.(reply.directory);
    if (reply.state) applyServerState(reply.state);
  }

  function dispatch(req) {
    if (!enabled || disposed) return Promise.resolve(null);
    if (!channelConnected) {
      pollAction = req;
      return Promise.resolve(null);
    }
    const token = crypto.randomUUID();
    const message = { ...req, token };
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        if (waiters.has(token)) {
          waiters.delete(token);
          resolve(null);
        }
      }, 30000);
      waiters.set(token, reply => {
        clearTimeout(timer);
        applyChannelReply(reply);
        resolve(reply);
      });
      if (nextPull) {
        const pull = nextPull;
        nextPull = null;
        pull(message);
      } else {
        queue.push(message);
      }
    });
  }

  function exchange(reply) {
    channelConnected = true;
    if (reply?.token && waiters.has(reply.token)) {
      const finish = waiters.get(reply.token);
      waiters.delete(reply.token);
      finish(reply);
    }
    if (disposed) return Promise.resolve(null);
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise(resolve => { nextPull = resolve; });
  }

  let pending = null; // { id, action, targetId, targetLabel }
  let busyConfirm = null; // { targetId, targetLabel }
  let status = '';
  let heading = '';
  let lastStateSig = '';
  let lastObservedSig = '';
  let resumedSwitchId = '';

  function openLocalThread(threadId, retriesLeft = 0, silent = false) {
    if (!validUuid.test(threadId || '')) return false;
    const row = document.querySelector(
      '[data-app-action-sidebar-thread-host-id="local"][data-app-action-sidebar-thread-id="local:' + threadId + '"],' +
      '[data-app-action-sidebar-thread-host-id="local"][data-app-action-sidebar-thread-id="' + threadId + '"]'
    );
    if (currentThread() === threadId) {
      writeSavedThread(null);
      close?.();
      return true;
    }
    if (row) {
      writeSavedThread(null);
      close?.();
      row.click();
      return true;
    }
    if (retriesLeft > 0) {
      setTimeout(() => {
        if (!disposed) openLocalThread(threadId, retriesLeft - 1, silent);
      }, 500);
      return false;
    }
    if (!silent) {
      status = 'localMissing';
      render();
    }
    return false;
  }

  function applyServerState(result) {
    if (!result || typeof result !== 'object') return;
    const sig = JSON.stringify([result.id, result.status, result.at]);
    if (sig === lastStateSig) return;
    lastStateSig = sig;

    const activeStatuses = ['starting', 'browser', 'checking', 'restarting', 'verifying'];
    if (activeStatuses.includes(result.status)) {
      pending = {
        id: result.id,
        action: result.action,
        targetId: result.targetId || null,
        targetLabel: result.targetLabel || heading || ''
      };
      busyConfirm = null;
      status = result.status;
      if (result.targetLabel) heading = result.targetLabel;
    } else {
      if (pending && (!result.id || result.id === pending.id)) pending = null;
      status = result.status === 'done' && result.auto ? 'doneAuto' : (result.status || '');
      if (result.email && result.status === 'added') heading = result.email;
      if (result.status === 'done' && result.id && result.id !== resumedSwitchId) {
        resumedSwitchId = result.id;
        const threadToOpen = result.threadId || readSavedThread();
        if (threadToOpen && !isGenerating()) {
          openLocalThread(threadToOpen, 10, true);
        }
      }
      if (['wrong', 'switchFailed', 'restartFailed', 'missingCredential', 'exchangeFailed', 'addFailed'].includes(result.status)) {
        showStatus?.();
      }
    }
    render();
  }

  function render() {
    const banner = el('banner');
    const identityEl = el('identity');
    const statusEl = el('status');
    const forceBtn = el('force');
    const cancelBtn = el('cancel');
    const resumeBtn = el('resume');
    const forgetBtn = el('forget');
    const resume = readSavedThread();

    const activeOp = Boolean(pending);
    const hasBusyConfirm = Boolean(busyConfirm);
    const showBanner = Boolean(status || activeOp || hasBusyConfirm || resume);
    if (banner) {
      banner.hidden = !showBanner;
      banner.dataset.state = status || (hasBusyConfirm ? 'busy' : '');
    }
    if (identityEl) {
      identityEl.textContent = hasBusyConfirm
        ? (busyConfirm.targetLabel || i18n.t('nav.accounts'))
        : (heading || i18n.t('nav.accounts'));
    }
    if (statusEl) {
      statusEl.textContent = !enabled
        ? t('unavailable')
        : hasBusyConfirm
          ? t('busy')
          : (status ? t(status) : '');
    }
    if (forceBtn) {
      forceBtn.hidden = !hasBusyConfirm;
      forceBtn.disabled = activeOp;
    }
    if (cancelBtn) {
      const canCancel = hasBusyConfirm || ['starting', 'browser'].includes(status);
      cancelBtn.hidden = !canCancel;
      cancelBtn.disabled = ['checking', 'restarting', 'verifying'].includes(status);
    }
    if (resumeBtn) {
      resumeBtn.hidden = !resume || activeOp;
      resumeBtn.disabled = activeOp;
    }
    if (forgetBtn) {
      const canDismiss = Boolean(resume) || (!activeOp && !hasBusyConfirm && Boolean(status));
      forgetBtn.hidden = !canDismiss;
    }
  }

  function switchTo(event, target, { force = false } = {}) {
    if (!enabled || pending || !target?.id) return false;
    if (event && event.isTrusted === false) return false;
    const label = target.alias || target.email || target.label || target.id;
    if (!force && isGenerating()) {
      busyConfirm = { targetId: target.id, targetLabel: label };
      status = 'busy';
      heading = label;
      render();
      showStatus?.();
      return false;
    }
    busyConfirm = null;
    const thread = currentThread();
    if (thread) writeSavedThread(thread);
    const reqId = crypto.randomUUID();
    pending = { id: reqId, action: 'switch', targetId: target.id, targetLabel: label };
    heading = label;
    status = 'restarting';
    render();
    void dispatch({
      id: reqId,
      action: 'switch',
      targetId: target.id,
      thread,
      force: Boolean(force)
    });
    return true;
  }

  function addAccount(event, { alias = '', note = '', expiresAt = '', targetId = null, label = '' } = {}) {
    if (!enabled || pending) return false;
    if (event && event.isTrusted === false) return false;
    busyConfirm = null;
    const reqId = crypto.randomUUID();
    pending = { id: reqId, action: targetId ? 'reauth' : 'add', targetId, targetLabel: label || alias || t('add') };
    heading = label || alias || t('add');
    status = 'starting';
    render();
    showStatus?.();
    void dispatch({
      id: reqId,
      action: targetId ? 'reauth' : 'add',
      alias: String(alias || '').trim(),
      note: String(note || '').trim(),
      expiresAt: String(expiresAt || '').trim(),
      targetId
    });
    return true;
  }

  function cancel(event) {
    if (event && event.isTrusted === false) return;
    if (busyConfirm) {
      busyConfirm = null;
      status = '';
      heading = '';
      render();
      return;
    }
    if (pending) {
      const cancelId = pending.id;
      void dispatch({ id: cancelId, action: 'cancel' });
      pending = null;
      status = 'cancelled';
      render();
    }
  }

  function refreshQuotas(targetId = null) {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'refresh', targetId });
  }

  function setAlias(targetId, alias) {
    if (!enabled || !targetId) return Promise.resolve(null);
    return dispatch({ action: 'setAlias', targetId, alias });
  }

  function setMeta(targetId, patch = {}) {
    if (!enabled || !targetId) return Promise.resolve(null);
    return dispatch({ action: 'setMeta', targetId, ...patch });
  }

  function migrateEncryption() {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'migrateEncryption' });
  }

  function proxyGet() {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'proxyGet' });
  }

  function proxySave(patch = {}) {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'proxySave', ...patch });
  }

  function proxyDetect() {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'proxyDetect' });
  }

  function proxyTest(url = '') {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'proxyTest', url });
  }

  function proxyApplyRestart(patch = {}) {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'proxyApplyRestart', ...patch });
  }

  function setDisabled(targetId, disabled) {
    if (!enabled || !targetId) return Promise.resolve(null);
    return dispatch({ action: 'setDisabled', targetId, disabled: Boolean(disabled) });
  }

  function removeAccount(targetId) {
    if (!enabled || !targetId) return Promise.resolve(null);
    return dispatch({ action: 'remove', targetId });
  }

  function setAutoSwitch(patch) {
    if (!enabled) return Promise.resolve(null);
    return dispatch({ action: 'setAutoSwitch', ...patch });
  }

  function pushDesktopObservation(force = false) {
    if (!enabled || disposed) return;
    const a = quota.cycleAccount?.();
    if (!a?.userId || !a.accountId) return;
    const prof = quota.desktopProfile?.() || {};
    const running = isGenerating();
    const obs = {
      action: 'syncDesktop',
      userId: a.userId,
      accountId: a.accountId,
      email: prof.email || '',
      plan: prof.plan || '',
      five: a.five || null,
      week: a.week || null,
      observed: a.observed || null,
      running,
      thread: currentThread()
    };
    const sig = JSON.stringify([obs.userId, obs.accountId, obs.email, obs.plan, obs.five, obs.week, obs.running]);
    if (!force && sig === lastObservedSig) return;
    lastObservedSig = sig;
    if (channelConnected) {
      void dispatch(obs);
    } else if (!pollAction) {
      pollAction = obs;
    }
  }

  if (el('force')) {
    el('force').onclick = event => {
      if (!busyConfirm) return;
      const target = { id: busyConfirm.targetId, alias: busyConfirm.targetLabel };
      switchTo(event, target, { force: true });
    };
  }
  if (el('cancel')) {
    el('cancel').onclick = event => cancel(event);
  }
  if (el('resume')) {
    el('resume').onclick = event => {
      if (event && event.isTrusted === false) return;
      const saved = readSavedThread();
      if (saved) openLocalThread(saved);
    };
  }
  if (el('forget')) {
    el('forget').onclick = () => {
      writeSavedThread(null);
      if (!pending) {
        status = '';
        heading = '';
        busyConfirm = null;
        void dispatch({ action: 'clearStatus' });
      }
      render();
    };
  }

  const unsubQuota = quota.subscribe?.(() => pushDesktopObservation(false));

  function sync(result) {
    if (result) applyServerState(result);
    pushDesktopObservation(false);
    render();
    const out = pollAction;
    pollAction = null;
    return out;
  }

  render();

  return {
    sync,
    render,
    switchTo,
    addAccount,
    cancel,
    refreshQuotas,
    setAlias,
    setMeta,
    migrateEncryption,
    proxyGet,
    proxySave,
    proxyDetect,
    proxyTest,
    proxyApplyRestart,
    setDisabled,
    removeAccount,
    setAutoSwitch,
    setDirectoryListener(fn) { directoryListener = fn; },
    getState() { return { pending, status, heading, busyConfirm }; },
    reset() {
      if (busyConfirm) {
        busyConfirm = null;
        status = '';
        render();
      }
    },
    channel: { exchange },
    dispose() {
      disposed = true;
      try { unsubQuota?.(); } catch {}
      if (nextPull) {
        const pull = nextPull;
        nextPull = null;
        pull(null);
      }
      waiters.clear();
    }
  };
}
