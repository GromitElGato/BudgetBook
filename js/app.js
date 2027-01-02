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
/* De rekenregels (categorieën, saldo, herhalingen, lokale wijzigingen) staan in logica.js */
const dot=n=>`<div class="dot" style="background:${cat(n).color};color:${ink(cat(n).color)}">${esc((n||'?')[0])}</div>`;
/* ---------- meerdere transacties selecteren ---------- */
let selMode=false;const sel=new Set();
function selReset(){selMode=false;sel.clear();document.body.classList.remove('selmode')}
function selStart(){selMode=true;sel.clear();document.body.classList.add('selmode');updateSelBar();render()}
function selStop(){selReset();render()}
/* de transacties die 'Alles' (de)selecteert: de zoekresultaten, of de getoonde maand */
const selScope=()=>view==='search'?filtered().map(e=>e.id):D.entries.filter(e=>e.date.startsWith(key(cur))).map(e=>e.id);
/* het rondje in 'Alles' heeft twee standen: vinkje = alles geselecteerd, leeg = niet alles */
function updateSelBar(){$('selcnt').innerHTML='<b>'+sel.size+'</b><small> geselecteerd</small>';
  const ids=selScope();
  $('selall').setAttribute('aria-checked',ids.length>0&&ids.every(i=>sel.has(i)))}
function toggleSel(id,on){const add=on===undefined?!sel.has(id):on;add?sel.add(id):sel.delete(id);
  document.querySelectorAll('.item[data-id]').forEach(el=>{if(el.dataset.id===id)el.classList.toggle('sel',add)});updateSelBar()}
function selAll(){
  const ids=selScope();
  const all=ids.length&&ids.every(i=>sel.has(i));ids.forEach(i=>all?sel.delete(i):sel.add(i));updateSelBar();render()}
/* na een bulkwijziging blijft de selectie staan; de aangepaste transacties veren even op en een vinkje bevestigt dat het gelukt is */
let okT=0;
function selDone(ids){return()=>{render();updateSelBar();okFx(ids.length+(ids.length===1?' transactie aangepast':' transacties aangepast'));
  requestAnimationFrame(()=>document.querySelectorAll('.item[data-id]').forEach(el=>{if(ids.includes(el.dataset.id)){el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}}))}}
const OKI={ok:'<svg viewBox="0 0 52 52" width="72" height="72"><circle class="okfc" cx="26" cy="26" r="23"/><path class="okfp" d="M15 27l8 8 15-17"/></svg>',
  del:'<svg class="tr" viewBox="0 0 24 24" width="72" height="72"><g class="lid"><path d="M4 7h16M9 7V4.5h6V7"/></g><path d="M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/></svg>'};
/* bevestiging in het midden: vinkje (gelukt) of prullenbak (verwijderd) */
function okFx(txt,kind){let o=$('okfx');
  if(!o){o=document.createElement('div');o.id='okfx';o.setAttribute('aria-hidden','true');document.body.appendChild(o)}
  o.innerHTML='<div>'+(OKI[kind]||OKI.ok)+'<span></span></div>';o.querySelector('span').textContent=txt;
  if(navigator.vibrate)try{navigator.vibrate(12)}catch(e){}
  o.classList.remove('show');void o.offsetWidth;o.classList.add('show');clearTimeout(okT);okT=setTimeout(()=>o.classList.remove('show'),1300)}
const calmMo=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;
/* één knop 'Aanpassen': eerst kiezen wat je wilt wijzigen */
async function selEdit(){
  if(!sel.size){alert('Selecteer eerst een of meer transacties');return}
  const wat=await ask(`${sel.size} ${sel.size===1?'transactie':'transacties'} aanpassen`,[{label:'Naam wijzigen',v:selName},{label:'Categorie wijzigen',v:selCat}]);
  if(wat)wat()}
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
    return['saveEntry',[{id:e.id,title:e.title,category:name,type:t,amount:e.amount,date:e.date,repeat:'none',sid:uid(),newId:uid()},'one']]}),selDone(todo.map(e=>e.id)))}
/* naam van alle geselecteerde transacties wijzigen */
async function selName(){
  const list=[...sel].map(id=>D.entries.find(e=>e.id===id)).filter(Boolean);
  if(!list.length){alert('Selecteer eerst een of meer transacties');return}
  const rec=list.some(e=>e.seriesId);
  const p=ask(`Nieuwe naam voor ${list.length} ${list.length===1?'transactie':'transacties'}${rec?' (bij herhalende enkel de gekozen keer)':''}`,[{label:'Wijzig naam',v:1,cls:'pri'}]);
  const i=document.createElement('input');i.className='f';i.placeholder='Nieuwe naam';i.autocomplete='off';
  i.value=list.every(e=>e.title===list[0].title)?list[0].title:'';
  i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('askB').querySelector('.pri').click()}});
  $('askB').prepend(i);i.focus();
  if(!await p)return;
  const name=i.value.trim();i.blur();
  if(!name){alert('Vul een naam in');return}
  actMany(list.filter(e=>e.title!==name).map(e=>['saveEntry',[{id:e.id,title:name,category:e.category,type:e.type||typ(e),amount:e.amount,date:e.date,repeat:'none',sid:uid(),newId:uid()},'one']]),selDone(list.filter(e=>e.title!==name).map(e=>e.id)))}
/* alle geselecteerde transacties verwijderen (bij een herhalende transactie enkel de gekozen keer) */
async function selDel(){
  const list=[...sel].map(id=>D.entries.find(e=>e.id===id)).filter(Boolean);
  if(!list.length){alert('Selecteer eerst een of meer transacties');return}
  const rec=list.filter(e=>e.seriesId).length;
  const ok=await ask(`${list.length} ${list.length===1?'transactie':'transacties'} definitief verwijderen?${rec?' Bij herhalende transacties verdwijnt enkel de gekozen keer.':''}`,[{label:'Ja, verwijder',v:1,cls:'dng'}]);
  if(!ok)return;
  document.querySelectorAll('.item[data-id]').forEach(el=>{if(sel.has(el.dataset.id))el.classList.add('out')});
  await new Promise(r=>setTimeout(r,calmMo()?0:320));
  actMany(list.map(e=>['deleteEntry',[e.id,'one']]),()=>{selStop();okFx(list.length+(list.length===1?' transactie verwijderd':' transacties verwijderd'),'del')})}
let LKS=new Set();/* transacties in een koppeling */
const item=(e,sd)=>`<div class="item${selMode&&sel.has(e.id)?' sel':''}" data-id="${esc(e.id)}">${e.seriesId?`<div class="dwrap">${dot(e.category)}<i class="rbadge" role="img" aria-label="Herhalend">↻</i></div>`:dot(e.category)}<div class="t"><b>${esc(cap(e.title))}${LKS.has(e.id)?' <span class="rep">⇄</span>':''}</b><span>${sd?esc(fmt(e.date))+' · ':''}${esc(e.category)}</span></div><div class="val ${vc(e)}">${typ(e)==='Income'?'+':typ(e)==='Saving'?'':'−'}${eur(e.amount)}</div></div>`;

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
function mv(n){$('v-cats').style.minHeight='';if(n>0&&atNow()||n<0&&atFirst())return;if(view==='report')ry+=n;else cur=new Date(cur.getFullYear(),cur.getMonth()+n,1);render()}
function goNow(){const d=new Date();if(view==='report')ry=d.getFullYear();else cur=new Date(d.getFullYear(),d.getMonth(),1);render()}
function tab(t){selReset();secOpen.clear();$('v-cats').style.minHeight='';jaarVeld=maandVeld='';if(t==='report'&&view!=='report')ry=cur.getFullYear();view=t;show()}
/* pijl lang indrukken: links naar de oudste gegevens, rechts terug naar nu */
[['pv',goFirst],['nx',goNow]].forEach(([id,go])=>{const b=$(id);let t=null,held=false;const stop=()=>clearTimeout(t);
  b.addEventListener('pointerdown',()=>{held=false;stop();if(b.disabled)return;t=setTimeout(()=>{held=true;if(navigator.vibrate)navigator.vibrate(12);go()},500)});
  ['pointerup','pointerleave','pointercancel'].forEach(v=>b.addEventListener(v,stop));
  b.addEventListener('click',e=>{if(held){held=false;e.stopImmediatePropagation();e.preventDefault()}},true);
  b.addEventListener('contextmenu',e=>e.preventDefault())});
function toggleSearch(){selReset();if(view==='search'){view=lastView}else{lastView=view;view='search';drawSChips()}show()}
function show(){
  ['entries','cats','report','search','drill','settings'].forEach(x=>$('v-'+x).classList.toggle('hide',x!==view));
  ['entries','cats','report'].forEach(x=>$('b-'+x).classList.toggle('on',x===(view==='drill'?(DR&&DR.uitJaar?'report':'cats'):view)));
  $('b-settings').classList.toggle('on',view==='settings');/* het tandwiel staat in de onderbalk en licht op zolang Instellingen open is */
  const s=view==='search'||view==='drill'||view==='settings';$('stitle').textContent=view==='drill'&&DR?DR.title:view==='settings'?'Instellingen':'Zoeken';$('hero').classList.toggle('hide',s);$('pill').classList.toggle('hide',s);$('top').classList.toggle('hide',!s);
  render();navSync()}

