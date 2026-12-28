// ربط بشيت - ديوني
(function(){
'use strict';
const G_CLIENT='880782127672-555oe2e70br3hisiqb6fg6h8ir232qhp.apps.googleusercontent.com';
const G_KEY='AIzaSyCMpju3KePsyf_s5Rg9uFKXtJHqppoYTAo';
const G_APP='880782127672';
const SYNC_KEYS=['diyoni.db','diyoni.mode','diyoni.palette'];
const API='https://sheets.googleapis.com/v4/spreadsheets';
let gToken=null,gClient=null,gPushTimer=null,busy=false,again=false,changes=0,lastError='';

const gCfg=()=>{try{return JSON.parse(localStorage.getItem('diyoni_sheet')||'null');}catch(e){return null;}};
const gSaveCfg=c=>localStorage.setItem('diyoni_sheet',JSON.stringify(c));

/* تسجيل الدخول بينحفظ لنهاية صلاحيته طول ما التطبيق مفتوح */
function loadToken(){
  try{const t=JSON.parse(sessionStorage.getItem('diyoni_token')||'null');if(t&&t.exp>Date.now())gToken=t.value;}catch(e){}
}
function dropToken(){gToken=null;sessionStorage.removeItem('diyoni_token');}

function statusText(){
  const c=gCfg();
  if(!c)return 'غير مربوط. بياناتك محفوظة على هادا الجهاز بس';
  const head='مربوط بشيت: '+c.name+' - ';
  if(busy)return head+'جاري المزامنة...';
  if(!navigator.onLine)return head+(c.dirty?'بدون نت، في تعديلات ناطرة':'بدون نت');
  if(lastError)return head+lastError;
  if(!gToken)return head+(c.dirty?'في تعديلات ما انرفعت، ':'')+'اضغط "مزامنة الآن"';
  return head+(c.dirty?'رح يتزامن بعد شوي':'متزامن');
}
function gStatus(t){const e=document.getElementById('gSheetStatus');if(e)e.textContent=t;}
function refresh(){gPaint();if(window.diyoniUpdateSyncUI)window.diyoniUpdateSyncUI();}

/* صندوق المزامنة بالإعدادات */
function gPaint(){
  const box=document.querySelector('.sync-box');
  if(!box)return;
  const linked=!!gCfg();
  if(box.dataset.linked!==String(linked)){
    box.dataset.linked=String(linked);
    const btn=(g,label,cls)=>'<button type="button" class="btn '+(cls||'')+'" data-g="'+g+'">'+label+'</button>';
    box.innerHTML='<div class="muted small" id="gSheetStatus"></div><div class="sync-actions">'+
      (linked?btn('sync','مزامنة الآن','primary')+btn('pick','تغيير الشيت')+btn('off','فصل الربط','danger')
             :btn('connect','ربط مع جوجل','primary')+btn('pick','اختيار شيت موجود'))+'</div>';
  }
  const s=document.getElementById('gSheetStatus'),t=statusText();
  if(s&&s.textContent!==t)s.textContent=t;
}

function gLoad(src){return new Promise((r,j)=>{const s=document.createElement('script');s.src=src;s.onload=r;s.onerror=()=>{s.remove();j();};document.head.appendChild(s);});}
let initPromise=null;
function gInit(){
  if(!initPromise)initPromise=(async()=>{
    await gLoad('https://accounts.google.com/gsi/client');
    await gLoad('https://apis.google.com/js/api.js');
    await new Promise(r=>gapi.load('picker',r));
    gClient=google.accounts.oauth2.initTokenClient({client_id:G_CLIENT,
      scope:'https://www.googleapis.com/auth/drive.file openid email profile',
      callback:res=>{
        const next=gClient._next;gClient._next=null;
        if(res.error){gStatus('ما تم الربط');return;}
        gToken=res.access_token;lastError='';
        sessionStorage.setItem('diyoni_token',JSON.stringify({value:gToken,exp:Date.now()+(res.expires_in-60)*1000}));
        refresh();
        if(next)run(next);
      },
      error_callback:()=>{gClient._next=null;gStatus('انسكرت نافذة جوجل أو انمنعت، جرّب كمان مرة');}});
  })().catch(e=>{initPromise=null;throw e;});
  return initPromise;
}
function gAuth(next){
  if(gToken){run(next);return;}
  if(!gClient){gStatus('لسه بيجهز، استنى ثانية وجرّب');gInit().catch(()=>gStatus('ما قدرنا نوصل لجوجل، تأكد من النت'));return;}
  gClient._next=next;gClient.requestAccessToken({prompt:''});
}
async function run(fn){
  try{await fn();}
  catch(e){lastError='ما زبطت العملية، جرّب كمان مرة';refresh();gStatus(lastError);}
}

async function gApi(url,opt={}){
  const r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+gToken,'Content-Type':'application/json',...(opt.headers||{})}});
  if(r.status===401)dropToken();
  if(!r.ok)throw new Error(await r.text());
  return r.json();
}
const range=a=>encodeURIComponent(a);

