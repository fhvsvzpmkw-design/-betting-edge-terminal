import assert from 'node:assert/strict';

// The dashboard selects the final entry. Finding the expected report anywhere
// in the index would also accept a site that opens on another date.
export function verifySelectedReport(index, expected) {
  assert(expected?.id && expected?.path && expected?.researchFitPath, 'Missing expected issue identity');
  assert.deepEqual(index?.runs?.at(-1), expected, 'Public index differs from latest issued history');
  return expected;
}

// A busy Pages rollout can still be pending at the first retry. Keep checking
// until a build can safely be requested, then never request another in this job.
export function needsBuild({head, main, last}) {
  return !!head && head === main && !!last?.commit && last.commit !== main &&
    ['built','errored'].includes(last.status);
}

/** Scheduled delivery checks are bound to their triggering UTC cron, not
 * whichever Vancouver lane happens to be newest by the time a runner starts. */
export function deliveryCheckOccurrence(cron, now) {
  const clocks = {
    '51 13 * * *': ['13:51', '06:00'],
    '51 15 * * *': ['15:51', '08:00'],
    '21 17 * * *': ['17:21', '09:30'],
    '6 23 * * *': ['23:06', '15:15'],
    '6 2 * * *': ['02:06', '18:15']
  };
  assert(Object.hasOwn(clocks, cron), 'Unknown VigScope delivery schedule');
  const [utc, reportTime] = clocks[cron];
  const today = now.toISOString().slice(0, 10);
  const target = Date.parse(today + 'T' + utc + ':00Z');
  const scheduledCheckAt = new Date(target > now.getTime() ? target - 86400000 : target);
  assert(now - scheduledCheckAt <= 12 * 3600000, 'Scheduled delivery check started more than 12 hours late');
  return {reportTime, scheduledCheckAt};
}

export function verifyScheduledReport(index, expected) {
  assert(expected?.id && expected?.path && expected?.researchFitPath, 'Missing expected issue identity');
  assert.deepEqual(index?.runs?.find(row => row.id === expected.id), expected, 'Scheduled issue differs on public site');
  return expected;
}

// Cloudflare can append its challenge-platform bootstrap just before </body>.
// Compare every application byte and require an exact origin copy as well.
export function verifyRunnerEnvelope(source,origin,served){
  const end=source.lastIndexOf('</body>');
  assert(end>0&&source===origin,'Runner source differs at origin');
  const prefix=source.slice(0,end),suffix=source.slice(end);
  assert(served.startsWith(prefix)&&served.endsWith(suffix),'Public runner application differs');
  const append=served.slice(end,served.length-suffix.length);
  if(!append)return;
  assert(append.length<4096&&append.startsWith('<script>(function(){function c(){var b=a.contentDocument')&&
    append.endsWith('</script>')&&!/[<>]/.test(append.slice(8,-9))&&
    append.includes('window.__CF$cv$params')&&append.includes('/cdn-cgi/challenge-platform/scripts/jsd/main.js'),
    'Unknown public runner insertion');
}

/** Find a single safe retry for the exact staged bundle, including the
 * workflow_dispatch route used by automated recovery. Ignore other bundles.
 * If any matching attempt already succeeded, is active, or was retried,
 * do not launch another publisher. The caller still gates failed steps. */
export function retryablePublisherRun(runs, {issuedAt, expectedBlob, blobAt}) {
  const cutoff=Date.parse(issuedAt);
  if(!Number.isFinite(cutoff)||! /^[a-f0-9]{40}$/i.test(expectedBlob))return null;
  const matching=runs.filter(run=>
    ['push','workflow_dispatch'].includes(run.event)&&
    Date.parse(run.created_at)>=cutoff&&/^[a-f0-9]{40}$/i.test(run.head_sha)&&
    blobAt(run.head_sha)===expectedBlob);
  if(matching.some(run=>run.status!=='completed'||run.conclusion==='success'||run.run_attempt!==1))return null;
  const newest=matching.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)[0];
  return newest&&['failure','timed_out'].includes(newest.conclusion)?newest:null;
}