/* nieuwste bovenaan: eerst op datum, en bij dezelfde datum op het moment van aanmaken (e.created, in ms).
   Oudere transacties zonder aanmaaktijd gelden als ouder en blijven onderling in de volgorde van de Sheet (laatste rij eerst). */
function byNew(list){const ix=new Map(D.entries.map((e,i)=>[e,i])),c=e=>Number(e.created)||0;
  return list.sort((a,b)=>b.date.localeCompare(a.date)||c(b)-c(a)||(ix.get(b)||0)-(ix.get(a)||0))}
/* weergave */
function render(){
  fixD(D);
  const k=key(cur),month=byNew(D.entries.filter(e=>e.date.startsWith(k)));
  const rep=view==='report';LKS=linkSet();
  document.querySelector('.hsearch').style.display=view==='cats'||view==='report'?'none':'';/* zoeken enkel bij Transacties */
  $('mn').textContent=rep?ry:MN[cur.getMonth()]+' '+cur.getFullYear();$('nx').disabled=atNow();$('pv').disabled=atFirst();
  if(view==='entries')entries(month);if(view==='cats')cats(month);if(view==='report')report();if(view==='search')runSearch();if(view==='drill'&&DR)drillView();if(view==='settings')settings();
  if(selMode)updateSelBar();/* andere maand: het vinkvakje 'Alles' opnieuw bepalen */
  if(pendingNew&&D.categories.length&&!document.body.classList.contains('open')){pendingNew=false;openForm()}
  navSync()}
function entries(month){
  let h='',last='';
  const rec=month.filter(e=>e.seriesId),norm=month.filter(e=>!e.seriesId);
  const dp={},dm={};norm.forEach(e=>{const g=sgn(e);if(g>0)dp[e.date]=(dp[e.date]||0)+e.amount;else if(g<0)dm[e.date]=(dm[e.date]||0)+e.amount});/* per dag apart: wat erbij kwam (+) en wat eraf ging (−); spaargeld telt niet mee */
  const vol=sortering.trans,opBedrag=vol==='groot'||vol==='klein';
  sorteer(norm,'trans').forEach(e=>{if(opBedrag){h+=item(e,true);return}if(e.date!==last){last=e.date;const[,m,d]=e.date.split('-'),pr=[];
    if(dp[e.date])pr.push(`<span class="pos">${eur(dp[e.date])}</span>`);if(dm[e.date])pr.push(`<span class="neg">${eur(dm[e.date])}</span>`);
    h+=`<div class="day">${+d} ${MN[+m-1]}${pr.length?`<small>${pr.join('')}</small>`:''}</div>`}h+=item(e)});
  if(rec.length){
    const net=rec.reduce((s,e)=>s+sgn(e)*e.amount,0);
    h+=`<div class="rhead"><span>Herhalende kosten</span><b class="${net>0?'pos':net<0?'neg':''}">${net<0?'−':net>0?'+':''}${eur(Math.abs(net))}</b></div>`+(vol==='nieuw'?[...rec].sort((x,y)=>(x.category===inv())-(y.category===inv())):sorteer(rec,'trans')).map(e=>item(e,true)).join('');/* beleggen onderaan */
  }
  $('v-entries').innerHTML=h?metKnop(h,'trans'):'<div class="empty">Nog geen transacties deze maand</div>';
}
function rows(l,type,kind,pct){
  const m=sums(l),cs=D.categories.filter(c=>m[c.name]).sort((a,b)=>m[b.name]-m[a.name]),tot=roundAmt(cs.reduce((s,c)=>s+m[c.name],0));
  return{cs,m,tot,html:cs.map(c=>`<div class="crow"${kind?` data-cat="${esc(c.name)}" data-kind="${kind}"`:''}><div class="h"><span>${esc(c.name)}</span><span>${eur(m[c.name])}</span></div><div class="lijn"><div class="bar"><i style="width:${m[c.name]/tot*100}%;background:${c.color}"></i></div>${pct&&tot?`<small class="pc">${Math.round(m[c.name]/tot*100)}%</small>`:''}</div></div>`).join('')}
}
/* titel met totaal; staat hetzelfde bedrag er vlak onder al (bv. maar één categorie), dan blijft het totaal onzichtbaar (de ruimte blijft gelijk) */
const kop=(t,r)=>`<h3 class="htot">${t}${r.tot?`<span${r.cs.some(c=>roundAmt(r.m[c.name])===r.tot)?' style="visibility:hidden" aria-hidden="true"':''}>${eur(r.tot)}</span>`:''}</h3>`;
const secOpen=new Set();/* opengeklapte vensters in Maand */
function toggleSec(id){/* hoogstens één venster open; het scherm blijft staan waar het stond */
  const v=$('v-cats'),kopje=()=>v.querySelector(`h3[data-a="${id}"]`),voor=kopje().getBoundingClientRect().top,open=secOpen.has(id);
  v.style.minHeight=window.scrollY?v.offsetHeight+'px':'';/* anders schuift de pagina terug omhoog zodra ze korter wordt */
  secOpen.clear();if(!open)secOpen.add(id);render();
  window.scrollBy(0,kopje().getBoundingClientRect().top-voor)}
function cats(month){
  month=eff(month);const b=rows(month.filter(isBel),'Expense','bel'),e=rows(month.filter(isExp),'Expense','exp',true),i=rows(month.filter(x=>sgn(x)>0),'Income','inc'),s=rows(month.filter(x=>typ(x)==='Saving'),'Saving','sav');
  /* elk venster is inklapbaar en staat standaard dicht; ingeklapt blijft het totaal zichtbaar */
  const sec=(id,t,r)=>{const o=secOpen.has(id);return`<div class="card sec s-${id}${secOpen.size&&!o?' dim':''}${o?' open':''}"><h3 class="htot" data-click="toggleSec" data-a="${id}" role="button" aria-expanded="${o}">${t}${r.tot?`<span${o&&r.cs.some(c=>roundAmt(r.m[c.name])===r.tot)?' style="visibility:hidden" aria-hidden="true"':''}>${eur(r.tot)}</span>`:''}</h3>${o?(r.tot?r.html:'<div class="empty">Geen gegevens</div>'):''}</div>`};
  $('v-cats').innerHTML=`<div class="vier">${(i.tot?sec('inc','Inkomsten',i):'')+sec('exp','Uitgaven',e)+(b.tot?sec('bel','Beleggingen',b):'')+(s.tot?sec('sav','Spaargeld',s):'')}</div>`;
}
/* doorklikken: tik op een categorie in het tabblad Maand en zie de transacties van die maand (zoekweergave, vooraf ingevuld) */
let DR=null;/* {name,kind,title}: de categorie waarop je doorklikte */
function drill(name,kind,maand){
  selReset();const uitJaar=view==='report',jaar=uitJaar&&maand===undefined;/* in Jaar: het hele jaar, of de gekozen maand */
  const m=maand===undefined?cur.getMonth():maand,j=uitJaar?ry:cur.getFullYear();
  DR={name,kind,jaar,uitJaar,pre:jaar?ry+'-':uitJaar?j+'-'+String(m+1).padStart(2,'0'):key(cur),title:name+' · '+(jaar?ry:MN[m]+' '+j)};
  lastView=view;view='drill';show()}
function closeDrill(){view=lastView==='drill'?'cats':lastView;show()}
function closeTop(){view==='drill'?closeDrill():view==='settings'?closeSettings():toggleSearch()}
/* instellingen (tandwiel): categorieën beheren, back-up en dit apparaat */
function openSettings(){if(view==='settings')return;selReset();lastView=view;view='settings';window.scrollTo(0,0);show()}
function closeSettings(){view=lastView==='settings'||lastView==='search'||lastView==='drill'?'entries':lastView;show()}
/* volgorde van de lijsten; onthouden zolang de app openstaat */
const sortering={trans:'nieuw',zoek:'nieuw',maand:'groot',jaar:'oud'};
const SORTSTD={...sortering};
/* het knopje staat in de eerste datum- of totaalregel, zodat het geen eigen regel kost; begint de lijst zonder zo'n regel, dan komt er een */
const metKnop=(h,k)=>{if(!h.startsWith('<div class="day">'))h='<div class="day">Op bedrag</div>'+h;const i=h.indexOf('</div>');
  return h.slice(0,i).replace('class="day"','class="day metknop"')+sortKeuze(k)+h.slice(i)};
const sorteer=(l,k)=>{const s=sortering[k],r=[...l];/* l staat van nieuw naar oud */
  if(s==='oud')r.reverse();if(s==='groot')r.sort((a,b)=>b.amount-a.amount);if(s==='klein')r.sort((a,b)=>a.amount-b.amount);return r};
/* klein knopje; het keuzemenu van de telefoon ligt er onzichtbaar bovenop */
const sortKeuze=k=>`<div class="sortknop${sortering[k]===SORTSTD[k]?'':' anders'}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg><select class="sorteer" data-s="${k}" aria-label="Volgorde">${[['nieuw','Datum: recentste eerst'],['oud','Datum: oudste eerst'],['groot','Bedrag: hoog naar laag'],['klein','Bedrag: laag naar hoog']].map(([v,t])=>`<option value="${v}"${v===sortering[k]?' selected':''}>${t}</option>`).join('')}</select></div>`;
document.addEventListener('change',e=>{const t=e.target;if(t.classList&&t.classList.contains('sorteer')){sortering[t.dataset.s]=t.value;render()}});
function drillView(){
  const l=byNew(D.entries.filter(e=>e.date.startsWith(DR.pre)&&e.category===DR.name&&kindOf(e)===DR.kind)),
    tot=eff(D.entries.filter(e=>e.date.startsWith(DR.pre))).filter(e=>e.category===DR.name&&kindOf(e)===DR.kind).reduce((s,e)=>s+e.amount,0);
  const k=DR.jaar?'jaar':'maand';
  $('v-drill').innerHTML=metKnop(`<div class="day">${l.length} ${l.length===1?'transactie':'transacties'} · totaal ${eur(tot)}</div>`+sorteer(l,k).map(e=>item(e,true)).join('')+(l.length?'':'<div class="empty">Geen transacties</div>'),k)}