function localData(){
  try{return JSON.parse(localStorage.getItem('diyoni.db')||'{}')||{};}catch(e){return {};}
}
const hasData=db=>!!((db.users||[]).length||(db.debts||[]).length);

/* بترمي خطأ إذا فشلت القراءة، عشان ما نكتب فوق الشيت بالغلط */
async function gRead(id){
  const d=await gApi(`${API}/${id}/values/${range('بيانات!A1:A1000')}`);
  const txt=(d.values||[]).map(r=>r[0]||'').join('');
  if(!txt||txt==='{}')return null;
  const o=JSON.parse(txt);
  let db={};
  try{db=JSON.parse(o['diyoni.db']||'{}')||{};}catch(e){}
  return {keys:o,rev:o.__rev||'legacy',hasData:hasData(db)};
}
function applyRemote(remote){
  SYNC_KEYS.forEach(k=>{if(typeof remote.keys[k]==='string')localStorage.setItem(k,remote.keys[k]);});
  const c=gCfg();c.rev=remote.rev;c.dirty=false;gSaveCfg(c);
  location.reload();
}

async function gWriteTabs(id){
  const db=localData();
  const users=(db.users||[]).filter(u=>!u.deleted_at);
  const names=new Map(users.map(u=>[u.user_id,u.full_name||'']));
  const debts=(db.debts||[]).filter(d=>!d.deleted_at&&names.has(d.user_id));
  const debtIds=new Set(debts.map(d=>d.debt_id));
  const tabs={
    'أشخاص':[['الاسم','رقم الجوال','ملاحظات']].concat(users.map(u=>[u.full_name||'',u.phone||'',u.notes||''])),
    'ديون':[['الشخص','المبلغ','التاريخ','ملاحظات']].concat(debts.map(d=>[names.get(d.user_id),(d.direction==='i_owe'?-1:1)*(d.principal_amount||0),String(d.created_at||'').slice(0,10),d.title||''])),
    'دفعات':[['الشخص','المبلغ','التاريخ']].concat((db.payments||[]).filter(p=>!p.deleted_at&&debtIds.has(p.debt_id)).map(p=>[names.get(p.user_id),p.amount||0,p.paid_at||'']))
  };
  for(const t of Object.keys(tabs)){
    await gApi(`${API}/${id}/values/${range(t+'!A:Z')}:clear`,{method:'POST',body:'{}'});
    /* RAW: رقم الجوال بيضل نص، وما بتتنفذ أي معادلة */
    await gApi(`${API}/${id}/values/${range(t+'!A1')}?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({values:tabs[t]})});
  }
}
async function gWrite(){
  const c=gCfg(),before=changes;
  const o={__rev:Date.now().toString(36)+Math.random().toString(36).slice(2,6)};
  SYNC_KEYS.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)o[k]=v;});
  const txt=JSON.stringify(o),rows=[];
  for(let i=0;i<txt.length;i+=40000)rows.push([txt.slice(i,i+40000)]);
  /* نكتب أول وبعدين نمسح الزيادة، عشان ما يضل الشيت فاضي لو انقطع النت */
  await gApi(`${API}/${c.id}/values/${range('بيانات!A1')}?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({values:rows})});
  await gApi(`${API}/${c.id}/values/${range('بيانات!A'+(rows.length+1)+':A1000')}:clear`,{method:'POST',body:'{}'});
  const now=gCfg();
  if(!now||now.id!==c.id)return;
  now.rev=o.__rev;now.dirty=changes!==before;gSaveCfg(now);
  await gWriteTabs(c.id).catch(()=>{lastError='البيانات انحفظت، بس أوراق العرض ما تحدثت';});
}

