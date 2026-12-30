import {lineReview} from './line-review.mjs';
import {intake} from './intake.mjs';
import {researchReviews} from './intelligence.mjs';
import {evaluate} from './decisions.mjs';

// Any scheduled coordinator or specialist can supply the same review format.
// No network, model API, agent service or legacy controller is required here.
export function run({feed,reviews=[],records=[],now=new Date(),policy={}}){
 const board=intake(feed,{now});
 const keys=new Set(board.games.flatMap(g=>g.contracts.map(c=>c.key)));
 const intelligence=researchReviews(board,records,{now});
 const combined=[...reviews,...intelligence.reviews];
 const applicable=combined.filter(r=>keys.has(r.selectionKey));
 const report=evaluate(board,applicable,{...policy,now});
 for(const game of report.games){
   const evidence=intelligence.plan.find(p=>p.eventId===game.id);
   // Optional research is isolated from prices, decisions and publication.
   try{
     const groups=lineReview(game,evidence,report.createdAt);
     if(groups.length)evidence.lineReview=groups;
   }catch(error){evidence.lineReviewError=error.message;}
   for(const c of game.contracts){
     const context=evidence.projections?.find(row=>row.selectionKey===c.key);
     if(context)c.projection=context;
     if(c.status==='PENDING_REVIEW'&&c.reason==='Missing exact contract review'){
       if(evidence.missing.length)c.reason='Missing research: '+evidence.missing.join(', ');
       else if(context)c.reason='Score projection only. Need exact-line probability and settlement.';
       else if(evidence.benchmarks.length)c.reason='Historical estimate only. Need validated forecast.';
     }
   }
 }
 const work=report.games.map(g=>({eventId:g.id,home:g.home,away:g.away,start:g.start,
   pending:g.contracts.filter(c=>c.status==='PENDING_REVIEW').map(c=>({selectionKey:c.key,market:c.market,side:c.side,line:c.line,american:c.american,reason:c.reason}))})).filter(g=>g.pending.length);
 return {...report,intelligence:intelligence.plan,work,complete:report.games.length>0&&work.length===0&&report.games.every(g=>!g.unavailable.length),publicationState:'UNISSUED',ignoredReviews:combined.length-applicable.length};
}
