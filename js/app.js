/* clickjacking: niet in een frame van een andere site tonen */
try{if(window.top!==window.self)window.top.location=window.self.location}catch(e){document.documentElement.innerHTML=''}
let D={entries:[],categories:[],series:[],startBalance:0},cur=new Date(),view='entries',lastView='entries',editId=null,ftype='Expense',fcat='',lim=200;
cur=new Date(cur.getFullYear(),cur.getMonth(),1);
let pendingNew=/[?&]nieuw=1/.test(location.search);/* komt van de snelkoppeling 'Nieuwe transactie' */
if(pendingNew)try{history.replaceState(history.state,'',location.pathname)}catch(e){}
const S={q:'',from:'',to:'',cats:new Set()};
const MN=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
const $=id=>document.getElementById(id);
const eur=n=>'€\u00a0'+n.toLocaleString('nl-BE',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const fmt=d=>d.split('-').reverse().join('/');
const cat=n=>D.categories.find(c=>c.name===n)||{type:'Expense',color:'#888'};
const inv=()=>(D.settings&&D.settings.investCat)||'Beleggen';/* naam van de beleggingscategorie */
const svc=e=>cat(e.category).type==='Saving';/* transactie in een spaarcategorie */
const sgn=e=>svc(e)?0:(typ(e)==='Income'?1:typ(e)==='Saving'?0:-1);/* alles in een spaarcategorie en elke 'sparen' telt niet mee in het saldo */
const isBel=e=>sgn(e)<0&&e.category===inv();/* belegging: gaat van het saldo af, maar is geen uitgave */
const isExp=e=>sgn(e)<0&&!isBel(e);
const soort=e=>isBel(e)?'Belegging':SRT[typ(e)];
const kind=c=>c.type==='Saving'?'Saving':'General';/* gewone of spaarcategorie */
const forType=(t,keep)=>{const ok=c=>!c.archived||c.name===keep;return[...D.categories.filter(c=>kind(c)==='General'&&ok(c)),...D.categories.filter(c=>kind(c)==='Saving'&&ok(c))]};/* gearchiveerde categorieën staan niet in de keuzelijst, tenzij ze al gekozen zijn *//* elke categorie mag voor uitgave, inkomst en sparen */
const key=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const todayStr=()=>{const d=new Date();return key(d)+'-'+String(d.getDate()).padStart(2,'0')};
const dot=n=>`<div class="dot" style="background:${cat(n).color};color:${ink(cat(n).color)}">${esc((n||'?')[0])}</div>`;
const typ=e=>svc(e)?'Saving':(e.type||cat(e.category).type);/* alles in een spaarcategorie is spaargeld; anders staat het type op de transactie */
const vc=e=>({Income:'pos',Saving:'sav'}[typ(e)]||'neg');
const sums=l=>{const m={};l.forEach(e=>m[e.category]=(m[e.category]||0)+e.amount);return m};
/* korte bevestiging onderaan, verdwijnt vanzelf */
let toastT=null;
function toast(m){const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),2200)}
/* ---------- meerdere transacties selecteren ---------- */
let selMode=false;const sel=new Set();
function selReset(){selMode=false;sel.clear();document.body.classList.remove('selmode')}
function selStart(){selMode=true;sel.clear();document.body.classList.add('selmode');updateSelBar();render()}
function selStop(){selReset();render()}
function updateSelBar(){$('selcnt').innerHTML='<b>'+sel.size+'</b><small> geselecteerd</small>'}
function toggleSel(id,on){const add=on===undefined?!sel.has(id):on;add?sel.add(id):sel.delete(id);
  document.querySelectorAll('.item[data-id]').forEach(el=>{if(el.dataset.id===id)el.classList.toggle('sel',add)});updateSelBar()}
function selAll(){
  const ids=view==='search'?filtered().map(e=>e.id):D.entries.filter(e=>e.date.startsWith(key(cur))).map(e=>e.id);
  const all=ids.length&&ids.every(i=>sel.has(i));ids.forEach(i=>all?sel.delete(i):sel.add(i));updateSelBar();render()}
/* categorie van alle geselecteerde transacties wijzigen (elke transactie wordt een gewone wijziging in de wachtrij) */
async function selCat(){
  const list=[...sel].map(id=>D.entries.find(e=>e.id===id)).filter(Boolean);
  if(!list.length){alert('Selecteer eerst een of meer transacties');return}
  const name=await ask(`${list.length} ${list.length===1?'transactie':'transacties'}: kies de nieuwe categorie`,forType().map(c=>({label:c.name,v:c.name,bg:c.color,fg:ink(c.color)})));
  if(!name)return;
  const todo=list.filter(e=>e.category!==name);
  if(!todo.length){alert('Alle geselecteerde transacties staan al in deze categorie');return}
  const rec=todo.filter(e=>e.seriesId).length;
  const ok=await ask(`${todo.length} ${todo.length===1?'transactie':'transacties'} verplaatsen naar “${name}”?${rec?' Bij herhalende transacties geldt dit enkel voor de gekozen keer.':''}`,[{label:'Ja, verplaats',v:1,cls:'pri'}]);
  if(!ok)return;
  const toSav=isSavCat(name);
  actMany(todo.map(e=>{let t=e.type||typ(e);if(toSav)t='Saving';else if(t==='Saving'&&isSavCat(e.category))t='Expense';
    return['saveEntry',[{id:e.id,title:e.title,category:name,type:t,amount:e.amount,date:e.date,repeat:'none',sid:uid(),newId:uid()},'one']]}),selStop)}
/* alle geselecteerde transacties verwijderen (bij een herhalende transactie enkel de gekozen keer) */
async function selDel(){
  const list=[...sel].map(id=>D.entries.find(e=>e.id===id)).filter(Boolean);
  if(!list.length){alert('Selecteer eerst een of meer transacties');return}
  const rec=list.filter(e=>e.seriesId).length;
  const ok=await ask(`${list.length} ${list.length===1?'transactie':'transacties'} definitief verwijderen?${rec?' Bij herhalende transacties verdwijnt enkel de gekozen keer.':''}`,[{label:'Ja, verwijder',v:1,cls:'dng'}]);
  if(!ok)return;
  actMany(list.map(e=>['deleteEntry',[e.id,'one']]),selStop)}
const item=(e,sd)=>`<div class="item${selMode&&sel.has(e.id)?' sel':''}" data-id="${esc(e.id)}">${dot(e.category)}<div class="t"><b>${esc(e.title)}${e.seriesId?' <span class="rep">↻</span>':''}</b><span>${sd?esc(fmt(e.date))+' · ':''}${esc(e.category)}</span></div><div class="val ${vc(e)}">${typ(e)==='Income'?'+':typ(e)==='Saving'?'':'−'}${eur(e.amount)}</div></div>`;

/* tik op een transactie (geen inline onclick met data uit de sheet) */
let lpT=null,heldItem=false,lpX=0,lpY=0;/* lang indrukken op een transactie start het selecteren */
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('.item[data-id]');if(!t)return;
  if(heldItem){heldItem=false;return}
  if(selMode)toggleSel(t.dataset.id);else viewEntry(t.dataset.id)});
document.addEventListener('pointerdown',e=>{const t=e.target.closest&&e.target.closest('.item[data-id]');if(!t||e.button>0||view==='drill')return;
  heldItem=false;clearTimeout(lpT);lpX=e.clientX;lpY=e.clientY;const id=t.dataset.id;
  lpT=setTimeout(()=>{heldItem=true;if(navigator.vibrate)navigator.vibrate(12);if(!selMode)selStart();toggleSel(id,true)},500)});
['pointerup','pointercancel'].forEach(v=>document.addEventListener(v,()=>clearTimeout(lpT)));
document.addEventListener('pointermove',e=>{if(lpT&&(Math.abs(e.clientX-lpX)>10||Math.abs(e.clientY-lpY)>10))clearTimeout(lpT)});

/* fouten zichtbaar tonen (anders blijft het scherm gewoon leeg) */
function showErr(m){const b=$('v-entries');if(b)b.innerHTML='<div class="card" style="color:var(--neg);word-break:break-word"><b>Er ging iets mis</b><br>'+esc(m)+'</div>'}
window.addEventListener('error',e=>showErr((e.message||'Onbekende fout')+(e.lineno?' (regel '+e.lineno+')':'')));
window.addEventListener('unhandledrejection',e=>showErr((e.reason&&e.reason.message)||String(e.reason)));
/* server */
function call(fn,args,done){
  document.body.classList.add('busy');
  api(fn,args).then(d=>{document.body.classList.remove('busy');if(!d||!d.entries){showErr('Geen gegevens ontvangen van de server (leeg antwoord).');return}saveCache(d);D=fixD(d);applyPending();if(done)done();render()},
    e=>{document.body.classList.remove('busy');if(e&&e.auth)return;showErr(e&&e.message||String(e));alert(e&&e.message||e)})}
function load(){call('getAll',[])}