/* المزامنة: بنقرأ الشيت أول، وما بنكتب فوق تعديلات جهاز تاني بدون سؤال */
async function gSync(){
  const c=gCfg();
  if(!c||!gToken)return;
  if(busy){again=true;return;}
  busy=true;lastError='';refresh();
  try{
    const remote=await gRead(c.id);
    const cur=gCfg();
    if(!cur||cur.id!==c.id)return;
    if(remote&&remote.rev!==cur.rev){
      /* ما بنعيد تحميل الصفحة وانت بتعبي نموذج */
      if(!cur.dirty){if(!document.body.classList.contains('modal-open'))applyRemote(remote);return;}
      if(confirm('الشيت تعدّل من جهاز تاني، وعندك تعديلات هون ما انرفعت.\n\nموافق: نجيب نسخة الشيت (تعديلات هادا الجهاز بتروح)\nإلغاء: لأ')){applyRemote(remote);return;}
      if(!confirm('نكتب بيانات هادا الجهاز فوق الشيت؟ (تعديلات الجهاز التاني بتروح)')){lastError='المزامنة موقوفة، في تعارض';return;}
      await gWrite();
    }else if(cur.dirty||!remote){
      await gWrite();
    }
  }catch(e){lastError='المزامنة وقفت، اضغط "مزامنة الآن"';}
  finally{
    busy=false;refresh();
    if(again){again=false;queue();}
  }
}
function queue(){clearTimeout(gPushTimer);gPushTimer=setTimeout(gSync,1500);}

