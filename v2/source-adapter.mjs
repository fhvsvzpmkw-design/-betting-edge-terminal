export function sourceObservations(board,capture,{now=new Date(),maxAgeMinutes=75}={}){
 if(capture.schema!==1||!Array.isArray(capture.records))throw Error('Invalid source capture');
 const games=new Map(board.games.map(g=>[g.id,g]));
 return capture.records.filter(r=>{
 const g=games.get(r.eventId),at=Date.parse(r.observedAt);
 return g&&r.home===g.home&&r.away===g.away&&Date.parse(r.startTime)===Date.parse(g.start)&&r.sport===g.league&&r.state==='PRE_GAME'&&Number.isFinite(at)&&at<=+now&&+now-at<=maxAgeMinutes*60000&&at<Date.parse(g.start)&&typeof r.url==='string'&&r.url.startsWith('https://')&&r.evidenceRef;
 }).map(r=>({...r,decisionAuthority:false}));
}