/* navigatie */
let ry=new Date().getFullYear();/* jaar dat het rapport toont */
const atNow=()=>view==='report'?ry>=new Date().getFullYear():key(cur)>=key(new Date());
/* oudste datum met gegevens: verder terug bladeren kan niet */
const firstDate=()=>D.entries.reduce((m,e)=>e.date&&e.date<m?e.date:m,todayStr());
const atFirst=()=>view==='report'?ry<=+firstDate().slice(0,4):key(cur)<=firstDate().slice(0,7);
function goFirst(){const[y,m]=firstDate().split('-').map(Number);if(view==='report')ry=y;else cur=new Date(y,m-1,1);render()}
function mv(n){if(n>0&&atNow()||n<0&&atFirst())return;if(view==='report')ry+=n;else cur=new Date(cur.getFullYear(),cur.getMonth()+n,1);render()}
function goNow(){const d=new Date();if(view==='report')ry=d.getFullYear();else cur=new Date(d.getFullYear(),d.getMonth(),1);render()}
function tab(t){selReset();if(t==='report'&&view!=='report')ry=cur.getFullYear();view=t;show()}
/* pijl lang indrukken: links naar de oudste gegevens, rechts terug naar nu */
[['pv',goFirst],['nx',goNow]].forEach(([id,go])=>{const b=$(id);let t=null,held=false;const stop=()=>clearTimeout(t);
  b.addEventListener('pointerdown',()=>{held=false;stop();if(b.disabled)return;t=setTimeout(()=>{held=true;if(navigator.vibrate)navigator.vibrate(12);go()},500)});
  ['pointerup','pointerleave','pointercancel'].forEach(v=>b.addEventListener(v,stop));
  b.addEventListener('click',e=>{if(held){held=false;e.stopImmediatePropagation();e.preventDefault()}},true);
  b.addEventListener('contextmenu',e=>e.preventDefault())});
function toggleSearch(){selReset();if(view==='search'){view=lastView}else{lastView=view;view='search';drawSChips()}show()}
function show(){
  ['entries','cats','report','search','drill'].forEach(x=>$('v-'+x).classList.toggle('hide',x!==view));
  ['entries','cats','report'].forEach(x=>$('b-'+x).classList.toggle('on',x===(view==='drill'?'cats':view)));
  const s=view==='search'||view==='drill';$('stitle').textContent=view==='drill'&&DR?DR.title:'Zoeken';$('hero').classList.toggle('hide',s);$('pill').classList.toggle('hide',s);$('top').classList.toggle('hide',!s);
  render();navSync()}

/* nieuwste bovenaan: eerst op datum, en bij dezelfde datum op het moment van aanmaken (e.created, in ms).
   Oudere transacties zonder aanmaaktijd gelden als ouder en blijven onderling in de volgorde van de Sheet (laatste rij eerst). */
function byNew(list){const ix=new Map(D.entries.map((e,i)=>[e,i])),c=e=>Number(e.created)||0;
  return list.sort((a,b)=>b.date.localeCompare(a.date)||c(b)-c(a)||(ix.get(b)||0)-(ix.get(a)||0))}
/* weergave */
function render(){
  fixD(D);
  const k=key(cur),month=byNew(D.entries.filter(e=>e.date.startsWith(k)));
  const rep=view==='report',per=rep?D.entries.filter(e=>e.date.startsWith(ry+'-')):month;/* bovenaan: maand, of jaar bij het rapport */
  const inc=per.filter(e=>sgn(e)>0).reduce((s,e)=>s+e.amount,0),bel=per.filter(isBel).reduce((s,e)=>s+e.amount,0),exp=per.filter(isExp).reduce((s,e)=>s+e.amount,0),sv=per.filter(e=>typ(e)==='Saving').reduce((s,e)=>s+e.amount,0);
  $('mn').textContent=rep?ry:MN[cur.getMonth()]+' '+cur.getFullYear();$('nx').disabled=atNow();$('pv').disabled=atFirst();
  $('inc').textContent=num(inc);$('exp').textContent=num(exp);$('bel').textContent=num(bel);$('sv').textContent=num(sv);fitAmts();/* zonder €-teken: zo blijven de cijfers groter */
  if(view==='entries')entries(month);if(view==='cats')cats(month);if(view==='report')report();if(view==='search')runSearch();if(view==='drill'&&DR)drillView();
  if(pendingNew&&D.categories.length&&!document.body.classList.contains('open')){pendingNew=false;openForm()}
  navSync()}
function entries(month){
  let h='',last='';
  const rec=month.filter(e=>e.seriesId),norm=month.filter(e=>!e.seriesId);
  const dp={},dm={};norm.forEach(e=>{const g=sgn(e);if(g>0)dp[e.date]=(dp[e.date]||0)+e.amount;else if(g<0)dm[e.date]=(dm[e.date]||0)+e.amount});/* per dag apart: wat erbij kwam (+) en wat eraf ging (−); spaargeld telt niet mee */
  norm.forEach(e=>{if(e.date!==last){last=e.date;const[,m,d]=e.date.split('-'),pr=[];
    if(dp[e.date])pr.push(`<span class="pos">${eur(dp[e.date])}</span>`);if(dm[e.date])pr.push(`<span class="neg">${eur(dm[e.date])}</span>`);
    h+=`<div class="day">${+d} ${MN[+m-1]}${pr.length?`<small>${pr.join('')}</small>`:''}</div>`}h+=item(e)});
  if(rec.length){
    const net=rec.reduce((s,e)=>s+sgn(e)*e.amount,0);
    h+=`<div class="rhead"><span>Herhalende kosten</span><b class="${net>0?'pos':net<0?'neg':''}">${net<0?'−':net>0?'+':''}${eur(Math.abs(net))}</b></div>`+[...rec].sort((x,y)=>(x.category===inv())-(y.category===inv())).map(e=>item(e,true)).join('');/* beleggen onderaan */
  }
  $('v-entries').innerHTML=h||'<div class="empty">Nog geen transacties deze maand</div>';
}
function rows(l,type,kind){
  const m=sums(l),cs=D.categories.filter(c=>m[c.name]).sort((a,b)=>m[b.name]-m[a.name]),tot=cs.reduce((s,c)=>s+m[c.name],0);
  return{cs,m,tot,html:cs.map(c=>`<div class="crow"${kind?` data-cat="${esc(c.name)}" data-kind="${kind}"`:''}><div class="h"><span>${esc(c.name)}</span><span>${eur(m[c.name])}</span></div><div class="bar"><i style="width:${m[c.name]/tot*100}%;background:${c.color}"></i></div></div>`).join('')}
}
function donut(r){
  if(!r.tot)return'<div class="empty">Geen gegevens</div>';
  let a=0;const g=r.cs.map(c=>{const s=a;a+=r.m[c.name]/r.tot*100;return`${c.color} ${s}% ${a}%`}).join(',');
  return`<div class="donut"><div class="ring" style="background:conic-gradient(${g})"><i>${eur(r.tot).replace(',00','')}</i></div>
  <div class="leg">${r.cs.slice(0,5).map(c=>`<div><em style="background:${c.color}"></em>${esc(c.name)}<b>${Math.round(r.m[c.name]/r.tot*100)}%</b></div>`).join('')}</div></div>`
}
function cats(month){
  const b=rows(month.filter(isBel),'Expense','bel'),e=rows(month.filter(isExp),'Expense','exp'),i=rows(month.filter(x=>sgn(x)>0),'Income','inc'),s=rows(month.filter(x=>typ(x)==='Saving'),'Saving','sav');
  $('v-cats').innerHTML=`<div class="card"><h3>Uitgaven</h3>${donut(e)}</div><div class="card"><h3>Per categorie</h3>${e.html||'<div class="empty">—</div>'}</div>
  ${b.tot?`<div class="card"><h3>Beleggingen</h3>${b.html}</div>`:''}${s.tot?`<div class="card"><h3>Spaargeld</h3>${s.html}</div>`:''}${i.tot?`<div class="card"><h3>Inkomsten</h3>${i.html}</div>`:''}
  <div class="card"><h3>Categorieën beheren</h3>${manage()}<button class="more" onclick="openCat()">+ Nieuwe categorie</button></div>`;
}
/* doorklikken: tik op een categorie in Categorieën en zie de transacties van die maand (zoekweergave, vooraf ingevuld) */
let DR=null;/* {name,kind,title}: de categorie waarop je doorklikte */
function drill(name,kind){
  selReset();DR={name,kind,title:name+' · '+MN[cur.getMonth()]+' '+cur.getFullYear()};
  lastView=view;view='drill';show()}
function closeDrill(){view=lastView==='drill'?'cats':lastView;show()}
function closeTop(){view==='drill'?closeDrill():toggleSearch()}
function drillView(){
  const l=byNew(D.entries.filter(e=>e.date.startsWith(key(cur))&&e.category===DR.name&&kindOf(e)===DR.kind)),tot=l.reduce((s,e)=>s+e.amount,0);
  $('v-drill').innerHTML=`<div class="day">${l.length} ${l.length===1?'transactie':'transacties'} · totaal ${eur(tot)}</div>`+l.map(e=>item(e,true)).join('')+(l.length?'':'<div class="empty">Geen transacties</div>')}