/* ربط شيت: ما بنحفظ الربط إلا بعد ما تنقرأ بياناته وتقرر */
async function gLink(id,name){
  const remote=await gRead(id);
  const link=rev=>gSaveCfg({id,name,rev,dirty:true});
  if(remote&&remote.hasData){
    if(!hasData(localData())||confirm('الشيت فيه بيانات.\n\nموافق: نجيبها على هادا الجهاز (بتستبدل بيانات الجهاز)\nإلغاء: لأ')){
      link(remote.rev);applyRemote(remote);return;
    }
    if(!confirm('نكتب بيانات هادا الجهاز فوق الشيت؟ بيانات الشيت الحالية بتروح.')){gStatus('ما انربط، وما تغيّر إشي');return;}
  }
  link(remote?remote.rev:'');
  refresh();await gSync();
}
async function isDiyoni(id){
  const meta=await gApi(`${API}/${id}`);
  const titles=meta.sheets.map(s=>s.properties.title);
  return ['بيانات','أشخاص','ديون'].every(t=>titles.includes(t));
}
async function gFormat(id){
  const meta=await gApi(`${API}/${id}`);
  const reqs=[];
  meta.sheets.forEach(s=>{
    const sid=s.properties.sheetId;
    reqs.push({updateSheetProperties:{properties:{sheetId:sid,rightToLeft:true,gridProperties:{frozenRowCount:1}},fields:'rightToLeft,gridProperties.frozenRowCount'}});
    reqs.push({repeatCell:{range:{sheetId:sid,startRowIndex:0,endRowIndex:1},
      cell:{userEnteredFormat:{backgroundColor:{red:.18,green:.37,blue:.88},
        textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}},horizontalAlignment:'CENTER'}},
      fields:'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)'}});
    reqs.push({autoResizeDimensions:{dimensions:{sheetId:sid,dimension:'COLUMNS',startIndex:0,endIndex:6}}});
  });
  await gApi(`${API}/${id}:batchUpdate`,{method:'POST',body:JSON.stringify({requests:reqs})});
}
async function gSetupSheet(id){
  const meta=await gApi(`${API}/${id}`);
  const have=meta.sheets.map(s=>s.properties.title);
  const want={'أشخاص':['الاسم','رقم الجوال','ملاحظات'],'ديون':['الشخص','المبلغ','التاريخ','ملاحظات'],
    'دفعات':['الشخص','المبلغ','التاريخ'],'بيانات':[]};
  const reqs=[];
  Object.keys(want).forEach(t=>{if(!have.includes(t))reqs.push({addSheet:{properties:{title:t}}});});
  if(reqs.length)await gApi(`${API}/${id}:batchUpdate`,{method:'POST',body:JSON.stringify({requests:reqs})});
  for(const t of Object.keys(want)){
    if(!want[t].length)continue;
    await gApi(`${API}/${id}/values/${range(t+'!A1')}?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({values:[want[t]]})});
  }
  await gFormat(id).catch(()=>{});
}
async function gCreate(){
  gStatus('جاري إنشاء الشيت...');
  const me=await gApi('https://www.googleapis.com/oauth2/v3/userinfo');
  const name='ديوني - '+(me.name||'');
  const ss=await gApi(API,{method:'POST',body:JSON.stringify({properties:{title:name}})});
  await gSetupSheet(ss.spreadsheetId);
  await gLink(ss.spreadsheetId,name);
}
async function gPick(){
  const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setMimeTypes('application/vnd.google-apps.spreadsheet');
  new google.picker.PickerBuilder().setDeveloperKey(G_KEY).setAppId(G_APP).setOAuthToken(gToken)
    .addView(view).setCallback(d=>{
      if(d.action!==google.picker.Action.PICKED)return;
      const f=d.docs[0]; gStatus('جاري فحص الشيت...');
      run(async()=>{
        if(!await isDiyoni(f.id)){gStatus('هادا مش شيت ديوني، اختر الشيت اللي أنشأه التطبيق أو أنشئ واحد جديد');return;}
        await gLink(f.id,f.name);
      });
    }).build().setVisible(true);
}
async function gConnect(){
  gStatus('جاري البحث عن شيت ديوني عندك...');
  const q=encodeURIComponent("name contains 'ديوني' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const list=await gApi('https://www.googleapis.com/drive/v3/files?q='+q+'&fields=files(id,name)&orderBy=modifiedTime desc');
  for(const f of list.files||[]){
    if(await isDiyoni(f.id)){await gLink(f.id,f.name);return;}
  }
  await gCreate();
}

document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-g]');
  if(!b)return;
  const g=b.dataset.g;
  if(g==='off'){
    if(!confirm('نفصل الربط؟ بياناتك بتضل على الجهاز وبالشيت.'))return;
    localStorage.removeItem('diyoni_sheet');dropToken();lastError='';refresh();return;
  }
  gAuth({connect:gConnect,pick:gPick,sync:gSync}[g]);
});

/* الواجهة بتستخدم هدول */
window.DiyoniSync={
  changed(){
    changes++;
    const c=gCfg();if(!c)return;
    c.dirty=true;gSaveCfg(c);
    if(gToken)queue();
    refresh();
  },
  now(){
    if(!gCfg()){location.hash='settings';return;}
    gAuth(gSync);
  },
  state(){const c=gCfg();return {linked:!!c,signedIn:!!gToken,busy,dirty:!!(c&&c.dirty),error:!!lastError,text:statusText()};}
};

new MutationObserver(gPaint).observe(document.getElementById('content'),{childList:true,subtree:true});
window.addEventListener('online',()=>{refresh();if(gToken)queue();});
window.addEventListener('offline',refresh);
document.addEventListener('visibilitychange',()=>{const c=gCfg();if(c&&gToken&&(!document.hidden||c.dirty))gSync();});
loadToken();
refresh();
gInit().catch(()=>{});
if(gToken&&gCfg())gSync();
})();
