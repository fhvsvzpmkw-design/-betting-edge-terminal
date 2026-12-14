import fs from 'node:fs';
import path from 'node:path';

// A timestamp or a Tuesday is not evidence that a slate finished.
export function verifyFinalSlate({board, facts, effectiveAt}) {
  const invalid = reason => ({state:'UNVERIFIED', reason, gamesVerified:0, gamesExpected:board.games?.length||0});
  if(!Number.isFinite(Date.parse(effectiveAt)) || facts?.schema!==1 || facts.season!==board.season || facts.marketViewed!==false ||
      !Number.isFinite(Date.parse(facts.verifiedAt)) || Date.parse(facts.verifiedAt)>Date.parse(effectiveAt)) return invalid('FINAL_SOURCE_IDENTITY_OR_TIME');
  const weeks=Array.isArray(facts.weeks)?facts.weeks.filter(w=>w?.week===board.week):[];
  if(weeks.length!==1) return invalid('EXACT_FINAL_SLATE_REQUIRED');
  const rows=weeks[0].games;
  if(!Array.isArray(rows)||!board.games?.length||new Set(board.games.map(g=>g.gameKey)).size!==board.games.length||!rows.length||rows.length>board.games.length||rows.some(r=>!r?.gameKey)||new Set(rows.map(g=>g.gameKey)).size!==rows.length) return invalid('EXACT_FINAL_SLATE_REQUIRED');
  for(const row of rows){
    const game=board.games.find(g=>g.gameKey===row.gameKey);
    if(!game)return invalid('EXACT_FINAL_SLATE_REQUIRED');
    if(row.away!==game.away||row.home!==game.home||row.state!=='FINAL'||
        ![row.awayScore,row.homeScore].every(n=>Number.isInteger(n)&&n>=0)||
        !/^https:\/\//.test(row.sourceUrl||'')||!Number.isFinite(Date.parse(game.startTimePacific))||
        Date.parse(row.startTimePacific)!==Date.parse(game.startTimePacific)||
        Date.parse(game.startTimePacific)>=Date.parse(facts.verifiedAt)) return invalid('FINAL_GAME_IDENTITY_OR_SOURCE:'+game.gameKey);
  }
  // Partial snapshots are diagnostic only. Never merge different observations to authorize rollover.
  if(rows.length<board.games.length)return {...invalid('EXACT_FINAL_SLATE_REQUIRED'),
    gamesVerified:rows.length,verifiedAt:facts.verifiedAt};
  return {state:'COMPLETE',gamesVerified:rows.length,gamesExpected:rows.length,verifiedAt:facts.verifiedAt};
}

export function loadFinalSlate({root=process.cwd(),board,effectiveAt=new Date().toISOString()}){
  const directory=path.join(root,'data/walters/nfl',String(board.season));
  const prefix=`week-${String(board.week).padStart(2,'0')}-final-facts-`;
  const candidates=[];
  if(fs.existsSync(directory)) for(const name of fs.readdirSync(directory).filter(n=>n.startsWith(prefix)&&n.endsWith('.json'))){
    const relative=path.relative(root,path.join(directory,name)).replaceAll(path.sep,'/');
    const facts=JSON.parse(fs.readFileSync(path.join(root,relative),'utf8'));
    candidates.push({...verifyFinalSlate({board,facts,effectiveAt}),path:relative});
  }
  candidates.sort((a,b)=>(b.gamesVerified-a.gamesVerified)||(Date.parse(b.verifiedAt||0)-Date.parse(a.verifiedAt||0)));
  return candidates.find(c=>c.state==='COMPLETE')||candidates[0]||{state:'UNVERIFIED',reason:'FINAL_FACTS_NOT_RECORDED',gamesVerified:0,gamesExpected:board.games?.length||0};
}
