import {appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {confirmWindowsRestart, discoverWindowsCodexTarget, listWindowsCodexProcesses, restartConfirmedWindowsApps} from './win32.mjs';

const log=stage=>appendFileSync(join(process.env.LOCALAPPDATA,'Codex Powertools','logs','agent.log'),
  '['+new Date().toISOString()+'] [recovery] '+stage+'\n');
async function recover() {
  const target=await discoverWindowsCodexTarget('msix:OpenAI.Codex_2p2nqsd0c76g0');
  if (!target?.executablePath) return log('target missing');
  const apps=await listWindowsCodexProcesses(target);
  if (!apps.length) return log('no running app');
  log('confirm '+apps.length);
  if (!await confirmWindowsRestart('Сейчас открыто экземпляров ChatGPT – '+apps.length,'1 с Powertools',undefined,true)) return log('cancelled');
  const ok=await restartConfirmedWindowsApps(apps,target,'0',log);
  log(ok?'launched':'aborted');
}
recover().catch(()=>log('failed'));
