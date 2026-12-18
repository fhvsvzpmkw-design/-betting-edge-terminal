import {pathToFileURL} from 'node:url';
const slots=['06:00','08:00','09:30','15:15','18:15'];
export function dispatch(lane,date,time,{pendingATS=false}={}){
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
   throw Error('Supply the scheduled Vancouver calendar date');
 const day=new Date(date).getUTCDay(),base={version:2,lane,date,time,timezone:'America/Vancouver'};
 const slot=slots.indexOf(time)+1;
 if(lane==='vigscope'&&slot)return {...base,slot,task:slot<3?'Morning':slot<5?'Main':'Late',
   sections:['ACQUIRE_OR_RESUME','V2_RESEARCH','V2_REVIEW','VALIDATE_AND_STAGE','VERIFY_DELIVERY']};
 if(lane==='graham'&&['07:00','11:00','16:00'].includes(time)){
   const sections=[time==='07:00'?(day===2?'WEEK_ROLLOVER':day===0?'SUNDAY_PREGAME':'READINESS'):
     time==='11:00'?(day===2?'TUESDAY_BASELINE':day===0?'SUNDAY_PREGAME_GAPS':'DAILY_REVIEW'):'DELTA_1645'];
   if(time!=='07:00')sections.push('WEEKLY_IF_DUE');
   return {...base,sections,authority:'GRAHAM_SCHEDULED_TASK_AUTHORITY.md',isolated:true};
 }
 if(lane==='results'&&time==='07:15')return {...base,sections:['CARD_GRADING',
   ...(day===2||pendingATS?['GRAHAM_ATS']:[]),'MEAT_DESK','V2_RESEARCH_GRADING_IF_DUE'],
   independentSections:true};
 throw Error('Unknown lane or occurrence');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [lane,date,time,flag]=process.argv.slice(2);
 console.log(JSON.stringify(dispatch(lane,date,time,{pendingATS:flag==='--pending-ats'})));
}