['v-cats','v-report'].forEach(id=>$(id).addEventListener('click',e=>{const r=e.target.closest('.crow[data-cat]');if(!r)return;const v=r.closest('[data-maand]');drill(r.dataset.cat,r.dataset.kind,v?Number(v.dataset.maand):undefined)}));
function manage(){
  const G=[['General','Categorieën'],['Saving','Sparen']];
  return G.map(([t,l])=>{
    const L=D.categories.map((c,i)=>[c,i]).filter(x=>kind(x[0])===t&&!x[0].archived);if(!L.length)return'';
    return `<div class="mgrp" data-t="${t}"><div class="day" style="height:0;margin:0;padding:0;overflow:hidden"></div>`+L.map(([c,i])=>`<div class="item citem" data-n="${esc(c.name)}" style="box-shadow:none;padding:8px 4px;margin:0" data-click="openCat" data-a="${i}">${dot(c.name)}<div class="t"><b>${esc(c.name)}</b></div><span style="color:var(--mut);font-size:20px">›</span></div>`).join('')+`</div>`}).join('')+archList()}
function archList(){
  const A=D.categories.map((c,i)=>[c,i]).filter(x=>x[0].archived);if(!A.length)return'';
  return `<div class="day" style="margin-top:22px">Gearchiveerd</div>`+A.map(([c,i])=>`<div class="item aitem" style="box-shadow:none;padding:8px 4px;margin:0;opacity:.75" data-click="openCat" data-a="${i}">${dot(c.name)}<div class="t"><b>${esc(c.name)}</b></div><span style="color:var(--mut);font-size:20px">›</span></div>`).join('')}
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
$('v-settings').addEventListener('pointerdown',e=>{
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
$('v-settings').addEventListener('contextmenu',e=>{if(e.target.closest('.citem'))e.preventDefault()});
let cOld=null,cColor='#5b5bf0';
function openCat(i){
  const c=i===undefined?null:D.categories[i];cOld=c?c.name:null;cColor=c?safe(c.color):PAL[Math.floor(Math.random()*PAL.length)];
  $('ctitle').textContent=c?'Categorie bewerken':'Nieuwe categorie';$('cname').value=c?c.name:'';
  const lock=!!cOld&&cOld===inv();$('chint').classList.toggle('hide',!lock);$('cdel').classList.toggle('hide',!cOld||lock);$('carch').classList.toggle('hide',!cOld||lock);$('carch').textContent=c&&c.archived?'Terugzetten':'Archiveer';
  drawSwatches();document.body.classList.add('cedit');if(!c)setTimeout(()=>$('cname').focus(),300)}
function closeCat(){document.body.classList.remove('cedit')}
function pickColor(c){cColor=c;drawSwatches()}
function drawSwatches(){$('cswatch').innerHTML=PAL.map(c=>`<button class="${c===cColor?'on':''}" style="background:${c}" data-click="pickColor" data-a="${c}" aria-label="${c}"></button>`).join('')}
async function saveCat(){
  const name=$('cname').value.trim();
  if(!name){alert('Geef een naam op');return}
  if(D.categories.some(c=>c.name!==cOld&&c.name.toLowerCase()===name.toLowerCase())){alert('Deze categorie bestaat al');return}
  const old=cOld&&D.categories.find(c=>c.name===cOld);
  act('saveCategory',[{oldName:cOld,name,color:cColor}],()=>{
    if(cOld&&cOld!==name&&S.cats.has(cOld)){S.cats.delete(cOld);S.cats.add(name)}savedAnim($('csheet'),closeCat)})}
async function archCat(){
  const c=D.categories.find(x=>x.name===cOld);if(!c)return;
  const flag=!c.archived,rec=D.series.some(s=>s.category===c.name);
  if(flag&&!await ask(`“${c.name}” archiveren? Ze verdwijnt uit de keuzelijst, maar al je transacties en overzichten blijven kloppen.${rec?' Herhalende transacties in deze categorie lopen gewoon door.':''} Je kunt haar altijd terugzetten.`,[{label:'Ja, archiveer',v:'ok',cls:'pri'}]))return;
  act('archiveCategory',[c.name,flag],()=>savedAnim($('csheet'),closeCat))}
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
/* de app is altijd paars; een eerder gekozen kleur op dit toestel wordt gewist */
try{localStorage.removeItem('budget_theme')}catch(e){}
function settings(){
  $('v-settings').innerHTML=`<div class="card"><h3>Categorieën beheren</h3>${manage()}<button class="more" data-click="openCat">+ Nieuwe categorie</button></div>
   <div class="sbtns"><button class="dlbtn sbtn" id="bkbtn" data-click="backup">Back-up downloaden</button><button class="dlbtn sbtn" data-click="logout">Uitloggen</button></div>`;
}
let selM='';/* aangetikte maand in de grafiek, als 'jaar-maand' */
function pickMonth(i){selM=selM===ry+'-'+i?'':ry+'-'+i;report()}
let jaarVeld='';/* welke knop in Jaar openstaat */
function pickTile(id){jaarVeld=jaarVeld===id?'':id;maandVeld='';report();toonVeld()}
let maandVeld='';/* welke regel van de gekozen maand openstaat */
function pickRow(id){maandVeld=maandVeld===id?'':id;jaarVeld='';report();toonVeld()}
function toonVeld(){const v=$('v-report').querySelector('.jveld');if(v)v.scrollIntoView({behavior:'smooth',block:'start'})}
function report(){
  const y=ry,yr=eff(D.entries.filter(e=>e.date.startsWith(y+'-'))),mi=Array(12).fill(0),me=Array(12).fill(0),ms=Array(12).fill(0),mb=Array(12).fill(0);
  yr.forEach(e=>{const t=typ(e);if(svc(e)&&t!=='Saving')return;(t==='Income'?mi:t==='Saving'?ms:isBel(e)?mb:me)[+e.date.slice(5,7)-1]+=e.amount});
  const sum=a=>a.reduce((x,z)=>x+z,0),mx=Math.max(1,...mi,...me,...mb,...ms),ti=sum(mi),te=sum(me),ts=sum(ms),tb=sum(mb);
  const SOORT={inc:['Inkomsten',x=>sgn(x)>0,'Income'],exp:['Uitgaven',isExp,'Expense'],bel:['Beleggingen',isBel,'Expense'],sav:['Spaargeld',x=>typ(x)==='Saving','Saving']};
  /* veld onder de grafiek: heel het jaar (via een knop) of één maand (via een regel onder de grafiek) */
  const mnd=[...Array(12).keys()].find(i=>selM===y+'-'+i);
  const veld=()=>{const perMaand=maandVeld&&mnd!==undefined,id=perMaand?maandVeld:jaarVeld;if(!id)return'';
    const[t,f,type]=SOORT[id],r=rows(perMaand?yr.filter(e=>f(e)&&+e.date.slice(5,7)===mnd+1):yr.filter(f),type,id,true);
    return`<div class="card jveld"${perMaand?` data-maand="${mnd}"`:''}>${kop(t+' '+(perMaand?MN[mnd]+' ':'')+y,r)}${r.tot?r.html:'<div class="empty">Geen gegevens</div>'}</div>`};
  /* vier tegels; beleggingen en spaargeld tonen meteen hun aandeel in de inkomsten */
  const tile=(l,v,c,id)=>`<div class="${c}${jaarVeld===id?' on':''}" data-click="pickTile" data-a="${id}" role="button" aria-pressed="${jaarVeld===id}"><span>${l}</span><b>${eur(v)}</b></div>`;
  const pct=(v,c)=>`<small class="${c}">${ti?Math.round(v/ti*100)+'% van inkomsten':''}</small>`;
  const det=()=>{const i=[...Array(12).keys()].find(i=>selM===y+'-'+i);if(i===undefined)return'';
    return`<div class="mdet"><b>${MN[i]} ${y}</b>${[['Inkomsten',mi,'pos','inc'],['Uitgaven',me,'neg','exp'],['Beleggingen',mb,'bel','bel'],['Spaargeld',ms,'spr','sav']].map(([l,v,c,id])=>`<div class="mrij${maandVeld===id?' on':''}" data-click="pickRow" data-a="${id}" role="button" aria-pressed="${maandVeld===id}"><em style="background:var(--${c})"></em>${l}<span>${eur(v[i])}</span></div>`).join('')}</div>`};
  $('v-report').innerHTML=`<div class="card"><div class="ytiles">${tile('Inkomsten',ti,'tinc','inc')}${tile('Uitgaven',te,'texp','exp')}${tile('Beleggingen',tb,'tbel','bel')}${tile('Spaargeld',ts,'tspr','sav')}${pct(tb,'pbel')}${pct(ts,'pspr')}</div><div class="bars">${mi.map((v,i)=>`<div class="${selM===y+'-'+i?'on':''}" data-click="pickMonth" data-a="${i}" role="button" aria-label="${MN[i]}"><div class="pair"><i style="height:${v/mx*100}%;background:var(--pos)"></i><i style="height:${me[i]/mx*100}%;background:var(--neg)"></i><i style="height:${mb[i]/mx*100}%;background:var(--bel)"></i><i style="height:${ms[i]/mx*100}%;background:var(--spr)"></i></div><small>${MN[i][0].toUpperCase()}</small></div>`).join('')}</div>${det()}</div>${veld()}`;
}

/* zoeken: titel, datumbereik en categorieën, apart of gecombineerd */
function drawSChips(){$('schips').innerHTML=D.categories.map((c,i)=>[c,i]).sort((a,b)=>a[0].name.localeCompare(b[0].name,'nl')).map(([c,i])=>{const on=S.cats.has(c.name);
  return`<button class="${on?'on':''}" style="${on?'background:'+c.color+';color:'+ink(c.color):''}" data-click="togS" data-a="${i}">${esc(c.name)}</button>`}).join('')}
function togS(i){const n=D.categories[i].name;S.cats.has(n)?S.cats.delete(n):S.cats.add(n);drawSChips();runSearch(true)}
/* filters (datums en categorieën) staan achter een knop; de knop kleurt als er een filter aanstaat */
function toggleFilters(){$('fbox').classList.toggle('hide');drawFBtn()}
function drawFBtn(){const open=!$('fbox').classList.contains('hide'),on=!!(S.from||S.to||S.cats.size);
  $('fbtn').classList.toggle('act',on);$('fbtn').classList.toggle('open',open);$('fbtn').setAttribute('aria-expanded',open);$('fbtxt').textContent=on?'Filters actief':'Filters'}
function resetSearch(){S.q=S.from=S.to='';S.cats.clear();$('sq').value=$('sf').value=$('st').value='';hideSugNow('sug-sq');drawSChips();runSearch(true)}
function filtered(){
  const q=norm(S.q.trim());
  return byNew(D.entries.filter(e=>(!q||norm(e.title).includes(q))&&(!S.from||e.date>=S.from)&&(!S.to||e.date<=S.to)&&(!S.cats.size||S.cats.has(e.category))));
}
function moreRes(){lim+=200;runSearch()}
function runSearch(reset){
  if(reset===true)lim=200;drawFBtn();
  const r=filtered();
  if(selMode&&reset===true){const ok=new Set(r.map(e=>e.id));[...sel].forEach(i=>ok.has(i)||sel.delete(i));updateSelBar()}
  const net=r.reduce((s,e)=>s+sgn(e)*e.amount,0);
  $('sres').innerHTML=(r.length?x=>metKnop(x,'zoek'):x=>x)(`<div class="day">${r.length} ${r.length===1?'transactie':'transacties'} · netto ${eur(net)}</div>`+
    sorteer(r,'zoek').slice(0,lim).map(e=>item(e,true)).join('')+(r.length>lim?`<button class="more" data-click="moreRes">Toon meer</button>`:'')+(r.length?'':'<div class="empty">Niets gevonden</div>'));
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
  box.innerHTML=l.map((t,i)=>`<button type="button" data-click="${pick}" data-a="${i}"><b>${esc(t.slice(0,n))}</b>${esc(t.slice(n))}</button>`).join('');
  box.classList.remove('hide');
}
function hideSugNow(id){const b=$(id);b.classList.add('hide');b.innerHTML='';SUG[id]=[]}
function hideSug(id){setTimeout(()=>hideSugNow(id),200)}
function pickTitle(i){const t=(SUG['sug-title']||[])[i];if(t==null)return;$('title').value=t;hideSugNow('sug-title');autoCat()}
/* categorie voorstellen: dezelfde titel als een eerdere transactie krijgt meteen de categorie die je daar het vaakst voor koos.
   Kies je zelf een categorie (of bewerk je een bestaande transactie), dan blijft jouw keuze staan. */
let catTouched=false;
function autoCat(){
  if(catTouched||editId)return;
  const t=norm($('title').value.trim());if(!t)return;
  const ok=new Set(forType(ftype).map(c=>c.name)),n=Object.create(null),last=Object.create(null);
  D.entries.forEach(e=>{if(norm(e.title||'')!==t||!ok.has(e.category)||(typ(e)==='Income')!==(ftype==='Income'))return;
    n[e.category]=(n[e.category]||0)+1;if(!last[e.category]||e.date>last[e.category])last[e.category]=e.date});
  const best=Object.keys(n).sort((a,b)=>n[b]-n[a]||last[b].localeCompare(last[a]))[0];
  if(best&&best!==fcat){fcat=best;drawChips();autoCat2()}}
function pickSearch(i){const t=(SUG['sug-sq']||[])[i];if(t==null)return;$('sq').value=t;S.q=t;hideSugNow('sug-sq');runSearch(true)}

/* formulier: enkel Uitgave of Inkomst; een spaarcategorie maakt er vanzelf 'sparen' van */
let keepSav='';/* oude 'sparen'-transactie in een gewone categorie: blijft sparen zolang de categorie niet wijzigt */
/* het bedrag-veld is exact zo breed als wat erin staat, zodat € + bedrag echt in het midden staan */
const amtFit=()=>{$('amtg').dataset.v=$('amt').value||'0,00'};
function setType(t){ftype=t;['Expense','Income'].forEach(x=>$('t-'+x).classList.toggle('on',t===x));
  if(!D.categories.some(c=>c.name===fcat)){const cs=forType();fcat=cs[0]?cs[0].name:''}
  drawChips();if(splitOn)drawChips2()}
/* de gekozen categorie als rij in het formulier: kleurpunt + naam (de lijst met alle categorieën klapt eronder open) */
function catRow(b,c){b.innerHTML=c?`<i class="cdot" style="background:${c.color}"></i><span>${esc(c.name)}</span>`:'<i class="cdot"></i><span class="ph">Kies een categorie</span>'}
function drawChips(){const cs=forType(ftype,fcat),c0=cs.find(c=>c.name===fcat);
  catRow($('catbtn'),c0);
  const sv=isSavCat(fcat)||keepSav===fcat&&!!fcat,bl=!sv&&ftype==='Expense'&&fcat===inv();
  $('savhint').classList.toggle('hide',!sv&&!bl);
  $('savhint').textContent=bl?'Beleggingscategorie: telt als belegd, niet als uitgave.':'Spaarcategorie: telt als spaargeld, niet als uitgave of inkomst.';
  $('catlist').innerHTML=cs.map((c,i)=>`<button type="button" class="${c.name===fcat?'on':''}" data-click="pickCat" data-a="${i}"><i class="cdot" style="background:${c.color}"></i>${esc(c.name)}</button>`).join('')}
/* keuzelijst openen: eerst het toetsenbord weg, anders blijft er geen plaats over om te kiezen */
function openLijst(l){
  if(l.classList.toggle('hide'))return;
  const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA)$/.test(a.tagName))a.blur();
  const toon=()=>{if(!l.classList.contains('hide'))l.parentElement.scrollIntoView({block:'nearest'})};
  toon();setTimeout(toon,350)}/* nog eens nadat het toetsenbord dichtgeschoven is */
