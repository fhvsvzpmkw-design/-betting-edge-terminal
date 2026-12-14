import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {plannedMainPulse} from './main-schedule.mjs';
import {buildScheduledOddsRunRequest,resolveOddsRunRequest,requestOutputLines} from './odds-run-request.mjs';
import {shouldCollect} from './odds-slot-state.mjs';

const requestPath='data/odds-run-request.json';
const read=p=>JSON.parse(fs.readFileSync(p));
export function due(now,cron=''){
  const opening = cron==='50 14 * * *' || cron==='5 22,1 * * *';
  for(const reportTime of ['08:00','15:15','18:15']){
    const pulse=plannedMainPulse({now,reportTime});
    const minutes=(now-Date.parse(pulse.scheduledAt))/60000-10;
    if(opening && (reportTime==='08:00') !== (cron==='50 14 * * *'))continue;
    if(minutes>=(opening?-10:5) && minutes<=55)return {...pulse,reportTime,minutes};
  }
}
export function reserve({now,cron,previous,feed,history,root=process.cwd()}){
  const lane=due(now,cron);
  if(!lane)return 'no eligible active slot';
  const {operatingDate,canonicalSlot,slot,reportTime}=lane;
  if(history.runs.some(r=>r.date===operatingDate && r.slot===slot))return 'already issued';
  if(previous.operatingDate===operatingDate && previous.canonicalSlot===canonicalSlot)return 'existing attempt owns slot';
  const age=(now-Date.parse(feed.generatedAt))/60000;
  if(!Number.isFinite(age)||age<0)throw Error('Invalid feed clock');
  if(feed.scheduleMeta?.triggerSource==='manual' && age<=75)return 'preserve manual feed';
  if(previous.mode==='manual' && now-Date.parse(previous.requestedAt)<=75*60000)return 'preserve manual attempt';
  const request=buildScheduledOddsRunRequest({now,reportTime});
  const resolved=resolveOddsRunRequest(request,{now});
  const gate=shouldCollect({root,slot:resolved.slot,feed});
  return gate.execute?{request,resolved}:gate.reason;
}
function claim(){
  const now=new Date();
  const decision=reserve({now,cron:process.env.ODDS_CRON,previous:read(requestPath),feed:read('data/live-odds.json'),history:read('run-history.json')});
  if(typeof decision==='string'){
    console.error(decision);
    console.log('should_run=false');
    return;
  }
  // The normal collector and watchdog share one concurrency group. A racing
  // main update rejects this push before any provider is contacted.
  const git=(...args)=>execFileSync('git',args,{stdio:['ignore',2,2]});
  fs.writeFileSync(requestPath,JSON.stringify(decision.request,null,2)+'\n');
  git('add','--',requestPath);
  git('-c','user.name=betting-edge-bot','-c','user.email=actions@users.noreply.github.com',
    'commit','-m','Reserve missed VigScope '+decision.resolved.slot.slotName+' collection','--',requestPath);
  git('push','origin','HEAD:main');
  console.log(requestOutputLines(decision.resolved));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)claim();
