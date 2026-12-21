import {pathToFileURL} from 'node:url';
import {due} from './slot-watchdog.mjs';
export function verify(time,now=new Date()){
  const check=new Date(time);
  const lane=due(now), intended=Number.isFinite(+check)&&due(check);
  if(!lane||!intended||check.toISOString()!==time||![5,12,37].includes(intended.minutes)||
     now<check||now-check>15*60000||lane.canonicalSlot!==intended.canonicalSlot||
     lane.operatingDate!==intended.operatingDate)throw Error('Invalid or expired backup check');
  return lane;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)verify(process.env.CHECK_TIME);