function toggleCdd(){openLijst($('catlist'))}
/* scherm rechtop vergrendelen waar de telefoon dat toelaat */
try{screen.orientation.lock('portrait').catch(()=>{})}catch(e){}
function pickCat(i){catTouched=true;fcat=forType(ftype,fcat)[i].name;$('catlist').classList.add('hide');drawChips();autoCat2()}
/* splitsen: één bedrag over twee categorieën; wordt bij het opslaan twee transacties met dezelfde titel en datum */
let splitOn=false,splitOK=true,fcat2='',cat2Touched=false;
/* meestal is het tweede deel de 'partner' van het eerste: maaltijdcheques <-> supermarkt (of eten/boodschappen). */
const RE_MC=/maaltijd/i,RE_SM=[/supermarkt/i,/boodschap/i,/^eten$/i];/* RE_SM: in volgorde van voorkeur */
function pairCat(name){
  const lijst=forType(ftype,fcat2).filter(c=>c.name!==name);
  if(RE_MC.test(name)){for(const re of RE_SM){const c=lijst.find(c=>re.test(c.name));if(c)return c.name}return''}
  if(RE_SM.some(re=>re.test(name))){const c=lijst.find(c=>RE_MC.test(c.name));return c?c.name:''}
  return''}
/* voorstel voor het tweede deel; een eigen keuze van de gebruiker blijft staan */
function autoCat2(){if(!splitOn||cat2Touched)return;const p=pairCat(fcat);if(p&&p!==fcat2){fcat2=p;drawChips2()}}
function resetSplit(e,clone){splitOn=false;splitOK=!(e&&!clone&&e.seriesId);fcat2='';cat2Touched=false;
  $('splitbox').classList.add('hide');$('amt2').value='';$('splittot').textContent='';$('catlist2').classList.add('hide');$('splitbtn').classList.toggle('hide',!splitOK)}
