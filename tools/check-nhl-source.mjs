// Transport and fixture diagnostics only. No odds, predictions or reporting evidence.
import assert from 'node:assert/strict';
import {nhlReader} from './slot-opinions.mjs';
const reader=nhlReader();
export async function checkNhlSource(game,get=reader,now=Date.now()){
 const id=String(game.sourceGameId),start=Date.parse(game.startTime);
 assert(game.sport==='NHL'&&/^\d{10}$/.test(id)&&start>now,'Upcoming NHL fixture required');
 const end=Math.min(now+90000,start);
 const box=await get('https://api-web.nhle.com/v1/gamecenter/'+id+'/boxscore',end);
 assert(String(box.id)===id&&Date.parse(box.startTimeUTC)===start&&['FUT','PRE'].includes(box.gameState),'NHL fixture changed');
 for(const [role,key] of [['awayTeam','roadTeamCode'],['homeTeam','homeTeamCode']]){
   const code=box[role]?.abbrev;
   assert(/^[A-Z]{3}$/.test(code)&&code===game.sourceValues?.[key],'NHL club changed');
   const roster=await get('https://api-web.nhle.com/v1/roster/'+code+'/current',end);
   assert(roster.goalies?.some(p=>p.firstName?.default&&p.lastName?.default),'No named goalies returned');
 }
 return 'Gamecenter and both rosters reachable. Starting goalies not evaluated.';
}
