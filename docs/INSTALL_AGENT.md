# Руководство по установке и обслуживанию через AI-агента (Agent Install Guide)

Этот документ предназначен для AI-агентов (Codex, Antigravity, Claude Code и др.), помогающих установить, обновить или удалить **Codex Powertools RU** (`https://github.com/notrealstar/codex-powertools`).

## Основные правила

1. **Ноль сторонних зависимостей**: проект использует только стандартную библиотеку Node.js — **`npm install` запускать не нужно**.
2. **Ветка установки**: используйте актуальную ветку `main` репозитория `https://github.com/notrealstar/codex-powertools.git`.
3. **Каталоги исходников и рантайма**: клонируйте репозиторий в постоянный каталог (например, `~/codex-powertools-ru` или `%LOCALAPPDATA%\Programs\codex-powertools-ru`, не во временную папку). Команда `npm run setup` копирует файлы рантайма в:
   - **Windows**: `%LOCALAPPDATA%\Codex Powertools\`
   - **macOS**: `~/Library/Application Support/Codex Powertools/`
4. **Не трогайте пользовательские данные**: не удаляйте и не перезаписывайте `~/.codex` (сессии, `auth.json`, зашифрованные слоты аккаунтов в `~/.codex/powertools/accounts/`).
5. **Не закрывайте Codex без согласия**: не добавляйте `--relaunch` к `npm run setup`, если пользователь явно не попросил перезапустить Codex прямо сейчас.
6. **Команда удаления**: используйте `npm run uninstall`, а не `npm uninstall`.

## 1. Проверка окружения

1. **ОС**:
   - **Windows (`win32`)**: `npm run setup` регистрирует автозапуск пользователя (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run\CodexPowertoolsAgent`) и скрытый фоновый процесс (без прав администратора), автоматически распознавая MSIX (`OpenAI.Codex*` / `OpenAI.ChatGPT*`) и `.exe`.
   - **macOS (`darwin`)**: `npm run setup` регистрирует `LaunchAgent` (`~/Library/LaunchAgents/com.codex-powertools.agent.plist`).
   - **Linux**: фоновый автозапуск `npm run setup` не поддерживается; запустите Codex с флагом CDP и выполните `npm run desktop -- --port 9222`.
2. **Node.js**:
   - Проверьте `node -v`: требуется **Node.js 22+** (для `.jsonl.zst` рекомендуется **22.15+** или **24+**). Если версия ниже 22 — остановитесь и предложите пользователю обновить Node.js.
3. **Целевое приложение**:
   - **Windows**: автоопределение MSIX / `.exe`; при нестандартном пути передайте `-- --app <путь или msix:PackageFamilyName>`.
   - **macOS**: по умолчанию `/Applications/ChatGPT.app`; при другом пути передайте `-- --app <абсолютный путь>`.

## 2. Первичная установка

```sh
git clone https://github.com/notrealstar/codex-powertools.git codex-powertools-ru
cd codex-powertools-ru
npm run setup
```

Дополнительные параметры (передаются после `--`):
- `-- --app <путь или пакет>` — явный путь к приложению или MSIX-пакету.
- `-- --port 9222` — фиксированный порт CDP (по умолчанию `0` — случайный свободный порт на `127.0.0.1`).
- `-- --home /path/to/.codex` — свой каталог данных Codex (если задан `CODEX_HOME`, наследуется автоматически).
- `-- --relaunch` — сразу перезапустить запущенный Codex (только с согласия пользователя).

## 3. Проверка после установки

```sh
cd codex-powertools-ru
npm run status
```

Сообщите пользователю:
- путь к репозиторию и версию (`package.json` + `git rev-parse --short HEAD`);
- состояние фоновой службы и автозапуска;
- состояние процесса Codex и порта CDP;
- если Codex уже был запущен без CDP — напомните перезапустить его один раз (или выполнить `npm run setup -- --relaunch`, когда нет активных задач).

## 4. Обновление

```sh
cd codex-powertools-ru
git pull --ff-only
npm run setup
npm run status
```

## 5. Удаление

```sh
cd codex-powertools-ru
npm run uninstall
npm run status
```

При фиксированном порте CDP можно передать `npm run uninstall -- --port <порт>`, чтобы сразу убрать панель из открытого окна.