function toggleSplit(){
  splitOn=!splitOn;
  if(!splitOn&&document.activeElement===$('amt2'))$('amt').focus();/* niet het veld met focus verbergen: dan zakt het toetsenbord */
  $('splitbox').classList.toggle('hide',!splitOn);$('splitbtn').classList.toggle('hide',splitOn||!splitOK);
  if(splitOn){if(!fcat2||!forType(ftype,fcat2).some(c=>c.name===fcat2)){const o=forType(ftype).find(c=>c.name!==fcat);fcat2=pairCat(fcat)||(o?o.name:fcat)}drawChips2();updSplit();setTimeout(()=>$('amt2').focus(),50)}
  else{$('amt2').value='';$('catlist2').classList.add('hide');updSplit()}}
function updSplit(){const a=parseAmt($('amt').value)||0,b=parseAmt($('amt2').value)||0;
  $('splittot').textContent=splitOn&&(a||b)?`Totaal ${eur(Math.round((a+b)*100)/100)} (${eur(a)} + ${eur(b)})`:''}
function drawChips2(){const cs=forType(ftype,fcat2),c0=cs.find(c=>c.name===fcat2),b=$('catbtn2');
  catRow(b,c0);
  $('catlist2').innerHTML=cs.map((c,i)=>`<button type="button" class="${c.name===fcat2?'on':''}" data-click="pickCat2" data-a="${i}"><i class="cdot" style="background:${c.color}"></i>${esc(c.name)}</button>`).join('')}
function toggleCdd2(){openLijst($('catlist2'))}
function pickCat2(i){cat2Touched=true;fcat2=forType(ftype,fcat2)[i].name;$('catlist2').classList.add('hide');drawChips2()}
function openForm(id,clone){
  editId=id&&!clone?id:null;$('catlist').classList.add('hide');const e=id?D.entries.find(x=>x.id===id):null;
  keepSav='';hideSugNow('sug-title');catTouched=!!e;
  if(e){fcat=e.category;const t=typ(e);ftype=t==='Saving'?'Expense':t;if(t==='Saving'&&!isSavCat(fcat))keepSav=fcat}
  else{if(ftype==='Saving')ftype='Expense';if(isSavCat(fcat)||cat(fcat).archived)fcat=''}
  setType(ftype);resetSplit(e,clone);
  $('amt').value=e?String(e.amount).replace('.',','):'';amtFit();$('title').value=e?e.title:'';
  $('date').value=e&&!clone?e.date:todayStr();
  const s=e&&!clone&&e.seriesId?D.series.find(x=>x.id===e.seriesId):null;$('rep').value=s?s.freq:'none';repShow($('rep').value!=='none');
  $('sheet').querySelector('.sbody').scrollTop=0;
  document.body.classList.add('open');if(!e||clone)setTimeout(()=>$('amt').focus({preventScroll:true}),300)}
