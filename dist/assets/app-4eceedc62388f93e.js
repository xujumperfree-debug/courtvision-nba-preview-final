const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
let lang=query.get('lang')==='en'?'en':'zh', phase=null, team='all', chosen=null, catalog=null;
let lastCheck=0, lastAttempt=0, loading=false, requestId=0, historyRequest=0, failed=false, timer;
const cache=new Map(), phases=['pre','post','archive'];
const tx=(zh,en)=>lang==='en'?en:zh;
const time=t=>new Intl.DateTimeFormat(lang==='zh'?'zh-CN':'en-GB',{timeZone:'Asia/Shanghai',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(Date.parse(t));
const kind=g=>g.phase==='pre'&&Date.parse(g.startAt)<=Date.now()?'archive':g.phase;
const teams=g=>[g.teams.away.abbr,g.teams.home.abbr];
const matches=g=>team==='all'||teams(g).includes(team);
const selected=()=>catalog?.games.find(g=>g.id===chosen);
const old=()=>Date.now()-Date.parse(catalog.publishedAt)>=21600000;
const archiveNote=()=>tx('已到计划开赛时间。以下为赛前存档，实际赛况待赛后更新。','Tipoff time has passed. This is the pregame archive. Final report pending.');
function message(text='',level='info'){
  $('notice').hidden=!text;$('notice').textContent=text;$('notice').dataset.level=level;
}
function labels(){
  document.documentElement.lang=lang==='zh'?'zh-CN':'en';
  $('title').textContent=tx('赛前与赛后','Previews & finals');
  $('edition').textContent=tx('NBA · 北京时间','NBA · BEIJING TIME');
  $('description').textContent=tx('赛前看点 · 先发与伤病 · 分节与技术统计','Matchup notes · Lineups · Injuries · Box scores');
  $('snapshot-note').textContent=tx('每6小时检查，比赛进行时暂缓发布。仅含赛前和赛后资料。','Checked every 6 hours. Publishing pauses during live games. Previews and finals only.');
  $('footer-note').textContent=tx('ESPN / NBA.com · 资料以原收录时间为准，未核实信息保留待定。','ESPN / NBA.com · Original receipt times apply. Unverified information stays pending.');
  $('filter-label').textContent=tx('球队','Team');
  $('back').textContent=tx('返回比赛列表 ↑','Back to games ↑');
  $('refresh').textContent=loading?tx('检查中…','Checking…'):tx('检查更新','Check updates');
  $('refresh').disabled=loading;
  for(const l of ['zh','en'])$(l).setAttribute('aria-pressed',String(lang===l));
  if(!catalog){
    $('updated').textContent=loading?tx('正在读取赛程…','Loading schedule…'):tx('暂未读取到赛程','No schedule loaded');
    return;
  }
  $('updated').dataset.old=String(old());
  $('updated').textContent=(old()?tx('资料已过期 · ','Outdated · '):'')+
    tx('资料截至 ','Data as of ')+time(catalog.publishedAt)+tx(' 北京',' BJ');
}
function syncURL(){
  const u=new URL(location.href);u.searchParams.set('lang',lang);
  if(chosen)u.searchParams.set('game',chosen);else u.searchParams.delete('game');
  u.hash='';history.replaceState(null,'',u);
}
function tabs(){
  const names=[tx('赛前','Preview'),tx('赛后','Final'),tx('赛前存档','Archive')];
  phases.forEach((p,i)=>{
    const n=catalog.games.filter(g=>kind(g)===p&&matches(g)).length;
    $(p).innerHTML=names[i]+' <span>'+n+'</span>';
    $(p).hidden=p==='archive'&&!n;$(p).setAttribute('aria-pressed',String(phase===p));
  });
  const codes=[...new Set(catalog.games.flatMap(teams))].sort();
  $('team').innerHTML='<option value="all">'+tx('全部球队','All teams')+'</option>'+
    codes.map(c=>'<option value="'+c+'">'+c+'</option>').join('');
  $('team').value=team;
}
function list(){
  const games=catalog.games.filter(g=>matches(g)&&kind(g)===phase)
    .sort((a,b)=>(phase==='pre'?1:-1)*(Date.parse(a.startAt)-Date.parse(b.startAt)));
  if(!games.some(g=>g.id===chosen))chosen=games[0]?.id||null;
  tabs();
  $('cards').innerHTML=games.map(g=>{
    const [a,b]=teams(g),post=phase==='post',archive=phase==='archive';
    const status=post?tx('终场','FINAL'):archive?tx('存档','ARCHIVE'):tx('赛前','PREVIEW');
    const bottom=post?g.scores[a]+' – '+g.scores[b]:archive?tx('查看赛前存档','View archive'):tx('查看赛前资料','View preview');
    return '<button class="game-card'+(chosen===g.id?' selected':'')+'" data-game="'+g.id+'" data-kind="'+phase+'" aria-pressed="'+(chosen===g.id)+'">'+
      '<span class="card-top">'+time(g.startAt)+tx(' 北京',' BJ')+'<b>'+status+'</b></span>'+
      '<span class="matchup">'+a+' <small>@</small> '+b+'</span><span class="card-bottom">'+bottom+'<span>↗</span></span></button>';
  }).join('')||'<p class="empty">'+tx('当前筛选下暂无已发布的比赛。','No published games match this filter.')+'</p>';
}
function draw(follow=false,keep=false){
  if(!catalog)return;
  const g=selected(),prev=chosen;
  if(team!=='all'&&!catalog.games.some(matches))team='all';
  if(follow&&g&&matches(g))phase=kind(g);
  else if(!phase||follow&&!catalog.games.some(x=>matches(x)&&kind(x)===phase)){
    phase=phases.find(p=>catalog.games.some(x=>matches(x)&&kind(x)===p))||'pre';
  }
  labels();list();syncURL();
  if(!chosen){++requestId;++historyRequest;$('detail').replaceChildren();$('back').hidden=true;return;}
  if(keep&&prev===chosen&&!failed){
    if(phase==='archive'&&!$('detail').querySelector('[data-archive]')){
      const n=document.createElement('p');n.className='notice';n.dataset.archive='';n.textContent=archiveNote();$('detail').prepend(n);
    }
    return;
  }
  show(chosen);
}
// Reclassify open pages at tipoff without a network timer.
function scheduleBoundary(){
  clearTimeout(timer);
  const at=Date.now(),next=Math.min(Date.parse(catalog.publishedAt)+21600000>at?Date.parse(catalog.publishedAt)+21600000:Infinity,
    ...catalog.games.filter(g=>g.phase==='pre'&&Date.parse(g.startAt)>at).map(g=>Date.parse(g.startAt)));
  if(Number.isFinite(next))timer=setTimeout(()=>{draw(true,true);scheduleBoundary();},Math.min(2147483000,next-at+30));
}
async function json(url){
  const c=new AbortController(),timeout=setTimeout(()=>c.abort(),12000);
  try{
    const r=await fetch(url,{signal:c.signal,cache:url==='/data/index.json'?'no-store':'default',redirect:'error'});
    if(!r.ok)throw Error('fetch failed');
    return await r.json();
  }finally{clearTimeout(timeout);}
}
function validate(x){
  if(x?.version!=='courtvision-static-v2'||!Number.isFinite(Date.parse(x.publishedAt))||
     !Array.isArray(x.games)||!x.games.length||x.games.length>24||new Set(x.games.map(g=>g.id)).size!==x.games.length)throw Error('invalid schedule');
  for(const g of x.games){
    if(!['pre','post'].includes(g.phase)||!/^\d{1,12}$/.test(g.id)||!Number.isFinite(Date.parse(g.startAt))||
       !/^data\/\d+-[a-f0-9]{16}\.json$/.test(g.file)||!g.file.startsWith('data/'+g.id+'-')||
       !teams(g).every(c=>/^[A-Z]{2,3}$/.test(c)&&(g.phase!=='post'||Number.isSafeInteger(g.scores?.[c])&&g.scores[c]>=0)))throw Error('invalid game');
  }
  return x;
}
async function content(file){
  if(cache.has(file))return cache.get(file);
  const row=await json('/'+file);
  const data={};
  for(const l of ['zh','en']){
    if(row.format==='fragments-v1'){
      data[l]=row.parts[l].map(v=>{
        if(typeof v==='string')return v;
        if(!Number.isInteger(v)||typeof row.fragments[v]!=='string')throw Error('invalid fragment');
        return row.fragments[v];
      }).join('');
    }else data[l]=row[l];
    if(typeof data[l]!=='string'||!data[l].length||/<script|\son\w+\s*=|javascript:/i.test(data[l]))throw Error('invalid content');
  }
  if(cache.size>=12)cache.delete(cache.keys().next().value);
  cache.set(file,data);return data;
}
async function show(id,jump=false){
  const g=catalog.games.find(g=>g.id===id);if(!g)return;
  ++historyRequest;const n=++requestId;chosen=id;syncURL();failed=false;
  document.querySelectorAll('[data-game]').forEach(b=>{
    b.classList.toggle('selected',b.dataset.game===id);b.setAttribute('aria-pressed',String(b.dataset.game===id));
  });
  $('back').hidden=false;$('detail').innerHTML='<p class="empty">'+tx('正在读取比赛资料…','Loading game…')+'</p>';
  try{
    const entry=await content(g.file);
    if(n!==requestId)return;
    $('detail').innerHTML=(kind(g)==='archive'?'<p class="notice" data-archive>'+archiveNote()+'</p>':'')+entry[lang];
  }catch{
    if(n!==requestId)return;
    failed=true;
    $('detail').innerHTML='<p class="notice">'+tx('未能读取这场比赛。','Could not load this game.')+' <button class="retry" data-retry>'+tx('重新加载','Try again')+'</button></p>';
  }
  if(jump&&n===requestId){$('detail').focus({preventScroll:true});$('detail').scrollIntoView({block:'start'});}
}
async function load(manual=false){
  if(loading)return;loading=true;lastAttempt=Date.now();labels();message();
  try{
    const next=validate(await json('/data/index.json'));
    if(catalog&&Date.parse(next.publishedAt)<Date.parse(catalog.publishedAt))throw Error('older index');
    const initial=!catalog,unchanged=!initial&&JSON.stringify(catalog)===JSON.stringify(next);
    if(initial)chosen=query.get('game');
    const prev=chosen,before=selected()?.file;
    catalog=next;lastCheck=Date.now();
    const held=selected()?.file;
    if(prev&&!held)phase=null;
    if(unchanged&&!failed){draw(true,true);}
    else draw(true,!!held&&held===before&&!failed);
    scheduleBoundary();
    if(prev&&!held)message(tx('原比赛已不在本版列表，已切换到可查看的场次。','This game is outside the published list. Showing an available game.'));
    else if(manual)message(unchanged?tx('已检查，暂无新版本。','Checked. No new edition yet.'):tx('已载入新版本。','New edition loaded.'));
  }catch{
    message(catalog?tx('检查失败，保留上次资料。请稍后重试。','Update failed. Showing the last available edition.'):tx('赛程读取失败，请点击检查更新重试。','Schedule unavailable. Select Check updates to retry.'),'error');
    if(!catalog)$('detail').replaceChildren();
  }finally{loading=false;labels();}
}
for(const l of ['zh','en'])$(l).onclick=()=>{lang=l;labels();message();if(catalog)draw(true);};
for(const p of phases)$(p).onclick=()=>{if(!catalog)return;phase=p;chosen=null;draw();};
$('team').onchange=e=>{if(!catalog)return;team=e.target.value;chosen=null;draw(true);};
$('cards').onclick=e=>{const b=e.target.closest('[data-game]');if(b)show(b.dataset.game,true);};
$('refresh').onclick=()=>load(true);
$('detail').onclick=async e=>{
 if(e.target.closest('[data-retry]')){await load(true);return;}
 const cup=e.target.closest('[data-cup-tab]');if(cup){
    const root=cup.closest('[data-cup]');
    root.querySelectorAll('[data-cup-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===cup)));
    root.querySelectorAll('[data-cup-table]').forEach(x=>x.hidden=x.dataset.cupTable!==cup.dataset.cupTab);return;
 }
 const h=e.target.closest('[data-h2h-game],[data-h2h-close]');
 if(h){
   const hn=++historyRequest,root=h.closest('[data-h2h]'),slot=root.querySelector('[data-h2h-detail]');
   root.querySelectorAll('[data-h2h-game]').forEach(x=>x.setAttribute('aria-pressed','false'));
   if(h.hasAttribute('data-h2h-close')){slot.replaceChildren();return;}
   const file=catalog.historyFiles?.[chosen+':'+h.dataset.h2hGame],n=requestId;
   if(!/^data\/h-\d+-\d+-[a-f0-9]{16}\.json$/.test(file||''))return;
   slot.textContent=tx('正在读取历史资料…','Loading past meeting…');
   try{
     const entry=await content(file);if(n!==requestId||hn!==historyRequest||!slot.isConnected)return;
     slot.innerHTML=entry[lang];h.setAttribute('aria-pressed','true');
   }catch{if(hn===historyRequest&&slot.isConnected)slot.textContent=tx('读取失败，请再次点击日期。','Could not load. Select the date to retry.');}
   return;
 }
 const b=e.target.closest('[data-quarter-player]');if(!b)return;
 const group=b.closest('.quarter-group'),tpl=group?.closest('.quarter-team')?.querySelector('template[data-history="'+b.dataset.quarterPlayer+'"]');
 const detail=group?.querySelector('.rt-quarter-detail');
 if(tpl&&detail&&tpl.content.firstElementChild){
    detail.replaceWith(tpl.content.cloneNode(true));
    group.querySelectorAll('[data-quarter-player]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
    group.querySelector('.rt-quarter-detail')?.scrollIntoView({block:'nearest'});
 }
};
// Revalidate the small index on return, including restored mobile tabs.
// Coalesce focus, pageshow and visibility events. No background requests.
function resume(){
 if(document.hidden||loading)return;
 const at=Date.now();
 if(catalog&&!failed){draw(true,true);scheduleBoundary();}
 if(at-Math.max(lastCheck,lastAttempt)>=60000)load();
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('pageshow',event=>{if(event.persisted)resume();});
window.addEventListener('focus',resume);
window.addEventListener('online',resume);
labels();load();
