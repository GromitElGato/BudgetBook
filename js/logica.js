/* Rekenregels van Budget Book: wat telt als uitgave, inkomst, belegging of spaargeld, hoe herhalingen vallen en hoe wijzigingen lokaal worden toegepast.
   Geen DOM hier: de functies lezen enkel de globale gegevens D (die in app.js staat). Daardoor kunnen ze ook in Node getest worden (zie tests/). */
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
const typ=e=>svc(e)?'Saving':(e.type||cat(e.category).type);/* alles in een spaarcategorie is spaargeld; anders staat het type op de transactie */
const vc=e=>({Income:'pos',Saving:'sav'}[typ(e)]||'neg');
const sums=l=>{const m=Object.create(null);l.forEach(e=>m[e.category]=(m[e.category]||0)+e.amount);Object.keys(m).forEach(k=>m[k]=roundAmt(m[k]));return m};
const kindOf=e=>isBel(e)?'bel':typ(e)==='Saving'?'sav':sgn(e)>0?'inc':'exp';/* zelfde indeling als in Categorieën */
const isSavCat=n=>cat(n).type==='Saving';
/* Strikt: '12', '12,5', '12.50', '1234,56', '1.234,56', '1,234.56', '1.234.567'. Alles wat dubbelzinnig of onleesbaar is ('1.234', '12abc', '1e9') geeft NaN. */
const parseAmt=v=>{const s=String(v).replace(/[€\s\u00a0]/g,'');
  let m=/^(\d+)(?:[.,](\d{1,2}))?$/.exec(s);if(m)return Number(m[1]+'.'+(m[2]||'0'));
  m=/^([1-9]\d{0,2}(?:([.,])\d{3})(?:\2\d{3})*)(?:([.,])(\d{1,2}))?$/.exec(s);
  if(m&&m[3]!==m[2]&&(m[3]||/[.,].*[.,]/.test(m[1])))return Number(m[1].replace(/[.,]/g,'')+'.'+(m[4]||'0'));
  return NaN};
const roundAmt=n=>Math.round(n*100)/100;
/* dezelfde grenzen als de server (Code.gs), zodat een wijziging die lokaal lukt ook bij het synchroniseren lukt */
const validAmt=n=>typeof n==='number'&&n>=0.01&&n<1e9;
const validDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s)))return false;const[y,m,d]=String(s).split('-').map(Number),t=new Date(Date.UTC(y,m-1,d));
  return y>=1990&&y<=2100&&t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d};
const ID_RE=/^[A-Za-z0-9_-]{1,80}$/;
const SRT={Income:'Inkomst',Saving:'Sparen',Expense:'Uitgave'};
function totals(l){const t={inc:0,exp:0,bel:0,sav:0};l.forEach(e=>{const k=typ(e);if(svc(e)&&k!=='Saving')return;if(k==='Income')t.inc+=e.amount;else if(k==='Saving')t.sav+=e.amount;else if(isBel(e))t.bel+=e.amount;else t.exp+=e.amount});Object.keys(t).forEach(k=>t[k]=roundAmt(t[k]));return t}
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
const cap=s=>{s=String(s==null?'':s);return s.charAt(0).toUpperCase()+s.slice(1)};/* titels beginnen altijd met een hoofdletter */
function lSaveEntry(e,scope){
  /* zelfde controles als saveEntry_ op de server: een wijziging die hier faalt, komt nooit in de wachtrij */
  if(['none','weekly','monthly','yearly'].indexOf(e.repeat||'none')<0)throw new Error('Ongeldige herhaling');
  if(!validDate(e.date))throw new Error('Ongeldige datum (jaar tussen 1990 en 2100)');
  [e.id,e.sid,e.newId].forEach(x=>{if(x&&!ID_RE.test(String(x)))throw new Error('Ongeldig id')});
  if(!validAmt(roundAmt(Number(e.amount))))throw new Error('Het bedrag moet groter zijn dan 0 en kleiner dan 1.000.000.000');
  if(['Expense','Income','Saving'].indexOf(e.type)<0)throw new Error('Kies een soort: uitgave, inkomst of sparen');
  e=Object.assign({},e,{repeat:e.repeat||'none',title:cap(String(e.title||'').trim().slice(0,200))});
  const amount=roundAmt(Number(e.amount)),freq=e.repeat==='none'?'':e.repeat,type=e.type;
  const c=D.categories.find(x=>x.name===e.category);
  if(!c)throw new Error('Categorie niet gevonden');
  const newSeries=start=>{D.series=D.series.filter(x=>x.id!==e.sid);D.series.push({id:e.sid,title:e.title,category:e.category,amount,start,freq,end:'',skip:'',type});return e.sid};
  if(!e.id){
    if(freq)newSeries(e.date);
    else putEntry({id:e.newId,date:e.date,title:e.title,category:e.category,amount,type,seriesId:'',occ:'',created:e.created||Date.now()});
  }else{
    const old=D.entries.find(x=>x.id===e.id);if(!old)throw new Error('Transactie niet gevonden');
    const base={id:old.id,date:e.date,title:e.title,category:e.category,amount,seriesId:old.seriesId||'',occ:old.occ||'',type,created:old.created};if(old.link)base.link=old.link;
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
  if(name.length>30)throw new Error('De naam is te lang (maximaal 30 tekens)');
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

/* Koppelen: een inkomst (bv. een terugbetaling van CM of IKEA) kan aan één uitgave gekoppeld worden (e.link = id van die uitgave).
   In de statistieken telt zo'n terugbetaling niet als inkomst maar verlaagt ze die uitgave, hoogstens tot 0 (een overschot blijft inkomst).
   De lijst met transacties blijft ongewijzigd; het saldo ook. */
function eff(l){
  const byId=new Map(D.entries.map(e=>[e.id,e])),cov=new Map(),left=new Map();
  D.entries.filter(e=>e.link&&sgn(e)>0).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0).forEach(i=>{
    const x=byId.get(i.link);if(!x||sgn(x)>=0||isBel(x))return;
    const c=Math.min(roundAmt(x.amount-(cov.get(x.id)||0)),i.amount);if(c<=0)return;
    cov.set(x.id,roundAmt((cov.get(x.id)||0)+c));left.set(i.id,roundAmt(i.amount-c))});
  return l.map(e=>cov.has(e.id)?Object.assign({},e,{amount:roundAmt(e.amount-cov.get(e.id))}):left.has(e.id)?Object.assign({},e,{amount:left.get(e.id)}):e).filter(e=>e.amount>0)}
function linkSet(){/* ids van transacties die in een geldige koppeling zitten */
  const s=new Set(),byId=new Map(D.entries.map(e=>[e.id,e]));
  D.entries.forEach(i=>{const x=i.link&&byId.get(i.link);if(x&&sgn(i)>0&&sgn(x)<0&&!isBel(x)){s.add(i.id);s.add(x.id)}});return s}
function lLinkEntry(id,link){
  const e=D.entries.find(x=>x.id===id);if(!e)throw new Error('Transactie niet gevonden');
  link=String(link||'');
  if(link){const t=D.entries.find(x=>x.id===link);if(!t)throw new Error('Die uitgave bestaat niet meer');
    if(sgn(e)<=0||sgn(t)>=0||isBel(t))throw new Error('Koppel een inkomst aan een uitgave');e.link=link}
  else delete e.link}
