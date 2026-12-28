// ربط بشيت عن طريق Apps Script - ديوني (بدون تسجيل دخول)
(function(){
'use strict';
const SYNC_KEYS=['diyoni.db','diyoni.mode','diyoni.palette'];
const URL_OK=/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/;
let timer=null,busy=false,again=false,changes=0,lastError='',note='';

const gCfg=()=>{try{const c=JSON.parse(localStorage.getItem('diyoni_sheet')||'null');return c&&c.url?c:null;}catch(e){return null;}};
const gSaveCfg=c=>localStorage.setItem('diyoni_sheet',JSON.stringify(c));
/* مسح بقايا الربط القديم */
localStorage.removeItem('diyoni_token');localStorage.removeItem('diyoni_email');

const MESSAGES={auth:'كلمة السر غلط',setup:'اكتب كلمة سر (12 حرف على الأقل) بالسكربت وانشره من جديد',
  net:'ما قدرنا نوصل للسكربت، تأكد من النت والرابط وإنه النشر متاح للجميع (Anyone)'};
async function api(c,body){
  let out;
  try{
    /* text/plain عشان المتصفح ما يبعت طلب فحص ما بيدعمه Apps Script */
    const r=await fetch(c.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({...body,key:c.key})});
    out=await r.json();
  }catch(e){throw new Error('net');}
  if(!out.ok)throw new Error(out.error);
  return out;
}
const explain=e=>MESSAGES[e.message]||'خطأ من السكربت: '+String(e.message).slice(0,120);

function statusText(){
  const c=gCfg();
  if(!c)return note||'غير مربوط. بياناتك محفوظة على هادا الجهاز بس';
  if(busy)return 'جاري المزامنة...';
  if(!navigator.onLine)return c.dirty?'بدون نت، تعديلاتك محفوظة وبترتفع لما يرجع النت':'بدون نت';
  if(lastError)return lastError;
  return c.dirty?'رح يتزامن بعد شوي':'متزامن'+(c.at?' - آخر مزامنة '+c.at:'');
}
function gStatus(t){note=t;const e=document.getElementById('gSheetStatus');if(e)e.textContent=t;}
function refresh(){gPaint();if(window.diyoniUpdateSyncUI)window.diyoniUpdateSyncUI();}

/* صندوق المزامنة بالإعدادات */
function gPaint(){
  const box=document.querySelector('.sync-box');
  if(!box)return;
  const linked=!!gCfg();
  if(box.dataset.linked!==String(linked)){
    box.dataset.linked=String(linked);
    const btn=(g,label,cls)=>'<button type="button" class="btn '+(cls||'')+'" data-g="'+g+'">'+label+'</button>';
    box.innerHTML='<div class="muted small" id="gSheetStatus"></div>'+
      (linked?'<div class="sync-actions">'+btn('sync','مزامنة الآن','primary')+btn('off','فصل الربط','danger')+'</div>'
             :'<input class="input" id="gUrl" type="url" placeholder="رابط السكربت (ينتهي بـ exec)" autocomplete="off">'+
              '<input class="input" id="gKey" type="password" placeholder="كلمة السر" autocomplete="current-password">'+
              '<div class="sync-actions">'+btn('connect','ربط','primary')+'</div>');
  }
  const s=document.getElementById('gSheetStatus'),t=statusText();
  if(s&&s.textContent!==t)s.textContent=t;
}

function localData(){
  try{return JSON.parse(localStorage.getItem('diyoni.db')||'{}')||{};}catch(e){return {};}
}
const hasData=db=>!!((db.users||[]).length||(db.debts||[]).length);
function remoteHasData(data){
  try{return hasData(JSON.parse(data['diyoni.db']||'{}'));}catch(e){return false;}
}
function applyRemote(data){
  SYNC_KEYS.forEach(k=>{if(typeof data[k]==='string')localStorage.setItem(k,data[k]);});
  const c=gCfg();c.rev=data.__rev;c.dirty=false;gSaveCfg(c);
  location.reload();
}

/* ===== محتوى أوراق العرض ===== */
/* التاريخ والوقت كرقم حقيقي، عشان الترتيب والفلترة يزبطوا */
function serial(v){
  const m=/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?/.exec(String(v||''));
  return m?(Date.UTC(+m[1],m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0))-Date.UTC(1899,11,30))/864e5:'';
}
const nowText=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;};
const state=b=>b>0?'مدين لي':b<0?'أنا مدين له':'متوازن';
const kind=e=>e.pay?'دفعة':e.delta>0?'زدت عليه':'نقصت منه';

