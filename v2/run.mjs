import {intake} from './intake.mjs';
import {evaluate} from './decisions.mjs';

// Any scheduled coordinator or specialist can supply the same review format.
// No network, model API, agent service or legacy controller is required here.
export function run({feed,reviews=[],now=new Date(),policy={}}){
 const board=intake(feed,{now});
 const keys=new Set(board.games.flatMap(g=>g.contracts.map(c=>c.key)));
 const applicable=reviews.filter(r=>keys.has(r.selectionKey));
 const report=evaluate(board,applicable,{...policy,now});
 const work=report.games.map(g=>({eventId:g.id,home:g.home,away:g.away,start:g.start,
   pending:g.contracts.filter(c=>c.status==='PENDING_REVIEW').map(c=>({selectionKey:c.key,market:c.market,side:c.side,line:c.line,american:c.american,reason:c.reason}))})).filter(g=>g.pending.length);
 return {...report,work,complete:work.length===0,publicationState:'UNISSUED',ignoredReviews:reviews.length-applicable.length};
}
