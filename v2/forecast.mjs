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
