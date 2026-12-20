// Self-contained because this function also runs in the Electron renderer.
export function installDirectory(view, i18n, quota, initial, navigate, panel, analytics = null) {
  const root = view.querySelector('#account-directory');
  const prefs = view.querySelector('#account-settings');
  const proxyRoot = view.querySelector('#proxy-settings');
  const storageKey = 'codex-powertools.directory.v2';
  let ui = { mask: true, quick: true, cards: false, period: '' };
  try { Object.assign(ui, JSON.parse(localStorage.getItem(storageKey))); } catch {}

  let dirState = normalizeDirectory(initial);
  let signature = '';
  let filter = '';
  let plan = '';
  let rows = [];
  let table = null;
  let addingForm = false;
  let confirmingRemoveId = '';
  let editingId = '';
  let editDraft = null; // { alias, note, expiresAt }
  let expandedCurves = new Set();

  // Proxy UI local state (preserved across 5s daemon refreshes while editing)
  let proxyDraft = null; // { enabled, url, bypass, dirty }
  let proxyCandidates = [];
  let proxyDetecting = false;
  let proxyTesting = false;
  let proxyRestarting = false;
  let proxyMessage = null; // { tone: 'ok'|'warn'|'danger'|'muted', text }
  let proxySig = '';

  const tr = (ru, en, zh) => i18n.locale === 'ru' ? ru : i18n.locale === 'zh-CN' ? zh : en;

  function normalizeDirectory(raw) {
    const emptyProxy = { enabled: false, url: '', displayUrl: '', bypass: 'localhost,127.0.0.1,::1', applied: false, needsRestart: false, reason: 'disabled', runningProxy: '' };
    const emptyProtection = { mode: 'file', encryptedCount: 0, totalCount: 0, allEncrypted: false };
    if (Array.isArray(raw)) {
      return { activeId: '', autoSwitch: { enabled: false, window: '5h' }, protection: emptyProtection, proxy: emptyProxy, refreshing: false, accounts: raw };
    }
    if (raw && typeof raw === 'object') {
      return {
        activeId: typeof raw.activeId === 'string' ? raw.activeId : '',
        autoSwitch: {
          enabled: Boolean(raw.autoSwitch?.enabled),
          window: raw.autoSwitch?.window === '7d' || raw.autoSwitch?.window === 'any' ? raw.autoSwitch.window : '5h'
        },
        protection: raw.protection && typeof raw.protection === 'object' ? { ...emptyProtection, ...raw.protection } : emptyProtection,
        proxy: raw.proxy && typeof raw.proxy === 'object' ? { ...emptyProxy, ...raw.proxy } : emptyProxy,
        refreshing: Boolean(raw.refreshing),
        accounts: Array.isArray(raw.accounts) ? raw.accounts : []
      };
    }
    return { activeId: '', autoSwitch: { enabled: false, window: '5h' }, protection: emptyProtection, proxy: emptyProxy, refreshing: false, accounts: [] };
  }

  function maskEmail(email) {
    if (!email) return '';
    return ui.mask ? email.replace(/^([^@]{1,2})[^@]*@/, '$1***@') : email;
  }

  function quotaColor(left) {
    if (left == null) return '#4285ef';
    if (left <= 15) return '#e05252';
    if (left <= 35) return '#d99326';
    return '#3b82f6';
  }

  function effectiveLeft(w) {
    if (!w || !Number.isFinite(w.used)) return null;
    if (w.resetsAt && w.resetsAt * 1000 <= Date.now()) return 100;
    return Math.max(0, Math.min(100, Math.round((100 - w.used) * 10) / 10));
  }

  function formatCountdown(resetsAt) {
    if (!resetsAt) return '';
    const minutes = Math.ceil((Number(resetsAt) * 1000 - Date.now()) / 60000);
    if (minutes <= 0) return '';
    if (minutes >= 1440) {
      return Math.floor(minutes / 1440) + tr('д ', 'd ', '天 ') + Math.floor((minutes % 1440) / 60) + tr('ч', 'h', '时');
    }
    return (minutes >= 60 ? Math.floor(minutes / 60) + tr('ч ', 'h ', '时 ') : '') + (minutes % 60) + tr('м', 'm', '分');
  }

  function formatSpan(spanMs) {
    if (!Number.isFinite(spanMs) || spanMs <= 0) return '';
    const mins = Math.max(1, Math.round(spanMs / 60000));
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d > 0) return d + tr('д', 'd', '天') + (h ? ' ' + h + tr('ч', 'h', '时') : '');
    if (h > 0) return h + tr('ч', 'h', '时') + (m ? ' ' + m + tr('м', 'm', '分') : '');
    return m + tr('м', 'm', '分');
  }

  function formatShortCalDate(expiresAt) {
    if (!expiresAt) return '';
    const [y, m, d] = expiresAt.split('-').map(Number);
    try {
      return new Date(y, m - 1, d).toLocaleDateString(i18n.intlLocale, { day: 'numeric', month: 'short' });
    } catch {
      return expiresAt;
    }
  }

  function plusDaysIso(baseIso, days = 30) {
    let base = new Date();
    if (typeof baseIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(baseIso)) {
      const [y, m, d] = baseIso.split('-').map(Number);
      const parsed = new Date(y, m - 1, d);
      if (parsed > base) base = parsed;
    }
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
    return [
      String(target.getFullYear()).padStart(4, '0'),
      String(target.getMonth() + 1).padStart(2, '0'),
      String(target.getDate()).padStart(2, '0')
    ].join('-');
  }

  function expiryBadgeInfo(expiresAt) {
    if (!expiresAt || !analytics?.computeExpiryStatus) return null;
    const st = analytics.computeExpiryStatus(expiresAt);
    if (!st) return null;
    const shortDate = formatShortCalDate(expiresAt);
    if (st.daysLeft < 0) {
      return {
        cls: 'danger',
        short: tr('Истёк', 'Exp', '已过期'),
        full: tr(`Истёк ${shortDate}`, `Expired ${shortDate}`, `已于 ${shortDate} 过期`),
        title: `${expiresAt} (${st.daysLeft}d)`
      };
    }
    if (st.daysLeft === 0) {
      return {
        cls: 'danger',
        short: tr('Сегодня', 'Today', '今天到期'),
        full: tr('Оплачен до сегодня', 'Expires today', '今日到期'),
        title: expiresAt
      };
    }
    if (st.daysLeft <= 3) {
      return {
        cls: 'warn',
        short: `${st.daysLeft}${tr('д', 'd', '天')}`,
        full: tr(`До ${shortDate} · ${st.daysLeft}д`, `Until ${shortDate} · ${st.daysLeft}d`, `至 ${shortDate} · 剩${st.daysLeft}天`),
        title: expiresAt
      };
    }
    return {
      cls: 'muted',
      short: `${st.daysLeft}${tr('д', 'd', '天')}`,
      full: tr(`До ${shortDate} · ${st.daysLeft}д`, `Until ${shortDate} · ${st.daysLeft}d`, `至 ${shortDate} · ${st.daysLeft}天`),
      title: expiresAt
    };
  }

  function paceCaption(pace) {
    if (!pace || pace.status === 'untouched') return null;
    const sign = pace.deltaPct > 0 ? '+' : '';
    const cls = pace.status === 'surplus' ? 'mint'
      : pace.status === 'fast' ? (pace.leftPct <= 15 ? 'danger' : 'warn')
      : 'muted';
    const lead = pace.status === 'early'
      ? tr(`День ${pace.dayIndex}/${pace.totalCycleDays}`, `Day ${pace.dayIndex}/${pace.totalCycleDays}`, `第 ${pace.dayIndex}/${pace.totalCycleDays} 天`)
      : pace.status === 'surplus'
        ? tr(`Запас ${sign}${pace.deltaPct}%`, `Ahead ${sign}${pace.deltaPct}%`, `余量 ${sign}${pace.deltaPct}%`)
        : pace.status === 'fast'
          ? tr(`Быстро ${sign}${pace.deltaPct}%`, `Fast ${sign}${pace.deltaPct}%`, `偏快 ${sign}${pace.deltaPct}%`)
          : tr(`Норма (${sign}${pace.deltaPct}%)`, `On pace (${sign}${pace.deltaPct}%)`, `正常 (${sign}${pace.deltaPct}%)`);
    const budget = pace.isFinalDay
      ? tr(`финал`, `final day`, `最后一天`)
      : tr(`~${pace.dailyBudgetPct}%/д`, `~${pace.dailyBudgetPct}%/d`, `~${pace.dailyBudgetPct}%/天`);
    const runway = (pace.status === 'fast' && pace.projectedDaysLeft != null && !pace.willLastUntilReset)
      ? tr(` · хватит ~${pace.projectedDaysLeft}д`, ` · ~${pace.projectedDaysLeft}d left`, ` · 约剩${pace.projectedDaysLeft}天`)
      : '';
    const tooltip = tr(
      `День ${pace.dayIndex}/${pace.totalCycleDays} · Ожидалось ~${pace.expectedLeftPct}% · Факт ${pace.leftPct}% (${sign}${pace.deltaPct}%) · Бюджет ${budget}${runway}`,
      `Day ${pace.dayIndex}/${pace.totalCycleDays} · Expected ~${pace.expectedLeftPct}% · Actual ${pace.leftPct}% (${sign}${pace.deltaPct}%) · Budget ${budget}${runway}`,
      `第 ${pace.dayIndex}/${pace.totalCycleDays} 天 · 预期 ~${pace.expectedLeftPct}% · 实际 ${pace.leftPct}% (${sign}${pace.deltaPct}%) · 日均 ${budget}${runway}`
    );
    return { cls, text: `${lead} · ${budget}${runway}`, tooltip };
  }

  const css = `
    .ptdir{color:inherit;font-size:13px;line-height:1.4;text-align:left}
    .ptdir *{box-sizing:border-box}
    .ptdir .bar,.ptdir .line{display:flex;align-items:center;gap:8px;min-width:0}
    .ptdir .bar{justify-content:space-between;flex-wrap:wrap;margin:16px 0 10px}
    .ptdir strong{font-size:14px;font-weight:600}
    .ptdir .box{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--surface)}
    .ptdir .item-wrap+.item-wrap{border-top:1px solid var(--line)}
    .ptdir .item{padding:13px 15px;display:grid;grid-template-columns:minmax(175px,1.2fr) minmax(205px,1fr) auto;gap:14px;align-items:center}
    .ptdir .current{background:color-mix(in srgb,#4285f4 10%,transparent)}
    .ptdir .is-disabled{opacity:.72}
    .ptdir .avatar{width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(140deg,#466bd5,#34539e);color:#fff;flex:none;font-weight:600}
    .ptdir .item-wrap:not(.current) .avatar{background:linear-gradient(140deg,#32877f,#17675d)}
    .ptdir .tag{font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:12px;color:var(--mint);background:color-mix(in srgb,var(--mint) 12%,transparent);flex:none;white-space:nowrap}
    .ptdir .tag.warn{color:#e5a03b;background:color-mix(in srgb,#e5a03b 15%,transparent)}
    .ptdir .tag.danger{color:#ef6461;background:color-mix(in srgb,#ef6461 15%,transparent)}
    .ptdir .tag.muted{color:var(--muted);background:var(--raised)}
    .ptdir .tag.sec{color:var(--mint);background:color-mix(in srgb,var(--mint) 12%,transparent);border:1px solid color-mix(in srgb,var(--mint) 28%,transparent)}
    .ptdir .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550}
    .ptdir .sub{display:block;color:var(--muted);font-size:11.5px;margin-top:3px;font-weight:400}
    .ptdir .note-line{display:block;color:var(--text);opacity:.82;font-size:11.5px;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ptdir .badges{display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:4px}
    .ptdir .grow{flex:1;min-width:0}
    .ptdir .meters{display:grid;grid-template-columns:1fr 1fr;gap:14px;font-variant-numeric:tabular-nums}
    .ptdir .item .meters{font-size:12px}
    .ptdir .track{position:relative;height:5px;background:var(--line);border-radius:6px;margin:6px 0 4px}
    .ptdir .item .track{height:4px}
    .ptdir .fill{height:100%;background:#3b82f6;border-radius:6px;transition:width .25s ease}
    .ptdir .pace-tick{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;border-radius:2px;background:var(--text,#f1f1f1);opacity:.85;pointer-events:none;box-shadow:0 0 0 1px var(--surface,#151515)}
    .ptdir .pace-sub{display:block;font-size:10.5px;margin-top:2px;color:var(--muted)}
    .ptdir .pace-sub.mint{color:var(--mint)}
    .ptdir .pace-sub.warn{color:#e5a03b}
    .ptdir .pace-sub.danger{color:#ef6461}
    .ptdir button,.ptdir input,.ptdir select{font:inherit;color:inherit;border:1px solid var(--line);background:var(--raised);border-radius:10px;padding:6px 10px;min-width:0}
    .ptdir button{cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s}
    .ptdir button:hover,.ptdir button[aria-pressed=true]{background:color-mix(in srgb,#4285ef 16%,var(--raised));border-color:color-mix(in srgb,#4285ef 42%,var(--line))}
    .ptdir button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:550}
    .ptdir button.primary:hover{background:#1d4ed8;border-color:#1d4ed8}
    .ptdir button.danger{color:#ef6461;border-color:color-mix(in srgb,#ef6461 38%,var(--line))}
    .ptdir button.danger:hover{background:color-mix(in srgb,#ef6461 16%,var(--raised))}
    .ptdir .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(285px,100%),1fr));gap:10px}
    .ptdir .cards .item-wrap{border-radius:13px;border:1px solid var(--line);background:var(--surface);overflow:hidden}
    .ptdir .cards .item-wrap+.item-wrap{border-top:1px solid var(--line)}
    .ptdir .cards .item{grid-template-columns:1fr}
    .ptdir .cards.box{border:none;background:transparent;overflow:visible}
    .ptdir .title{display:flex;justify-content:space-between;align-items:baseline;gap:6px}
    .ptdir .empty{padding:18px;color:var(--muted);text-align:center}
    #accounts{max-width:920px;margin:0 auto;padding-bottom:24px}
    #accounts #account-banner{margin-bottom:14px;padding:13px 16px;border-radius:14px;border:1px solid color-mix(in srgb,#4285ef 35%,var(--line));background:color-mix(in srgb,#4285ef 8%,var(--surface))}
    #accounts #account-banner[data-state="busy"],#accounts #account-banner[data-state="wrong"],#accounts #account-banner[data-state="switchFailed"],#accounts #account-banner[data-state="restartFailed"],#accounts #account-banner[data-state="missingCredential"],#accounts #account-banner[data-state="exchangeFailed"],#accounts #account-banner[data-state="addFailed"]{border-color:color-mix(in srgb,#e5a03b 45%,var(--line));background:color-mix(in srgb,#e5a03b 9%,var(--surface))}
    #accounts #account-banner[data-state="done"],#accounts #account-banner[data-state="doneAuto"],#accounts #account-banner[data-state="added"]{border-color:color-mix(in srgb,var(--mint) 42%,var(--line));background:color-mix(in srgb,var(--mint) 8%,var(--surface))}
    #accounts .account-banner-head{display:flex;flex-direction:column;gap:4px}
    #accounts #account-identity{font-size:13.5px;font-weight:600}
    #accounts #account-status{color:var(--muted);font-size:12.5px;margin-top:0}
    #accounts .account-buttons{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap}
    #accounts .account-buttons:not(:has(button:not([hidden]))){display:none}
    .ptdir .hero{padding:18px 20px;background:linear-gradient(120deg,color-mix(in srgb,#3575da 8%,var(--surface)),var(--surface) 70%)}
    .ptdir .hero .meters{gap:28px;padding-top:15px;margin-top:14px;border-top:1px solid var(--line)}
    .ptdir .hero b{font-size:17px;font-variant-numeric:tabular-nums}
    .ptdir .hero .track{height:7px}
    .ptdir .hero .avatar{width:38px;height:38px;font-size:16px}
    .ptdir .hero .tag{padding:3px 9px}
    .ptdir .add-inline,.ptdir .edit-drawer{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;align-items:end;padding:12px 15px;background:color-mix(in srgb,#4285ef 6%,var(--surface))}
    .ptdir .add-inline{margin:0 0 12px;border-radius:12px;border:1px solid color-mix(in srgb,#4285ef 35%,var(--line))}
    .ptdir .edit-drawer{border-top:1px solid var(--line)}
    .ptdir .field{display:flex;flex-direction:column;gap:4px;min-width:0}
    .ptdir .field label{font-size:11px;color:var(--muted)}
    .ptdir .date-row{display:flex;gap:5px;align-items:center}
    .ptdir .date-row input{flex:1;min-width:125px}
    .ptdir .form-actions{display:flex;gap:6px;align-items:center;justify-content:flex-end;grid-column:1/-1}
    .ptdir .curves-drawer{border-top:1px solid var(--line);padding:12px 15px 14px;background:color-mix(in srgb,var(--raised) 55%,var(--surface))}
    .ptdir .curves-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
    .ptdir .curve-card{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--surface)}
    .ptdir .curve-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px;font-size:12px}
    .ptdir .curve-svg{display:block;width:100%;height:70px;overflow:visible}
    .ptdir .curve-foot{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:5px;font-size:11px;color:var(--muted)}
    .ptdir .item .line:last-child{gap:4px;flex-wrap:wrap;justify-content:flex-end}
    .ptdir .item button{padding:5px 9px;border-radius:9px}
    .ptdir .item .icon{border:none;background:transparent;color:var(--muted);font-size:13.5px;padding:5px 6px}
    .ptdir .item .icon:hover,.ptdir .item .icon[aria-pressed=true]{color:var(--text);background:var(--raised)}
    .ptdir .bar input{padding:7px 12px;min-width:min(100%,210px);border-radius:16px}
    .ptdir .bar .pills{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
    .ptdir .bar .pills button{border-radius:16px;padding:5px 11px;font-size:12px}
    .ptdir .current .sub{color:var(--blue)}
    .ptdir .muted{color:var(--muted);font-size:12px}
    .ptdir .auto-card{margin-top:14px;padding:15px 18px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
    .ptdir .auto-row{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
    .ptdir .auto-meta{margin-top:10px;padding-top:10px;border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .ptdir .spin{display:inline-block;animation:ptdir-spin 1s linear infinite}
    @keyframes ptdir-spin{to{transform:rotate(360deg)}}
    .ptdir button:focus-visible{outline:2px solid #4285ef}
    .ptproxy-body{padding:14px 18px 16px;display:flex;flex-direction:column;gap:11px;font-size:13px}
    .ptproxy-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    .ptproxy-row input{flex:1;min-width:210px;padding:7px 11px;border:1px solid var(--line);border-radius:9px;background:var(--base);color:var(--text);font:inherit}
    .ptproxy-chips{display:flex;gap:6px;flex-wrap:wrap}
    .ptproxy-chip{font-size:11.5px;padding:4px 9px;border-radius:999px;border:1px solid var(--line);background:var(--raised);color:var(--text);cursor:pointer}
    .ptproxy-chip:hover{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 14%,var(--raised))}
    .ptproxy-msg{font-size:12px;padding:7px 10px;border-radius:8px;background:var(--raised);color:var(--muted)}
    .ptproxy-msg.ok{color:var(--mint);background:color-mix(in srgb,var(--mint) 12%,transparent)}
    .ptproxy-msg.warn{color:#e5a03b;background:color-mix(in srgb,#e5a03b 14%,transparent)}
    .ptproxy-msg.danger{color:#ef6461;background:color-mix(in srgb,#ef6461 14%,transparent)}
    .ptproxy-badge{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--raised);color:var(--muted);margin-left:8px}
    .ptproxy-badge.active{color:var(--mint);background:color-mix(in srgb,var(--mint) 14%,transparent)}
    .ptproxy-badge.warn{color:#e5a03b;background:color-mix(in srgb,#e5a03b 16%,transparent)}
    .ptproxy-label{font-size:11.5px;color:var(--muted);display:block;margin-bottom:4px}
    @container(max-width:740px){.ptdir .item{grid-template-columns:1fr;gap:10px}.ptdir .item .line:last-child{justify-content:flex-start}}
  `;

  const sidebar = document.createElement('div');
  sidebar.id = 'pt-account-shortcut';
  const shadow = sidebar.attachShadow({ mode: 'open' });

  function node(parent, tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    parent.append(n);
    return n;
  }

  node(view, 'style', '', css);
  node(shadow, 'style', '', css + `
    :host{display:block;flex:none;min-width:0;--surface:light-dark(#fff,#141416);--line:light-dark(#1018271c,#ffffff1c);--raised:light-dark(#10182709,#ffffff0b);--muted:light-dark(#636976,#979aa4);--accent:light-dark(#225ed1,#629cff);--mint:light-dark(#15803d,#4ade80);--text:light-dark(#181a20,#f2f3f6)}
    .ptdir{font:12px/1.35 "Segoe UI",system-ui,sans-serif;color:var(--text);font-variant-numeric:tabular-nums}
    .ptdir svg{display:block;flex:none}
    .ptdir button{display:flex;align-items:center;gap:8px;color:inherit;font:inherit;border:1px solid transparent;border-radius:8px;background:transparent;text-align:left;transition:background .12s,border-color .12s}
    .ptdir button:hover{background:var(--raised);border-color:transparent}
    .ptdir .launch{width:28px;height:32px;justify-content:center;padding:0;margin:0;cursor:pointer;-webkit-app-region:no-drag}
    .ptdir .launch[aria-expanded=true]{background:var(--raised)}
    .ptdir .launch:is(:hover,[aria-expanded=true]) svg{color:var(--accent)}
    .ptdir .launch svg{color:var(--muted)}
    .ptdir .avatar{width:27px;height:27px;font-size:12.5px;font-weight:600;background:linear-gradient(140deg,#32877f,#17675d);color:#fff}
    .ptdir .active .avatar{background:linear-gradient(140deg,#466bd5,#34539e)}
    .ptdir .profile{display:flex;align-items:center;gap:9px;min-width:0;width:100%}
    .ptdir .who{display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap}
    .ptdir .name{font-size:12.5px;font-weight:600}
    .ptdir .email{display:block;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;margin-top:1px}
    .ptdir .pop-note{display:block;color:var(--text);opacity:.78;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;margin-top:2px}
    .ptdir .tag{font-size:10px;padding:1px 5px;color:light-dark(#145466,#ccf0ff);background:light-dark(#dcf4f8,#203f48);border:1px solid light-dark(#b1dce4,#387480);line-height:1.3}
    .ptdir .tag.warn{color:#e5a03b;background:color-mix(in srgb,#e5a03b 15%,transparent);border-color:color-mix(in srgb,#e5a03b 35%,transparent)}
    .ptdir .tag.danger{color:#ef6461;background:color-mix(in srgb,#ef6461 15%,transparent);border-color:color-mix(in srgb,#ef6461 35%,transparent)}
    .ptdir .tag.muted{color:var(--muted);background:var(--raised);border-color:var(--line)}
    .popup{box-sizing:border-box;position:fixed;inset:auto;margin:0;padding:8px;width:min(338px,calc(100vw - 16px));overflow:auto;overscroll-behavior:contain;background:var(--surface);border:1px solid var(--line);border-radius:13px;box-shadow:0 10px 32px #0004,0 2px 6px #0002;scrollbar-width:thin}
    .popup .tools{display:flex;gap:6px;align-items:center;margin:1px 2px 8px}
    .popup .tools button{height:24px;min-width:24px;padding:4px;justify-content:center;color:var(--muted);border:1px solid var(--line);border-radius:6px;font-size:10.5px}
    .popup .tools .period{padding:3px 7px;background:var(--raised)}
    .popup .tools button[aria-pressed=true]{color:var(--accent);border-color:#458fff61;background:#458fff1a}
    .popup .tools .refresh{margin-left:auto;border-color:transparent}
    .popup .card{display:block;width:100%;padding:9px 10px;margin-bottom:4px;border:1px solid transparent;border-radius:10px}
    .popup .card:hover{background:var(--raised);border-color:var(--line)}
    .popup .card.active{background:light-dark(#eef4ff,#222938);border-color:light-dark(#acc9ff,#34538a)}
    .popup .card.is-disabled{opacity:.72}
    .popup .check{color:var(--accent);flex:none}
    .popup .caption{color:var(--muted);font-size:10.5px;flex:none;white-space:nowrap}
    .popup .card:hover .caption{color:var(--accent)}
    .popup .limits{display:flex;gap:9px;margin-top:8px}
    .popup .meter{flex:1;min-width:0}
    .popup .stat{display:flex;align-items:center;color:var(--muted);gap:4px;font-size:11px}
    .popup .stat i{background:var(--raised);font-style:normal;font-size:10px;border-radius:4px;padding:0 4px}
    .popup .stat b{margin-left:auto;color:light-dark(#20242b,#f1f3f8);font-weight:600}
    .popup .track{height:4px;margin:4px 0 0;background:light-dark(#dfe3e9,#ffffff1c)}
    .popup .pace-tick{top:-2px;bottom:-2px}
    .popup .clock{display:flex;gap:4px;justify-content:center;align-items:center;font-size:10px;color:var(--muted);margin-top:4px}
    .popup .commands{border-top:1px solid var(--line);padding-top:5px;margin-top:6px}
    .popup .menu{width:100%;font-weight:500;padding:7px 8px;gap:9px}
    .popup .menu svg{color:inherit}
    .popup .spin{animation:ptdir-spin 1s linear infinite}
  `);

  const quick = node(shadow, 'div', 'ptdir');
  const pop = node(shadow, 'div', 'ptdir popup');
  pop.popover = 'auto';
  root.className = 'ptdir';

  function button(parent, title, fn, cls) {
    const b = node(parent, 'button', cls, title);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }

  function saveUi() {
    try { localStorage.setItem(storageKey, JSON.stringify(ui)); } catch {}
  }

  function openTab(tab) {
    if (pop.matches(':popover-open')) pop.hidePopover();
    navigate(tab);
  }

  function mount() {
    const rail = document.querySelector('#app-shell-sidebar');
    if (!ui.quick || !rail || rail.clientWidth < 190) { sidebar.remove(); return; }
    const meter = rail.querySelector('button[aria-haspopup="menu"]:has(path[stroke="var(--color-usage-meter-track)"])');
    let anchor = meter || [...rail.querySelectorAll('button')].at(-1);
    while (anchor && anchor !== rail) {
      const row = anchor.parentElement;
      const profile = row?.firstElementChild;
      if (row && profile && profile !== anchor && profile !== sidebar &&
          row.offsetHeight >= 32 && row.offsetHeight <= 64 &&
          row.offsetWidth >= rail.clientWidth * 0.8 && anchor.offsetWidth <= 110 &&
          getComputedStyle(row).display === 'flex' && getComputedStyle(row).flexDirection === 'row' &&
          row.getBoundingClientRect().bottom >= rail.getBoundingClientRect().bottom - 24) {
        if (sidebar.nextSibling !== anchor) anchor.before(sidebar);
        return;
      }
      anchor = row;
    }
    sidebar.remove();
  }

  const icons = {
    toggle: 'M8 9l4-4 4 4M8 15l4 4 4-4',
    plus: 'M12 4v16M4 12h16',
    done: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7.5 12l3 3 6-6',
    clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
    refresh: 'M20 4v6h-6M20 10a8 8 0 1 0-1 7',
    mask: 'M3 3l18 18M9 5a12 12 0 0 1 13 7l-3 4M6 6l-4 6q5 9 15 6M9 9a4 4 0 0 0 6 6',
    eye: 'M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
    users: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 3a4 4 0 0 1 0 8M17 14q5 1 5 7',
    settings: 'M10 2h4l1 3 2 1 3-.3 2 3.5-2 2v2l2 2-2 3.5-3-.4-2 1-1 3h-4l-1-3-2-1-3 .4-2-3.5 2-2v-2l-2-2 2-3.5 3 .3 2-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'
  };

  function icon(parent, key, size = 14, cls = '') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [attr, value] of Object.entries({
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.75,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': true
    })) svg.setAttribute(attr, value);
    if (cls) svg.setAttribute('class', cls);
    const p = document.createElementNS(svg.namespaceURI, 'path');
    p.setAttribute('d', icons[key]);
    svg.append(p);
    parent.append(svg);
    return svg;
  }

  const fmtDate = ms => new Date(ms).toLocaleString(i18n.intlLocale, {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });

  function identity(parent, row) {
    const line = node(parent, 'div', 'line');
    node(line, 'span', 'avatar', Array.from(row.label || '?')[0].toUpperCase());
    const details = node(line, 'div', 'grow');
    node(details, 'div', 'name', row.label);
    if (row.email && row.email !== row.label) node(details, 'span', 'sub name', row.email);
    if (row.plan) node(line, 'span', 'tag', row.plan);
    const exp = expiryBadgeInfo(row.expiresAt);
    if (exp) {
      const tag = node(line, 'span', 'tag ' + exp.cls, exp.full);
      tag.title = exp.title;
    }
    if (row.authError) node(line, 'span', 'tag danger', tr('Нужен вход', 'Sign in', '需登录'));
    else if (row.disabled) node(line, 'span', 'tag muted', tr('Выкл', 'Off', '已停用'));
    if (row.note) {
      const noteEl = node(parent, 'span', 'note-line', '📝 ' + row.note);
      noteEl.title = row.note;
    }
    return line;
  }

  function meters(parent, row, large = false) {
    const group = node(parent, 'div', 'meters');
    for (const [kind, w, title] of [
      ['five', row.five, large ? tr('5 часов', '5 hours', '5小时') : tr('5 ч', '5h', '5时')],
      ['week', row.week, large ? i18n.t('quota.windowWeekly') : tr('7 д', '7d', '7天')]
    ]) {
      const cell = node(group, 'div');
      const top = node(cell, 'div', 'title');
      node(top, 'span', '', title);
      const left = effectiveLeft(w);
      const b = node(top, 'b', '', left == null ? '—' : left + '%');
      if (left != null && left <= 15) b.style.color = '#ef6461';
      const track = node(cell, 'div', 'track');
      const fill = node(track, 'div', 'fill');
      fill.style.width = (left ?? 0) + '%';
      fill.style.background = quotaColor(left);

      const pace = (kind === 'week' && w && analytics?.computeWeeklyPace) ? analytics.computeWeeklyPace(w) : null;
      const pInfo = paceCaption(pace);
      if (pace) {
        const tick = node(track, 'span', 'pace-tick');
        tick.style.left = pace.expectedLeftPct + '%';
        if (pInfo) track.title = pInfo.tooltip;
      }

      if (w?.resetsAt && left != null && left < 100) {
        const cd = formatCountdown(w.resetsAt);
        cell.title = pInfo ? `${fmtDate(w.resetsAt * 1000)}\n${pInfo.tooltip}` : fmtDate(w.resetsAt * 1000);
        if (large) {
          node(cell, 'span', 'sub', tr('Сброс ', 'Resets ', '重置 ') + fmtDate(w.resetsAt * 1000) + (cd ? ' · ' + cd : ''));
        } else if (cd) {
          node(cell, 'span', 'sub', cd);
        }
      }
      if (pInfo) {
        const pEl = node(cell, 'span', 'pace-sub ' + pInfo.cls, pInfo.text);
        pEl.title = pInfo.tooltip;
      }
    }
  }

  function renderCurveSvg(parent, title, points, weekPace = null) {
    const card = node(parent, 'div', 'curve-card');
    const geom = analytics?.buildBurnCurveGeometry
      ? analytics.buildBurnCurveGeometry(points || [], { width: 240, height: 68, padX: 6, padY: 8, weekPace })
      : null;
    const head = node(card, 'div', 'curve-head');
    node(head, 'strong', '', title);
    const rightText = geom && geom.endLeft != null
      ? (geom.consumedPct > 0
        ? `${geom.endLeft}% (${tr('−', '−', '−')}${geom.consumedPct}%)`
        : `${geom.endLeft}%`)
      : '—';
    node(head, 'span', 'muted', rightText);

    if (!geom || geom.sampleCount === 0) {
      node(card, 'div', 'muted', tr('Нет точек истории', 'No samples yet', '暂无采样点'));
      return;
    }

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'curve-svg');
    svg.setAttribute('viewBox', `0 0 ${geom.width} ${geom.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');

    const strokeColor = geom.tone === 'critical' ? '#ef6461' : geom.tone === 'warning' ? '#e5a03b' : '#3b82f6';

    for (const ref of geom.refLines) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('x2', String(geom.width));
      line.setAttribute('y1', String(ref.y));
      line.setAttribute('y2', String(ref.y));
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('opacity', ref.pct === 50 ? '0.16' : '0.09');
      line.setAttribute('stroke-dasharray', ref.pct === 50 ? '3 3' : '');
      svg.append(line);
    }

    if (geom.pacePath) {
      const paceLine = document.createElementNS(ns, 'path');
      paceLine.setAttribute('d', geom.pacePath);
      paceLine.setAttribute('fill', 'none');
      paceLine.setAttribute('stroke', 'currentColor');
      paceLine.setAttribute('opacity', '0.35');
      paceLine.setAttribute('stroke-width', '1.25');
      paceLine.setAttribute('stroke-dasharray', '4 3');
      svg.append(paceLine);
    }

    if (geom.hasCurve) {
      const area = document.createElementNS(ns, 'path');
      area.setAttribute('d', geom.areaPath);
      area.setAttribute('fill', strokeColor);
      area.setAttribute('opacity', '0.14');
      svg.append(area);

      const pathEl = document.createElementNS(ns, 'path');
      pathEl.setAttribute('d', geom.linePath);
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', strokeColor);
      pathEl.setAttribute('stroke-width', '2');
      pathEl.setAttribute('stroke-linecap', 'round');
      svg.append(pathEl);
    }

    if (geom.latestPoint) {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', String(geom.latestPoint.x));
      dot.setAttribute('cy', String(geom.latestPoint.y));
      dot.setAttribute('r', '3.2');
      dot.setAttribute('fill', strokeColor);
      svg.append(dot);
    }

    card.append(svg);

    const foot = node(card, 'div', 'curve-foot');
    if (geom.sampleCount < 2) {
      node(foot, 'span', '', tr('1 точка — график строится по мере замеров', '1 sample — curve grows as quotas update', '已采集 1 点，后续更新将绘制曲线'));
    } else {
      const span = formatSpan(geom.spanMs);
      node(foot, 'span', '', tr(`${geom.sampleCount} точек`, `${geom.sampleCount} pts`, `${geom.sampleCount} 个点`) + (span ? ` · ${span}` : ''));
      if (weekPace) {
        const pInfo = paceCaption(weekPace);
        if (pInfo) node(foot, 'span', '', pInfo.text);
      } else if (geom.consumedPct > 0) {
        node(foot, 'span', '', tr(`Расход −${geom.consumedPct}%`, `Used −${geom.consumedPct}%`, `已消耗 −${geom.consumedPct}%`));
      }
    }
  }

  function renderCurvesDrawer(parent, row) {
    const drawer = node(parent, 'div', 'curves-drawer');
    const grid = node(drawer, 'div', 'curves-grid');
    const curves = row.curves || { five: [], week: [] };
    const weekPace = row.week && analytics?.computeWeeklyPace ? analytics.computeWeeklyPace(row.week) : null;
    renderCurveSvg(grid, tr('Кривая расхода · 5 часов', 'Burn curve · 5h', '消耗曲线 · 5小时'), curves.five, null);
    renderCurveSvg(grid, tr('Кривая расхода · 7 дней (пунктир — норма)', 'Burn curve · 7d (dashed = pace)', '消耗曲线 · 7天（虚线为基准）'), curves.week, weekPace);
  }

  function renderEditDrawer(parent, row) {
    const drawer = node(parent, 'div', 'edit-drawer');
    if (!editDraft) {
      editDraft = { alias: row.alias || '', note: row.note || '', expiresAt: row.expiresAt || '' };
    }

    const fAlias = node(drawer, 'div', 'field');
    node(fAlias, 'label', '', tr('Псевдоним', 'Alias', '昵称'));
    const aliasInput = node(fAlias, 'input');
    aliasInput.maxLength = 32;
    aliasInput.placeholder = tr('Например: Плюс #1', 'e.g. Plus #1', '例如：主力 Plus');
    aliasInput.value = editDraft.alias;
    aliasInput.oninput = () => { editDraft.alias = aliasInput.value; };

    const fNote = node(drawer, 'div', 'field');
    node(fNote, 'label', '', tr('Заметка', 'Note', '备注'));
    const noteInput = node(fNote, 'input');
    noteInput.maxLength = 80;
    noteInput.placeholder = tr('Для проектов · 500₽/мес', 'For projects · monthly', '项目专用 · 月付');
    noteInput.value = editDraft.note;
    noteInput.oninput = () => { editDraft.note = noteInput.value; };

    const fExp = node(drawer, 'div', 'field');
    node(fExp, 'label', '', tr('Подписка оплачена до', 'Subscription expires', '订阅到期日'));
    const dateRow = node(fExp, 'div', 'date-row');
    const expInput = node(dateRow, 'input');
    expInput.type = 'date';
    expInput.value = editDraft.expiresAt;
    expInput.onchange = () => { editDraft.expiresAt = expInput.value; };
    const plus30 = button(dateRow, '+30' + tr('д', 'd', '天'), () => {
      editDraft.expiresAt = plusDaysIso(editDraft.expiresAt, 30);
      expInput.value = editDraft.expiresAt;
    });
    plus30.title = tr('Добавить 30 дней', 'Add 30 days', '加 30 天');
    if (editDraft.expiresAt) {
      const clr = button(dateRow, '✕', () => {
        editDraft.expiresAt = '';
        expInput.value = '';
      }, 'icon');
      clr.title = tr('Очистить дату', 'Clear date', '清除日期');
    }

    const formActions = node(drawer, 'div', 'form-actions');
    const save = () => {
      const payload = {
        alias: editDraft.alias.trim(),
        note: editDraft.note.trim(),
        expiresAt: editDraft.expiresAt.trim()
      };
      editingId = '';
      editDraft = null;
      void panel?.setMeta(row.id, payload);
      signature = '';
      sync();
    };
    button(formActions, tr('Сохранить', 'Save', '保存'), save, 'primary');
    button(formActions, i18n.t('account.cancel'), () => {
      editingId = '';
      editDraft = null;
      drawList();
    });
    const onKey = e => {
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') { editingId = ''; editDraft = null; drawList(); }
    };
    aliasInput.onkeydown = noteInput.onkeydown = onKey;
    setTimeout(() => aliasInput.focus(), 0);
  }

  function refreshAll() {
    quota.refreshIdentity?.()?.catch(() => {});
    void panel?.refreshQuotas(null);
  }

  function onCardClick(row, event) {
    if (row.active) {
      openTab('accounts');
      return;
    }
    if (pop.matches(':popover-open')) pop.hidePopover();
    if (row.authError || !row.hasCredential) {
      panel?.addAccount(event, { targetId: row.id, label: row.label });
      return;
    }
    panel?.switchTo(event, row);
  }

  function renderRows(parent, list) {
    parent.replaceChildren();
    if (!list.length) {
      node(parent, 'div', 'empty', tr('Нет подходящих аккаунтов', 'No matching accounts', '无匹配账号'));
      return;
    }
    for (const row of list) {
      const wrap = node(parent, 'div', 'item-wrap' + (row.active ? ' current' : '') + (row.disabled ? ' is-disabled' : ''));
      const item = node(wrap, 'div', 'item');
      const meta = node(item, 'div');
      identity(meta, row);
      const statusText = row.active
        ? tr('✓ Активен в окне', '✓ Active in window', '✓ 当前窗口活跃')
        : row.authError
          ? tr('Сессия истекла — войдите заново', 'Session expired — sign in again', '登录已过期，请重新登录')
          : row.quotaAt
            ? tr('Лимиты · ', 'Quota · ', '额度 · ') + fmtDate(row.quotaAt)
            : tr('Лимиты обновляются…', 'Fetching quota…', '正在获取额度…');
      node(meta, 'span', 'sub', statusText);

      if (row.five || row.week) meters(item, row);
      else node(item, 'div', 'muted', tr('Нет данных о лимитах', 'No quota data yet', '暂无额度数据'));

      const actions = node(item, 'div', 'line');
      if (!row.active) {
        if (row.authError || !row.hasCredential) {
          button(actions, i18n.t('account.reauth'), event => panel?.addAccount(event, { targetId: row.id, label: row.label }), 'primary');
        } else {
          button(actions, i18n.t('account.switch'), event => panel?.switchTo(event, row), 'primary');
        }
      }

      if (confirmingRemoveId === row.id) {
        button(actions, tr('Удалить?', 'Remove?', '确认删除?'), () => {
          confirmingRemoveId = '';
          void panel?.removeAccount(row.id);
        }, 'danger');
        button(actions, '✕', () => { confirmingRemoveId = ''; drawList(); }, 'icon');
        continue;
      }

      const curveOpen = expandedCurves.has(row.id);
      const curveBtn = button(actions, '📈', () => {
        if (expandedCurves.has(row.id)) expandedCurves.delete(row.id);
        else expandedCurves.add(row.id);
        drawList();
      }, 'icon');
      curveBtn.setAttribute('aria-pressed', String(curveOpen));
      curveBtn.title = tr('Кривая расхода квоты', 'Quota burn curves', '额度消耗曲线');

      const isEditing = editingId === row.id;
      const editBtn = button(actions, '✎', () => {
        if (isEditing) {
          editingId = '';
          editDraft = null;
        } else {
          editingId = row.id;
          editDraft = { alias: row.alias || '', note: row.note || '', expiresAt: row.expiresAt || '' };
        }
        drawList();
      }, 'icon');
      editBtn.setAttribute('aria-pressed', String(isEditing));
      editBtn.title = tr('Псевдоним, заметка и срок подписки', 'Edit alias, note & expiry', '编辑昵称、备注与到期日');

      const refreshBtn = button(actions, '↻', () => {
        void panel?.refreshQuotas(row.id);
      }, 'icon');
      refreshBtn.title = tr('Обновить лимиты аккаунта', 'Refresh quota', '刷新此账号额度');

      const toggleBtn = button(actions, row.disabled ? '▶' : '⏸', () => {
        void panel?.setDisabled(row.id, !row.disabled);
      }, 'icon');
      toggleBtn.title = row.disabled
        ? tr('Включить для автопереключения', 'Enable for auto-switch', '启用自动切换')
        : tr('Отключить от автопереключения', 'Disable for auto-switch', '停用自动切换');

      if (!row.active && row.id) {
        const delBtn = button(actions, '×', () => {
          confirmingRemoveId = row.id;
          drawList();
        }, 'icon');
        delBtn.title = tr('Удалить из списка', 'Remove saved account', '移除已保存账号');
      }

      if (isEditing) renderEditDrawer(wrap, row);
      if (curveOpen) renderCurvesDrawer(wrap, row);
    }
  }

  function drawList() {
    if (!table) return;
    const q = filter.toLowerCase();
    renderRows(table, rows.filter(r =>
      (!plan || plan === r.plan) &&
      (!q || (r.label + ' ' + r.rawEmail + ' ' + r.email + ' ' + (r.note || '') + ' ' + (r.expiresAt || '')).toLowerCase().includes(q))
    ));
  }

  function compactProfile(parent, row) {
    const line = node(parent, 'span', 'profile');
    const rawName = row.alias || row.name || (row.email ? row.email.split('@')[0] : '') || tr('Аккаунт', 'Account', '账号');
    const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    node(line, 'span', 'avatar', Array.from(name)[0].toUpperCase());
    const detail = node(line, 'span', 'grow');
    const who = node(detail, 'span', 'who');
    node(who, 'span', 'name', name);
    if (row.plan) node(who, 'span', 'tag', row.plan);
    const exp = expiryBadgeInfo(row.expiresAt);
    if (exp) {
      const eTag = node(who, 'span', 'tag ' + exp.cls, exp.short);
      eTag.title = exp.full;
    }
    if (row.authError) node(who, 'span', 'tag warn', '!');
    if (row.email) node(detail, 'span', 'email', row.email);
    if (row.note) node(detail, 'span', 'pop-note', row.note);
    return line;
  }

  function compactCard(row) {
    const card = button(pop, '', event => onCardClick(row, event), 'card' + (row.active ? ' active' : '') + (row.disabled ? ' is-disabled' : ''));
    const line = compactProfile(card, row);
    if (row.active) {
      card.setAttribute('aria-current', 'true');
      icon(node(line, 'span', 'check'), 'done', 14);
    } else if (row.authError || !row.hasCredential) {
      node(line, 'span', 'caption', tr('Войти', 'Sign in', '登录'));
    } else {
      node(line, 'span', 'caption', tr('Переключить ↻', 'Switch ↻', '切换 ↻'));
    }

    const limits = node(card, 'span', 'limits');
    for (const [id, w, label] of [['five', row.five, tr('5ч', '5h', '5时')], ['week', row.week, tr('7д', '7d', '7天')]]) {
      if (ui.period && ui.period !== id) continue;
      const meter = node(limits, 'span', 'meter');
      const stat = node(meter, 'span', 'stat', 'Codex');
      node(stat, 'i', '', label);
      const left = effectiveLeft(w);
      const valText = left === null ? '—' : Math.round(left) + '%';
      const b = node(stat, 'b', '', valText);
      if (left !== null && left <= 15) b.style.color = '#ef6461';
      const track = node(meter, 'div', 'track');
      const fill = node(track, 'div', 'fill');
      fill.style.width = (left ?? 0) + '%';
      fill.style.background = quotaColor(left);
      if (id === 'week' && w && analytics?.computeWeeklyPace) {
        const pace = analytics.computeWeeklyPace(w);
        if (pace) {
          const tick = node(track, 'span', 'pace-tick');
          tick.style.left = pace.expectedLeftPct + '%';
          const pInfo = paceCaption(pace);
          if (pInfo) track.title = pInfo.tooltip;
        }
      }
      if (w?.resetsAt && left !== null && left < 100) {
        const cd = formatCountdown(w.resetsAt);
        if (cd) {
          const clock = node(meter, 'span', 'clock');
          icon(clock, 'clock', 10);
          const span = node(clock, 'span', '', cd);
          span.dataset.reset = String(w.resetsAt);
          clock.title = fmtDate(w.resetsAt * 1000);
        }
      }
    }
  }

  function updateTimes() {
    for (const el of pop.querySelectorAll('[data-reset]')) {
      const text = formatCountdown(Number(el.dataset.reset)) || '—';
      if (el.textContent !== text) el.textContent = text;
    }
  }

  function drawQuick(title, manage, reload) {
    const launch = button(quick, '', () => {
      const r = launch.getBoundingClientRect();
      const left = sidebar.closest('#app-shell-sidebar')?.getBoundingClientRect().left ?? 0;
      pop.style.left = Math.max(4, Math.min(left + 8, innerWidth - 346)) + 'px';
      const above = r.top >= Math.min(360, innerHeight / 2);
      pop.style.bottom = above ? Math.max(4, innerHeight - r.top + 5) + 'px' : 'auto';
      pop.style.top = above ? 'auto' : (r.bottom + 5) + 'px';
      pop.style.maxHeight = Math.max(100, (above ? r.top : innerHeight - r.bottom) - 14) + 'px';
      updateTimes();
      pop.togglePopover();
    }, 'launch active');
    launch.setAttribute('aria-label', title);
    icon(launch, 'toggle', 17);
    launch.title = title;
    launch.setAttribute('aria-expanded', String(pop.matches(':popover-open')));
    pop.ontoggle = () => launch.setAttribute('aria-expanded', String(pop.matches(':popover-open')));

    const tools = node(pop, 'div', 'tools');
    const periods = ['', 'five', 'week'];
    const index = Math.max(0, periods.indexOf(ui.period));
    const periodBtn = button(tools, [tr('5ч + 7д', '5h + 7d', '5时 + 7天'), tr('5ч', '5h', '5时'), tr('7д', '7d', '7天')][index], () => {
      ui.period = periods[(index + 1) % 3];
      saveUi();
      signature = '';
      sync();
    }, 'period');
    periodBtn.title = tr('Период лимита', 'Quota window', '额度周期');

    const maskBtn = button(tools, '', () => {
      ui.mask = !ui.mask;
      saveUi();
      signature = '';
      sync();
    });
    maskBtn.title = tr('Скрывать почту', 'Mask email', '隐藏邮箱');
    maskBtn.setAttribute('aria-label', maskBtn.title);
    maskBtn.setAttribute('aria-pressed', String(ui.mask));
    icon(maskBtn, ui.mask ? 'mask' : 'eye');

    const refreshBtn = button(tools, '', refreshAll, 'refresh');
    refreshBtn.title = reload;
    refreshBtn.setAttribute('aria-label', reload);
    icon(refreshBtn, 'refresh', 14, dirState.refreshing ? 'spin' : '');

    for (const row of rows) compactCard(row);
    updateTimes();

    const commands = node(pop, 'div', 'commands');
    for (const [symbol, text, fn] of [
      ['plus', tr('Добавить аккаунт', 'Add account', '添加账号'), event => {
        if (pop.matches(':popover-open')) pop.hidePopover();
        panel?.addAccount(event);
      }],
      ['users', manage, () => openTab('accounts')],
      ['settings', i18n.t('nav.settings'), () => openTab('settings')]
    ]) {
      const item = button(commands, '', fn, 'menu');
      icon(item, symbol);
      node(item, 'span', '', text);
    }
  }

  function renderProxySettings(force = false) {
    if (!proxyRoot) return;
    const srv = dirState.proxy || {};
    if (!proxyDraft || !proxyDraft.dirty) {
      proxyDraft = {
        enabled: Boolean(srv.enabled),
        url: srv.url || '',
        bypass: srv.bypass || 'localhost,127.0.0.1,::1',
        dirty: false
      };
    }
    const nextSig = JSON.stringify([srv, proxyDraft, proxyCandidates, proxyDetecting, proxyTesting, proxyRestarting, proxyMessage, i18n.locale]);
    if (!force && nextSig === proxySig) return;
    // Never rebuild DOM if an input inside proxyRoot currently has focus unless forced.
    if (!force && proxyRoot.contains(view.activeElement) && view.activeElement?.tagName === 'INPUT') return;
    proxySig = nextSig;

    proxyRoot.replaceChildren();
    const head = node(proxyRoot, 'div', 'setting-head');
    const headCopy = node(head, 'div');
    const titleEl = node(headCopy, 'h2', '', tr('Прокси (No-TUN)', 'No-TUN Proxy', '无 TUN 代理'));
    const badgeCls = srv.applied ? 'active' : srv.needsRestart ? 'warn' : '';
    const badgeText = srv.applied
      ? tr('Активен в Codex', 'Active in Codex', '已在 Codex 生效')
      : srv.reason === 'needs-disable'
        ? tr('Нужен перезапуск (выкл)', 'Restart to disable', '需重启以停用')
        : srv.needsRestart
          ? tr('Нужен перезапуск Codex', 'Restart Codex to apply', '需重启 Codex 生效')
          : tr('Выключен', 'Disabled', '已关闭');
    node(titleEl, 'span', 'ptproxy-badge' + (badgeCls ? ' ' + badgeCls : ''), badgeText);
    node(headCopy, 'small', '', tr(
      'Направляет Codex Desktop и фоновые запросы квот через локальный HTTP / SOCKS5 прокси без системного VPN/TUN.',
      'Routes Codex Desktop and background quota checks through an HTTP or SOCKS5 proxy without system-wide TUN.',
      '将 Codex 桌面端与后台额度请求路由到本机 HTTP / SOCKS5 代理，无需开启全局 TUN。'
    ));

    const toggle = node(head, 'input', 'switch');
    toggle.type = 'checkbox';
    toggle.checked = Boolean(proxyDraft.enabled);
    toggle.setAttribute('role', 'switch');
    toggle.onchange = () => {
      proxyDraft.enabled = toggle.checked;
      proxyDraft.dirty = true;
      if (!toggle.checked) {
        void saveProxyFromDraft();
      } else {
        renderProxySettings(true);
      }
    };

    const body = node(proxyRoot, 'div', 'ptproxy-body');

    const urlWrap = node(body, 'div');
    node(urlWrap, 'span', 'ptproxy-label', tr('Адрес прокси (http://, https://, socks5://)', 'Proxy URL (http://, https://, socks5://)', '代理地址（http://、https://、socks5://）'));
    const urlRow = node(urlWrap, 'div', 'ptproxy-row');
    const urlInput = node(urlRow, 'input');
    urlInput.type = 'text';
    urlInput.placeholder = 'http://127.0.0.1:7890  |  socks5://127.0.0.1:10808';
    urlInput.value = proxyDraft.url;
    urlInput.oninput = () => {
      proxyDraft.url = urlInput.value;
      proxyDraft.dirty = true;
    };

    const detectBtn = button(urlRow, proxyDetecting ? tr('Поиск…', 'Scanning…', '扫描中…') : tr('Автопоиск', 'Auto-detect', '自动检测'), async () => {
      proxyDetecting = true;
      proxyMessage = null;
      renderProxySettings(true);
      try {
        const res = await panel?.proxyDetect();
        proxyCandidates = Array.isArray(res?.candidates) ? res.candidates : [];
        if (!proxyCandidates.length) {
          proxyMessage = { tone: 'warn', text: tr('Локальные прокси не найдены (проверены системные настройки и порты Clash / v2rayN / Nekoray / SOCKS5).', 'No local proxy detected (checked system proxy and common Clash / v2rayN / SOCKS5 ports).', '未检测到本机代理（已检查系统代理与常用端口）。') };
        } else {
          proxyMessage = { tone: 'ok', text: tr(`Найдено локальных прокси: ${proxyCandidates.length}. Нажмите на нужный ниже.`, `Detected ${proxyCandidates.length} local proxy endpoint(s). Click one below.`, `检测到 ${proxyCandidates.length} 个本地代理，点击下方快速填入。`) };
        }
      } finally {
        proxyDetecting = false;
        renderProxySettings(true);
      }
    }, 'btn');
    detectBtn.disabled = proxyDetecting;

    const testBtn = button(urlRow, proxyTesting ? tr('Проверка…', 'Testing…', '测试中…') : tr('Проверить', 'Test', '测试连接'), async () => {
      const targetUrl = proxyDraft.url.trim();
      if (!targetUrl) {
        proxyMessage = { tone: 'warn', text: tr('Сначала введите адрес прокси или нажмите «Автопоиск».', 'Enter a proxy URL first or click Auto-detect.', '请先填写代理地址或点击自动检测。') };
        renderProxySettings(true);
        return;
      }
      proxyTesting = true;
      proxyMessage = { tone: 'muted', text: tr('Проверяем туннель и TLS до chatgpt.com:443…', 'Testing tunnel & TLS to chatgpt.com:443…', '正在测试到 chatgpt.com:443 的隧道与 TLS…') };
      renderProxySettings(true);
      try {
        const res = await panel?.proxyTest(targetUrl);
        const r = res?.result;
        if (r?.ok) {
          proxyMessage = { tone: 'ok', text: tr(`✓ Подключение через ${r.displayUrl} → ${r.target} (TLS OK · ${r.latencyMs} мс)`, `✓ Connected via ${r.displayUrl} → ${r.target} (TLS OK · ${r.latencyMs} ms)`, `✓ 已连通 ${r.displayUrl} → ${r.target}（TLS 正常 · ${r.latencyMs} ms）`) };
        } else {
          proxyMessage = { tone: 'danger', text: tr(`✕ Не удалось подключиться: ${r?.error || 'ошибка'}`, `✕ Connection failed: ${r?.error || 'error'}`, `✕ 连接失败：${r?.error || '未知错误'}`) };
        }
      } finally {
        proxyTesting = false;
        renderProxySettings(true);
      }
    }, 'btn');
    testBtn.disabled = proxyTesting;

    if (proxyCandidates.length) {
      const chips = node(body, 'div', 'ptproxy-chips');
      for (const c of proxyCandidates) {
        const chip = button(chips, `${c.label} · ${c.displayUrl}` + (c.latencyMs != null ? ` (${c.latencyMs}ms)` : ''), () => {
          proxyDraft.url = c.url;
          proxyDraft.enabled = true;
          proxyDraft.dirty = true;
          renderProxySettings(true);
        }, 'ptproxy-chip');
        chip.title = c.source;
      }
    }

    const bypassWrap = node(body, 'div');
    node(bypassWrap, 'span', 'ptproxy-label', tr('Исключения (Bypass) — localhost/127.0.0.1/::1 сохраняются автоматически', 'Bypass list — localhost/127.0.0.1/::1 are always preserved', '绕过列表（自动保留 localhost / 127.0.0.1 / ::1）'));
    const bypassRow = node(bypassWrap, 'div', 'ptproxy-row');
    const bypassInput = node(bypassRow, 'input');
    bypassInput.type = 'text';
    bypassInput.value = proxyDraft.bypass;
    bypassInput.oninput = () => {
      proxyDraft.bypass = bypassInput.value;
      proxyDraft.dirty = true;
    };

    if (proxyMessage?.text) {
      node(body, 'div', 'ptproxy-msg ' + (proxyMessage.tone || ''), proxyMessage.text);
    }

    async function saveProxyFromDraft() {
      const res = await panel?.proxySave({
        enabled: Boolean(proxyDraft.enabled),
        url: proxyDraft.url.trim(),
        bypass: proxyDraft.bypass.trim()
      });
      if (res?.ok) {
        proxyDraft.dirty = false;
        if (res.proxy) dirState.proxy = res.proxy;
        proxyMessage = {
          tone: res.proxy?.needsRestart ? 'warn' : 'ok',
          text: res.proxy?.needsRestart
            ? tr('Настройки сохранены. Нажмите «Применить и перезапустить Codex», чтобы активировать прокси в окне.', 'Saved. Click "Apply & restart Codex" to apply proxy to the desktop app.', '已保存。请点击「应用并重启 Codex」使桌面端生效。')
            : tr('Настройки прокси сохранены.', 'Proxy settings saved.', '代理设置已保存。')
        };
      } else {
        proxyMessage = {
          tone: 'danger',
          text: tr('Некорректный адрес прокси или список исключений.', 'Invalid proxy URL or bypass list.', '代理地址或绕过列表格式无效。')
        };
      }
      renderProxySettings(true);
    }

    const actionRow = node(body, 'div', 'ptproxy-row');
    button(actionRow, tr('Сохранить', 'Save', '保存'), () => { void saveProxyFromDraft(); }, 'btn');
    const restartBtn = button(
      actionRow,
      proxyRestarting ? tr('Перезапуск Codex…', 'Restarting Codex…', '正在重启 Codex…') : tr('Применить и перезапустить Codex', 'Apply & restart Codex', '应用并重启 Codex'),
      async () => {
        proxyRestarting = true;
        proxyMessage = { tone: 'muted', text: tr('Сохраняем настройки и перезапускаем Codex в одном окне…', 'Saving and restarting Codex in single-instance mode…', '正在保存并在单实例模式下重启 Codex…') };
        renderProxySettings(true);
        try {
          const res = await panel?.proxyApplyRestart({
            enabled: Boolean(proxyDraft.enabled),
            url: proxyDraft.url.trim(),
            bypass: proxyDraft.bypass.trim()
          });
          if (res?.ok) {
            proxyDraft.dirty = false;
          } else {
            proxyMessage = { tone: 'danger', text: tr(`Не удалось применить: ${res?.error || 'ошибка'}`, `Failed to apply: ${res?.error || 'error'}`, `应用失败：${res?.error || '错误'}`) };
          }
        } finally {
          proxyRestarting = false;
          renderProxySettings(true);
        }
      },
      'btn' + (srv.needsRestart || proxyDraft.dirty ? ' btn-primary' : '')
    );
    restartBtn.disabled = proxyRestarting;
  }

  function renderSettings() {
    if (prefs) {
      prefs.replaceChildren();
      for (const [key, label] of [
        ['quick', tr('Быстрое меню аккаунтов в боковой панели', 'Account shortcut in sidebar', '侧栏账号切换')],
        ['mask', tr('Маскировать адреса электронной почты', 'Mask email addresses', '隐藏邮箱')]
      ]) {
        const line = node(prefs, 'label', 'setting-head');
        node(line, 'span', '', label);
        const input = node(line, 'input', 'switch');
        input.type = 'checkbox';
        input.checked = Boolean(ui[key]);
        input.setAttribute('role', 'switch');
        input.onchange = () => {
          ui[key] = input.checked;
          saveUi();
          signature = '';
          sync();
        };
      }

      const autoLine = node(prefs, 'label', 'setting-head');
      node(autoLine, 'span', '', i18n.t('account.autoSwitchTitle'));
      const autoInput = node(autoLine, 'input', 'switch');
      autoInput.type = 'checkbox';
      autoInput.checked = Boolean(dirState.autoSwitch?.enabled);
      autoInput.setAttribute('role', 'switch');
      autoInput.onchange = () => {
        dirState.autoSwitch.enabled = autoInput.checked;
        void panel?.setAutoSwitch({ enabled: autoInput.checked });
      };
    }
    renderProxySettings(false);
  }

  function sync(nextDir) {
    if (nextDir !== undefined) dirState = normalizeDirectory(nextDir);
    const activeDesktop = quota.cycleAccount?.();
    const profile = quota.desktopProfile?.();
    const sig = JSON.stringify([activeDesktop, profile, dirState, ui, i18n.locale, addingForm, confirmingRemoveId, editingId, [...expandedCurves]]);
    if (signature === sig) {
      if (pop.matches(':popover-open')) updateTimes();
      renderProxySettings(false);
      return;
    }
    // Preserve inline edit drawer while user is actively typing in it.
    if (editingId && root.contains(view.activeElement) && view.activeElement?.tagName === 'INPUT') {
      renderProxySettings(false);
      return;
    }
    signature = sig;

    const merged = new Map();
    for (const acct of dirState.accounts || []) {
      const pairKey = `${acct.userId}::${acct.accountId}`;
      merged.set(pairKey, { ...acct });
    }
    if (activeDesktop?.userId && activeDesktop.accountId) {
      const activeKey = `${activeDesktop.userId}::${activeDesktop.accountId}`;
      const existing = merged.get(activeKey) || {
        id: '',
        userId: activeDesktop.userId,
        accountId: activeDesktop.accountId,
        email: '',
        name: '',
        alias: '',
        note: '',
        expiresAt: null,
        plan: '',
        hasCredential: true,
        disabled: false,
        authError: null,
        curves: { five: [], week: [] }
      };
      merged.set(activeKey, {
        ...existing,
        email: profile?.email || existing.email,
        plan: profile?.plan || existing.plan,
        five: activeDesktop.five || existing.five,
        week: activeDesktop.week || existing.week,
        quotaAt: activeDesktop.observed || existing.quotaAt,
        active: true
      });
    }

    rows = [...merged.values()].map(r => {
      const isActive = Boolean(r.active || (activeDesktop && r.userId === activeDesktop.userId && r.accountId === activeDesktop.accountId) || (!activeDesktop && r.id && r.id === dirState.activeId));
      const rawEmail = r.email || '';
      const displayEmail = maskEmail(rawEmail);
      const label = r.alias || r.name || displayEmail || (tr('Аккаунт', 'Account', '账号') + ' · ' + String(r.userId || '').slice(-5));
      const prettyPlan = r.plan ? r.plan.charAt(0).toUpperCase() + r.plan.slice(1) : '';
      return {
        ...r,
        active: isActive,
        rawEmail,
        email: displayEmail,
        label,
        plan: prettyPlan
      };
    }).sort((a, b) => Number(b.active) - Number(a.active) || (b.lastUsedAt || 0) - (a.lastUsedAt || 0) || (b.quotaAt || 0) - (a.quotaAt || 0));

    if (plan && !rows.some(x => x.plan === plan)) plan = '';

    const current = rows.find(r => r.active);
    const title = tr('Аккаунты и лимиты', 'Accounts & quota', '账号与额度');
    const manage = tr('Управление аккаунтами и квотами', 'Manage accounts & quota', '管理账号与额度');
    const reload = tr('Обновить квоты всех аккаунтов', 'Refresh all quotas', '刷新所有账号额度');

    root.replaceChildren();
    quick.replaceChildren();
    pop.replaceChildren();

    // 1. Current account hero card
    const top = node(root, 'div', 'bar');
    const topLeft = node(top, 'div', 'line');
    node(topLeft, 'strong', '', i18n.t('account.current'));
    const prot = dirState.protection || {};
    if (prot.allEncrypted && prot.mode !== 'file') {
      const secLabel = prot.mode === 'win32-dpapi'
        ? `🔒 DPAPI (${prot.encryptedCount}/${prot.totalCount})`
        : `🔒 Keychain (${prot.encryptedCount}/${prot.totalCount})`;
      const secBadge = node(topLeft, 'span', 'tag sec', secLabel);
      secBadge.title = tr('Все слоты токенов зашифрованы защитой ОС для текущего пользователя Windows/macOS', 'All saved credential slots are encrypted via OS user protection', '所有已保存凭据均已使用系统用户级加密保护');
    } else if (prot.mode !== 'file' && prot.totalCount > prot.encryptedCount) {
      const encBtn = button(topLeft, tr(`🔒 Зашифровать (${prot.encryptedCount}/${prot.totalCount})`, `🔒 Encrypt (${prot.encryptedCount}/${prot.totalCount})`, `🔒 加密凭据 (${prot.encryptedCount}/${prot.totalCount})`), () => {
        void panel?.migrateEncryption();
      });
      encBtn.title = tr('Зашифровать все слоты аккаунтов через DPAPI / Keychain', 'Encrypt all credential slots via OS DPAPI / Keychain', '使用系统 DPAPI / 钥匙串加密所有账号凭据');
    }
    const topRefresh = button(top, '', refreshAll);
    topRefresh.title = reload;
    node(topRefresh, 'span', dirState.refreshing ? 'spin' : '', '↻');
    node(topRefresh, 'span', '', ' ' + tr('Обновить квоты', 'Refresh quotas', '刷新额度'));

    if (current) {
      const summary = node(root, 'div', 'box hero');
      identity(summary, current);
      meters(summary, current, true);
    }

    // 2. Accounts directory header + add account button
    const head = node(root, 'div', 'bar');
    node(head, 'strong', '', i18n.t('nav.accounts') + ' (' + rows.length + ')');
    const headBtns = node(head, 'div', 'line');
    button(headBtns, tr('＋ Добавить аккаунт', '＋ Add account', '＋ 添加账号'), () => {
      addingForm = !addingForm;
      signature = '';
      sync();
    }, 'primary');

    if (addingForm) {
      const form = node(root, 'div', 'add-inline');
      const fAlias = node(form, 'div', 'field');
      node(fAlias, 'label', '', tr('Псевдоним (необязательно)', 'Alias (optional)', '昵称（可选）'));
      const aliasInput = node(fAlias, 'input');
      aliasInput.type = 'text';
      aliasInput.maxLength = 32;
      aliasInput.placeholder = tr('Например: Плюс #2', 'e.g. Plus #2', '例如：备用 Plus');

      const fNote = node(form, 'div', 'field');
      node(fNote, 'label', '', tr('Заметка (необязательно)', 'Note (optional)', '备注（可选）'));
      const noteInput = node(fNote, 'input');
      noteInput.type = 'text';
      noteInput.maxLength = 80;
      noteInput.placeholder = tr('Для проектов · 500₽/мес', 'For projects · monthly', '项目专用');

      const fExp = node(form, 'div', 'field');
      node(fExp, 'label', '', tr('Подписка до (необязательно)', 'Expires (optional)', '到期日（可选）'));
      const dateRow = node(fExp, 'div', 'date-row');
      const expInput = node(dateRow, 'input');
      expInput.type = 'date';
      button(dateRow, '+30' + tr('д', 'd', '天'), () => {
        expInput.value = plusDaysIso(expInput.value, 30);
      });

      const formActions = node(form, 'div', 'form-actions');
      const goBtn = button(formActions, tr('Войти в браузере', 'Sign in via browser', '在浏览器登录'), event => {
        const alias = aliasInput.value.trim();
        const note = noteInput.value.trim();
        const expiresAt = expInput.value.trim();
        addingForm = false;
        signature = '';
        sync();
        panel?.addAccount(event, { alias, note, expiresAt });
      }, 'primary');
      button(formActions, i18n.t('account.cancel'), () => {
        addingForm = false;
        signature = '';
        sync();
      });
      const onKey = e => {
        if (e.key === 'Enter') goBtn.click();
        if (e.key === 'Escape') { addingForm = false; signature = ''; sync(); }
      };
      aliasInput.onkeydown = noteInput.onkeydown = onKey;
      setTimeout(() => aliasInput.focus(), 0);
    }

    // 3. Search, plan filters, layout toggle
    const tools = node(root, 'div', 'bar');
    const search = node(tools, 'input', 'grow');
    search.type = 'search';
    search.placeholder = tr('Поиск по имени, почте, псевдониму или заметке', 'Search by name, email, alias, or note', '搜索名称、邮箱、昵称或备注');
    search.value = filter;
    search.oninput = () => { filter = search.value; drawList(); };

    const pills = node(tools, 'div', 'pills');
    for (const p of new Set(['', ...rows.map(r => r.plan).filter(Boolean)])) {
      const b = button(pills, (p || tr('Все', 'All', '全部')) + ' ' + rows.filter(x => !p || x.plan === p).length, () => {
        plan = p;
        signature = '';
        sync();
      });
      b.setAttribute('aria-pressed', String(plan === p));
    }
    const layoutBtn = button(pills, ui.cards ? '☰' : '⊞', () => {
      ui.cards = !ui.cards;
      saveUi();
      signature = '';
      sync();
    });
    layoutBtn.title = tr('Сменить вид', 'Change layout', '切换视图');

    table = node(root, 'div', 'box' + (ui.cards ? ' cards' : ''));
    drawList();

    // 4. Auto-switch card
    const autoCard = node(root, 'div', 'auto-card');
    const autoRow = node(autoCard, 'div', 'auto-row');
    const autoText = node(autoRow, 'div', 'grow');
    node(autoText, 'strong', '', i18n.t('account.autoSwitchTitle'));
    node(autoText, 'span', 'sub', i18n.t('account.autoSwitchDesc'));
    const autoSwitchInput = node(autoRow, 'input', 'switch');
    autoSwitchInput.type = 'checkbox';
    autoSwitchInput.checked = Boolean(dirState.autoSwitch?.enabled);
    autoSwitchInput.setAttribute('role', 'switch');
    autoSwitchInput.onchange = () => {
      dirState.autoSwitch.enabled = autoSwitchInput.checked;
      void panel?.setAutoSwitch({ enabled: autoSwitchInput.checked });
      signature = '';
      sync();
    };
    if (dirState.autoSwitch?.enabled) {
      const metaRow = node(autoCard, 'div', 'auto-meta');
      node(metaRow, 'span', 'muted', tr('Триггер автопереключения', 'Auto-switch trigger', '触发条件'));
      const select = node(metaRow, 'select');
      for (const [val, labelKey] of [
        ['5h', 'account.autoSwitchWindow5h'],
        ['any', 'account.autoSwitchWindowAny'],
        ['7d', 'account.autoSwitchWindow7d']
      ]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = i18n.t(labelKey);
        if (dirState.autoSwitch.window === val) opt.selected = true;
        select.append(opt);
      }
      select.onchange = () => {
        dirState.autoSwitch.window = select.value;
        void panel?.setAutoSwitch({ window: select.value });
      };
    }

    drawQuick(title, manage, reload);
    renderSettings();
    mount();
  }

  panel?.setDirectoryListener?.(nextDir => sync(nextDir));
  sync();

  return {
    sync,
    mount,
    take() { return null; },
    dispose() { sidebar.remove(); }
  };
}
