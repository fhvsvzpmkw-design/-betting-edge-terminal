#!/usr/bin/env node
// Carry already-validated publication bytes forward only across explicitly
// independent generated UI/analytics outputs. Everything else (including
// history, receipts, ledger, research inputs, game capture, policy and code)
// requires the complete publication checks again.
import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const exact=new Set([
  'data/v2/research.json',
  'data/history/graham-pinnacle-value.json',
  'data/characters/guy-laflame.json',
  'data/characters/guy-laflame/current-edition.json',
  'syndicates/generated/guy-laflame/hotline.html',
  'syndicates/generated/guy-laflame/archive/index.json'
]);
const independent=p=>exact.has(p)||
  /^data\/characters\/guy-laflame\/editions\/\d{4}-\d{2}-\d{2}-blue-line-[0-9a-f]+\.json$/.test(p)||
  /^syndicates\/generated\/guy-laflame\/archive\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}-blue-line-[0-9a-f]+\.html$/.test(p);

export function classifyPublicationRace({root=process.cwd(),base,head}){
  if(![base,head].every(x=>/^[0-9a-f]{40}$/.test(x||'')))throw Error('Exact commit IDs required');
  const ancestor=spawnSync('git',['merge-base','--is-ancestor',base,head],{cwd:root});
  if(ancestor.status!==0)return {safe:false,reason:'HEAD is not a descendant of validated base'};
  const raw=execFileSync('git',['diff','--raw','--no-renames','-z',base,head,'--'],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
  const rows=raw?raw.slice(0,-1).split('\0'):[];
  if(rows.length%2)throw Error('Invalid git diff');
  const changed=[],blocked=[];
  for(let i=0;i<rows.length;i+=2){
    const file=rows[i+1],match=rows[i].match(/^:(\d+) (\d+) [0-9a-f]+ [0-9a-f]+ ([AM])$/);
    changed.push(file);
    // Only plain generated file additions/modifications, never path moves,
    // symlinks, deletions, permission changes or an unknown output.
    if(!match||!independent(file)||match[2]!=='100644'||
      (match[3]==='A'?match[1]!=='000000':match[1]!=='100644'))blocked.push(file);
  }
  return {safe:blocked.length===0,changed,blocked};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const [, ,base,head]=process.argv;
  const result=classifyPublicationRace({base,head});
  console.log(JSON.stringify(result));
  if(!result.safe)process.exitCode=1;
}