$('v-cats').addEventListener('click',e=>{const r=e.target.closest('.crow[data-cat]');if(r)drill(r.dataset.cat,r.dataset.kind)});
function manage(){
  const G=[['General','Categorieën'],['Saving','Sparen']];
  return G.map(([t,l])=>{
    const L=D.categories.map((c,i)=>[c,i]).filter(x=>kind(x[0])===t&&!x[0].archived);if(!L.length)return'';
    return `<div class="mgrp" data-t="${t}"><div class="day" style="height:0;margin:0;padding:0;overflow:hidden"></div>`+L.map(([c,i])=>`<div class="item citem" data-n="${esc(c.name)}" style="box-shadow:none;padding:8px 4px;margin:0" onclick="openCat(${i})">${dot(c.name)}<div class="t"><b>${esc(c.name)}</b></div><span style="color:var(--mut);font-size:20px">›</span></div>`).join('')+`</div>`}).join('')+archList()}
function archList(){
  const A=D.categories.map((c,i)=>[c,i]).filter(x=>x[0].archived);if(!A.length)return'';
  return `<div class="day" style="margin-top:22px">Gearchiveerd</div>`+A.map(([c,i])=>`<div class="item aitem" style="box-shadow:none;padding:8px 4px;margin:0;opacity:.75" onclick="openCat(${i})">${dot(c.name)}<div class="t"><b>${esc(c.name)}</b></div><span style="color:var(--mut);font-size:20px">›</span></div>`).join('')}
/* categorieën verslepen: lang indrukken, dan slepen; enkel binnen de eigen groep */
let dr=null,sup=false;
function applyOrder(t,names){
  const pos=[];D.categories.forEach((c,i)=>{if(kind(c)===t&&!c.archived)pos.push(i)});
  const by=Object.fromEntries(D.categories.map(c=>[c.name,c])),copy=D.categories.slice();
  pos.forEach((p,k)=>copy[p]=by[names[k]]);D.categories=copy}
function upd(){
  const st=dr;if(!st||!st.on)return;
  const el=st.el,g=el.parentElement,y=st.last;
  el.style.transform='';
  const sib=[...g.querySelectorAll('.citem')].filter(x=>x!==el);
  const nxt=sib.find(x=>{const r=x.getBoundingClientRect();return y<r.top+r.height/2});
  if(nxt){if(el.nextElementSibling!==nxt)g.insertBefore(el,nxt)}else if(g.lastElementChild!==el)g.appendChild(el);
  const r=el.getBoundingClientRect(),gr=g.getBoundingClientRect(),hd=g.querySelector('.day').getBoundingClientRect();
  const top=Math.min(Math.max(y-st.grab,hd.bottom),gr.bottom-r.height);
  el.style.transform=`translateY(${top-r.top}px) scale(1.02)`}
function startDrag(st){
  st.on=true;const r=st.el.getBoundingClientRect();st.grab=st.last-r.top;
  st.el.classList.add('dragging');document.body.classList.add('dragmode');
  if(navigator.vibrate)navigator.vibrate(12);
  st.iv=setInterval(()=>{if(st.last<90)window.scrollBy(0,-12);else if(st.last>innerHeight-130)window.scrollBy(0,12);upd()},16);upd()}
function endDrag(st){
  clearInterval(st.iv);const el=st.el,g=el.parentElement;
  el.style.transform='';el.classList.remove('dragging');document.body.classList.remove('dragmode');
  sup=true;setTimeout(()=>sup=false,100);
  const t=g.dataset.t,names=[...g.querySelectorAll('.citem')].map(x=>x.dataset.n),old=D.categories.filter(c=>kind(c)===t&&!c.archived).map(c=>c.name);
  if(names.join('|')===old.join('|'))return;
  act('reorderCategories',[t,names])}
$('v-cats').addEventListener('pointerdown',e=>{
  const el=e.target.closest('.citem');if(!el||dr)return;
  const st={el,x:e.clientX,y:e.clientY,last:e.clientY,id:e.pointerId,on:false};
  st.timer=setTimeout(()=>startDrag(st),400);dr=st});
document.addEventListener('pointermove',e=>{
  if(!dr||e.pointerId!==dr.id)return;dr.last=e.clientY;
  if(!dr.on){if(Math.hypot(e.clientX-dr.x,e.clientY-dr.y)>10){clearTimeout(dr.timer);dr=null}return}
  upd()});
['pointerup','pointercancel'].forEach(ev=>document.addEventListener(ev,e=>{
  if(!dr||e.pointerId!==dr.id)return;const st=dr;dr=null;clearTimeout(st.timer);if(st.on)endDrag(st)}));
document.addEventListener('touchmove',e=>{if(dr&&dr.on)e.preventDefault()},{passive:false});
document.addEventListener('click',e=>{if(sup){e.stopPropagation();e.preventDefault();sup=false}},true);
$('v-cats').addEventListener('contextmenu',e=>{if(e.target.closest('.citem'))e.preventDefault()});
let cOld=null,cColor='#5b5bf0';
function openCat(i){
  const c=i===undefined?null:D.categories[i];cOld=c?c.name:null;cColor=c?safe(c.color):PAL[Math.floor(Math.random()*PAL.length)];
  $('ctitle').textContent=c?'Categorie bewerken':'Nieuwe categorie';$('cname').value=c?c.name:'';
  const lock=!!cOld&&cOld===inv();$('chint').classList.toggle('hide',!lock);$('cdel').classList.toggle('hide',!cOld||lock);$('carch').classList.toggle('hide',!cOld||lock);$('carch').textContent=c&&c.archived?'Terugzetten':'Archiveer';
  drawSwatches();document.body.classList.add('cedit');if(!c)setTimeout(()=>$('cname').focus(),300)}
function closeCat(){document.body.classList.remove('cedit')}
function pickColor(c){cColor=c;drawSwatches()}
function drawSwatches(){$('cswatch').innerHTML=PAL.map(c=>`<button class="${c===cColor?'on':''}" style="background:${c}" onclick="pickColor('${c}')" aria-label="${c}"></button>`).join('')}
async function saveCat(){
  const name=$('cname').value.trim();
  if(!name){alert('Geef een naam op');return}
  if(D.categories.some(c=>c.name!==cOld&&c.name.toLowerCase()===name.toLowerCase())){alert('Deze categorie bestaat al');return}
  const old=cOld&&D.categories.find(c=>c.name===cOld);
  act('saveCategory',[{oldName:cOld,name,color:cColor}],()=>{
    if(cOld&&cOld!==name&&S.cats.has(cOld)){S.cats.delete(cOld);S.cats.add(name)}closeCat();toast('Opgeslagen ✓')})}
async function archCat(){
  const c=D.categories.find(x=>x.name===cOld);if(!c)return;
  const flag=!c.archived,rec=D.series.some(s=>s.category===c.name);
  if(flag&&!await ask(`“${c.name}” archiveren? Ze verdwijnt uit de keuzelijst, maar al je transacties en overzichten blijven kloppen.${rec?' Herhalende transacties in deze categorie lopen gewoon door.':''} Je kunt haar altijd terugzetten.`,[{label:'Ja, archiveer',v:'ok',cls:'pri'}]))return;
  act('archiveCategory',[c.name,flag],()=>{closeCat();toast(flag?'Gearchiveerd ✓':'Teruggezet ✓')})}
async function delCat(){
  const c=D.categories.find(x=>x.name===cOld);if(!c)return;
  const used=D.entries.some(e=>e.category===c.name)||D.series.some(s=>s.category===c.name);
  const alt=D.categories.filter(x=>x.name!==c.name&&!x.archived);
  if(used&&!alt.length){alert('Deze categorie wordt nog gebruikt en er is geen andere categorie om de transacties naartoe te verplaatsen. Maak eerst een nieuwe categorie aan.');return}
  /* stap 1: altijd eerst bevestigen */
  if(!await ask(`“${c.name}” definitief verwijderen?`,[{label:'Ja, verwijder',v:'ok',cls:'dng'}]))return;
  /* stap 2: bestaande transacties naar een andere categorie overzetten */
  let to='';
  if(used){
    to=await ask(`Naar welke categorie moeten de bestaande transacties van “${c.name}” worden overgezet?`,alt.map(x=>({label:x.name,v:x.name})));
    if(!to)return}
  act('deleteCategory',[c.name,to],()=>{S.cats.delete(c.name);closeCat()})}
