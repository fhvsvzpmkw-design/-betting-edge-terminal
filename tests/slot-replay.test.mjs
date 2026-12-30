import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedAction} from '../tools/slot-handoff.mjs';
import {blobSha} from '../tools/extract-staged-report.mjs';
import {parseReportDocument} from '../tools/report-document-transport.mjs';
const staged=readFileSync('data/history/staging/report-bundle.json');
const bundle=parseReportDocument(staged,'STAGED_REPORT');
const feed=readFileSync('data/live-odds.json');
const selected={run:'1234'};
test('different snapshot can proceed to review',()=>{
 const different=Buffer.concat([feed,Buffer.from(' ')]);
 assert.deepEqual(stagedAction(selected,different,staged),selected);
});
test('a frozen matching snapshot can only wake the publisher after grace',()=>{
 const report=bundle.report;
 const bytes=Buffer.from(JSON.stringify({generatedAt:report.feedGeneratedAt,scheduleMeta:{slot:report.slot,
   operatingDate:report.ts.slice(0,10),canonicalSlot:report.oddsSnapshot.canonicalSlot}}));
 const copy=JSON.parse(JSON.stringify(bundle).replaceAll(report.oddsSnapshot.feedBlobSha,blobSha(bytes)));
 const saved=Buffer.from(JSON.stringify(copy));
 const at=Date.parse(report.ts);
 assert.equal(stagedAction(selected,bytes,saved,at+359999),undefined);
 assert.deepEqual(stagedAction(selected,bytes,saved,at+360000),{expected_bundle:blobSha(saved)});
 copy.state='DRAFT';
 assert.throws(()=>stagedAction(selected,bytes,Buffer.from(JSON.stringify(copy)),at+360000));
});
