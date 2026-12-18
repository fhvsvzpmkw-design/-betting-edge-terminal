// Use the approved stake and remaining limits supplied by the risk owner.
// No bankroll defaults or stake increases. All amounts are integer cents.
const cents=n=>Number.isSafeInteger(n)&&n>=0;
export function allocate(games,risk,now){
 const age=+now-Date.parse(risk?.checkedAt);
 const valid=age>=0&&age<=75*60000&&risk?.cleared===true&&
   [risk.bankrollCents,risk.remainingCents,risk.perBetCents].every(cents)&&
   risk.remainingCents<=risk.bankrollCents&&Array.isArray(risk.openEventIds);
 const used=new Set(valid?risk.openEventIds:[]);
 let total=0;
 const candidates=[];
 for(const game of games){
   const considered=game.contracts.filter(c=>['WAIT','LEAN'].includes(c.status));
   for(const c of considered){
     if(considered.some(d=>d.market===c.market&&d.side!==c.side)){
       c.status='PENDING_REVIEW';
       c.reason='Resolve conflicting sides';
     }else if(c.betEligible)candidates.push({game,c});
   }
 }
 candidates.sort((a,b)=>b.c.conservativeGap-a.c.conservativeGap||a.c.key.localeCompare(b.c.key));
 for(const {game,c} of candidates){
   const approval=valid&&risk.approvals?.[c.key];
   const amount=approval?.stakeCents;
   if(!approval||approval.eventId!==game.id||approval.decimal!==c.decimal||
      approval.observedAt!==c.observedAt||approval.line!==c.line||!(Date.parse(game.start)>+now)||
      !cents(amount)||!amount||amount>risk.perBetCents||amount>risk.remainingCents-total||
      used.has(game.id)){
     c.reason='Stake or exposure clearance unavailable';
     continue;
   }
   used.add(game.id);
   total+=amount;
   c.status='BET';
   c.stakeCents=amount;
   c.reason='Price, research and exposure cleared';
 }
 return total;
}