function report(){
  const y=ry,yr=D.entries.filter(e=>e.date.startsWith(y+'-')),mi=Array(12).fill(0),me=Array(12).fill(0),ms=Array(12).fill(0),mb=Array(12).fill(0);
  yr.forEach(e=>{const t=typ(e);if(svc(e)&&t!=='Saving')return;(t==='Income'?mi:t==='Saving'?ms:isBel(e)?mb:me)[+e.date.slice(5,7)-1]+=e.amount});
  const sum=a=>a.reduce((x,z)=>x+z,0),mx=Math.max(1,...mi,...me,...mb,...ms),ti=sum(mi),te=sum(me),ts=sum(ms),tb=sum(mb),ex=rows(yr.filter(isExp),'Expense');
  const line=(l,v,c,kl)=>`<div class="item" style="box-shadow:none;padding:6px 0;margin:0;background:none;cursor:default"><div class="t"><span>${l}</span></div><div class="val ${c}"${kl?` style="color:${kl}"`:''}>${v}</div></div>`;
  $('v-report').innerHTML=`<div class="card"><h3>${y} in cijfers</h3>${line('Inkomsten',eur(ti),'pos')}${line('Uitgaven',eur(te),'neg')}${line('Beleggingen',eur(tb),'',cat(inv()).color)}${line('Spaargeld',eur(ts),'sav')}<div class="qline"></div>${line('Beleggingsquote',ti?Math.round(tb/ti*100)+'%':'—','')}${line('Spaarquote',ti?Math.round(ts/ti*100)+'%':'—','')}</div>
   <div class="card"><h3>Per maand</h3><div class="key"><span><em style="background:var(--pos)"></em>Inkomsten</span><span><em style="background:var(--neg)"></em>Uitgaven</span><span><em style="background:${cat(inv()).color}"></em>Belegd</span><span><em style="background:var(--acc)"></em>Spaargeld</span></div><div class="bars">${mi.map((v,i)=>`<div><div class="pair"><i style="height:${v/mx*100}%;background:var(--pos)"></i><i style="height:${me[i]/mx*100}%;background:var(--neg)"></i><i style="height:${mb[i]/mx*100}%;background:${cat(inv()).color}"></i><i style="height:${ms[i]/mx*100}%;background:var(--acc)"></i></div><small>${MN[i][0].toUpperCase()}</small></div>`).join('')}</div></div>
   <div class="card"><h3>Uitgaven ${y}</h3>${donut(ex)}</div><div class="card"><h3>Per categorie</h3>${ex.html||'<div class="empty">—</div>'}</div>
   <div class="card"><h3>Back-up</h3><p class="sub">Download al je gegevens.</p>
   <div class="two2"><button class="dlbtn" onclick="exportAll('pdf',this)">⬇ PDF</button><button class="dlbtn" onclick="exportAll('xlsx',this)">⬇ Excel</button></div></div>
   <div class="card"><h3>Dit apparaat</h3><p class="sub">Wist je sessie en de opgeslagen gegevens van dit apparaat.</p><div class="two2" style="grid-template-columns:1fr"><button class="dlbtn" onclick="refreshApp(this)">App vernieuwen</button><button class="dlbtn" onclick="logout()">Uitloggen</button></div>
   ${appNew>APPV?`<p class="sub" style="margin:12px 0 0;text-align:center"><b>Er staat een update klaar: tik op “App vernieuwen”</b></p>`:''}</div>`;
}

/* zoeken: titel, datumbereik en categorieën, apart of gecombineerd */
function drawSChips(){$('schips').innerHTML=D.categories.map((c,i)=>{const on=S.cats.has(c.name);
  return`<button class="${on?'on':''}" style="${on?'background:'+c.color+';color:'+ink(c.color):''}" onclick="togS(${i})">${esc(c.name)}</button>`}).join('')}
function togS(i){const n=D.categories[i].name;S.cats.has(n)?S.cats.delete(n):S.cats.add(n);drawSChips();runSearch(true)}
function resetSearch(){S.q=S.from=S.to='';S.cats.clear();$('sq').value=$('sf').value=$('st').value='';hideSugNow('sug-sq');drawSChips();runSearch(true)}
const kindOf=e=>isBel(e)?'bel':typ(e)==='Saving'?'sav':sgn(e)>0?'inc':'exp';/* zelfde indeling als in Categorieën */
function filtered(){
  const q=norm(S.q.trim());
  return byNew(D.entries.filter(e=>(!q||norm(e.title).includes(q))&&(!S.from||e.date>=S.from)&&(!S.to||e.date<=S.to)&&(!S.cats.size||S.cats.has(e.category))));
}
function runSearch(reset){
  if(reset===true)lim=200;
  const r=filtered();
  if(selMode&&reset===true){const ok=new Set(r.map(e=>e.id));[...sel].forEach(i=>ok.has(i)||sel.delete(i));updateSelBar()}
  const net=r.reduce((s,e)=>s+sgn(e)*e.amount,0);
  $('sres').innerHTML=`<div class="day">${r.length} ${r.length===1?'transactie':'transacties'} · netto ${eur(net)}</div>`+
    r.slice(0,lim).map(e=>item(e,true)).join('')+(r.length>lim?`<button class="more" onclick="lim+=200;runSearch()">Toon meer</button>`:'')+(r.length?'':'<div class="empty">Niets gevonden</div>');
}

/* suggesties: eerder gebruikte titels die beginnen met wat je typt (meest gebruikt eerst) */
const SUG={};
function titleSug(q){
  const nq=norm(q.trim());if(!nq)return[];
  const m=new Map();
  D.entries.forEach(e=>{const t=String(e.title||'').trim();if(!t)return;const k=norm(t),o=m.get(k);
    if(o){o.n++;if(e.date>o.d){o.d=e.date;o.t=t}}else m.set(k,{t,k,n:1,d:e.date})});
  return[...m.values()].filter(o=>o.k.startsWith(nq)&&o.k!==nq).sort((a,b)=>b.n-a.n||b.d.localeCompare(a.d)).slice(0,4).map(o=>o.t);
}
function showSug(id,q,pick){
  const box=$(id),l=titleSug(q),n=q.trim().length;SUG[id]=l;
  if(!l.length){box.classList.add('hide');box.innerHTML='';return}
  box.innerHTML=l.map((t,i)=>`<button type="button" onclick="${pick}(${i})"><b>${esc(t.slice(0,n))}</b>${esc(t.slice(n))}</button>`).join('');
  box.classList.remove('hide');
}
function hideSugNow(id){const b=$(id);b.classList.add('hide');b.innerHTML='';SUG[id]=[]}
function hideSug(id){setTimeout(()=>hideSugNow(id),200)}
function pickTitle(i){const t=(SUG['sug-title']||[])[i];if(t==null)return;$('title').value=t;hideSugNow('sug-title')}
function pickSearch(i){const t=(SUG['sug-sq']||[])[i];if(t==null)return;$('sq').value=t;S.q=t;hideSugNow('sug-sq');runSearch(true)}

/* formulier: enkel Uitgave of Inkomst; een spaarcategorie maakt er vanzelf 'sparen' van */
let keepSav='';/* oude 'sparen'-transactie in een gewone categorie: blijft sparen zolang de categorie niet wijzigt */
const isSavCat=n=>cat(n).type==='Saving';
function setType(t){ftype=t;['Expense','Income'].forEach(x=>$('t-'+x).classList.toggle('on',t===x));
  if(!D.categories.some(c=>c.name===fcat)){const cs=forType();fcat=cs[0]?cs[0].name:''}
  drawChips();if(splitOn)drawChips2()}
function drawChips(){const cs=forType(ftype,fcat),c0=cs.find(c=>c.name===fcat);
  const b=$('catbtn');b.textContent=c0?c0.name:'—';b.style.background=c0?c0.color:'#888';b.style.color=c0?ink(c0.color):'#fff';
  const sv=isSavCat(fcat)||keepSav===fcat&&!!fcat,bl=!sv&&ftype==='Expense'&&fcat===inv();
  $('savhint').classList.toggle('hide',!sv&&!bl);
  $('savhint').textContent=bl?'Beleggingscategorie: telt als belegd, niet als uitgave.':'Spaarcategorie: telt als spaargeld, niet als uitgave of inkomst.';
  $('catlist').innerHTML=cs.map((c,i)=>`<button type="button" class="${c.name===fcat?'on':''}" style="background:${c.color};color:${ink(c.color)}" onclick="pickCat(${i})">${esc(c.name)}</button>`).join('')}
function toggleCdd(){const l=$('catlist');l.classList.toggle('hide');if(!l.classList.contains('hide'))l.scrollIntoView({block:'nearest'})}
/* scherm rechtop vergrendelen waar de telefoon dat toelaat */
try{screen.orientation.lock('portrait').catch(()=>{})}catch(e){}
function pickCat(i){fcat=forType(ftype,fcat)[i].name;$('catlist').classList.add('hide');drawChips()}
/* splitsen: één bedrag over twee categorieën; wordt bij het opslaan twee transacties met dezelfde titel en datum */
let splitOn=false,splitOK=true,fcat2='';
const parseAmt=v=>parseFloat(String(v).replace(/[€\s]/g,'').replace(',','.'));
function resetSplit(e,clone){splitOn=false;splitOK=!(e&&!clone&&e.seriesId);fcat2='';
  $('splitbox').classList.add('hide');$('amt2').value='';$('splittot').textContent='';$('catlist2').classList.add('hide');$('splitbtn').classList.toggle('hide',!splitOK)}
