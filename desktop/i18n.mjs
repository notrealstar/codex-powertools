import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const MESSAGES = {
  'zh-CN': {
    'account.prepare': '保存对话快捷方式',
    'account.noThread': '请先打开本地对话。',
    'account.desktopGuide': '请使用左下角 ChatGPT 个人菜单切换或重新登录。',
    'account.savedGuide': '已保存一天。请完成任务，在 ChatGPT 切换账号后返回。',
    'account.wrong': '所选账号不一致，请核对应用和 CLI。',
    'account.switchNow': '确认切换',
    'account.nativeWarning': '请完成任务并保存草稿。继续时将共享对话上下文。',
    'account.reload': '刷新窗口',
    'account.reloadWarning': '确定刷新窗口？请先保存草稿并完成任务，刷新后检查账号。',
    'nav.accounts': '账号',
    'account.current': '当前用户',
    'account.desc': '切换登录会影响本地 Codex 和 CLI。本地对话和项目文件夹保留，云端 ChatGPT 对话不迁移。',
    'account.login': '切换账号',
    'account.confirm': '在浏览器中继续',
    'account.cancel': '取消',
    'account.resume': '返回本地对话',
    'account.forget': '移除快捷方式',
    'account.ready': '请先保存草稿。当前本地对话的快捷方式将保留 24 小时。',
    'account.warning': '请先完成所有窗口的任务。继续对话时可能会通过新账号发送原有上下文。请在浏览器选择自己的另一个账号。',
    'account.busy': '请等待当前任务完成。',
    'account.unavailable': '需要 Windows、本地 Codex CLI 和在线应用。',
    'account.unknown': '无法识别账号。请打开本地 Codex 对话重试。',
    'account.starting': '正在验证账号并打开浏览器…',
    'account.browser': '请在浏览器完成登录。如需取消，请关闭登录页面并点取消。',
    'account.checking': '正在验证登录…',
    'account.waiting': '已登录，等待 Codex 窗口确认…',
    'account.confirmRestart': '请确认重启',
    'account.browserSwitch': '浏览器登录',
    'account.addHint': '浏览器登录可添加第二个账号。当前版本不支持切换用户。',
    'account.savedOnly': '已保存两个账号，当前版本不支持切换用户。',
    'account.added': '已保存第二个账号。',
    'account.addUnavailable': '无法添加账号。请检查 Codex 版本和账号限制。',
    'account.addFailed': '无法确认保存。请选择其他账号。',
    'account.quick': '重启并检查账号',
    'account.restarting': '正在重启…',
    'account.restartFailed': '请手动退出并重启应用。',
    'account.restart': '已登录，但窗口未确认切换。请退出并重新打开应用，发送前请核对账号。',
    'account.mismatch': 'CLI 与应用账号不同，请检查并重启。',
    'account.same': '仍是同一账号。请在浏览器选择其他账号。',
    'account.done': 'Codex 窗口已确认切换账号。',
    'account.cancelled': '已取消登录，请检查当前账号。',
    'account.failed': '未能确认登录。请检查账号并重试。',
    'account.storage': '无法保存对话链接。未开始切换。',

    'nav.aria': '看板视图',
    'nav.overview': '概览',
    'nav.requests': '请求',
    'nav.quota': '额度',
    'nav.settings': '设置',

    'entry.updateReady': 'Codex Powertools · 软件更新可用',

    'overview.usageScopeAria': '用量统计范围',
    'overview.usageCurrentOnline': '当前在线用量',
    'overview.usageCurrentOffline': '当前离线用量',
    'overview.usageTotal': '本机总用量',
    'overview.periodAria': '统计时段',
    'overview.period.quotaWeek': '本轮周额度',
    'overview.period.today': '今天',
    'overview.period.rolling': '近 24 小时',
    'overview.period.week': '本周',
    'overview.period.month': '本月',
    'overview.period.last30': '近 30 天',
    'overview.period.custom': '自定义',
    'overview.customDateAria': '自定义统计日期，{range}',
    'overview.datePickerAria': '自定义统计日期',
    'overview.prevMonth': '上个月',
    'overview.monthAria': '月份',
    'overview.yearAria': '年份',
    'overview.nextMonth': '下个月',
    'overview.selectDateAria': '选择日期',
    'overview.pickStartDate': '选择开始日期',
    'overview.pickEndDate': '选择结束日期',
    'overview.usageReportAria': '用量统计',

    'overview.tile.responses': '已记录响应',
    'overview.tile.responsesDetail': '按响应 ID 去重',
    'overview.tile.totalTokens': '总 Tokens',
    'overview.tile.tokensDetail': '输入 {input} · 输出 {output}',
    'overview.tile.cacheHit': '输入缓存命中率',
    'overview.tile.cachedDetail': '{cached} 缓存 Tokens',

    'overview.heatmapTitle': 'Token 用量热力图',
    'overview.scaleAria': '活动强度色阶',
    'overview.scaleLess': '少',
    'overview.scaleMore': '多',
    'overview.calendarAria': '分时活动',
    'overview.granularity': '每格约 {value} {unit}',
    'overview.heatTip': '{interval} · {tokens} Tokens',
    'overview.unit.day': '天',
    'overview.unit.hour': '小时',
    'overview.unit.minute': '分钟',
    'overview.unit.second': '秒',
    'overview.unit.ms': '毫秒',

    'overview.modelsTitle': '模型用量分布',
    'overview.sortedByTokens': '按 Tokens 排序',
    'overview.tokensLabel': 'Tokens',
    'overview.otherModels': '其他模型',
    'overview.moreModelsAria': '查看其余模型',
    'overview.emptyModels': '这段时间没有模型用量记录。',
    'overview.quotaSnapshotTitle': '额度快照',
    'overview.projectsTitle': '项目用量',
    'overview.projectLegendAria': '模型配色',
    'overview.moreProjectsAria': '查看其余项目用量',
    'overview.emptyProjects': '这段时间没有项目用量记录。',
    'overview.projectBreakdownItem': '{name} {tokens} Tokens',
    'overview.listSeparator': '，',
    'overview.modelStatsTitle': '模型数据',
    'overview.moreModelStatsAria': '查看其余模型数据',

    'table.model': '模型',
    'table.requests': '请求次数',
    'table.input': '输入',
    'table.cacheHit': '缓存命中',
    'table.output': '输出',
    'table.totalTokens': '总 Tokens',
    'table.time': '时间',
    'table.modelThread': '模型 / 会话',
    'table.cacheRead': '缓存读取',
    'table.hitRate': '命中率',

    'requests.sectionAria': '请求记录',
    'requests.searchPlaceholder': '搜索请求、会话或模型',
    'requests.searchAria': '搜索请求',
    'requests.filterModelAria': '筛选模型',
    'requests.filterThreadAria': '筛选会话',
    'requests.filterCacheAria': '筛选缓存状态',
    'requests.allModels': '全部模型',
    'requests.allThreads': '全部会话',
    'requests.allRecords': '全部记录',
    'requests.cacheDrop': '缓存骤降',
    'requests.emptyFiltered': '没有符合筛选条件的请求。',
    'requests.emptyAll': '近 31 天尚无带响应 ID 的请求记录。',
    'requests.prevPage': '上一页',
    'requests.nextPage': '下一页',
    'requests.pagerRange': '近 31 天 · {start}–{end} / {total} 条',
    'requests.pagerEmpty': '近 31 天 · {total} 条',

    'quota.sectionAria': '额度快照',
    'sidebarQuota.days': '{n}天',
    'sidebarQuota.hours': '{n}小时',
    'sidebarQuota.minutes': '{n}分',
    'sidebarQuota.reset': '{time}后重置',
    'sidebarQuota.pending': '待刷新',
    'sidebarQuota.unknown': '重置时间未知',
    'quota.window5h': '5 小时额度',
    'quota.windowWeekly': '每周额度',
    'quota.windowMinutes': '{minutes} 分钟额度',
    'quota.windowGeneric': '额度窗口',
    'quota.remaining': '剩余 {percent}%',
    'quota.remainingAtSample': '采样时剩余 {percent}%',
    'quota.remainingAria': '{title}剩余比例',
    'quota.resetsAt': '重置于 {time}',
    'quota.expiredAt': '已过重置时间 · {time}',
    'quota.noResetTime': '未提供重置时间',
    'quota.sampledAt': '采样于 {time}',
    'quota.syncedAt': '同步于 {time}',
    'cycle.title': '自动开启下一轮 5 小时额度',
    'cycle.desc': '到期后使用当前订阅发送一次临时请求，会消耗少量额度。需保持桌面应用和 Powertools 运行。',
    'cycle.unavailable': '等待当前账号的 5 小时额度数据',
    'cycle.offline': '需要在线桌面应用和后台监控',
    'cycle.scheduled': '下次检查：{time}',
    'cycle.account': 'CLI 与桌面账号不一致',
    'cycle.blocked': '订阅额度暂不可用，已暂停请求',
    'cycle.sent': '已发送，下次检查：{time}',
    'cycle.unconfirmed': '已尝试，尚未确认新窗口',
    'cycle.error': '无法连接 Codex CLI 或完成请求',
    'cycle.storage': '无法保存设置',
    'quota.empty': '本机日志尚无额度采样。',

    'footer.currentOnline': '当前在线日志快照',
    'footer.currentOffline': '当前离线日志快照',
    'footer.total': '本机日志快照（含预览记录）',
    'footer.partial': '部分记录已跳过',

    'common.unknownModel': '未知模型',
    'common.unknownProject': '未知项目',

    'settings.sectionAria': '设置',
    'settings.language.title': '界面语言',
    'settings.language.desc': '默认跟随 Codex 语言，也可以手动指定显示语言。',
    'settings.language.aria': '选择界面语言',
    'settings.language.auto': '跟随 Codex',
    'settings.language.zhCN': '简体中文',
    'settings.language.en': 'English',
    'settings.language.ru': 'Русский',

    'settings.composer.title': '输入框流光',
    'settings.composer.workingTitle': '工作时',
    'settings.composer.desc': '沿输入框边缘显示流光。',
    'settings.composer.optionsAria': '输入框流光选项',
    'settings.composer.palettesAria': '输入框流光配色',
    'settings.composer.speedAria': '输入框流光速度',
    'settings.composer.sample': '给 Codex 发送消息…',
    'settings.composerEffect.title': '输入框动效',
    'settings.composerEffect.idleTitle': '空闲时',
    'settings.composerEffect.enableAria': '启用空闲时动效',
    'settings.composerEffect.desc': '可先预览，再决定是否启用。',
    'settings.composerEffect.selection': '特效',
    'settings.composerEffect.pixels': '像素浪潮',
    'settings.composerEffect.buddy': '终端仔',
    'settings.composerEffect.buddySize': '角色大小',
    'settings.composerEffect.buddyHint': '终端仔要发车啦！等它下车，把鼠标凑近试试。',
    'settings.composerEffect.previewHint': '移动鼠标试试，再悬停到发送按钮上。',

    'activeThreads.unread': '未读',
    'settings.codex.title': '在 Antigravity 中引用 Codex 会话',
    'settings.codex.desc': '在 Antigravity 中输入 @codex-，搜索并引用本机 Codex 会话。',
    'settings.codex.unavailable': '未检测到可用的 CDP 端口。请启动 Antigravity 并开启 CDP 端口。',
    'settings.codex.failed': '无法保存设置，请重试。',
    'settings.agy.title': '引用 Antigravity 对话',
    'settings.agy.desc': '输入 @agy- 搜索本机项目和对话。选中后将近期消息摘录保存为本地文件，并在草稿中引用。',
    'settings.activeThreads.title': '汇总活跃会话',
    'settings.activeThreads.desc': '在侧栏 Powertools 下方集中显示工作中、等待操作和未读的会话。',
    'settings.sidebar.title': '侧栏会话动效',
    'settings.sidebar.desc': '为侧栏中正在工作的会话显示动效。',
    'settings.sidebar.optionsAria': '侧栏会话动效选项',
    'settings.sidebar.style': '流光样式',
    'settings.sidebar.styleSweep': '底部扫光',
    'settings.sidebar.stylePulseInner': '内发光脉冲',
    'settings.sidebar.stylePulseOutside': '外光晕脉冲',
    'settings.sidebar.palettesAria': '侧栏会话流光配色',
    'settings.sidebar.speedAria': '侧栏会话流光速度',
    'settings.sidebar.sampleTitle': '优化侧栏会话流光与设置面板，这里是示例',
    'settings.sidebar.sampleTime': '刚刚',

    'settings.appearance.palette': '流光配色',
    'settings.appearance.customColors': '自定义色板',
    'settings.appearance.speed': '流光速度',
    'settings.appearance.previewStart': '在工作区预览',
    'settings.appearance.previewStop': '停止预览',
    'settings.appearance.colorStopAria': '色标 {index}',
    'settings.appearance.storageFailed': '当前窗口无法保存设置，已临时应用。',
    'settings.palette.sync': '跟随输入框',
    'settings.palette.accent': 'Codex',
    'settings.palette.gemini': 'Gemini',
    'settings.palette.aurora': '极光',
    'settings.palette.colorful': '炫彩',
    'settings.palette.neon': '霓虹',
    'settings.palette.quota': '额度色',
    'settings.palette.custom': '自定义',

    'settings.powerSlider.title': '滑动块粒子动效',
    'settings.powerSlider.desc': '为模型选择器的滑动块启用渐变光晕与粒子动效。',
    'settings.powerSlider.sampleAria': '滑动块粒子动效示例',
    'settings.powerSlider.effortAria': '推理强度示例',
    'settings.powerSlider.tier0': '低',
    'settings.powerSlider.tier1': '中',
    'settings.powerSlider.tier2': '高',
    'settings.powerSlider.tier3': '超高',
    'settings.powerSlider.fastMode': '极速模式',

    'settings.update.title': '软件更新',
    'settings.update.currentVersion': '当前版本',
    'settings.update.check': '检查更新',
    'settings.update.noticeAvailable': 'Powertools v{version} 可用',
    'settings.update.noticeReady': 'Powertools v{version} 已就绪',
    'settings.update.viewUpdate': '查看更新',
    'settings.update.dismissNotice': '关闭更新通知',
    'settings.update.autoLabel': '自动下载更新',
    'settings.update.autoDesc': '发现新版本后自动在后台下载并校验，应用前仍需确认。',
    'settings.update.download': '下载更新',
    'settings.update.apply': '应用更新',
    'settings.update.updateNow': '点击立即更新',
    'settings.update.confirmRestart': '点击确认重启更新',
    'settings.update.defer': '下次启动时应用',
    'settings.update.restart': '现在重启 Codex',
    'settings.update.restartConfirm': '现在退出并重新打开 Codex？进行中的任务可能中断。',
    'settings.update.devMode': '本地开发模式运行中',
    'settings.update.processing': '正在处理…',
    'settings.update.cancel': '取消',
    'settings.update.notes': 'v{version} 更新日志',
    'settings.update.loadingNotes': '正在加载更新日志…',
    'settings.update.noNotes': '暂无更新日志',
    'settings.update.applying': '正在应用更新…',
    'settings.update.restarting': '正在重启 Codex…',

    'updates.msg.ready': '更新已就绪',
    'updates.msg.available': '有新版本可用',
    'updates.msg.checking': '正在检查更新…',
    'updates.msg.upToDate': '已是最新版本',
    'updates.msg.noReleases': '暂无公开更新',
    'updates.msg.downloading': '正在下载并校验…',
    'updates.msg.validating': '等待新版挂载验证',
    'updates.msg.deferred': '退出 Codex 后将应用更新',
    'updates.msg.applied': '更新已应用',
    'updates.msg.verifyingMount': '正在验证新版挂载',
    'updates.msg.httpError': '更新服务返回 HTTP {status}',
    'updates.msg.tooLarge': '更新文件超过大小限制',
    'updates.msg.signatureInvalid': '发布签名校验失败',
    'updates.msg.manifestInvalid': '发布清单无效',
    'updates.msg.versionInvalid': '版本号无效',
    'updates.msg.nodeTooOld': '需要 Node.js {version} 或更高版本',
    'updates.msg.checksumFailed': '更新包校验失败',
    'updates.msg.packageIncomplete': '更新包内容不完整',
    'updates.msg.invalidPath': '更新包路径无效',
    'updates.msg.recovered': '更新失败，已恢复上一版本：{reason}',
    'updates.msg.reasonExited': '新版在验证完成前退出',
    'updates.msg.reasonTimeout': '新版启动或挂载超时',
    'updates.msg.reasonStopped': '新版在验证完成前停止'
  },
  en: {
    'account.prepare': 'Save chat shortcut',
    'account.noThread': 'Open a local Codex chat first.',
    'account.desktopGuide': 'Use the ChatGPT profile menu at bottom left. If account selection is missing, sign out and sign in with the desired email.',
    'account.savedGuide': 'Shortcut saved for 24 hours. Finish tasks, change login in ChatGPT and return here to verify.',
    'account.wrong': 'Different account selected. Verify Desktop and CLI before sending.',
    'account.switchNow': 'Confirm switch',
    'account.nativeWarning': 'Finish tasks and save drafts. Continuing shares chat context with the selected account.',
    'account.reload': 'Reload window',
    'account.reloadWarning': 'Reload this window? Save drafts and finish all tasks first. Verify the account after reload.',
    'nav.accounts': 'Accounts',
    'account.current': 'Current user',
    'account.desc': 'Sign-in affects local Codex and its CLI. Local chats and project folders stay on this PC. Cloud ChatGPT chats stay separate.',
    'account.login': 'Switch account',
    'account.confirm': 'Continue in browser',
    'account.cancel': 'Cancel',
    'account.resume': 'Return to local chat',
    'account.forget': 'Dismiss shortcut',
    'account.ready': 'Save drafts first. A shortcut to the active local chat is kept for 24 hours.',
    'account.warning': 'Finish tasks in all windows. Continuing a chat may send its context under the new account. Choose your other account in the browser.',
    'account.busy': 'Wait for active tasks to finish.',
    'account.unavailable': 'Requires Windows, the local Codex CLI and the online app.',
    'account.unknown': 'Account unavailable. Open a local Codex chat and try again.',
    'account.starting': 'Checking account and opening browser…',
    'account.browser': 'Finish signing in in the browser. To cancel, close the sign-in tab and select Cancel.',
    'account.checking': 'Verifying sign-in…',
    'account.waiting': 'Signed in. Waiting for the Codex window…',
    'account.confirmRestart': 'Confirm the restart in Windows.',
    'account.browserSwitch': 'Sign in via browser',
    'account.addHint': 'Save a second login via browser. This version cannot switch users.',
    'account.savedOnly': 'Both logins are saved. This version cannot switch users.',
    'account.added': 'Second login saved.',
    'account.addUnavailable': 'Codex cannot add another login here. Check account restrictions.',
    'account.addFailed': 'Save not confirmed. Select a different user.',
    'account.quick': 'Restart and check account',
    'account.restarting': 'Restarting…',
    'account.restartFailed': 'Quit and reopen the app manually.',
    'account.restart': 'Signed in, but this window has not switched. Quit and reopen the app. Verify the account before sending.',
    'account.mismatch': 'CLI and app accounts differ. Check the login and restart the app.',
    'account.same': 'Same account. Choose a different one in the browser.',
    'account.done': 'The Codex window confirmed the switch.',
    'account.cancelled': 'Sign-in cancelled. Check the active account.',
    'account.failed': 'Sign-in could not be verified. Check your Codex account and retry.',
    'account.storage': 'Cannot save chat shortcut. Switch not started.',

    'nav.aria': 'Dashboard views',
    'nav.overview': 'Overview',
    'nav.requests': 'Requests',
    'nav.quota': 'Quota',
    'nav.settings': 'Settings',

    'entry.updateReady': 'Codex Powertools · Update available',

    'overview.usageScopeAria': 'Usage scope',
    'overview.usageCurrentOnline': 'Current online usage',
    'overview.usageCurrentOffline': 'Current offline usage',
    'overview.usageTotal': 'Total local usage',
    'overview.periodAria': 'Time range',
    'overview.period.quotaWeek': 'Current weekly quota',
    'overview.period.today': 'Today',
    'overview.period.rolling': 'Last 24 hours',
    'overview.period.week': 'This week',
    'overview.period.month': 'This month',
    'overview.period.last30': 'Last 30 days',
    'overview.period.custom': 'Custom',
    'overview.customDateAria': 'Custom date range, {range}',
    'overview.datePickerAria': 'Custom date range',
    'overview.prevMonth': 'Previous month',
    'overview.monthAria': 'Month',
    'overview.yearAria': 'Year',
    'overview.nextMonth': 'Next month',
    'overview.selectDateAria': 'Select date',
    'overview.pickStartDate': 'Select start date',
    'overview.pickEndDate': 'Select end date',
    'overview.usageReportAria': 'Usage statistics',

    'overview.tile.responses': 'Recorded responses',
    'overview.tile.responsesDetail': 'Deduplicated by response ID',
    'overview.tile.totalTokens': 'Total tokens',
    'overview.tile.tokensDetail': 'Input {input} · Output {output}',
    'overview.tile.cacheHit': 'Input cache hit rate',
    'overview.tile.cachedDetail': '{cached} cached tokens',

    'overview.heatmapTitle': 'Token usage heatmap',
    'overview.scaleAria': 'Activity intensity scale',
    'overview.scaleLess': 'Less',
    'overview.scaleMore': 'More',
    'overview.calendarAria': 'Activity over time',
    'overview.granularity': '~{value} {unit} / cell',
    'overview.heatTip': '{interval} · {tokens} tokens',
    'overview.unit.day': 'd',
    'overview.unit.hour': 'h',
    'overview.unit.minute': 'min',
    'overview.unit.second': 's',
    'overview.unit.ms': 'ms',

    'overview.modelsTitle': 'Usage by model',
    'overview.sortedByTokens': 'Sorted by tokens',
    'overview.tokensLabel': 'Tokens',
    'overview.otherModels': 'Other models',
    'overview.moreModelsAria': 'Show remaining models',
    'overview.emptyModels': 'No model usage recorded in this period.',
    'overview.quotaSnapshotTitle': 'Quota snapshot',
    'overview.projectsTitle': 'Usage by project',
    'overview.projectLegendAria': 'Model colors',
    'overview.moreProjectsAria': 'Show remaining projects',
    'overview.emptyProjects': 'No project usage recorded in this period.',
    'overview.projectBreakdownItem': '{name} {tokens} tokens',
    'overview.listSeparator': ', ',
    'overview.modelStatsTitle': 'Model breakdown',
    'overview.moreModelStatsAria': 'Show remaining model stats',

    'table.model': 'Model',
    'table.requests': 'Requests',
    'table.input': 'Input',
    'table.cacheHit': 'Cache hit',
    'table.output': 'Output',
    'table.totalTokens': 'Total tokens',
    'table.time': 'Time',
    'table.modelThread': 'Model / Thread',
    'table.cacheRead': 'Cache read',
    'table.hitRate': 'Hit rate',

    'requests.sectionAria': 'Request logs',
    'requests.searchPlaceholder': 'Search requests, threads, or models',
    'requests.searchAria': 'Search requests',
    'requests.filterModelAria': 'Filter by model',
    'requests.filterThreadAria': 'Filter by thread',
    'requests.filterCacheAria': 'Filter by cache status',
    'requests.allModels': 'All models',
    'requests.allThreads': 'All threads',
    'requests.allRecords': 'All records',
    'requests.cacheDrop': 'Cache drop',
    'requests.emptyFiltered': 'No requests match the current filters.',
    'requests.emptyAll': 'No requests with response IDs in the last 31 days.',
    'requests.prevPage': 'Previous',
    'requests.nextPage': 'Next',
    'requests.pagerRange': 'Last 31 days · {start}–{end} of {total}',
    'requests.pagerEmpty': 'Last 31 days · {total} items',

    'quota.sectionAria': 'Quota snapshots',
    'sidebarQuota.days': '{n}d',
    'sidebarQuota.hours': '{n}h',
    'sidebarQuota.minutes': '{n}m',
    'sidebarQuota.reset': 'Resets in {time}',
    'sidebarQuota.pending': 'Updating',
    'sidebarQuota.unknown': 'Reset unknown',
    'quota.window5h': '5-hour quota',
    'quota.windowWeekly': 'Weekly quota',
    'quota.windowMinutes': '{minutes}-min quota',
    'quota.windowGeneric': 'Quota window',
    'quota.remaining': '{percent}% left',
    'quota.remainingAtSample': '{percent}% left at sample',
    'quota.remainingAria': '{title} remaining percentage',
    'quota.resetsAt': 'Resets {time}',
    'quota.expiredAt': 'Reset time passed · {time}',
    'quota.noResetTime': 'No reset time provided',
    'quota.sampledAt': 'Sampled {time}',
    'quota.syncedAt': 'Synced {time}',
    'cycle.title': 'Start the next 5-hour window automatically',
    'cycle.desc': 'Send one ephemeral request after reset using your subscription allowance. Keep the desktop app and Powertools running.',
    'cycle.unavailable': 'Waiting for a 5-hour window for this account',
    'cycle.offline': 'Requires the online desktop app and background watcher',
    'cycle.scheduled': 'Next check: {time}',
    'cycle.account': 'CLI and desktop accounts do not match',
    'cycle.blocked': 'Included usage is unavailable. Requests are paused.',
    'cycle.sent': 'Request sent. Next check: {time}',
    'cycle.unconfirmed': 'Request attempted. Waiting for the new window.',
    'cycle.error': 'Could not reach the Codex CLI or complete the request',
    'cycle.storage': 'Could not save this setting',
    'quota.empty': 'No quota samples found in local logs.',

    'footer.currentOnline': 'Current online log snapshot',
    'footer.currentOffline': 'Current offline log snapshot',
    'footer.total': 'Local log snapshot (incl. preview)',
    'footer.partial': 'Some records skipped',

    'common.unknownModel': 'Unknown model',
    'common.unknownProject': 'Unknown project',

    'settings.sectionAria': 'Settings',
    'settings.language.title': 'Interface language',
    'settings.language.desc': 'Follows Codex automatically by default, or choose a language manually.',
    'settings.language.aria': 'Select interface language',
    'settings.language.auto': 'Follow Codex',
    'settings.language.zhCN': '简体中文',
    'settings.language.en': 'English',
    'settings.language.ru': 'Русский',

    'settings.composer.title': 'Composer beam',
    'settings.composer.workingTitle': 'While working',
    'settings.composer.desc': 'Animate a beam along the composer border.',
    'settings.composer.optionsAria': 'Composer beam options',
    'settings.composer.palettesAria': 'Composer beam palette',
    'settings.composer.speedAria': 'Composer beam speed',
    'settings.composer.sample': 'Send a message to Codex…',
    'settings.composerEffect.title': 'Composer effects',
    'settings.composerEffect.idleTitle': 'While idle',
    'settings.composerEffect.enableAria': 'Enable idle composer effects',
    'settings.composerEffect.desc': 'Preview an effect before enabling it.',
    'settings.composerEffect.selection': 'Effect',
    'settings.composerEffect.pixels': 'Pixel Tide',
    'settings.composerEffect.buddy': 'Terminal Buddy',
    'settings.composerEffect.buddySize': 'Buddy size',
    'settings.composerEffect.buddyHint': 'Watch Buddy take a spin, then move closer to say hello.',
    'settings.composerEffect.previewHint': 'Move your pointer around, then hover over the send button.',

    'activeThreads.unread': 'Unread',
    'settings.codex.title': 'Reference Codex conversations in Antigravity',
    'settings.codex.desc': 'Type @codex- in Antigravity to find and reference local Codex conversations.',
    'settings.codex.unavailable': 'No CDP port detected. Start Antigravity and enable its CDP port.',
    'settings.codex.failed': 'Could not save this setting. Please try again.',
    'settings.agy.title': 'Reference Antigravity conversations',
    'settings.agy.desc': 'Type @agy- to search local projects and conversations. Selecting one saves an excerpt locally and adds a file mention to your draft.',
    'settings.activeThreads.title': 'Group active threads',
    'settings.activeThreads.desc': 'Show working, pending and unread threads below Powertools in the sidebar.',
    'settings.sidebar.title': 'Sidebar thread effects',
    'settings.sidebar.desc': 'Highlight active working threads in the sidebar with animated glow.',
    'settings.sidebar.optionsAria': 'Sidebar thread effect options',
    'settings.sidebar.style': 'Beam style',
    'settings.sidebar.styleSweep': 'Bottom sweep',
    'settings.sidebar.stylePulseInner': 'Inner pulse',
    'settings.sidebar.stylePulseOutside': 'Outer halo pulse',
    'settings.sidebar.palettesAria': 'Sidebar thread beam palette',
    'settings.sidebar.speedAria': 'Sidebar thread beam speed',
    'settings.sidebar.sampleTitle': 'Refine sidebar beam and settings panel (preview)',
    'settings.sidebar.sampleTime': 'Just now',

    'settings.appearance.palette': 'Palette',
    'settings.appearance.customColors': 'Custom palette',
    'settings.appearance.speed': 'Speed',
    'settings.appearance.previewStart': 'Preview in workspace',
    'settings.appearance.previewStop': 'Stop preview',
    'settings.appearance.colorStopAria': 'Color stop {index}',
    'settings.appearance.storageFailed': 'Unable to save settings in this window; applied temporarily.',
    'settings.palette.sync': 'Match composer',
    'settings.palette.accent': 'Codex',
    'settings.palette.gemini': 'Gemini',
    'settings.palette.aurora': 'Aurora',
    'settings.palette.colorful': 'Colorful',
    'settings.palette.neon': 'Neon',
    'settings.palette.quota': 'Quota',
    'settings.palette.custom': 'Custom',

    'settings.powerSlider.title': 'Power slider particle effects',
    'settings.powerSlider.desc': 'Enable gradient halo and particle effects on the model picker slider.',
    'settings.powerSlider.sampleAria': 'Power slider particle preview',
    'settings.powerSlider.effortAria': 'Reasoning effort preview',
    'settings.powerSlider.tier0': 'Low',
    'settings.powerSlider.tier1': 'Medium',
    'settings.powerSlider.tier2': 'High',
    'settings.powerSlider.tier3': 'Extra high',
    'settings.powerSlider.fastMode': 'Fast mode',

    'settings.update.title': 'Software update',
    'settings.update.currentVersion': 'Current version',
    'settings.update.check': 'Check for updates',
    'settings.update.noticeAvailable': 'Powertools v{version} available',
    'settings.update.noticeReady': 'Powertools v{version} is ready',
    'settings.update.viewUpdate': 'View update',
    'settings.update.dismissNotice': 'Dismiss update notification',
    'settings.update.autoLabel': 'Download updates automatically',
    'settings.update.autoDesc': 'Download and verify new releases in the background; confirmation is still required before applying.',
    'settings.update.download': 'Download update',
    'settings.update.apply': 'Apply update',
    'settings.update.updateNow': 'Click to update now',
    'settings.update.confirmRestart': 'Review restart and update',
    'settings.update.defer': 'Apply on next launch',
    'settings.update.restart': 'Restart Codex now',
    'settings.update.restartConfirm': 'Quit and reopen Codex now? Active tasks may be interrupted.',
    'settings.update.devMode': 'Running in local development mode',
    'settings.update.processing': 'Processing…',
    'settings.update.cancel': 'Cancel',
    'settings.update.notes': 'Release notes for v{version}',
    'settings.update.loadingNotes': 'Loading release notes…',
    'settings.update.noNotes': 'No release notes available',
    'settings.update.applying': 'Applying update…',
    'settings.update.restarting': 'Restarting Codex…',

    'updates.msg.ready': 'Update ready',
    'updates.msg.available': 'New version available',
    'updates.msg.checking': 'Checking for updates…',
    'updates.msg.upToDate': 'Up to date',
    'updates.msg.noReleases': 'No public releases yet',
    'updates.msg.downloading': 'Downloading and verifying…',
    'updates.msg.validating': 'Waiting for new version mount verification',
    'updates.msg.deferred': 'Update will be applied after Codex exits',
    'updates.msg.applied': 'Update applied',
    'updates.msg.verifyingMount': 'Verifying new version mount',
    'updates.msg.httpError': 'Update service returned HTTP {status}',
    'updates.msg.tooLarge': 'Update file exceeds size limit',
    'updates.msg.signatureInvalid': 'Release signature verification failed',
    'updates.msg.manifestInvalid': 'Invalid release manifest',
    'updates.msg.versionInvalid': 'Invalid version number',
    'updates.msg.nodeTooOld': 'Requires Node.js {version} or later',
    'updates.msg.checksumFailed': 'Update package verification failed',
    'updates.msg.packageIncomplete': 'Incomplete update package',
    'updates.msg.invalidPath': 'Invalid update package path',
    'updates.msg.recovered': 'Update failed; restored previous version: {reason}',
    'updates.msg.reasonExited': 'New version exited before verification completed',
    'updates.msg.reasonTimeout': 'New version startup or mount timed out',
    'updates.msg.reasonStopped': 'New version stopped before verification completed'
  },
  ru: {
    'account.prepare': 'Сохранить чат для возврата',
    'account.noThread': 'Откройте локальный чат Codex и повторите попытку.',
    'account.desktopGuide': 'Выбор карточки не меняет вход. Нажмите на профиль внизу слева в самом ChatGPT. Если нет выбора аккаунта, выйдите и войдите под нужной почтой.',
    'account.savedGuide': 'Ссылка сохранена на сутки. Завершите задачи и смените вход в меню профиля ChatGPT. После входа откройте «Аккаунты» для проверки.',
    'account.wrong': 'В браузере выбран другой аккаунт. Перед отправкой проверьте вход в приложении и CLI.',
    'account.switchNow': 'Подтвердить смену',
    'account.nativeWarning': 'Завершите задачи и сохраните черновики. При продолжении чата контекст будет доступен выбранному аккаунту.',
    'account.reload': 'Обновить окно',
    'account.reloadWarning': 'Обновить окно без выхода из приложения? Сохраните черновики и завершите задачи во всех окнах. После обновления проверьте аккаунт.',
    'nav.accounts': 'Аккаунты',
    'account.current': 'Текущий пользователь',
    'account.desc': 'Окно ChatGPT и CLI используют отдельные входы. Облачные чаты не переносятся. При продолжении локального диалога другой аккаунт может получить его контекст.',
    'account.login': 'Вход в CLI',
    'account.confirm': 'Продолжить в браузере',
    'account.cancel': 'Отмена',
    'account.resume': 'Вернуться в локальный чат',
    'account.forget': 'Убрать ссылку',
    'account.ready': 'Перед входом сохраните черновики. Ссылка на открытый локальный чат сохранится на сутки.',
    'account.warning': 'Завершите задачи во всех окнах. При продолжении чата его контекст может быть отправлен от имени нового аккаунта. Выберите свой другой аккаунт в браузере.',
    'account.busy': 'Сначала дождитесь завершения активных задач.',
    'account.unavailable': 'Нужны Windows, локальный Codex CLI и подключённое приложение.',
    'account.unknown': 'Аккаунт не определён. Откройте локальный чат Codex и повторите попытку.',
    'account.starting': 'Проверяем аккаунт и открываем браузер…',
    'account.browser': 'Завершите вход в браузере. Для отмены закройте вкладку входа и нажмите «Отмена».',
    'account.checking': 'Проверяем новый вход…',
    'account.waiting': 'Вход выполнен. Ждём подтверждения от окна Codex…',
    'account.confirmRestart': 'Подтвердите перезапуск в окне Windows.',
    'account.browserSwitch': 'Войти через браузер',
    'account.addHint': '«Сохранить второй вход» добавит аккаунт через браузер. В этой версии Codex переключение между сохранёнными пользователями недоступно.',
    'account.savedOnly': 'Оба входа сохранены. Эта версия Codex пока не поддерживает переключение между пользователями.',
    'account.added': 'Второй вход сохранён. Выберите его в списке.',
    'account.addUnavailable': 'Codex не разрешил добавить вход. Проверьте ограничения аккаунта и версию приложения.',
    'account.addFailed': 'Не удалось подтвердить второй вход. В браузере нужно выбрать другой аккаунт.',
    'account.quick': 'Перезапустить и проверить аккаунт',
    'account.restarting': 'Перезапускаем приложение…',
    'account.restartFailed': 'Не удалось перезапустить. Закройте приложение через «Выход» и откройте снова.',
    'account.restart': 'Вход изменился только в CLI. Для смены аккаунта окна используйте профиль внизу слева в ChatGPT.',
    'account.mismatch': 'Вход CLI изменился. Обновите список и выберите аккаунт заново.',
    'account.same': 'Вход выполнен в тот же аккаунт. Выберите другой в браузере.',
    'account.done': 'Окно Codex подтвердило смену аккаунта.',
    'account.cancelled': 'Вход отменён. Проверьте активный аккаунт.',
    'account.failed': 'Не удалось подтвердить вход. Проверьте аккаунт в Codex и повторите попытку.',
    'account.storage': 'Не удалось сохранить ссылку на чат. Переключение не начато.',

    'nav.aria': 'Разделы панели',
    'nav.overview': 'Обзор',
    'nav.requests': 'Запросы',
    'nav.quota': 'Лимиты',
    'nav.settings': 'Настройки',

    'entry.updateReady': 'Codex Powertools · Доступно обновление',

    'overview.usageScopeAria': 'Источники данных',
    'overview.usageCurrentOnline': 'Онлайн-режим',
    'overview.usageCurrentOffline': 'Офлайн-режим',
    'overview.usageTotal': 'Всего на устройстве',
    'overview.periodAria': 'Период',
    'overview.period.quotaWeek': 'Текущий недельный лимит',
    'overview.period.today': 'Сегодня',
    'overview.period.rolling': 'За 24 часа',
    'overview.period.week': 'На этой неделе',
    'overview.period.month': 'В этом месяце',
    'overview.period.last30': 'За 30 дней',
    'overview.period.custom': 'Свой период',
    'overview.customDateAria': 'Выбранный период, {range}',
    'overview.datePickerAria': 'Выбрать период',
    'overview.prevMonth': 'Предыдущий месяц',
    'overview.monthAria': 'Месяц',
    'overview.yearAria': 'Год',
    'overview.nextMonth': 'Следующий месяц',
    'overview.selectDateAria': 'Выбрать дату',
    'overview.pickStartDate': 'Начальная дата',
    'overview.pickEndDate': 'Конечная дата',
    'overview.usageReportAria': 'Статистика использования',

    'overview.tile.responses': 'Получено ответов',
    'overview.tile.responsesDetail': 'Без повторов по ID ответа',
    'overview.tile.totalTokens': 'Всего токенов',
    'overview.tile.tokensDetail': 'Ввод {input} · Вывод {output}',
    'overview.tile.cacheHit': 'Доля ввода из кэша',
    'overview.tile.cachedDetail': 'Токенов из кэша — {cached}',

    'overview.heatmapTitle': 'Карта расхода токенов',
    'overview.scaleAria': 'Шкала активности',
    'overview.scaleLess': 'Меньше',
    'overview.scaleMore': 'Больше',
    'overview.calendarAria': 'Активность по времени',
    'overview.granularity': '≈ {value} {unit} на ячейку',
    'overview.heatTip': '{interval} · Токенов — {tokens}',
    'overview.unit.day': 'д',
    'overview.unit.hour': 'ч',
    'overview.unit.minute': 'мин',
    'overview.unit.second': 'с',
    'overview.unit.ms': 'мс',

    'overview.modelsTitle': 'Расход по моделям',
    'overview.sortedByTokens': 'По числу токенов',
    'overview.tokensLabel': 'Токены',
    'overview.otherModels': 'Другие модели',
    'overview.moreModelsAria': 'Показать остальные модели',
    'overview.emptyModels': 'За этот период нет данных по моделям.',
    'overview.quotaSnapshotTitle': 'Состояние лимитов',
    'overview.projectsTitle': 'Расход по проектам',
    'overview.projectLegendAria': 'Цвета моделей',
    'overview.moreProjectsAria': 'Показать остальные проекты',
    'overview.emptyProjects': 'За этот период нет данных по проектам.',
    'overview.projectBreakdownItem': '{name} · Токенов — {tokens}',
    'overview.listSeparator': ', ',
    'overview.modelStatsTitle': 'Данные по моделям',
    'overview.moreModelStatsAria': 'Показать статистику остальных моделей',

    'table.model': 'Модель',
    'table.requests': 'Запросы',
    'table.input': 'Ввод',
    'table.cacheHit': 'Из кэша',
    'table.output': 'Вывод',
    'table.totalTokens': 'Всего токенов',
    'table.time': 'Время',
    'table.modelThread': 'Модель / чат',
    'table.cacheRead': 'Из кэша',
    'table.hitRate': 'Доля из кэша',

    'requests.sectionAria': 'Журнал запросов',
    'requests.searchPlaceholder': 'Поиск по запросам, чатам и моделям',
    'requests.searchAria': 'Поиск запросов',
    'requests.filterModelAria': 'Фильтр по модели',
    'requests.filterThreadAria': 'Фильтр по чату',
    'requests.filterCacheAria': 'Фильтр по кэшу',
    'requests.allModels': 'Все модели',
    'requests.allThreads': 'Все чаты',
    'requests.allRecords': 'Все записи',
    'requests.cacheDrop': 'Снижение доли кэша',
    'requests.emptyFiltered': 'По заданным фильтрам запросов нет.',
    'requests.emptyAll': 'За 31 день нет запросов с ID ответа.',
    'requests.prevPage': 'Назад',
    'requests.nextPage': 'Далее',
    'requests.pagerRange': 'За 31 день · {start}–{end} из {total}',
    'requests.pagerEmpty': 'За 31 день · Всего записей — {total}',

    'quota.sectionAria': 'История лимитов',
    'sidebarQuota.days': '{n} д',
    'sidebarQuota.hours': '{n} ч',
    'sidebarQuota.minutes': '{n} мин',
    'sidebarQuota.reset': 'Сброс через {time}',
    'sidebarQuota.pending': 'Обновление',
    'sidebarQuota.unknown': 'Время сброса неизвестно',
    'quota.window5h': 'Лимит на 5 часов',
    'quota.windowWeekly': 'Недельный лимит',
    'quota.windowMinutes': 'Лимит на {minutes} мин',
    'quota.windowGeneric': 'Период лимита',
    'quota.remaining': 'Осталось {percent}%',
    'quota.remainingAtSample': 'На момент замера оставалось {percent}%',
    'quota.remainingAria': '{title} — остаток в процентах',
    'quota.resetsAt': 'Сброс {time}',
    'quota.expiredAt': 'Время сброса прошло · {time}',
    'quota.noResetTime': 'Время сброса не указано',
    'quota.sampledAt': 'Замер {time}',
    'quota.syncedAt': 'Синхронизация {time}',
    'cycle.title': 'Автоматически начинать следующий 5-часовой период',
    'cycle.desc': 'После сброса отправлять один временный запрос за счёт лимита подписки. Оставьте Codex и Powertools запущенными.',
    'cycle.unavailable': 'Ожидание 5-часового периода для этого аккаунта',
    'cycle.offline': 'Нужны подключение Codex к сети и фоновая служба',
    'cycle.scheduled': 'Следующая проверка — {time}',
    'cycle.account': 'В CLI и приложении выбраны разные аккаунты',
    'cycle.blocked': 'Лимит подписки недоступен. Запросы приостановлены.',
    'cycle.sent': 'Запрос отправлен. Следующая проверка — {time}',
    'cycle.unconfirmed': 'Попытка отправки выполнена. Ожидание нового периода.',
    'cycle.error': 'Не удалось связаться с Codex CLI или выполнить запрос',
    'cycle.storage': 'Не удалось сохранить настройку',
    'quota.empty': 'В локальных журналах нет данных о лимитах.',

    'footer.currentOnline': 'Локальные данные онлайн-режима',
    'footer.currentOffline': 'Локальные данные офлайн-режима',
    'footer.total': 'Локальные данные с учётом предпросмотра',
    'footer.partial': 'Часть записей пропущена',

    'common.unknownModel': 'Неизвестная модель',
    'common.unknownProject': 'Неизвестный проект',

    'settings.sectionAria': 'Настройки',
    'settings.language.title': 'Язык интерфейса',
    'settings.language.desc': 'По умолчанию используется язык Codex. Можно выбрать другой язык вручную.',
    'settings.language.aria': 'Выбрать язык интерфейса',
    'settings.language.auto': 'Как в Codex',
    'settings.language.zhCN': '简体中文',
    'settings.language.en': 'English',
    'settings.language.ru': 'Русский',

    'settings.composer.title': 'Подсветка поля ввода',
    'settings.composer.workingTitle': 'Во время работы',
    'settings.composer.desc': 'Световая полоса движется по краю поля ввода.',
    'settings.composer.optionsAria': 'Параметры подсветки поля ввода',
    'settings.composer.palettesAria': 'Палитра подсветки поля ввода',
    'settings.composer.speedAria': 'Скорость подсветки поля ввода',
    'settings.composer.sample': 'Напишите сообщение Codex…',
    'settings.composerEffect.title': 'Эффекты поля ввода',
    'settings.composerEffect.idleTitle': 'В режиме ожидания',
    'settings.composerEffect.enableAria': 'Включить эффекты в режиме ожидания',
    'settings.composerEffect.desc': 'Посмотрите эффект перед включением.',
    'settings.composerEffect.selection': 'Эффект',
    'settings.composerEffect.pixels': 'Пиксельная волна',
    'settings.composerEffect.buddy': 'Терминальный друг',
    'settings.composerEffect.buddySize': 'Размер персонажа',
    'settings.composerEffect.buddyHint': 'Дождитесь, пока друг прокатится, и подведите курсор, чтобы поздороваться.',
    'settings.composerEffect.previewHint': 'Подвигайте курсором, затем наведите его на кнопку отправки.',

    'activeThreads.unread': 'Непрочитанные',
    'settings.codex.title': 'Ссылки на чаты Codex в Antigravity',
    'settings.codex.desc': 'Введите @codex- в Antigravity, чтобы найти локальный чат Codex и добавить ссылку.',
    'settings.codex.unavailable': 'Порт CDP не найден. Запустите Antigravity и включите CDP.',
    'settings.codex.failed': 'Не удалось сохранить настройку. Попробуйте ещё раз.',
    'settings.agy.title': 'Ссылки на чаты Antigravity',
    'settings.agy.desc': 'Введите @agy- для поиска по локальным проектам и чатам. Выбранный фрагмент сохранится на устройстве, а ссылка на файл появится в черновике.',
    'settings.activeThreads.title': 'Группировать активные чаты',
    'settings.activeThreads.desc': 'Показывать под Powertools в боковой панели чаты в работе, ожидающие действий и непрочитанные.',
    'settings.sidebar.title': 'Эффекты чатов в боковой панели',
    'settings.sidebar.desc': 'Подсвечивать чаты во время работы анимированным свечением.',
    'settings.sidebar.optionsAria': 'Параметры эффектов чатов',
    'settings.sidebar.style': 'Стиль подсветки',
    'settings.sidebar.styleSweep': 'Полоса снизу',
    'settings.sidebar.stylePulseInner': 'Внутренняя пульсация',
    'settings.sidebar.stylePulseOutside': 'Пульсирующий ореол',
    'settings.sidebar.palettesAria': 'Палитра подсветки чатов',
    'settings.sidebar.speedAria': 'Скорость подсветки чатов',
    'settings.sidebar.sampleTitle': 'Настройка подсветки и боковой панели (пример)',
    'settings.sidebar.sampleTime': 'Только что',

    'settings.appearance.palette': 'Палитра',
    'settings.appearance.customColors': 'Своя палитра',
    'settings.appearance.speed': 'Скорость',
    'settings.appearance.previewStart': 'Посмотреть в рабочей области',
    'settings.appearance.previewStop': 'Завершить просмотр',
    'settings.appearance.colorStopAria': 'Цветовая точка {index}',
    'settings.appearance.storageFailed': 'В этом окне сохранить настройки нельзя. Изменения применены временно.',
    'settings.palette.sync': 'Как у поля ввода',
    'settings.palette.accent': 'Codex',
    'settings.palette.gemini': 'Gemini',
    'settings.palette.aurora': 'Северное сияние',
    'settings.palette.colorful': 'Радуга',
    'settings.palette.neon': 'Неон',
    'settings.palette.quota': 'Лимит',
    'settings.palette.custom': 'Своя',

    'settings.powerSlider.title': 'Частицы на ползунке',
    'settings.powerSlider.desc': 'Включить градиентное свечение и частицы на ползунке выбора модели.',
    'settings.powerSlider.sampleAria': 'Предпросмотр частиц на ползунке',
    'settings.powerSlider.effortAria': 'Предпросмотр уровня рассуждений',
    'settings.powerSlider.tier0': 'Низкий',
    'settings.powerSlider.tier1': 'Средний',
    'settings.powerSlider.tier2': 'Высокий',
    'settings.powerSlider.tier3': 'Максимальный',
    'settings.powerSlider.fastMode': 'Быстрый режим',

    'settings.update.title': 'Обновление программы',
    'settings.update.currentVersion': 'Текущая версия',
    'settings.update.check': 'Проверить обновления',
    'settings.update.noticeAvailable': 'Доступна версия Powertools v{version}',
    'settings.update.noticeReady': 'Версия Powertools v{version} готова',
    'settings.update.viewUpdate': 'Посмотреть обновление',
    'settings.update.dismissNotice': 'Скрыть уведомление об обновлении',
    'settings.update.autoLabel': 'Загружать обновления автоматически',
    'settings.update.autoDesc': 'Загружать и проверять новые версии в фоне. Перед установкой потребуется подтверждение.',
    'settings.update.download': 'Скачать обновление',
    'settings.update.apply': 'Установить обновление',
    'settings.update.updateNow': 'Нажмите для обновления',
    'settings.update.confirmRestart': 'Проверить и перезапустить',
    'settings.update.defer': 'При следующем запуске',
    'settings.update.restart': 'Перезапустить Codex',
    'settings.update.restartConfirm': 'Закрыть и снова открыть Codex? Текущие задачи могут прерваться.',
    'settings.update.devMode': 'Локальный режим разработки',
    'settings.update.processing': 'Обработка…',
    'settings.update.cancel': 'Отмена',
    'settings.update.notes': 'Что нового в v{version}',
    'settings.update.loadingNotes': 'Загрузка описания…',
    'settings.update.noNotes': 'Описание версии отсутствует',
    'settings.update.applying': 'Установка обновления…',
    'settings.update.restarting': 'Перезапуск Codex…',

    'updates.msg.ready': 'Обновление готово',
    'updates.msg.available': 'Доступна новая версия',
    'updates.msg.checking': 'Проверка обновлений…',
    'updates.msg.upToDate': 'Установлена последняя версия',
    'updates.msg.noReleases': 'Публичных выпусков пока нет',
    'updates.msg.downloading': 'Загрузка и проверка…',
    'updates.msg.validating': 'Ожидание проверки подключения новой версии',
    'updates.msg.deferred': 'Обновление установится после выхода из Codex',
    'updates.msg.applied': 'Обновление установлено',
    'updates.msg.verifyingMount': 'Проверка подключения новой версии',
    'updates.msg.httpError': 'Сервис обновлений вернул HTTP {status}',
    'updates.msg.tooLarge': 'Файл обновления слишком большой',
    'updates.msg.signatureInvalid': 'Не удалось проверить подпись выпуска',
    'updates.msg.manifestInvalid': 'Некорректный манифест выпуска',
    'updates.msg.versionInvalid': 'Некорректный номер версии',
    'updates.msg.nodeTooOld': 'Требуется Node.js {version} или новее',
    'updates.msg.checksumFailed': 'Не удалось проверить пакет обновления',
    'updates.msg.packageIncomplete': 'Пакет обновления неполный',
    'updates.msg.invalidPath': 'Некорректный путь к пакету обновления',
    'updates.msg.recovered': 'Ошибка обновления. Восстановлена предыдущая версия. Причина — {reason}',
    'updates.msg.reasonExited': 'Новая версия завершила работу до окончания проверки',
    'updates.msg.reasonTimeout': 'Истекло время запуска или подключения новой версии',
    'updates.msg.reasonStopped': 'Новая версия остановлена до окончания проверки'
  }
};