/* أنواع الأعمدة: t نص، d تاريخ، dt تاريخ ووقت، m مبلغ بإشارة، g أخضر، r أحمر، n عدد */
function buildTabs(){
  const R=window.diyoniReport();
  const sum=(a,f)=>a.reduce((s,x)=>s+Math.round(f(x)*100),0)/100;
  const people=R.people.slice().sort((a,b)=>Math.abs(b.balance)-Math.abs(a.balance));
  const active=people.filter(p=>!p.archived);
  const all=[];
  people.forEach(p=>p.entries.forEach(e=>all.push({p,e})));
  all.sort((a,b)=>String(b.e.date).localeCompare(a.e.date)||String(b.e.added).localeCompare(a.e.added));
  const last=p=>p.entries.reduce((m,e)=>String(e.added)>m?String(e.added):m,'');

  const table=(cols,rows)=>({cols,values:[cols.map(c=>c[0])].concat(rows)});
  const tabs={};
  tabs['أشخاص']=table(
    [['الاسم',190,'t'],['رقم الجوال',150,'t'],['الرصيد',130,'m'],['الحالة',120,'t'],['مجموع ما زاد',130,'g'],['مجموع ما نقص',130,'r'],['ديون مفتوحة',110,'n'],['متأخرة',90,'n'],['عدد الحركات',110,'n'],['آخر حركة',190,'dt'],['ملاحظات',240,'t']],
    people.map(p=>[p.name+(p.archived?' (مؤرشف)':''),p.phone,p.balance,state(p.balance),p.plus,p.minus,p.open,p.overdue,p.entries.length,serial(last(p)),p.notes]));
  tabs['ديون']=table(
    [['تاريخ المعاملة',130,'d'],['وقت الإضافة',190,'dt'],['الشخص',180,'t'],['النوع',110,'t'],['المبلغ',120,'m'],['المتبقي',120,'n2'],['الحالة',120,'t'],['الاستحقاق',130,'d'],['البيان',230,'t'],['ملاحظات',230,'t'],['آخر تعديل',190,'dt']],
    all.filter(x=>!x.e.pay).map(({p,e})=>[serial(e.date),serial(e.added),p.name,kind(e),e.delta,e.remaining,e.status,serial(e.due),e.title,e.note,serial(e.updated)]));
  tabs['دفعات']=table(
    [['تاريخ الدفعة',130,'d'],['وقت الإضافة',190,'dt'],['الشخص',180,'t'],['المبلغ',120,'n2'],['طريقة الدفع',130,'t'],['على معاملة',230,'t'],['ملاحظة',230,'t']],
    all.filter(x=>x.e.pay).map(({p,e})=>[serial(e.date),serial(e.added),p.name,e.amount,e.method,e.title,e.note]));
  tabs['سجل']=table(
    [['التاريخ',130,'d'],['وقت الإضافة',190,'dt'],['الشخص',180,'t'],['الحركة',110,'t'],['المبلغ',120,'m'],['رصيده بعدها',140,'m'],['البيان',260,'t']],
    all.map(({p,e})=>[serial(e.date),serial(e.added),p.name,kind(e),e.delta,e.after,e.title]));

  /* الملخص: كل سطر [العنوان، القيمة، النوع] */
  const owed=sum(active.filter(p=>p.balance>0),p=>p.balance),owe=-sum(active.filter(p=>p.balance<0),p=>p.balance);
  const rows=[['دفتر ديوني','','title'],['آخر تحديث',serial(nowText()),'dt'],
    ['الأرصدة','','head'],['مدين لي',owed,'g'],['مدين عليّ',owe,'r'],['الصافي',Math.round((owed-owe)*100)/100,'m'],
    ['أرقام سريعة','','head'],['عدد الأشخاص',active.length,'n'],['عدد الحركات',all.filter(x=>!x.p.archived).length,'n'],['ديون مفتوحة',sum(active,p=>p.open),'n'],['ديون متأخرة',sum(active,p=>p.overdue),'n']];
  const top=(label,list,type)=>{rows.push([label,'','head']);if(!list.length)rows.push(['لا يوجد','','t']);list.slice(0,10).forEach(p=>rows.push([p.name,Math.abs(p.balance),type]));};
  top('أكثر ناس عليهم إلي',active.filter(p=>p.balance>0),'g');
  top('أكثر ناس إلهم عليّ',active.filter(p=>p.balance<0),'r');
  tabs['ملخص']={summary:rows,cols:[['',260],['',220]],values:rows.map(r=>[r[0],r[1]])};
  return tabs;
}