function toggleSplit(){
  splitOn=!splitOn;$('splitbox').classList.toggle('hide',!splitOn);$('splitbtn').classList.toggle('hide',splitOn||!splitOK);
  if(splitOn){if(!fcat2||!forType(ftype,fcat2).some(c=>c.name===fcat2)){const o=forType(ftype).find(c=>c.name!==fcat);fcat2=o?o.name:fcat}drawChips2();updSplit();setTimeout(()=>$('amt2').focus(),50)}
  else{$('amt2').value='';$('catlist2').classList.add('hide');updSplit()}}
function updSplit(){const a=parseAmt($('amt').value)||0,b=parseAmt($('amt2').value)||0;
  $('splittot').textContent=splitOn&&(a||b)?`Totaal ${eur(Math.round((a+b)*100)/100)} (${eur(a)} + ${eur(b)})`:''}
function drawChips2(){const cs=forType(ftype,fcat2),c0=cs.find(c=>c.name===fcat2),b=$('catbtn2');
  b.textContent=c0?c0.name:'—';b.style.background=c0?c0.color:'#888';b.style.color=c0?ink(c0.color):'#fff';
  $('catlist2').innerHTML=cs.map((c,i)=>`<button type="button" class="${c.name===fcat2?'on':''}" style="background:${c.color};color:${ink(c.color)}" onclick="pickCat2(${i})">${esc(c.name)}</button>`).join('')}
function toggleCdd2(){const l=$('catlist2');l.classList.toggle('hide');if(!l.classList.contains('hide'))l.scrollIntoView({block:'nearest'})}
function pickCat2(i){fcat2=forType(ftype,fcat2)[i].name;$('catlist2').classList.add('hide');drawChips2()}
function openForm(id,clone){
  editId=id&&!clone?id:null;$('catlist').classList.add('hide');const e=id?D.entries.find(x=>x.id===id):null;
  keepSav='';hideSugNow('sug-title');
  if(e){fcat=e.category;const t=typ(e);ftype=t==='Saving'?'Expense':t;if(t==='Saving'&&!isSavCat(fcat))keepSav=fcat}
  else{if(ftype==='Saving')ftype='Expense';if(isSavCat(fcat)||cat(fcat).archived)fcat=''}
  setType(ftype);resetSplit(e,clone);
  $('amt').value=e?String(e.amount).replace('.',','):'';$('title').value=e?e.title:'';
  $('date').value=e&&!clone?e.date:todayStr();
  const s=e&&!clone&&e.seriesId?D.series.find(x=>x.id===e.seriesId):null;$('rep').value=s?s.freq:'none';
  document.body.classList.add('open');if(!e||clone)setTimeout(()=>$('amt').focus(),300)}
function closeForm(){document.body.classList.remove('open','viewing')}
/* kijkmodus */
let viewId=null;
const VI={
  amt:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9.5a3.5 3.5 0 100 5"/><path d="M7.5 11h5M7.5 13h5"/></svg>`,
  cat:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/></svg>`,
  date:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
  rep:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>`};
const FREQ={weekly:'Herhaalt wekelijks',monthly:'Herhaalt maandelijks',yearly:'Herhaalt jaarlijks'};
function viewEntry(id){
  const e=D.entries.find(x=>x.id===id);if(!e)return;viewId=id;
  const t=typ(e),sg=t==='Income'?'+':t==='Saving'?'':'−',[y,m,d]=e.date.split('-'),sr=e.seriesId?D.series.find(x=>x.id===e.seriesId):null;
  const wd=new Date(+y,+m-1,+d).toLocaleDateString('nl-BE',{weekday:'long'});
  $('vbody').innerHTML=`<div class="vtitle">${esc(e.title)}</div><div class="vrows">
  <div class="${vc(e)}">${VI.amt}<span>${sg}${eur(e.amount)}</span><em>${soort(e)}</em></div>
  <div>${VI.cat}<span class="cd" style="background:${cat(e.category).color}"></span><span style="margin-left:-6px">${esc(e.category)}</span></div>
  <div>${VI.date}<span>${wd} ${+d} ${MN[+m-1]} ${y}</span></div>
  ${e.seriesId?`<div>${VI.rep}<span>${(sr&&FREQ[sr.freq])||'Herhalend'}</span></div>`:''}</div>`;
  document.body.classList.add('viewing')}
function closeView(){document.body.classList.remove('viewing')}
function vEdit(){const id=viewId;closeView();openForm(id)}
function vClone(){const id=viewId;closeView();openForm(id,true)}
function vDel(){del(viewId)}
let askCancel=null;/* sluit de openstaande vraag als 'annuleer' (gebruikt door de 'vorige'-knop van de telefoon) */
function ask(title,opts){return new Promise(res=>{
  $('askT').textContent=title;const b=$('askB');b.innerHTML='';
  [...opts,{label:'Annuleer',v:null,cls:'ghost'}].forEach(o=>{const x=document.createElement('button');x.textContent=o.label;x.className=o.cls||'';if(o.bg){x.style.background=o.bg;x.style.color=o.fg}
    x.onclick=()=>{askCancel=null;document.body.classList.remove('asking');res(o.v)};b.appendChild(x)});
  askCancel=()=>{askCancel=null;document.body.classList.remove('asking');res(null)};
  document.body.classList.add('asking')})}
const inSeries=id=>{const e=D.entries.find(x=>x.id===id);return e&&e.seriesId};
async function save(){
  const amount=parseFloat($('amt').value.replace(/[€\s]/g,'').replace(',','.'));
  if(!amount||amount<=0){alert('Vul een bedrag in');return}
  if(!$('date').value){alert('Kies een datum');return}
  if($('date').value>todayStr()&&$('rep').value==='none'){alert('De datum mag niet in de toekomst liggen. Kies een herhaling als dit later start.');return}
  const e={id:editId,title:$('title').value.trim()||fcat,category:fcat,type:isSavCat(fcat)||keepSav===fcat?'Saving':ftype,amount,date:$('date').value,repeat:$('rep').value,sid:uid(),newId:uid(),created:Date.now()};
  let scope='one';
  if(editId&&inSeries(editId)){
    scope=await ask('Terugkerende transactie aanpassen',[{label:'Alleen deze transactie',v:'one',cls:'pri'},{label:'Deze en alle toekomstige',v:'future'}]);
    if(!scope)return}
  if(splitOn){
    const a2=parseAmt($('amt2').value);
    if(!a2||a2<=0){alert('Vul het bedrag van het tweede deel in');return}
    if(!fcat2){alert('Kies een categorie voor het tweede deel');return}
    e.created=Date.now()+1;/* het eerste deel komt in de lijst bovenaan */
    const e2={id:null,title:$('title').value.trim()||fcat2,category:fcat2,type:isSavCat(fcat2)?'Saving':ftype,amount:a2,date:e.date,repeat:e.repeat,sid:uid(),newId:uid(),created:Date.now()};
    actMany([['saveEntry',[e,'one']],['saveEntry',[e2,'one']]],()=>{closeForm();toast('Opgeslagen ✓')});return}
  act('saveEntry',[e,scope],()=>{closeForm();toast('Opgeslagen ✓')});
}
async function del(id){
  id=id||editId;const e=D.entries.find(x=>x.id===id);let scope='one';
  const nm=e?`“${e.title}” (${eur(e.amount)})`:'deze transactie';
  if(inSeries(id)){scope=await ask(`${nm} verwijderen?`,[{label:'Alleen deze transactie verwijderen',v:'one',cls:'dng'},{label:'Deze en alle toekomstige verwijderen',v:'future',cls:'dng'}])}
  else scope=await ask(`${nm} definitief verwijderen?`,[{label:'Ja, verwijder',v:'one',cls:'dng'}]);
  if(!scope)return;act('deleteEntry',[id,scope],closeForm);
}
/* ---------- export (Excel + PDF) ---------- */
const SRT={Income:'Inkomst',Saving:'Sparen',Expense:'Uitgave'};
const H='https:'+'\x2f\x2f';
/* [url, SRI-hash]. De browser weigert het script dan als het ook maar één teken afwijkt. */
const LIBS={xlsx:[[H+'cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA==']],
  pdf:[[H+'cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','sha512-qZvrmS2ekKPF2mSznTQsxqPgnpkI4DNTlrdUmTzrDgektczlKNRRhy5X5AAOnx5S09ydFYWWNSfcEqDTTHgtNA=='],[H+'cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js','sha512-2/YdOMV+YNpanLCF5MdQwaoFRVbTmrJ4u4EpqS/USXAQNUDgI5uwYi6J98WVtJKcfe1AbgerygzDFToxAlOGEQ==']]};
