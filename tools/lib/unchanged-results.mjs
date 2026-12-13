import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {MAX_INDEX_BYTES} from './results-index-storage.mjs';

// Receipts record each successful pass. Keep the published artifact unchanged
// only when every byte outside its top-level generation clock matches HEAD.
export function preserveUnchangedIndex(file, generatedAt, cwd) {
  if(typeof generatedAt!=='string'||!Number.isFinite(Date.parse(generatedAt))||
    new Date(generatedAt).toISOString()!==generatedAt)return false;
  const fresh=fs.readFileSync(file);
  const token=Buffer.from('"generatedAt":"'+generatedAt+'"');
  const start=fresh.indexOf(token);
  if(start<0||start!==fresh.lastIndexOf(token))return false;
  let prior;
  try{
    prior=execFileSync('git',['cat-file','blob','HEAD:data/history/results-index.json'],
      {cwd,maxBuffer:MAX_INDEX_BYTES,stdio:['ignore','pipe','ignore']});
  }catch{return false;} // First build or standalone export.
  if(fresh.length!==prior.length)return false;
  const i=start+token.length-generatedAt.length-1,j=i+generatedAt.length;
  const old=prior.toString('utf8',i,j);
  if(!Number.isFinite(Date.parse(old))||new Date(old).toISOString()!==old||
     !fresh.subarray(0,i).equals(prior.subarray(0,i))||
     !fresh.subarray(j).equals(prior.subarray(j)))return false;
  fs.writeFileSync(file,prior);
  return true;
}
