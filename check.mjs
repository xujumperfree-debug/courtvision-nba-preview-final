import {createHash} from 'node:crypto';import fs from 'node:fs';import assert from 'node:assert/strict';import {gzipSync} from 'node:zlib';
const dir=new URL('./dist/',import.meta.url),read=n=>fs.readFileSync(new URL(n,dir));
const index=JSON.parse(read('data/index.json'));assert.equal(index.version,'courtvision-static-v2');assert.equal(index.predictionEnabled,false);assert(index.games.length>0&&index.games.length<=24);assert(Number.isFinite(Date.parse(index.publishedAt)));
function safe(text){
 assert(!/127\.0\.0\.1|localhost|\/Users\/|\/api\/live\/|sourceTimestampMs|clobTokenIds|BEGIN PRIVATE KEY|github_pat_|ghp_|<script|\son\w+\s*=|javascript:/i.test(text),'Unsafe public content');
 assert(!/<a\b[^>]*href="(?!https:\/\/)/i.test(text),'Only existing source links');
}
function content(file){
 const body=read(file);
 assert(file.endsWith('-'+createHash('sha256').update(body).digest('hex').slice(0,16)+'.json'),'File hash mismatch');
 const row=JSON.parse(body);
 if(row.format==='fragments-v1'){
   assert(Array.isArray(row.fragments)&&row.fragments.every(v=>typeof v==='string'));
   for(const l of ['zh','en']){
     assert(Array.isArray(row.parts[l]));
     row[l]=row.parts[l].map(v=>{
       if(typeof v==='string')return v;
       assert(Number.isInteger(v)&&typeof row.fragments[v]==='string');return row.fragments[v];
     }).join('');
   }
 }
 for(const l of ['zh','en']){assert(typeof row[l]==='string'&&row[l]);safe(row[l]);}
 return row;
}
const ids=new Set();let bytes=0;const walk=(base='')=>fs.readdirSync(new URL(base,dir),{withFileTypes:true}).flatMap(d=>d.isDirectory()?walk(base+d.name+'/'):[base+d.name]);
for(const f of walk()){const b=read(f);bytes+=b.length;assert(!/127\.0\.0\.1|localhost|\/Users\/|\/api\/live\/|sourceTimestampMs|clobTokenIds|BEGIN PRIVATE KEY|github_pat_|ghp_/i.test(b.toString()),'Prohibited public payload: '+f);assert(!/\.(?:py|sqlite|env|log|jsonl)$/.test(f));}
assert(bytes<5_000_000,'Total payload cap');
for(const g of index.games){assert(['pre','post'].includes(g.phase));assert(!ids.has(g.id));ids.add(g.id);assert(/^data\/\d+-[a-f0-9]{16}\.json$/.test(g.file));assert(Date.parse(g.observedAt)<=Date.parse(index.publishedAt));assert(g.teams.home.id!==g.teams.away.id);if(g.phase==='pre'){assert(Date.parse(g.startAt)>Date.parse(index.publishedAt));assert.equal(g.scores,null);}else for(const t of Object.values(g.teams)){assert(Number.isInteger(g.scores[t.abbr])&&g.scores[t.abbr]>=0);}
 const b=read(g.file);assert(gzipSync(b).length<130_000,'Per-game compressed cap');assert(g.file.startsWith('data/'+g.id+'-'));const h=content(g.file);for(const l of ['zh','en']){assert(h[l].includes(g.teams.home.abbr)&&h[l].includes(g.teams.away.abbr));assert(!/<script|onerror=|onload=/i.test(h[l]));assert(!/<a\b[^>]*href="(?!https:\/\/)/i.test(h[l]),'Only existing source links');}}
const shell=read('index.html').toString();const appPath=shell.match(/src="\/(assets\/app-[a-f0-9]{16}\.js)"/)[1];const app=read(appPath).toString();
for(const file of Object.values(index.historyFiles||{})){assert(/^data\/h-\d+-\d+-[a-f0-9]{16}\.json$/.test(file));const h=content(file);for(const l of ['zh','en'])assert(h[l].includes('rt-h2h-detail'));}
const files=new Set(['index.html','data/index.json',...index.games.map(g=>g.file),...Object.values(index.historyFiles||{})]);
for(const [,file] of shell.matchAll(/(?:href|src)="\/(assets\/[a-z.-]+-[a-f0-9]{16}\.(?:css|js))"/g)){
 const h=createHash('sha256').update(read(file)).digest('hex').slice(0,16);assert(file.includes('-'+h+'.'));files.add(file);
}
assert.deepEqual(new Set(walk()),files,'Only referenced public files may be released');
assert.equal(index.updatePolicy.intervalHours,6);assert.equal(index.updatePolicy.nonLiveOnly,true);assert(!/setInterval|WebSocket|EventSource/.test(app));assert(!/https?:/.test(app));assert(app.includes('60000'));console.log(JSON.stringify({passed:true,games:ids.size,totalBytes:bytes,noLive:true,noSourceRequests:true,noPolling:true}));