const loaded={};
const loadJs=([src,sri])=>new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.crossOrigin='anonymous';if(sri)s.integrity=sri;s.onload=ok;s.onerror=()=>ko(new Error('Kon de exportbibliotheek niet laden. Controleer je internetverbinding.'));document.head.appendChild(s)});
async function need(k){if(loaded[k])return;for(const u of LIBS[k])await loadJs(u);loaded[k]=1}
const server=(fn,...a)=>api(fn,a);
let dlBtn=null;   /* de knop die is ingedrukt: alleen die toont dat hij bezig is */
async function wrap(f){const b=dlBtn;dlBtn=null;if(b)b.classList.add('dlbusy');document.body.classList.add('busy');try{await f()}catch(e){alert(e.message||e)}finally{document.body.classList.remove('busy');if(b)b.classList.remove('dlbusy')}}
const num=n=>n.toLocaleString('nl-BE',{minimumFractionDigits:2,maximumFractionDigits:2});
const dt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d,12))};
function totals(l){const t={inc:0,exp:0,bel:0,sav:0};l.forEach(e=>{const k=typ(e);if(svc(e)&&k!=='Saving')return;if(k==='Income')t.inc+=e.amount;else if(k==='Saving')t.sav+=e.amount;else if(isBel(e))t.bel+=e.amount;else t.exp+=e.amount});return t}
function filterLines(){const l=[];
  if(S.q.trim())l.push('Onderwerp bevat: "'+S.q.trim()+'"');if(S.from)l.push('Van: '+fmt(S.from));if(S.to)l.push('Tot en met: '+fmt(S.to));
  if(S.cats.size)l.push('Categorieën: '+[...S.cats].join(', '));return l.length?l:['Geen filters (alle transacties)']}
function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},5000)}

function mkSheet(aoa,w,dc,ac,filter){
  const ws=XLSX.utils.aoa_to_sheet(aoa,{cellDates:true});ws['!cols']=w.map(x=>({wch:x}));
  const r=XLSX.utils.decode_range(ws['!ref']);
  for(let i=1;i<=r.e.r;i++)[[dc,'dd/mm/yyyy'],[ac,'#,##0.00']].forEach(([c,z])=>{if(c>=0){const x=ws[XLSX.utils.encode_cell({r:i,c})];if(x)x.z=z}});
  if(filter)ws['!autofilter']={ref:ws['!ref']};return ws}

function exportXLSX(list,name,lines){return wrap(async()=>{
  await need('xlsx');const wb=XLSX.utils.book_new(),t=totals(list);
  const rows=list.map(e=>[dt(e.date),e.title,e.category,soort(e),e.amount,e.seriesId?'Ja':'Nee']);
  XLSX.utils.book_append_sheet(wb,mkSheet([['Datum','Titel','Categorie','Soort','Bedrag','Herhalend'],...rows],[12,32,18,10,12,10],0,4,true),'Transacties');
  if(lines){
    const per={};list.forEach(e=>{const k=e.category+'|'+soort(e),p=per[k]=per[k]||{n:0,v:0,c:e.category,t:soort(e)};p.n++;p.v+=e.amount});
    const aoa=[['Zoekopdracht'],...lines.map(x=>[x]),[],['Aantal transacties',list.length],['Inkomsten',t.inc],['Uitgaven',t.exp],['Beleggingen',t.bel],['Spaargeld',t.sav],['Inkomsten min uitgaven',t.inc-t.exp],[],
      ['Categorie','Soort','Aantal','Totaal'],...Object.keys(per).sort().map(k=>[per[k].c,per[k].t,per[k].n,per[k].v])];
    const ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=[{wch:30},{wch:14},{wch:10},{wch:14}];XLSX.utils.book_append_sheet(wb,ws,'Samenvatting');
  }else{
    if(ops.length)throw new Error('Synchroniseer eerst je wijzigingen met de sync-knop, zodat de back-up compleet is.');
    const raw=await server('getBackup');   /* ruwe tabbladen */
    ['Entries','Recurring','Categories','Settings'].forEach(n=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(raw[n]),n));
  }
  dl(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name+'.xlsx')})}

function exportPDF(list,title,name,lines){return wrap(async()=>{
  await need('pdf');const doc=new window.jspdf.jsPDF({unit:'pt',format:'a4'}),t=totals(list);
  doc.setFontSize(18);doc.setTextColor(20);doc.text(title,40,50);doc.setFontSize(10);doc.setTextColor(110);
  let y=70;[...lines,list.length+' transacties - aangemaakt op '+fmt(todayStr())].forEach(l=>doc.splitTextToSize(String(l),515).forEach(s=>{doc.text(s,40,y);y+=14}));
  doc.autoTable({startY:y+6,head:[['Datum','Titel','Categorie','Soort','Bedrag (EUR)']],
    body:list.map(e=>[fmt(e.date),e.title,e.category,soort(e),num(e.amount)]),
    styles:{fontSize:9,cellPadding:4},headStyles:{fillColor:[91,91,240]},alternateRowStyles:{fillColor:[245,246,250]},
    columnStyles:{4:{halign:'right'}},margin:{left:40,right:40,bottom:40},
    didDrawPage:d=>{doc.setFontSize(8);doc.setTextColor(140);doc.text('Pagina '+d.pageNumber,555,822,{align:'right'})}});
  doc.autoTable({startY:doc.lastAutoTable.finalY+16,theme:'plain',tableWidth:240,margin:{left:315},
    body:[['Inkomsten',num(t.inc)],['Uitgaven',num(t.exp)],['Beleggingen',num(t.bel)],['Spaargeld',num(t.sav)],['Inkomsten min uitgaven',num(t.inc-t.exp)]],
    styles:{fontSize:10,fontStyle:'bold'},columnStyles:{1:{halign:'right'}}});
  dl(doc.output('blob'),name+'.pdf')})}

function exportSearch(k,b){
  dlBtn=b||null;const l=filtered();if(!l.length){dlBtn=null;alert('Geen resultaten om te downloaden');return}
  const n='budget-zoekresultaat-'+todayStr();
  k==='xlsx'?exportXLSX(l,n,filterLines()):exportPDF(l,'Zoekresultaat',n,filterLines())}
function exportAll(k,b){
  dlBtn=b||null;const l=[...D.entries].sort((a,b)=>a.date.localeCompare(b.date)),n='budget-back-up-'+todayStr();
  k==='xlsx'?exportXLSX(l,n,null):exportPDF(l,'Back-up: alle transacties',n,['Alle transacties'])}

