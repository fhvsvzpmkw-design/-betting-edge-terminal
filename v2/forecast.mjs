// Only paired, same-snapshot, no-draw forecasts can inform a moneyline.
// Neither provider establishes independence from bookmaker prices.
export function moneyline(game, rows) {
 const provider={NBA:'espn',NHL:'moneypuck'}[game.league];
 if(!provider)return [];
 const candidates=rows.filter(r=>r.eventId===game.id && r.sourceId===provider &&
   r.kind==='OUTCOME_PROBABILITY' && r.marketDetail==='full_game_moneyline' &&
   r.period==='FULL_GAME' && r.line===null && r.probabilityBasis==='UNCONDITIONAL' &&
   r.settlement?.includesOvertime===true && r.settlement.pushRule==='NO_PUSH' &&
   r.pushProbability===0 && Number.isFinite(r.probability) && r.probability>0 && r.probability<1 &&
   ['home','away'].includes(r.side) && r.evidenceRef &&
   (provider==='espn' ? r.modelFamily==='ESPN_MATCHUP_PREDICTOR' && /^https:\/\/(www\.espn\.com|site\.api\.espn\.com)\//.test(r.url)
    : r.modelFamily==='MONEYPUCK' && /^https:\/\/moneypuck\.com\//.test(r.url)));
 const [a,b]=candidates;
 if(candidates.length!==2 || a.side===b.side || a.observedAt!==b.observedAt ||
    a.evidenceRef!==b.evidenceRef || a.url!==b.url || Math.abs(a.probability+b.probability-1)>1e-6)return [];
 return game.contracts.filter(c=>c.market==='ml' && c.line===null).map(c=>{
   const row=candidates.find(r=>r.side===c.side);
   const rationale=(provider==='espn'?'ESPN matchup predictor':'MoneyPuck (includes market input)')+
     ' gives '+game[c.side]+' a '+(100*row.probability).toFixed(1)+'% win probability including overtime.';
   return {selectionKey:c.key,probability:row.probability,checkedAt:row.observedAt,
     independentForecastConfirmed:false,rationale,forecastSource:{url:row.url,checkedAt:row.observedAt,
     finding:rationale,evidenceRef:row.evidenceRef}};
 });
}

// Native point/goal comparisons only. These do not estimate win or push odds.
export function projectionContext(game,rows){
 if(!['NBA','NHL'].includes(game.league))return [];
 const url='https://betbetter.world/predicted-scores/'+game.league.toLowerCase();
 const candidates=rows.filter(r=>r.eventId===game.id&&r.sourceId==='bet_better'&&
   r.modelFamily==='BET_BETTER'&&r.kind==='SCORE_CONTEXT'&&r.period==='FULL_GAME'&&
   r.url===url&&r.evidenceRef&&r.line===null);
 return game.contracts.flatMap(c=>{
   if(!['spread','totals'].includes(c.market)||!Number.isFinite(c.line))return [];
   const total=c.market==='totals';
   const detail=total?'full_game_primary_total':game.league==='NHL'?'full_game_primary_puck_line':'full_game_primary_spread';
   const matches=candidates.filter(r=>r.marketDetail===detail&&r.side===(total?'over':'home'));
   if(matches.length!==1)return [];
   const r=matches[0],n=total?r.projection?.total:r.projection?.homeSpread;
   if(!Number.isFinite(n)||(total&&n<=0))return [];
   const projectedLine=c.side==='away'?-n:n;
   const difference=total?(n-c.line)*(c.side==='over'?1:-1):c.line-projectedLine;
   return [{selectionKey:c.key,line:c.line,projectedLine,difference:Number(difference.toFixed(4)),
     units:game.league==='NHL'?'goals':'points',observedAt:r.observedAt,url:r.url,
     evidenceRef:r.evidenceRef,attribution:r.attribution,licence:r.licence,
     interpretation:'Positive difference favors this side before price. Cover and refund probabilities unavailable.',
     decisionAuthority:false}];
 });
}

// nfelo includes market information. Accept both sides together at the published handicap only.
export function nflSpread(game,rows){
 if(game.league!=='NFL')return [];
 const contracts=game.contracts.filter(c=>c.market==='spread');
 if(contracts.length!==2||!contracts.every(c=>Number.isFinite(c.line)&&Number.isInteger(c.line*2)&&!Number.isInteger(c.line)))return [];
 const pair=contracts.map(c=>rows.filter(r=>r.eventId===game.id&&r.sourceId==='nfelo'&&
   r.modelFamily==='NFELO'&&r.url==='https://www.nfeloapp.com/games'&&r.evidenceRef&&
   r.kind==='OUTCOME_PROBABILITY'&&r.marketDetail==='full_game_primary_spread'&&r.period==='FULL_GAME'&&
   r.side===c.side&&r.line===c.line&&r.sourceField==='nfelo_'+c.side+'_cover_prob_close'&&
   r.probabilityBasis==='UNCONDITIONAL'&&r.settlement?.includesOvertime===true&&
   r.settlement.pushRule==='NO_PUSH'&&r.pushProbability===0&&Number.isFinite(r.probability)&&
   r.probability>0&&r.probability<1&&Number.isFinite(Date.parse(r.observedAt))));
 if(pair.some(a=>a.length!==1))return [];
 const [[a],[b]]=pair;
 if(a.side===b.side||a.line!==-b.line||a.evidenceRef!==b.evidenceRef||a.observedAt!==b.observedAt||
   Math.abs(a.probability+b.probability-1)>1e-6)return [];
 return contracts.map((c,i)=>{
   const [r]=pair[i];
   const rationale='nfelo (includes market input) estimates a '+(100*r.probability).toFixed(1)+
     '% chance that '+game[c.side]+' covers '+(c.line>0?'+':'')+c.line+'.';
   return {selectionKey:c.key,probability:r.probability,checkedAt:r.observedAt,rationale,
     independentForecastConfirmed:false,forecastSource:{url:r.url,checkedAt:r.observedAt,finding:rationale,evidenceRef:r.evidenceRef}};
 });
}
