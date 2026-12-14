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