/* ---------- lokaal werken + handmatig synchroniseren ---------- */
const uid=()=>(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const pad2=n=>String(n).padStart(2,'0');
const isoD=t=>t.toISOString().slice(0,10);
const prevDay=s=>{const[y,m,d]=s.split('-').map(Number);return isoD(new Date(Date.UTC(y,m-1,d-1)))};
const eomStr=()=>{const[y,m]=todayStr().split('-').map(Number);return isoD(new Date(Date.UTC(y,m,0)))};
function occN(s,n){
  const[y,m,d]=s.start.split('-').map(Number);
  if(s.freq==='weekly')return isoD(new Date(Date.UTC(y,m-1,d+7*n)));
  const t=m-1+(s.freq==='yearly'?12*n:n),yy=y+Math.floor(t/12),mm=((t%12)+12)%12;
  const dim=new Date(Date.UTC(yy,mm+1,0)).getUTCDate();
  return yy+'-'+pad2(mm+1)+'-'+pad2(Math.min(d,dim))}
function genLocal(){
  const td=eomStr(),have=new Set(D.entries.filter(e=>e.seriesId).map(e=>e.seriesId+'|'+e.occ));
  D.series.forEach(s=>{
    const skip=new Set(s.skip?String(s.skip).split(','):[]),last=s.end&&s.end<td?s.end:td;
    for(let n=0;n<5000;n++){const o=occN(s,n);if(o>last)break;
      if(!have.has(s.id+'|'+o)&&!skip.has(o))D.entries.push({id:s.id+'_'+o,date:o,title:s.title,category:s.category,amount:Number(s.amount),seriesId:s.id,occ:o,type:s.type})}})}
function recatL(from,to){D.entries.forEach(e=>{if(e.category===from)e.category=to});D.series.forEach(s=>{if(s.category===from)s.category=to})}
function retypeL(c,t){D.entries.forEach(e=>{if(e.category===c)e.type=t});D.series.forEach(s=>{if(s.category===c)s.type=t})}
function putEntry(o){const i=D.entries.findIndex(x=>x.id===o.id);if(i>=0)D.entries[i]=o;else D.entries.push(o)}
function lSaveEntry(e,scope){
  const amount=Number(e.amount),freq=e.repeat==='none'?'':e.repeat,type=e.type;
  const c=D.categories.find(x=>x.name===e.category);
  if(!c)throw new Error('Categorie niet gevonden');
  const newSeries=start=>{D.series=D.series.filter(x=>x.id!==e.sid);D.series.push({id:e.sid,title:e.title,category:e.category,amount,start,freq,end:'',skip:'',type});return e.sid};
  if(!e.id){
    if(freq)newSeries(e.date);
    else putEntry({id:e.newId,date:e.date,title:e.title,category:e.category,amount,type,seriesId:'',occ:'',created:e.created||Date.now()});
  }else{
    const old=D.entries.find(x=>x.id===e.id);if(!old)throw new Error('Transactie niet gevonden');
    const base={id:old.id,date:e.date,title:e.title,category:e.category,amount,seriesId:old.seriesId||'',occ:old.occ||'',type,created:old.created};
    if(!old.seriesId){if(freq){base.seriesId=newSeries(e.date);base.occ=e.date}putEntry(base)}
    else if(scope==='one')putEntry(base);
    else{
      const s=D.series.find(x=>x.id===old.seriesId);s.end=prevDay(old.occ);
      D.entries=D.entries.filter(x=>!(x.seriesId===s.id&&x.occ>old.occ));
      if(!freq){base.seriesId='';base.occ='';putEntry(base)}
      else{D.entries=D.entries.filter(x=>x.id!==old.id);newSeries(e.date)}}}
  genLocal()}
function lDeleteEntry(id,scope){
  const old=D.entries.find(x=>x.id===id);if(!old)return;
  if(old.seriesId){
    const s=D.series.find(x=>x.id===old.seriesId);
    if(scope==='future'){s.end=prevDay(old.occ);D.entries=D.entries.filter(x=>!(x.seriesId===s.id&&x.occ>=old.occ))}
    else{s.skip=(s.skip?s.skip+',':'')+old.occ;D.entries=D.entries.filter(x=>x.id!==id)}
  }else D.entries=D.entries.filter(x=>x.id!==id)}
function lSaveCategory(c){
  const name=String(c.name||'').trim(),color=/^#[0-9a-fA-F]{6}$/.test(c.color)?c.color.toLowerCase():'#757575';
  if(!name)throw new Error('Geef een naam op');
  if(!c.oldName){if(!D.categories.some(x=>x.name===name))D.categories.push({name,type:'General',color});return}
  const i=D.categories.findIndex(x=>x.name===c.oldName);if(i<0)throw new Error('Categorie niet gevonden');
  const isInv=c.oldName===inv(),type=D.categories[i].type;/* het type van een bestaande categorie blijft ongewijzigd */
  D.categories[i]={name,type,color,archived:D.categories[i].archived||''};
  if(name!==c.oldName){recatL(c.oldName,name);if(isInv){D.settings=D.settings||{};D.settings.investCat=name}}
}
function lArchiveCategory(name,flag){
  if(flag&&name===inv())throw new Error('De beleggingscategorie kan niet gearchiveerd worden');
  const c=D.categories.find(x=>x.name===name);if(c)c.archived=flag?'ja':''}
function lDeleteCategory(name,moveTo){
  if(name===inv())throw new Error('De beleggingscategorie kan niet verwijderd worden');
  if(moveTo)recatL(name,moveTo);
  D.categories=D.categories.filter(x=>x.name!==name)}
const LOCAL={saveEntry:lSaveEntry,deleteEntry:lDeleteEntry,saveCategory:lSaveCategory,deleteCategory:lDeleteCategory,archiveCategory:lArchiveCategory,reorderCategories:applyOrder};
/* niet-gesynchroniseerde wijzigingen blijven bewaard op het toestel, ook als je de app sluit */
const OPK='budget_ops';
function loadOps(){try{const a=JSON.parse(localStorage.getItem(OPK)||'[]');return Array.isArray(a)?a.filter(o=>o&&typeof o.fn==='string'&&Array.isArray(o.args)):[]}catch(e){return[]}}
function saveOps(){try{ops.length?localStorage.setItem(OPK,JSON.stringify(ops)):localStorage.removeItem(OPK)}catch(e){}}
function applyPending(){ops.forEach(o=>{try{LOCAL[o.fn](...o.args)}catch(e){}})}
let ops=loadOps(),syncing=false,doneT=null;
function setSync(s){clearTimeout(doneT);$('sync').className='sync '+s}
/* voert een wijziging meteen lokaal uit en bewaart ze om later door te sturen */
function act(fn,args,done){
  try{LOCAL[fn](...args)}catch(e){alert(e.message||e);return}
  ops.push({fn,args});saveOps();if(!syncing)setSync('dirty');
  if(done)done();render()}
/* meerdere wijzigingen in één keer: één keer bewaren en tekenen (sneller dan act() per wijziging) */
function actMany(list,done){
  const okOps=[];
  try{for(const[fn,args]of list){LOCAL[fn](...args);okOps.push({fn,args})}}catch(e){alert(e.message||e)}
  if(okOps.length){ops.push(...okOps);saveOps();if(!syncing)setSync('dirty')}
  if(done)done();else render()}
/* stuurt de wachtrij in porties van SYNC_CHUNK wijzigingen door: elke aanroep blijft kort, en wat al gelukt is blijft bewaard als een latere portie mislukt */
const SYNC_CHUNK=10;
function sync(auto){
  if(syncing)return;syncing=true;
  setSync('done spin');document.body.classList.add('busy');
  const end=()=>{syncing=false;document.body.classList.remove('busy')};
  /* handmatig: vraag wat te doen. Automatisch (enkel bij het openen): stil blijven, de knop blijft rood en je synchroniseert zelf met de knop */
  const fail=m=>{end();
    if(auto){setSync(ops.length?'dirty':'')}
    else syFail(m)};
  const step=()=>{
    const batch=ops.slice(0,SYNC_CHUNK),more=ops.length>batch.length;
    api('syncOps',[batch.map(o=>({fn:o.fn,args:o.args})),!more]).then(d=>{
        if(more&&d){gen++;ops=ops.slice(batch.length);saveOps();step();return}   /* tussenportie: de server stuurt geen gegevens terug, enkel de laatste portie doet dat */
        if(!d||!d.entries){fail('geen gegevens ontvangen van de server.');return}
        saveCache(d);gen++;D=fixD(d);ops=ops.slice(batch.length);saveOps();
        ops.forEach(o=>{try{LOCAL[o.fn](...o.args)}catch(e){}});   /* resterende en nieuwe wijzigingen opnieuw lokaal toepassen */
        render();
        if(ops.length){step();return}
        end();setSync('done');doneT=setTimeout(()=>setSync(''),2500)},
      e=>{if(e&&e.auth){end();setSync(ops.length?'dirty':'');return}fail(e&&e.message||String(e))})};
  step()}
/* ---------- synchroniseren ----------
   Enkel bij het openen van de app wordt er één keer automatisch gesynchroniseerd (als er nog wijzigingen openstonden).
   Daarna gebeurt het alleen nog met de sync-knop. Niet gesynchroniseerde wijzigingen blijven veilig op het toestel bewaard. */
function openSync(){if(ops.length&&getTok()&&navigator.onLine)sync(true)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkNew()});
async function syFail(m){
  setSync(ops.length?'dirty':'');
  const r=await ask('Synchroniseren mislukt: '+m,[{label:'Opnieuw proberen',v:'retry',cls:'pri'},{label:'Mijn wijzigingen weggooien en herladen',v:'drop',cls:'dng'}]);
  if(r==='retry')sync();else if(r==='drop'){ops=[];saveOps();setSync('');load()}}

/* ===== verbinding met Apps Script + toegangscode ===== */
const CFG=window.CONFIG||{};
const TK='budget_session';
const getTok=()=>{try{return localStorage.getItem(TK)||''}catch(e){return ''}};
const setTok=t=>{try{t?localStorage.setItem(TK,t):localStorage.removeItem(TK)}catch(e){}};
async function post(body){
  if(!navigator.onLine)throw new Error('Geen internetverbinding. Probeer het opnieuw zodra je online bent.');
  let r;try{r=await fetch(CFG.API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),redirect:'follow'})}
  catch(e){throw new Error('De server is niet bereikbaar. Controleer je verbinding en probeer opnieuw.')}
  let j;try{j=await r.json()}catch(e){throw new Error('Ongeldig antwoord van de server (controleer de Web-app-URL en de implementatie-instellingen).')}
  return j}
async function api(fn,args){
  const j=await post({token:getTok(),action:fn,args:args||[]});
  if(j.ok)return j.data;
  const e=new Error(j.error||'Onbekende fout');
  if(j.code==='auth'){setTok('');try{localStorage.removeItem(CK)}catch(x){}e.auth=true;showLogin()}
  throw e}
function showLogin(msg){$('login').classList.remove('hide');$('lerr').textContent=msg||'';setTimeout(()=>$('lcode').focus(),50)}
async function doLogin(){
  const code=$('lcode').value;if(!code)return;
  $('lerr').textContent='';document.body.classList.add('busy');
  try{
    const j=await post({action:'login',code});
    if(!j.ok)throw new Error(j.error||'Inloggen mislukt');
    setTok(j.token);$('lcode').value='';$('login').classList.add('hide');
    if(ops.length)sync();else load()}
  catch(e){$('lerr').textContent=e.message||String(e)}
  finally{document.body.classList.remove('busy')}}