/* herhaling: de rij verschijnt pas na een tik op 'Herhalen' (of als de transactie al herhaalt) */
function repShow(on){$('reprow').classList.toggle('hide',!on);$('repbtn').classList.toggle('hide',on)}
function showRep(){repShow(true);if(!kbTextEl(document.activeElement))$('rep').focus()}
/* haalt de focus uit een scherm, zodat het toetsenbord omlaag gaat */
function blurIn(el){const a=document.activeElement;if(a&&el.contains(a))a.blur()}
function closeForm(){blurIn($('sheet'));document.body.classList.remove('open','viewing')}
/* kijkmodus */
let viewId=null;
const VI={
  amt:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9.5a3.5 3.5 0 100 5"/><path d="M7.5 11h5M7.5 13h5"/></svg>`,
  cat:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/></svg>`,
  date:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
  rep:`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>`};
VI.lnk=`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>`;
const FREQ={weekly:'Herhaalt wekelijks',monthly:'Herhaalt maandelijks',yearly:'Herhaalt jaarlijks'};
function viewEntry(id){
  const e=D.entries.find(x=>x.id===id);if(!e)return;viewId=id;
  const t=typ(e),sg=t==='Income'?'+':t==='Saving'?'':'−',[y,m,d]=e.date.split('-'),sr=e.seriesId?D.series.find(x=>x.id===e.seriesId):null;
  const wd=new Date(+y,+m-1,+d).toLocaleDateString('nl-BE',{weekday:'long'});
  const tg=e.link&&D.entries.find(x=>x.id===e.link),back=D.entries.filter(x=>x.link===e.id&&sgn(x)>0);let lk='',lb='';
  if(sgn(e)>0&&tg&&sgn(tg)<0){lk=`<div>${VI.lnk}<span>Terugbetaling voor ${esc(cap(tg.title))} (−${eur(tg.amount)})</span></div>`;lb='<button type="button" class="link" data-click="vUnlink">Ontkoppelen</button>'}
  else if(sgn(e)>0)lb='<button type="button" class="link" data-click="vLink">Koppelen aan een uitgave</button>';
  else if(sgn(e)<0&&!isBel(e)){
    if(back.length){const r=roundAmt(back.reduce((s,x)=>s+x.amount,0));lk=`<div>${VI.lnk}<span>Terugbetaald: +${eur(r)} · netto −${eur(Math.max(0,roundAmt(e.amount-r)))}</span></div>`
      +back.map(x=>`<div class="bk"><span>${esc(cap(x.title))} · ${fmt(x.date)} · +${eur(x.amount)}</span><button type="button" class="link" data-click="vUnlinkIn" data-a="${esc(x.id)}">Los</button></div>`).join('')}
    lb='<button type="button" class="link" data-click="vLinkIn">Terugbetaling koppelen</button>'}
  $('vbody').innerHTML=`<div class="vtitle">${esc(cap(e.title))}</div><div class="vrows">
  <div class="${vc(e)}">${VI.amt}<span>${sg}${eur(e.amount)}</span><em>${soort(e)}</em></div>
  <div>${VI.cat}<span class="cd" style="background:${cat(e.category).color}"></span><span style="margin-left:-6px">${esc(e.category)}</span></div>
  <div>${VI.date}<span>${wd} ${+d} ${MN[+m-1]} ${esc(y)}</span></div>
  ${e.seriesId?`<div>${VI.rep}<span>${(sr&&FREQ[sr.freq])||'Herhalend'}</span></div>`:''}${lk}</div>${lb}`;
  document.body.classList.add('viewing')}
function closeView(){document.body.classList.remove('viewing')}
function vEdit(){const id=viewId;closeView();openForm(id)}
function vClone(){const id=viewId;closeView();openForm(id,true)}
function vDel(){del(viewId)}
/* koppelen: kies de uitgave die (deels) terugbetaald wordt; zelfde titel eerst, dan de dichtstbijzijnde datum ervoor */
function vLink(){
  const e=D.entries.find(x=>x.id===viewId);if(!e||sgn(e)<=0)return;
  const nt=norm(e.title),sc=x=>{const t=norm(x.title);return(t&&nt&&(t.includes(nt)||nt.includes(t))?0:1e6)+Math.abs(Date.parse(x.date)-Date.parse(e.date))/864e5+(x.date>e.date?400:0)};
  const all=D.entries.filter(x=>sgn(x)<0&&!isBel(x)&&x.id!==e.id).sort((a,b)=>sc(a)-sc(b));
  if(!all.length){alert('Er is geen uitgave om aan te koppelen');return}
  const lab=x=>({label:cap(x.title)+' · '+fmt(x.date)+' · −'+eur(x.amount),v:x.id});
  /* zonder zoekterm: alle uitgaven, de meest waarschijnlijke eerst; met zoekterm: enkel die waarin elk woord voorkomt (titel, datum, bedrag, categorie). Het scherm toont ze per 8, met pijltjes om te bladeren. */
  const find=q=>{const w=norm(q).split(/\s+/).filter(Boolean);if(!w.length)return all.map(lab);
    return all.filter(x=>{const h=norm(x.title+' '+fmt(x.date)+' '+x.date+' '+x.category+' '+eur(x.amount)+' '+x.amount);return w.every(t=>h.includes(t))}).map(lab)};
  ask('Welke uitgave wordt terugbetaald?',find(''),find).then(id=>{if(id)act('linkEntry',[viewId,id],()=>{viewEntry(viewId);okFx('Gekoppeld')})})}
/* vanaf een uitgave: kies een inkomst die (een deel van) deze uitgave terugbetaalt; herhaal om er meer te koppelen */
function vLinkIn(){
  const e=D.entries.find(x=>x.id===viewId);if(!e||sgn(e)>=0)return;
  const nt=norm(e.title),sc=x=>{const t=norm(x.title);return(x.link?1e7:0)+(t&&nt&&(t.includes(nt)||nt.includes(t))?0:1e6)+Math.abs(Date.parse(x.date)-Date.parse(e.date))/864e5+(x.date<e.date?400:0)};
  const all=D.entries.filter(x=>sgn(x)>0&&x.link!==e.id).sort((a,b)=>sc(a)-sc(b));
  if(!all.length){alert('Er is geen inkomst om te koppelen');return}
  const lab=x=>({label:cap(x.title)+' · '+fmt(x.date)+' · +'+eur(x.amount)+(x.link?' · al gekoppeld':''),v:x.id});
  const find=q=>{const w=norm(q).split(/\s+/).filter(Boolean);if(!w.length)return all.map(lab);
    return all.filter(x=>{const h=norm(x.title+' '+fmt(x.date)+' '+x.date+' '+x.category+' '+eur(x.amount)+' '+x.amount);return w.every(t=>h.includes(t))}).map(lab)};
  ask('Welke inkomst is een terugbetaling hiervoor?',find(''),find).then(id=>{if(id)act('linkEntry',[id,viewId],()=>{viewEntry(viewId);okFx('Terugbetaling gekoppeld')})})}
function vUnlinkIn(a){act('linkEntry',[a,''],()=>{viewEntry(viewId);okFx('Losgekoppeld')})}
function vUnlink(){act('linkEntry',[viewId,''],()=>{viewEntry(viewId);okFx('Losgekoppeld')})}
let askCancel=null;/* sluit de openstaande vraag als 'annuleer' (gebruikt door de 'vorige'-knop van de telefoon) */
function ask(title,opts,search){return new Promise(res=>{
  const f=document.activeElement;if(kbTextEl(f))f.blur();/* anders staat de vraag achter het toetsenbord */
  $('askT').textContent=title;const b=$('askB');b.innerHTML='';
  const done=v=>{askCancel=null;document.body.classList.remove('asking');res(v)};
  const mk=o=>{const x=document.createElement('button');x.textContent=o.label;x.className=o.cls||'';if(o.bg){x.style.background=o.bg;x.style.color=o.fg}x.onclick=()=>done(o.v);return x};
  let box=b;
  if(search){/* zoekveld boven de lijst: de lijst eronder wordt telkens opnieuw opgebouwd */
    const q=document.createElement('input');q.type='search';q.className='f askq';q.placeholder='Zoek op titel, datum of bedrag';q.autocomplete='off';q.setAttribute('enterkeyhint','search');
    box=document.createElement('div');
    const N=8;let list=opts,pg=0;
    const pager=document.createElement('div');pager.className='askpg';
    const pb=(t,d,lbl)=>{const x=document.createElement('button');x.type='button';x.textContent=t;x.setAttribute('aria-label',lbl);x.onclick=()=>{pg+=d;draw()};return x};
    const prev=pb('‹',-1,'Vorige uitgaven'),next=pb('›',1,'Volgende uitgaven'),info=document.createElement('span');pager.append(prev,info,next);
    const draw=()=>{box.innerHTML='';const n=list.length,pages=Math.max(1,Math.ceil(n/N));pg=Math.max(0,Math.min(pg,pages-1));
      if(!n){const m=document.createElement('div');m.className='empty';m.textContent='Niets gevonden';box.appendChild(m)}
      list.slice(pg*N,pg*N+N).forEach(o=>box.appendChild(mk(o)));
      pager.classList.toggle('hide',n<=N);prev.disabled=pg<=0;next.disabled=pg>=pages-1;info.textContent=(pg*N+1)+'–'+Math.min(n,pg*N+N)+' van '+n};
    q.addEventListener('input',()=>{list=search(q.value);pg=0;draw()});
    b.appendChild(q);b.appendChild(pager);b.appendChild(box);draw()}
  else opts.forEach(o=>box.appendChild(mk(o)));
  b.appendChild(mk({label:'Annuleer',v:null,cls:'ghost'}));
  askCancel=()=>done(null);
  document.body.classList.add('asking')})}
const inSeries=id=>{const e=D.entries.find(x=>x.id===id);return e&&e.seriesId};
/* na het opslaan even een vinkje tonen voordat het scherm (formulier of categorie) sluit: dit vervangt de oude melding onderaan */
function savedAnim(sh,close){
  sh=sh||$('sheet');close=close||closeForm;blurIn(sh);sh.scrollTop=0;
  const calm=window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;
  if(navigator.vibrate)try{navigator.vibrate(12)}catch(e){}
  sh.classList.add('saved');
  setTimeout(()=>{close();setTimeout(()=>sh.classList.remove('saved'),400)},calm?150:650)}
async function save(){
  const amount=parseAmt($('amt').value);
  if(!validAmt(roundAmt(amount))){alert('Vul een geldig bedrag in, bv. 12,50 of 1.234,56 (hoogstens 2 decimalen).');return}
  if(!$('date').value){alert('Kies een datum');return}
  if(!validDate($('date').value)){alert('Ongeldige datum: het jaar moet tussen 1990 en 2100 liggen.');return}
  if($('date').value>todayStr()&&$('rep').value==='none'){repShow(true);alert('De datum mag niet in de toekomst liggen. Kies een herhaling als dit later start.');return}
  const e={id:editId,title:$('title').value.trim()||fcat,category:fcat,type:isSavCat(fcat)||keepSav===fcat?'Saving':ftype,amount:roundAmt(amount),date:$('date').value,repeat:$('rep').value,sid:uid(),newId:uid(),created:Date.now()};
  let scope='one';
  if(editId&&inSeries(editId)){
    scope=await ask('Terugkerende transactie aanpassen',[{label:'Alleen deze transactie',v:'one',cls:'pri'},{label:'Deze en alle toekomstige',v:'future'}]);
    if(!scope)return}
  if(splitOn){
    const a2=parseAmt($('amt2').value);
    if(!validAmt(roundAmt(a2))){alert('Vul een geldig bedrag in voor het tweede deel, bv. 12,50.');return}
    if(!fcat2){alert('Kies een categorie voor het tweede deel');return}
    e.created=Date.now()+1;/* het eerste deel komt in de lijst bovenaan */
    const e2={id:null,title:$('title').value.trim()||fcat2,category:fcat2,type:isSavCat(fcat2)?'Saving':ftype,amount:roundAmt(a2),date:e.date,repeat:e.repeat,sid:uid(),newId:uid(),created:Date.now()};
    actMany([['saveEntry',[e,'one']],['saveEntry',[e2,'one']]],()=>{render();savedAnim()});return}/* actMany tekent zelf niet opnieuw als er een 'done' is meegegeven */
  act('saveEntry',[e,scope],savedAnim);
}
async function del(id){
  id=id||editId;const e=D.entries.find(x=>x.id===id);let scope='one';
  const nm=e?`“${e.title}” (${eur(e.amount)})`:'deze transactie';
  if(inSeries(id)){scope=await ask(`${nm} verwijderen?`,[{label:'Alleen deze transactie verwijderen',v:'one',cls:'dng'},{label:'Deze en alle toekomstige verwijderen',v:'future',cls:'dng'}])}
  else scope=await ask(`${nm} definitief verwijderen?`,[{label:'Ja, verwijder',v:'one',cls:'dng'}]);
  if(!scope)return;act('deleteEntry',[id,scope],()=>{closeForm();okFx(scope==='future'?'Transacties verwijderd':'Transactie verwijderd','del')});
}
/* ---------- export (Excel + PDF) ---------- */
/* De exportbibliotheken staan in js/vendor (zelf gehost, vaste versies): geen scripts van andere sites, en ze werken ook offline.
   Versies: jsPDF 4.2.1, jspdf-autotable 5.0.9, SheetJS 0.18.5 (mini-build: genoeg om Excel te schrijven). Bijwerken = nieuwe bestanden in js/vendor, namen hieronder en in service-worker.js aanpassen. */
const LIBS={xlsx:[['js/vendor/xlsx-0.18.5.mini.min.js']],
  pdf:[['js/vendor/jspdf-4.2.1.min.js'],['js/vendor/jspdf-autotable-5.0.9.min.js']]};
const loaded={};
const loadJs=([src,sri])=>new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.crossOrigin='anonymous';if(sri)s.integrity=sri;s.onload=ok;s.onerror=()=>ko(new Error('Kon de exportbibliotheek niet laden. Controleer je internetverbinding.'));document.head.appendChild(s)});
async function need(k){if(loaded[k])return;for(const u of LIBS[k])await loadJs(u);loaded[k]=1}
const server=(fn,...a)=>api(fn,a);
let dlBtn=null;   /* de knop die is ingedrukt: alleen die toont dat hij bezig is */
async function wrap(f){const b=dlBtn;dlBtn=null;if(b)b.classList.add('dlbusy');document.body.classList.add('busy');try{await f()}catch(e){alert(e.message||e)}finally{document.body.classList.remove('busy');if(b)b.classList.remove('dlbusy')}}
const num=n=>n.toLocaleString('nl-BE',{minimumFractionDigits:2,maximumFractionDigits:2});
const dt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d,12))};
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
/* één knop voor de back-up: eerst kiezen tussen PDF en Excel */
async function backup(){const k=await ask('Back-up downloaden als',[{label:'PDF',v:'pdf',cls:'pri'},{label:'Excel',v:'xlsx',cls:'pri'}]);if(k)exportAll(k,$('bkbtn'))}
function exportAll(k,b){
  dlBtn=b||null;const l=[...D.entries].sort((a,b)=>a.date.localeCompare(b.date)),n='budget-back-up-'+todayStr();
  k==='xlsx'?exportXLSX(l,n,null):exportPDF(l,'Back-up: alle transacties',n,['Alle transacties'])}

/* ---------- lokaal werken + handmatig synchroniseren ---------- */
const uid=()=>(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const LOCAL={saveEntry:lSaveEntry,linkEntry:lLinkEntry,deleteEntry:lDeleteEntry,saveCategory:lSaveCategory,deleteCategory:lDeleteCategory,archiveCategory:lArchiveCategory,reorderCategories:applyOrder};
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
  if(syncing)return;
  if(!navigator.onLine){if(!auto)ask('Je bent offline. Je wijzigingen blijven bewaard; synchroniseer zodra je weer internet hebt.',[{label:'OK',v:'ok',cls:'pri'}]);return}
  syncing=true;
  setSync('done spin');document.body.classList.add('busy');
  const parked=[];   /* wijzigingen die de server weigerde: {fn,args,err}. De rest van de wachtrij gaat gewoon door. */
  const end=()=>{syncing=false;document.body.classList.remove('busy')};
  const requeue=()=>{const re=parked.splice(0).map(({fn,args})=>({fn,args}));if(re.length){ops.push(...re);saveOps()}return re};
  /* handmatig: vraag wat te doen. Automatisch (enkel bij het openen): stil blijven, de knop blijft rood en je synchroniseert zelf met de knop */
  const fail=m=>{requeue();end();
    if(auto){setSync(ops.length?'dirty':'')}
    else syFail(m)};
  const finish=()=>{
    const errs=parked.map(x=>x.err),re=requeue();end();
    if(!re.length){setSync('done');doneT=setTimeout(()=>setSync(''),2500);if(!auto)okFx('Gesynchroniseerd');return}
    re.forEach(o=>{try{LOCAL[o.fn](...o.args)}catch(e){}});render();setSync('dirty');   /* ze blijven bewaard en lokaal zichtbaar tot jij beslist */
    if(!auto)rejected(re,errs)};
  const step=()=>{
    const batch=ops.slice(0,SYNC_CHUNK),more=ops.length>batch.length;
    api('syncOps',[batch.map(o=>({fn:o.fn,args:o.args})),!more]).then(d=>{
        if(d&&Array.isArray(d.failed))d.failed.forEach(f=>{const o=batch[f.i];if(o)parked.push({fn:o.fn,args:o.args,err:f.error})});
        if(more&&d){gen++;ops=ops.slice(batch.length);saveOps();step();return}   /* tussenportie: de server stuurt geen gegevens terug, enkel de laatste portie doet dat */
        if(!d||!d.entries){fail('geen gegevens ontvangen van de server.');return}
        delete d.failed;saveCache(d);gen++;D=fixD(d);ops=ops.slice(batch.length);saveOps();
        ops.forEach(o=>{try{LOCAL[o.fn](...o.args)}catch(e){}});   /* resterende en nieuwe wijzigingen opnieuw lokaal toepassen */
        render();
        if(ops.length){step();return}
        finish()},
      e=>{if(e&&e.auth){requeue();end();setSync(ops.length?'dirty':'');return}fail(e&&e.message||String(e))})};
  step()}
/* de server weigerde een of meer wijzigingen: de rest is wél doorgekomen */
async function rejected(list,errs){
  const n=list.length,msg=[...new Set(errs)].slice(0,3).join(' · ');
  const r=await ask(`${n} ${n===1?'wijziging werd':'wijzigingen werden'} door de server geweigerd (${msg}). Alle andere wijzigingen zijn wel opgeslagen.`,
    [{label:'Opnieuw proberen',v:'retry',cls:'pri'},{label:'Deze wijzigingen weggooien',v:'drop',cls:'dng'}]);
  if(r==='retry'){sync();return}
  if(r==='drop'&&await ask(`Weet je het zeker? ${n===1?'Deze wijziging gaat':'Deze '+n+' wijzigingen gaan'} definitief verloren.`,[{label:'Ja, weggooien',v:'ok',cls:'dng'}])){
    ops=ops.filter(o=>!list.includes(o));saveOps();setSync(ops.length?'dirty':'');load()}}
/* ---------- synchroniseren ----------
   Enkel bij het openen van de app wordt er één keer automatisch gesynchroniseerd (als er nog wijzigingen openstonden).
   Daarna gebeurt het alleen nog met de sync-knop. Niet gesynchroniseerde wijzigingen blijven veilig op het toestel bewaard. */
function openSync(){if(ops.length&&getTok()&&navigator.onLine)sync(true)}
async function syFail(m){
  setSync(ops.length?'dirty':'');
  const r=await ask('Synchroniseren mislukt: '+m,[{label:'Opnieuw proberen',v:'retry',cls:'pri'},{label:'Mijn wijzigingen weggooien en herladen',v:'drop',cls:'dng'}]);
  if(r==='retry')sync();
  else if(r==='drop'&&await ask(`Weet je het zeker? ${ops.length} niet-gesynchroniseerde ${ops.length===1?'wijziging gaat':'wijzigingen gaan'} definitief verloren.`,[{label:'Ja, alles weggooien',v:'ok',cls:'dng'}])){ops=[];saveOps();setSync('');load()}}

/* ===== verbinding met Apps Script + toegangscode ===== */
const CFG=window.CONFIG||{};
const TK='budget_session';
const getTok=()=>{try{return localStorage.getItem(TK)||''}catch(e){return ''}};
const setTok=t=>{try{t?localStorage.setItem(TK,t):localStorage.removeItem(TK)}catch(e){}};
async function post(body){
  if(!navigator.onLine)throw new Error('Geen internetverbinding. Probeer het opnieuw zodra je online bent.');
  /* geen eindeloos wachten als Apps Script blijft hangen (de server wacht zelf al maximaal 60 s op de vergrendeling) */
  const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),90000);
  let r;try{r=await fetch(CFG.API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),redirect:'follow',signal:ac.signal})}
  catch(e){clearTimeout(tm);throw new Error(ac.signal.aborted?'De server antwoordt niet (na 90 s gestopt). Je wijzigingen blijven bewaard; probeer het zo opnieuw.':'De server is niet bereikbaar. Controleer je verbinding en probeer opnieuw.')}
  let j;try{j=await r.json()}catch(e){throw new Error('Ongeldig antwoord van de server (controleer de Web-app-URL en de implementatie-instellingen).')}finally{clearTimeout(tm)}
  return j}
async function api(fn,args){
  const j=await post({token:getTok(),action:fn,args:args||[]});
  if(j.ok)return j.data;
  const e=new Error(j.error||'Onbekende fout');
  if(j.code==='auth'){setTok('');try{localStorage.removeItem(CK)}catch(x){}e.auth=true;showLogin()}
  throw e}
const EYE={on:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',off:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.5 10.5 0 0112 5c6.5 0 10.5 7 10.5 7a17 17 0 01-3.2 3.9M6.5 6.6A16.6 16.6 0 001.5 12S5.5 19 12 19c1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 004.2 4.2"/></svg>'};
function showCode(on){const i=$('lcode'),b=$('leye');i.type=on?'text':'password';b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'Verberg paswoord':'Toon paswoord');b.innerHTML=on?EYE.off:EYE.on}
$('leye').addEventListener('pointerdown',e=>e.preventDefault());/* het toetsenbord blijft open */
$('leye').onclick=()=>{const i=$('lcode'),p=i.selectionStart;showCode(i.type==='password');i.focus();try{i.setSelectionRange(p,p)}catch(e){}};
function showLogin(msg){showCode(false);$('login').classList.remove('hide');$('lerr').textContent=String(msg||'').replace(/onjuiste toegangscode/i,'Onjuist paswoord').replace(/de toegangscode/gi,'het paswoord').replace(/toegangscode/gi,'paswoord');setTimeout(()=>$('lcode').focus(),50)}
async function doLogin(){
  const code=$('lcode').value,btn=$('lbtn');if(btn.disabled)return;
  if(!code){const i=$('lcode');i.classList.remove('shake');void i.offsetWidth;i.classList.add('shake');i.focus();return}/* leeg veld: schudden */
  $('lerr').textContent='';document.body.classList.add('busy');btn.disabled=true;btn.classList.add('wait');btn.textContent='Bezig met inloggen…';
  try{
    const j=await post({action:'login',code});
    if(!j.ok)throw new Error(j.error||'Inloggen mislukt');
    setTok(j.token);$('lcode').value='';showCode(false);$('login').classList.add('hide');
    if(ops.length)sync();else load()}
  catch(e){$('lerr').textContent=String(e.message||e).replace(/onjuiste toegangscode/i,'Onjuist paswoord').replace(/de toegangscode/gi,'het paswoord').replace(/toegangscode/gi,'paswoord')}
  finally{document.body.classList.remove('busy');const b=$('lbtn');b.disabled=false;b.classList.remove('wait');b.textContent='Inloggen'}}
$('lbtn').onclick=doLogin;$('lcode').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin()});
async function logout(){
  /* altijd eerst bevestigen; met openstaande wijzigingen met een duidelijke waarschuwing */
  const open=ops.length>0;
  if(!await ask(open?'Je hebt nog niet-gesynchroniseerde wijzigingen. Die gaan verloren als je uitlogt.':'Weet je zeker dat je wilt uitloggen?',[{label:open?'Toch uitloggen':'Ja, uitloggen',v:'ok',cls:'dng'}]))return;
  ops=[];saveOps();setTok('');try{localStorage.removeItem(CK)}catch(e){}
  location.reload()}
function netState(){$('offline').classList.toggle('hide',navigator.onLine)}
window.addEventListener('online',netState);
/* verbinding terug: wachtende wijzigingen doorsturen, anders de nieuwste gegevens ophalen */
window.addEventListener('online',()=>{if(!getTok())return;$('stale').classList.add('hide');if(ops.length)openSync();else refresh()});
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
window.addEventListener('offline',netState);netState();
if('serviceWorker' in navigator){const had=!!navigator.serviceWorker.controller;let rl=false;
  /* nooit herladen midden in een invoer: open formulier, zoeken, instellingen of nog niet verzonden wijzigingen */
  const veilig=()=>!ops.length&&!document.body.classList.contains('open')&&view!=='search'&&view!=='settings';
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!rl&&veilig()){rl=true;location.reload()}});
  /* terug naar de app: meteen kijken of er een nieuwe versie is */
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&veilig())navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).catch(()=>{})});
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

/* toont meteen de laatst opgeslagen gegevens en haalt op de achtergrond de nieuwste op */
function refresh(){
  if(!navigator.onLine)return;   /* offline: de bewaarde gegevens blijven staan, de offline-melding volstaat */
  const g=++gen;document.body.classList.add('busy');
  api('getAll',[]).then(d=>{
      document.body.classList.remove('busy');
      if(g!==gen||syncing||!d||!d.entries)return;   /* ondertussen gesynchroniseerd: die gegevens zijn nieuwer */
      saveCache(d);D=fixD(d);$('stale').classList.add('hide');
      applyPending();render()},
    e=>{document.body.classList.remove('busy');if(e&&e.auth)return;$('stale').classList.remove('hide')})}
/* ===== 'vorige'-knop van de telefoon =====
   Elke open "laag" (een oudere maand, andere tab, zoeken, selecteren, bekijken, formulier, categorie bewerken, dropdown, bevestiging)
   krijgt één plekje in de browsergeschiedenis. 'Vorige' sluit dan alleen de bovenste laag.
   Pas op het startscherm (tab Transacties, niets open) is er niets meer te sluiten en gaat de app dicht.
   Het aantal geschiedenis-plekjes wordt altijd afgeleid uit wat er echt open staat, dus ook knoppen als
   Annuleer, Opslaan of ✕ blijven kloppen. Volgorde: onderste laag eerst, bovenste laag laatst. */
const LAYERS=[
  ['month',()=>key(cur)!==key(new Date()),                            ()=>{const d=new Date();cur=new Date(d.getFullYear(),d.getMonth(),1);render()}],
  ['tab',   ()=>(view==='search'||view==='drill'||view==='settings'?lastView:view)!=='entries',          ()=>tab('entries')],
  ['search',()=>view==='search',                                       ()=>toggleSearch()],
  ['drill', ()=>view==='drill',                                        ()=>closeDrill()],
  ['settings',()=>view==='settings',                                   ()=>closeSettings()],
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

/* ===== gebeurtenissen: geen inline handlers meer (zo kan de CSP 'unsafe-inline' weigeren) =====
   Knoppen dragen data-click="naam" en eventueel data-a="argument". Alleen functies in deze lijst kunnen zo worden aangeroepen. */
const ACT={toggleFilters,showRep,backup,toggleSplit,closeForm,closeCat,vEdit,vDel,vLink,vLinkIn,vUnlinkIn,vUnlink,vClone,toggleSearch,toggleSec,openSettings,toggleCdd,toggleCdd2,tab,sync:()=>sync(),setType,selStop,selDel,selAll,selEdit,saveCat,save,resetSearch,openForm:()=>openForm(),mv,pickMonth,pickTile,pickRow,
  exportSearch,exportAll,delCat,closeView,closeTop,archCat,openCat,pickColor,logout,togS,moreRes,pickTitle,pickSearch,pickCat,pickCat2};
document.addEventListener('click',e=>{
  const el=e.target.closest&&e.target.closest('[data-click]');if(!el)return;
  const f=Object.prototype.hasOwnProperty.call(ACT,el.dataset.click)&&ACT[el.dataset.click];if(!f)return;
  let a=el.dataset.a;if(a===undefined)return f();
  f(/^-?\d+$/.test(a)?+a:a,el)});
[['sug-title'],['sug-sq']].forEach(([id])=>$(id).addEventListener('mousedown',e=>e.preventDefault()));
['amt','amt2'].forEach(id=>$(id).addEventListener('input',updSplit));
$('amt').addEventListener('input',amtFit);amtFit();
$('title').addEventListener('input',e=>{showSug('sug-title',e.target.value,'pickTitle');autoCat()});
$('title').addEventListener('blur',()=>hideSug('sug-title'));
$('sq').addEventListener('input',e=>{S.q=e.target.value;runSearch(true);showSug('sug-sq',e.target.value,'pickSearch')});
$('sq').addEventListener('blur',()=>hideSug('sug-sq'));
$('sf').addEventListener('change',e=>{S.from=e.target.value;runSearch(true)});
$('st').addEventListener('change',e=>{S.to=e.target.value;runSearch(true)});

/* ===== toetsenbord: formulieren schuiven mee omhoog =====
   Op Android bedekt het toetsenbord de pagina zonder die kleiner te maken. Daarom meten we het zichtbare deel (visualViewport)
   en zetten we --kb (hoogte toetsenbord) en --vvh (zichtbare hoogte) in de CSS: het formulier staat dan boven het toetsenbord. */
const kbTextEl=el=>!!el&&(el.tagName==='TEXTAREA'||(el.tagName==='INPUT'&&/^(text|password|search|number|tel|email|url)$/.test(el.type||'text')));
let kbBase=window.innerHeight;
/* Transactieformulier: een tik op een knop of naast een veld houdt de focus in het tekstveld, dus blijft het toetsenbord staan
   tot je opslaat of annuleert. Datum en herhaling niet: die openen hun eigen kiezer. */
$('sheet').addEventListener('mousedown',e=>{if(kbTextEl(document.activeElement)&&!e.target.closest('input,select'))e.preventDefault()});
/* de titelsuggesties sluiten nu niet meer via 'blur', dus ook bij een tik elders in het formulier */
$('sheet').addEventListener('click',e=>{if(!e.target.closest('#title,#sug-title'))hideSugNow('sug-title')});
function kbPlace(){
  const v=window.visualViewport,r=document.documentElement;if(!v)return;
  if(!kbTextEl(document.activeElement)&&v.height+v.offsetTop>=window.innerHeight-1)kbBase=Math.max(window.innerHeight,v.height);
  const gap=Math.max(0,Math.round(window.innerHeight-v.height-v.offsetTop));
  const open=kbTextEl(document.activeElement)&&kbBase-v.height>120;
  if(open){r.style.setProperty('--kb',gap+'px');r.style.setProperty('--vvh',Math.round(v.height)+'px');r.style.setProperty('--vvt',Math.round(v.offsetTop)+'px')}
  else{['--kb','--vvh','--vvt'].forEach(p=>r.style.removeProperty(p))}
  document.body.classList.toggle('kbopen',open)}
if(window.visualViewport){visualViewport.addEventListener('resize',kbPlace);visualViewport.addEventListener('scroll',kbPlace)}
document.addEventListener('focusin',e=>{if(kbTextEl(e.target))setTimeout(kbPlace,50)});
document.addEventListener('focusout',()=>setTimeout(kbPlace,80));
/* Enter: van bedrag naar omschrijving; in de rest van het transactieformulier blijft het toetsenbord staan.
   Elders (zoeken, categorienaam) sluit Enter het toetsenbord. Het inlogveld logt zelf in. */
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing)return;const t=e.target;
  if(!kbTextEl(t)||t.tagName==='TEXTAREA'||t.id==='lcode')return;e.preventDefault();
  if(t.id==='amt')$('title').focus();
  else if(t.id==='title')hideSugNow('sug-title');
  else if(t.id!=='amt2')t.blur()});

/* de app gaat naar de achtergrond (andere app, scherm uit, tabblad weg): wachtende wijzigingen stil doorsturen */
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')openSync()});
window.addEventListener('pagehide',openSync);
function start(){
  if(!CFG.API_URL||/PLAK_HIER/.test(CFG.API_URL)){showErr('De app is nog niet ingesteld: vul de Web-app-URL in js/config.js in.');return}
  if(!getTok()){showLogin();return}
  if(ops.length){setSync('dirty');setTimeout(openSync,2500)}
  const c=loadCache();if(c){D=fixD(c);applyPending();render();refresh()}else load()}
start();

/* titels in de lijst breken enkel op spaties; past één woord niet, dan wordt het lettertype van die titel kleiner (tot 13px) */
function fitTitles(){
  const l=[...document.querySelectorAll('.item .t b')];l.forEach(b=>{b.style.fontSize='';b.style.overflowWrap='normal'});/* normaal afbreken: een te lang woord steekt dan uit, zodat we het kunnen meten */
  l.forEach(b=>{const tn=b.firstChild;if(!b.offsetParent||!tn||tn.nodeType!==3)return;
    const t=tn.textContent,re=/\S{9,}/g,r=document.createRange();let w=0,m;
    while((m=re.exec(t))){r.setStart(tn,m.index);r.setEnd(tn,m.index+m[0].length);w=Math.max(w,r.getBoundingClientRect().width)}
    const room=b.clientWidth;if(w>room-1)b.style.fontSize=Math.max(13,Math.floor(parseFloat(getComputedStyle(b).fontSize)*(room-2)/w*2)/2)+'px'});
  l.forEach(b=>b.style.overflowWrap='')}/* past een woord ook op 13px niet, dan breekt de stijlregel het alsnog af (beter dan buiten het scherm) */
{let ft=0;const go=()=>{cancelAnimationFrame(ft);ft=requestAnimationFrame(fitTitles)};
 ['v-entries','v-drill','sres'].forEach(id=>{const n=$(id);if(n)new MutationObserver(go).observe(n,{childList:true})});
 window.addEventListener('resize',go);go()}

/* tijdens het scrollen (en heel even erna) worden de zwevende knoppen doorzichtig */
let scrolT;
addEventListener('scroll',()=>{document.body.classList.add('scrolt');clearTimeout(scrolT);scrolT=setTimeout(()=>document.body.classList.remove('scrolt'),400)},{passive:true});