async function push(c,force){
  const before=changes;
  const data={__rev:Date.now().toString(36)+Math.random().toString(36).slice(2,6)};
  SYNC_KEYS.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)data[k]=v;});
  await api(c,{action:'push',baseRev:c.rev||'',force:!!force,data,tabs:buildTabs()});
  const now=gCfg();
  if(!now||now.url!==c.url)return;
  now.rev=data.__rev;now.dirty=changes!==before;
  now.at=new Date().toLocaleTimeString('ar-EG-u-nu-latn',{hour:'numeric',minute:'2-digit'});
  gSaveCfg(now);
}
async function gSync(){
  const c=gCfg();
  if(!c||!navigator.onLine)return;
  if(busy){again=true;return;}
  busy=true;lastError='';refresh();
  try{
    const remote=(await api(c,{action:'pull'})).data;
    const cur=gCfg();
    if(!cur||cur.url!==c.url)return;
    if(remote&&remote.__rev!==cur.rev){
      /* ما بنعيد تحميل الصفحة وانت بتعبي نموذج */
      if(!cur.dirty){if(!document.body.classList.contains('modal-open'))applyRemote(remote);return;}
      if(confirm('الشيت تعدّل من جهاز تاني، وعندك تعديلات هون ما انرفعت.\n\nموافق: نجيب نسخة الشيت (تعديلات هادا الجهاز بتروح)\nإلغاء: لأ')){applyRemote(remote);return;}
      if(!confirm('نكتب بيانات هادا الجهاز فوق الشيت؟ (تعديلات الجهاز التاني بتروح)')){lastError='المزامنة موقوفة، في تعارض';return;}
      await push(cur,true);
    }else if(cur.dirty||!remote){
      await push(cur,false);
    }
  }catch(e){
    if(e.message==='conflict')again=true;else lastError=explain(e);
  }finally{
    busy=false;refresh();
    if(again){again=false;queue();}
  }
}
function queue(){clearTimeout(timer);timer=setTimeout(gSync,1500);}

async function connect(){
  const url=(document.getElementById('gUrl').value||'').trim(),key=document.getElementById('gKey').value;
  if(!URL_OK.test(url)){gStatus('الرابط لازم يبدأ بـ https://script.google.com/macros/s/ وينتهي بـ exec');return;}
  if(key.length<12){gStatus('كلمة السر لازم تكون 12 حرف على الأقل');return;}
  gStatus('جاري الربط...');
  try{
    const remote=(await api({url,key},{action:'pull'})).data;
    const link=rev=>{note='';gSaveCfg({url,key,rev,dirty:true});};
    if(remote&&remoteHasData(remote)){
      if(!hasData(localData())||confirm('الشيت فيه بيانات.\n\nموافق: نجيبها على هادا الجهاز (بتستبدل بيانات الجهاز)\nإلغاء: لأ')){
        link(remote.__rev);applyRemote(remote);return;
      }
      if(!confirm('نكتب بيانات هادا الجهاز فوق الشيت؟ بيانات الشيت الحالية بتروح.')){gStatus('ما انربط، وما تغيّر إشي');return;}
    }
    link(remote?remote.__rev:'');lastError='';
    refresh();await gSync();
  }catch(e){gStatus(explain(e));}
}

document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-g]');
  if(!b)return;
  if(b.dataset.g==='connect')connect();
  else if(b.dataset.g==='sync')gSync();
  else if(confirm('نفصل الربط؟ بياناتك بتضل على الجهاز وبالشيت.')){localStorage.removeItem('diyoni_sheet');lastError='';note='';refresh();}
});

/* الواجهة بتستخدم هدول */
window.DiyoniSync={
  changed(){
    changes++;
    const c=gCfg();if(!c)return;
    c.dirty=true;gSaveCfg(c);
    queue();refresh();
  },
  now(){if(!gCfg()){location.hash='settings';return;}gSync();},
  state(){const c=gCfg();return {linked:!!c,signedIn:true,busy,dirty:!!(c&&c.dirty),error:!!lastError,text:statusText()};}
};

new MutationObserver(gPaint).observe(document.getElementById('content'),{childList:true,subtree:true});
window.addEventListener('online',()=>{lastError='';refresh();queue();});
window.addEventListener('offline',refresh);
document.addEventListener('visibilitychange',()=>{const c=gCfg();if(c&&(!document.hidden||c.dirty))gSync();});
refresh();
gSync();
})();