$('lbtn').onclick=doLogin;$('lcode').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin()});
async function logout(){
  if(ops.length&&!await ask('Je hebt nog niet-gesynchroniseerde wijzigingen. Die gaan verloren als je uitlogt.',[{label:'Toch uitloggen',v:'ok',cls:'dng'}]))return;
  ops=[];saveOps();setTok('');try{localStorage.removeItem(CK)}catch(e){}
  location.reload()}
function netState(){$('offline').classList.toggle('hide',navigator.onLine)}
window.addEventListener('online',netState);window.addEventListener('offline',netState);netState();
if('serviceWorker' in navigator){const had=!!navigator.serviceWorker.controller;let rl=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!rl&&!ops.length){rl=true;location.reload()}});
  window.addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js',{updateViaCache:'none'}).catch(()=>{}))}

/* ===== kleuren met voldoende contrast, bewaarde gegevens, bedragen die passen ===== */
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
/* letterkleur op een categoriekleur: wit, maar zwart als wit te weinig contrast geeft */
const ink=h=>1.05/(lum(h)+.05)>=3?'#fff':'#000';
/* kleuren worden niet meer aangepast: te lichte kleuren krijgen automatisch een zwarte letter (zie ink) */
function safe(h){return /^#[0-9a-fA-F]{6}$/.test(h||'')?h.toLowerCase():'#757575'}
/* de in de app gekozen kleur (uit PAL) geldt; een oudere kleur uit de Sheet krijgt de startkleur uit js/kleuren.js */
function startColor(n){const K=window.KLEUREN||{},k=Object.keys(K).find(x=>x.toLowerCase()===String(n).toLowerCase());return k&&safe(K[k])}
function fixD(d){(d.categories||[]).forEach(c=>{const h=safe(c.color);c.color=PAL.includes(h)?h:(startColor(c.name)||h)});return d}
const CK='budget_cache';
let gen=0;
function saveCache(d){try{localStorage.setItem(CK,JSON.stringify(d))}catch(e){}}
function loadCache(){try{const s=localStorage.getItem(CK);const d=s&&JSON.parse(s);return d&&d.entries?d:null}catch(e){return null}}
function fitAmts(){const l=[...document.querySelectorAll('.hero .two b')];l.forEach(b=>b.style.fontSize='');if(!l.length)return;
  let s=parseFloat(getComputedStyle(l[0]).fontSize);while(l.some(b=>b.scrollWidth>b.clientWidth)&&s>9){s-=.5;l.forEach(b=>b.style.fontSize=s+'px')}}/* vier even grote bedragen */
window.addEventListener('resize',fitAmts);
/* toont meteen de laatst opgeslagen gegevens en haalt op de achtergrond de nieuwste op */
function refresh(){
  const g=++gen;document.body.classList.add('busy');
  api('getAll',[]).then(d=>{
      document.body.classList.remove('busy');
      if(g!==gen||syncing||!d||!d.entries)return;   /* ondertussen gesynchroniseerd: die gegevens zijn nieuwer */
      saveCache(d);D=fixD(d);$('stale').classList.add('hide');
      applyPending();render()},
    e=>{document.body.classList.remove('busy');if(e&&e.auth)return;$('stale').classList.remove('hide')})}
/* App vernieuwen: haalt de nieuwste bestanden op, wist de opgeslagen app-bestanden (niet je gegevens of niet-gesynchroniseerde wijzigingen) en laadt opnieuw. Doe je dit zonder internet, dan gebeurt er niets. */
async function refreshApp(b){
  if(!navigator.onLine){alert('Vernieuwen lukt alleen met internet.');return}
  if(b){b.textContent='Bezig…';b.disabled=true}
  const files=['./','style.css','js/app.js','js/config.js','js/kleuren.js','js/version.js','manifest.json','service-worker.js'];
  const res=await Promise.all(files.map(f=>fetch(f,{cache:'reload'}).then(r=>r.ok,()=>false)));
  if(res.some(x=>!x)){if(b){b.textContent='App vernieuwen';b.disabled=false}alert('Vernieuwen lukt nu niet: controleer je internetverbinding en probeer opnieuw.');return}
  try{const rs=await navigator.serviceWorker.getRegistrations();await Promise.all(rs.map(r=>r.unregister()));
    const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)))}catch(e){}
  location.reload()}
/* nieuwste versie die de service worker al binnengehaald heeft (hoger dan APP_VERSION = update staat klaar maar draait nog niet) */
const APPV=typeof APP_VERSION==='number'?APP_VERSION:0;/* 0 = version.js niet geladen (bv. halverwege een update) */
let appNew=0;
function checkNew(){try{caches.keys().then(ks=>{appNew=Math.max(0,...ks.map(k=>{const m=/^budget-static-v(\d+)$/.exec(k);return m?+m[1]:0}));if(view==='report')render()}).catch(()=>{})}catch(e){}}
checkNew();
/* ===== 'vorige'-knop van de telefoon =====
   Elke open "laag" (een oudere maand, andere tab, zoeken, selecteren, bekijken, formulier, categorie bewerken, dropdown, bevestiging)
   krijgt één plekje in de browsergeschiedenis. 'Vorige' sluit dan alleen de bovenste laag.
   Pas op het startscherm (tab Transacties, niets open) is er niets meer te sluiten en gaat de app dicht.
   Het aantal geschiedenis-plekjes wordt altijd afgeleid uit wat er echt open staat, dus ook knoppen als
   Annuleer, Opslaan of ✕ blijven kloppen. Volgorde: onderste laag eerst, bovenste laag laatst. */
const LAYERS=[
  ['month',()=>key(cur)!==key(new Date()),                            ()=>{const d=new Date();cur=new Date(d.getFullYear(),d.getMonth(),1);render()}],
  ['tab',   ()=>(view==='search'||view==='drill'?lastView:view)!=='entries',          ()=>tab('entries')],
  ['search',()=>view==='search',                                       ()=>toggleSearch()],
  ['drill', ()=>view==='drill',                                        ()=>closeDrill()],
  ['select',()=>selMode,                                               ()=>selStop()],
  ['view',  ()=>document.body.classList.contains('viewing'),           ()=>closeView()],
  ['form',  ()=>document.body.classList.contains('open'),              ()=>closeForm()],
  ['cedit', ()=>document.body.classList.contains('cedit'),             ()=>closeCat()],
  ['drop',  ()=>document.body.classList.contains('open')&&(!$('catlist').classList.contains('hide')||!$('catlist2').classList.contains('hide')),()=>{$('catlist').classList.add('hide');$('catlist2').classList.add('hide')}],
  ['ask',   ()=>document.body.classList.contains('asking'),            ()=>{if(askCancel)askCancel();else document.body.classList.remove('asking')}]
];
let hd=0,navBusy=false,navT=0;/* hd = aantal geschiedenis-plekjes dat wij zelf hebben toegevoegd */
const navDepth=()=>LAYERS.reduce((n,l)=>n+(l[1]()?1:0),0);
function navSync(){
  if(navBusy)return;/* wacht tot een eerdere 'terug' klaar is */
  const want=navDepth();
  if(hd<want){while(hd<want)history.pushState({bb:++hd},'')}
  else if(hd>want){const n=hd-want;hd=want;navBusy=true;history.go(-n);
    clearTimeout(navT);navT=setTimeout(()=>{navBusy=false;navSync()},1000)}}
window.addEventListener('popstate',e=>{
  if(navBusy){navBusy=false;clearTimeout(navT);navSync();return}/* dit was onze eigen 'terug' na het sluiten van een laag */
  hd=(e.state&&e.state.bb)||0;/* de gebruiker drukte op 'vorige': sluit de bovenste laag(en) */
  for(let i=0;i<LAYERS.length&&navDepth()>hd;i++){const top=LAYERS.slice().reverse().find(l=>l[1]());if(!top)break;top[2]()}
  navSync()});
/* alles wat een laag opent of sluit via een class op <body> (of de categorielijst) wordt automatisch opgepikt */
new MutationObserver(navSync).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(navSync).observe($('catlist'),{attributes:true,attributeFilter:['class']});
new MutationObserver(navSync).observe($('catlist2'),{attributes:true,attributeFilter:['class']});
/* na een herlading staan er nog oude plekjes in de geschiedenis: eerst netjes terug naar het begin */
(()=>{const b=(history.state&&history.state.bb)||0;if(b>0){hd=b;navSync()}})();

function start(){
  if(!CFG.API_URL||/PLAK_HIER/.test(CFG.API_URL)){showErr('De app is nog niet ingesteld: vul de Web-app-URL in js/config.js in.');return}
  if(!getTok()){showLogin();return}
  if(ops.length){setSync('dirty');setTimeout(openSync,2500)}
  const c=loadCache();if(c){D=fixD(c);applyPending();render();refresh()}else load()}
start();