export function normalizeLocale(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/_/g, '-');
  if (!trimmed || /^(?:auto|system|default)$/i.test(trimmed)) return null;
  if (/^ru(?:-[a-z0-9]+)*$/i.test(trimmed)) return 'ru';
  if (/^zh(?:-[a-z0-9]+)*$/i.test(trimmed)) return 'zh-CN';
  return 'en';
}

export function extractCodexLocale(data) {
  if (!data || typeof data !== 'object') return null;
  const atom = data['electron-persisted-atom-state'];
  const candidates = [
    data.localeOverride,
    data['locale-override'],
    data.locale,
    atom?.localeOverride,
    atom?.['locale-override'],
    atom?.locale
  ];
  for (const value of candidates) {
    const normalized = normalizeLocale(value);
    if (normalized) return normalized;
  }
  return null;
}

export async function readCodexLocale(codexHome) {
  return (await readCodexLanguageSetting(codexHome)).locale;
}

// An explicit desktop setting takes precedence over guesses from sidebar labels.
// Older Codex versions only expose a hint in global state.
export async function readCodexLanguageSetting(codexHome) {
  const fallback = { locale: null, explicit: false };
  if (!codexHome) return fallback;
  try {
    const config = await readFile(path.join(codexHome, 'config.toml'), 'utf8');
    let desktop = false;
    for (const line of config.split(/\r?\n/)) {
      if (/^\s*\[/.test(line)) desktop = /^\s*\[\s*desktop\s*\]\s*(?:#.*)?$/.test(line);
      if (!desktop) continue;
      const match = line.match(/^\s*localeOverride\s*=\s*(["'])([\w-]*)\1\s*(?:#.*)?$/);
      if (match) return { locale: normalizeLocale(match[2]), explicit: true };
    }
  } catch {}
  try {
    const raw = await readFile(path.join(codexHome, '.codex-global-state.json'), 'utf8');
    return { locale: extractCodexLocale(JSON.parse(raw)), explicit: false };
  } catch {
    return fallback;
  }
}

// Runs inside the Codex Electron renderer. Keep self-contained (no module-scope references).
export function installI18n(messages, initialHostLocale) {
  const storageKey = 'codex-powertools.language.v1';
  const listeners = new Set();

  function normalize(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim().replace(/_/g, '-');
    if (!trimmed || /^(?:auto|system|default)$/i.test(trimmed)) return null;
    if (/^ru(?:-[a-z0-9]+)*$/i.test(trimmed)) return 'ru';
    if (/^zh(?:-[a-z0-9]+)*$/i.test(trimmed)) return 'zh-CN';
    return 'en';
  }

  function loadPreference() {
    try {
      const value = localStorage.getItem(storageKey);
      if (value === 'auto' || value === 'zh-CN' || value === 'en' || value === 'ru') return value;
    } catch {}
    return 'auto';
  }

  function detectUiLocale() {
    if (typeof document === 'undefined') return null;
    const rail = document.querySelector?.('[data-app-navigation-rail]') ?? document.querySelector?.('#app-shell-sidebar');
    if (!rail) return null;
    const buttons = rail.querySelectorAll?.('[data-sidebar-destination]') ?? [];
    let hasCjk = false;
    let hasLatin = false;
    for (const btn of buttons) {
      if (btn.id === 'codex-powertools-entry') continue;
      const samples = [
        btn.getAttribute?.('aria-label'),
        btn.getAttribute?.('title'),
        btn.textContent
      ];
      for (const sample of samples) {
        const text = typeof sample === 'string' ? sample.trim() : '';
        if (!text) continue;
        if (/[а-яё]{2,}/i.test(text)) return 'ru';
        if (/[\u3400-\u9fff]/.test(text)) hasCjk = true;
        else if (/[A-Za-z]{2,}/.test(text)) hasLatin = true;
      }
    }
    if (hasCjk) return 'zh-CN';
    if (hasLatin) return 'en';
    return null;
  }

  let preference = loadPreference();
  let hostLocale = normalize(initialHostLocale?.locale ?? initialHostLocale);
  let explicit = initialHostLocale?.explicit === true;

  function resolveLocale() {
    if (preference !== 'auto') return preference;
    if (explicit && hostLocale) return hostLocale;
    const uiLocale = detectUiLocale();
    if (uiLocale) return uiLocale;
    if (hostLocale) return hostLocale;
    const htmlLang = typeof document !== 'undefined' ? normalize(document.documentElement?.lang) : null;
    if (htmlLang) return htmlLang;
    const navLang = typeof navigator !== 'undefined'
      ? normalize(navigator.languages?.[0] || navigator.language)
      : null;
    if (navLang) return navLang;
    return 'en';
  }

  let currentLocale = resolveLocale();

  function notify() {
    for (const fn of listeners) fn(currentLocale, preference);
  }

  function sync() {
    const next = resolveLocale();
    if (next === currentLocale) return false;
    currentLocale = next;
    notify();
    return true;
  }

  function setHostLocale(nextRaw) {
    const nextHost = normalize(nextRaw?.locale ?? nextRaw);
    explicit = nextRaw?.explicit === true;
    hostLocale = nextHost;
    return sync();
  }

  function setPreference(nextPref) {
    const valid = nextPref === 'zh-CN' || nextPref === 'en' || nextPref === 'ru' ? nextPref : 'auto';
    let saved = true;
    try { localStorage.setItem(storageKey, valid); }
    catch { saved = false; }
    const prefChanged = valid !== preference;
    preference = valid;
    const localeChanged = sync();
    if (prefChanged && !localeChanged) notify();
    return { saved, changed: prefChanged || localeChanged };
  }

  function t(key, params) {
    const table = messages?.[currentLocale] || messages?.en || messages?.['zh-CN'] || {};
    const fallback = messages?.en || messages?.['zh-CN'] || {};
    let text = Object.hasOwn(table, key) ? table[key]
      : Object.hasOwn(fallback, key) ? fallback[key]
      : key;
    if (params) {
      text = text.replace(/\{(\w+)\}/g, (_, name) => (params[name] ?? ''));
    }
    return text;
  }

  function translateUpdateMessage(info) {
    if (!info) return '';
    if (info.messageKey) return t('updates.msg.' + info.messageKey, info.messageParams);
    const raw = info.message || '';
    if (!raw || currentLocale === 'zh-CN') return raw;
    const directMap = {
      '更新已就绪': 'updates.msg.ready',
      '有新版本可用': 'updates.msg.available',
      '正在检查更新…': 'updates.msg.checking',
      '已是最新版本': 'updates.msg.upToDate',
      '暂无公开更新': 'updates.msg.noReleases',
      '正在下载并校验…': 'updates.msg.downloading',
      '等待新版挂载验证': 'updates.msg.validating',
      '退出 Codex 后将应用更新': 'updates.msg.deferred',
      '更新已应用': 'updates.msg.applied',
      '正在验证新版挂载': 'updates.msg.verifyingMount',
      '更新文件超过大小限制': 'updates.msg.tooLarge',
      '发布签名校验失败': 'updates.msg.signatureInvalid',
      '发布清单无效': 'updates.msg.manifestInvalid',
      '版本号无效': 'updates.msg.versionInvalid',
      '更新包校验失败': 'updates.msg.checksumFailed',
      '更新包内容不完整': 'updates.msg.packageIncomplete',
      '更新包路径无效': 'updates.msg.invalidPath'
    };
    if (Object.hasOwn(directMap, raw)) return t(directMap[raw]);
    let match = raw.match(/^更新服务返回 HTTP (\d+)$/);
    if (match) return t('updates.msg.httpError', { status: match[1] });
    match = raw.match(/^需要 Node\.js ([^\s]+) 或更高版本$/);
    if (match) return t('updates.msg.nodeTooOld', { version: match[1] });
    match = raw.match(/^更新失败，已恢复上一版本：(.+)$/);
    if (match) {
      const reasonMap = {
        '新版在验证完成前退出': 'updates.msg.reasonExited',
        '新版启动或挂载超时': 'updates.msg.reasonTimeout',
        '新版在验证完成前停止': 'updates.msg.reasonStopped'
      };
      const reason = Object.hasOwn(reasonMap, match[1]) ? t(reasonMap[match[1]]) : match[1];
      return t('updates.msg.recovered', { reason });
    }
    return raw;
  }

  function applyDom(root) {
    if (!root?.querySelectorAll) return;
    for (const el of root.querySelectorAll('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n);
    }
    for (const el of root.querySelectorAll('[data-i18n-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    }
    for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    }
    for (const el of root.querySelectorAll('[data-i18n-title]')) {
      el.setAttribute('title', t(el.dataset.i18nTitle));
    }
  }

  const onStorage = event => {
    if (event.key !== storageKey && event.key !== null) return;
    const nextPref = loadPreference();
    const prefChanged = nextPref !== preference;
    preference = nextPref;
    const localeChanged = sync();
    if (prefChanged && !localeChanged) notify();
  };
  const onLanguageChange = () => { sync(); };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', onStorage);
    window.addEventListener('languagechange', onLanguageChange);
  }

  return {
    formatNumericDate(value, precision = 'second') {
      const date = new Date(value);
      const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('/');
      if (precision === 'day') return day;
      return day + ' ' + date.toTimeString().slice(0, precision === 'minute' ? 5 : 8);
    },
    get locale() { return currentLocale; },
    get intlLocale() { return currentLocale === 'ru' ? 'ru-RU' : currentLocale === 'zh-CN' ? 'zh-CN' : 'en-US'; },
    get preference() { return preference; },
    t,
    translateUpdateMessage,
    applyDom,
    sync,
    setHostLocale,
    setPreference,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      listeners.clear();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('languagechange', onLanguageChange);
      }
    }
  };
}
