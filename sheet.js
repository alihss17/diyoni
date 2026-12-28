// ربط بشيت - ديوني
(function(){
'use strict';
const G_CLIENT='880782127672-555oe2e70br3hisiqb6fg6h8ir232qhp.apps.googleusercontent.com';
const G_KEY='AIzaSyCMpju3KePsyf_s5Rg9uFKXtJHqppoYTAo';
const G_APP='880782127672';
const SYNC_KEYS=['diyoni.db','diyoni.mode','diyoni.palette'];
const API='https://sheets.googleapis.com/v4/spreadsheets';
let gToken=null,gExp=0,renewTried=false,gClient=null,gPushTimer=null,busy=false,again=false,changes=0,lastError='';

const gCfg=()=>{try{return JSON.parse(localStorage.getItem('diyoni_sheet')||'null');}catch(e){return null;}};
const gSaveCfg=c=>localStorage.setItem('diyoni_sheet',JSON.stringify(c));

/* تسجيل الدخول بينحفظ على الجهاز، وإيميل الحساب عشان التجديد يكون بدون ما تختار الحساب */
function loadToken(){
  try{const t=JSON.parse(localStorage.getItem('diyoni_token')||'null');if(t&&t.exp>Date.now()){gToken=t.value;gExp=t.exp;}}catch(e){}
}
function saveToken(value,seconds){
  gToken=value;gExp=Date.now()+(seconds-60)*1000;renewTried=false;
  localStorage.setItem('diyoni_token',JSON.stringify({value,exp:gExp}));
}
function dropToken(){gToken=null;gExp=0;localStorage.removeItem('diyoni_token');}
const expire=()=>{if(gToken&&Date.now()>=gExp)dropToken();};
async function rememberEmail(){
  try{const me=await gApi('https://www.googleapis.com/oauth2/v3/userinfo');if(me.email)localStorage.setItem('diyoni_email',me.email);}catch(e){}
}
function askToken(next){
  gClient._next=next;
  const email=localStorage.getItem('diyoni_email');
  gClient.requestAccessToken(email?{prompt:'',login_hint:email}:{prompt:''});
}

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
        saveToken(res.access_token,res.expires_in);lastError='';
        rememberEmail();
        refresh();
        if(next)run(next);
      },
      error_callback:()=>{gClient._next=null;gStatus('انسكرت نافذة جوجل أو انمنعت، جرّب كمان مرة');}});
  })().catch(e=>{initPromise=null;throw e;});
  return initPromise;
}
function gAuth(next){
  expire();
  if(gToken){run(next);return;}
  if(!gClient){gStatus('لسه بيجهز، استنى ثانية وجرّب');gInit().catch(()=>gStatus('ما قدرنا نوصل لجوجل، تأكد من النت'));return;}
  askToken(next);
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

/* ===== أوراق العرض ===== */
const FMT=3;
const rgb=h=>({red:parseInt(h.slice(1,3),16)/255,green:parseInt(h.slice(3,5),16)/255,blue:parseInt(h.slice(5,7),16)/255});
const NAVY='#14233c',GOLD='#e8c77a',CREAM='#faf6ec',LINE='#e4d9bd',GREEN='#0f7a52',RED='#b8323f',GREEN_BG='#e4f4ec',RED_BG='#fbe9eb',AMBER='#8a5a00',AMBER_BG='#fcf0d6';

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

const ORDER=['ملخص','أشخاص','سجل','ديون','دفعات'];
const PATTERNS={d:['DATE','yyyy-mm-dd'],dt:['DATE_TIME','yyyy-mm-dd  hh:mm AM/PM'],
  m:['NUMBER','[Color10]+#,##0.00 "₪";[Red]-#,##0.00 "₪";0 "₪"'],g:['NUMBER','#,##0.00 "₪"'],r:['NUMBER','#,##0.00 "₪"'],n2:['NUMBER','#,##0.00 "₪"'],n:['NUMBER','0']};

function cellStyle(type,size,bold){
  const f={textFormat:{fontFamily:'Cairo',fontSize:size,bold:!!bold||'mgr'.includes(type),foregroundColor:rgb(type==='g'?GREEN:type==='r'?RED:NAVY)},
    horizontalAlignment:'CENTER',verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'};
  if(PATTERNS[type])f.numberFormat={type:PATTERNS[type][0],pattern:PATTERNS[type][1]};
  return f;
}
const STYLE_FIELDS='userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,wrapStrategy,numberFormat,backgroundColor)';

async function gFormat(id,tabs){
  const meta=await gApi(`${API}/${id}`);
  const reqs=[];
  meta.sheets.forEach(s=>{
    const title=s.properties.title,sid=s.properties.sheetId;
    /* ورقة البيانات الخام للتطبيق بس */
    if(title==='بيانات'){reqs.push({updateSheetProperties:{properties:{sheetId:sid,hidden:true},fields:'hidden'}});return;}
    const tab=tabs[title];
    if(!tab)return;
    const cols=tab.cols.length,rows=tab.values.length;
    const area=(r0,r1,c0,c1)=>({sheetId:sid,startRowIndex:r0,endRowIndex:r1,startColumnIndex:c0||0,endColumnIndex:c1||cols});
    const paint=(range,format,fields)=>reqs.push({repeatCell:{range,cell:{userEnteredFormat:format},fields:fields||STYLE_FIELDS}});
    const height=(r0,r1,pixelSize)=>reqs.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:r0,endIndex:r1},properties:{pixelSize},fields:'pixelSize'}});
    const line={style:'SOLID',color:rgb(LINE)},none={style:'NONE'};
    const borders=(range,b)=>reqs.push({updateBorders:{range,top:b,bottom:b,left:b,right:b,innerHorizontal:b,innerVertical:b}});

    (s.bandedRanges||[]).forEach(b=>reqs.push({deleteBanding:{bandedRangeId:b.bandedRangeId}}));
    (s.conditionalFormats||[]).forEach(()=>reqs.push({deleteConditionalFormatRule:{sheetId:sid,index:0}}));
    reqs.push({unmergeCells:{range:{sheetId:sid}}});
    reqs.push({repeatCell:{range:{sheetId:sid},cell:{},fields:'userEnteredFormat'}});
    borders({sheetId:sid},none);
    reqs.push({updateSheetProperties:{properties:{sheetId:sid,index:ORDER.indexOf(title),rightToLeft:true,
      tabColorStyle:{rgbColor:rgb(title==='ملخص'?GOLD:NAVY)},gridProperties:{frozenRowCount:tab.summary?0:1,hideGridlines:true}},
      fields:'index,rightToLeft,tabColorStyle,gridProperties.frozenRowCount,gridProperties.hideGridlines'}});
    tab.cols.forEach((c,i)=>reqs.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize:c[1]},fields:'pixelSize'}}));

    if(tab.summary){
      tab.summary.forEach((row,i)=>{
        const type=row[2];
        if(type==='title'||type==='head'){
          reqs.push({mergeCells:{range:area(i,i+1),mergeType:'MERGE_ALL'}});
          const st=cellStyle('t',type==='title'?22:13,true);
          st.textFormat.foregroundColor=rgb(GOLD);st.backgroundColor=rgb(NAVY);
          paint(area(i,i+1),st);height(i,i+1,type==='title'?64:40);
        }else{
          paint(area(i,i+1,0,1),cellStyle('t',12,true));
          paint(area(i,i+1,1,2),cellStyle(type,type==='dt'?12:15,true));
          paint(area(i,i+1),{backgroundColor:rgb(i%2?CREAM:'#ffffff')},'userEnteredFormat.backgroundColor');
          height(i,i+1,38);
          borders(area(i,i+1),line);
        }
      });
      return;
    }

    const end=Math.max(rows,2);
    const head=cellStyle('t',13,true);head.textFormat.foregroundColor=rgb(GOLD);
    paint(area(0,1),head);height(0,1,46);
    reqs.push({addBanding:{bandedRange:{range:area(0,end),rowProperties:{headerColor:rgb(NAVY),firstBandColor:rgb('#ffffff'),secondBandColor:rgb(CREAM)}}}});
    borders(area(0,end),line);
    reqs.push({setBasicFilter:{filter:{range:area(0,end)}}});
    if(rows<2)return;
    height(1,rows,36);
    tab.cols.forEach((c,i)=>paint(area(1,rows,i,i+1),cellStyle(c[2],12),'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,wrapStrategy,numberFormat)'));
    /* تلوين الحالات */
    [['مدين لي',GREEN,GREEN_BG],['أنا مدين له',RED,RED_BG],['زدت عليه',GREEN,GREEN_BG],['نقصت منه',RED,RED_BG],['دفعة',NAVY,'#e8eefc'],
     ['مسدد',GREEN,GREEN_BG],['متأخر',RED,RED_BG],['مسدد جزئياً',AMBER,AMBER_BG],['مفتوح',AMBER,AMBER_BG]].forEach(([text,fg,bg])=>{
      reqs.push({addConditionalFormatRule:{index:0,rule:{ranges:[area(1,rows)],booleanRule:{condition:{type:'TEXT_EQ',values:[{userEnteredValue:text}]},
        format:{textFormat:{bold:true,foregroundColor:rgb(fg)},backgroundColor:rgb(bg)}}}}});
    });
  });
  await gApi(`${API}/${id}:batchUpdate`,{method:'POST',body:JSON.stringify({requests:reqs})});
}
async function gWriteTabs(id){
  const tabs=buildTabs();
  const meta=await gApi(`${API}/${id}`);
  const reqs=[];
  ORDER.forEach(t=>{
    const s=meta.sheets.find(x=>x.properties.title===t),need=tabs[t].values.length+50;
    if(!s)reqs.push({addSheet:{properties:{title:t,gridProperties:{rowCount:Math.max(1000,need),columnCount:26}}}});
    else if(((s.properties.gridProperties||{}).rowCount||1000)<need)
      reqs.push({updateSheetProperties:{properties:{sheetId:s.properties.sheetId,gridProperties:{rowCount:need}},fields:'gridProperties.rowCount'}});
  });
  if(reqs.length)await gApi(`${API}/${id}:batchUpdate`,{method:'POST',body:JSON.stringify({requests:reqs})});
  for(const t of ORDER){
    await gApi(`${API}/${id}/values/${range(t+'!A:Z')}:clear`,{method:'POST',body:'{}'});
    /* RAW: رقم الجوال بيضل نص، وما بتتنفذ أي معادلة */
    await gApi(`${API}/${id}/values/${range(t+'!A1')}?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({values:tabs[t].values})});
  }
  await gFormat(id,tabs);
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
  await gWriteTabs(c.id).then(()=>{const done=gCfg();if(done){done.fmt=FMT;gSaveCfg(done);}})
    .catch(()=>{lastError='البيانات انحفظت، بس أوراق العرض ما تحدثت';});
}

/* المزامنة: بنقرأ الشيت أول، وما بنكتب فوق تعديلات جهاز تاني بدون سؤال */
async function gSync(){
  expire();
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
    }else if(cur.dirty||!remote||cur.fmt!==FMT){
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
async function gSetupSheet(id){
  const meta=await gApi(`${API}/${id}`);
  const want=ORDER.concat('بيانات');
  const have=meta.sheets.map(s=>s.properties.title);
  const reqs=want.filter(t=>!have.includes(t)).map(t=>({addSheet:{properties:{title:t}}}));
  meta.sheets.forEach(s=>{if(!want.includes(s.properties.title))reqs.push({deleteSheet:{sheetId:s.properties.sheetId}});});
  if(reqs.length)await gApi(`${API}/${id}:batchUpdate`,{method:'POST',body:JSON.stringify({requests:reqs})});
}
async function gCreate(){
  gStatus('جاري إنشاء الشيت...');
  const me=await gApi('https://www.googleapis.com/oauth2/v3/userinfo');
  const name='ديوني - '+(me.name||'');
  const ss=await gApi(API,{method:'POST',body:JSON.stringify({properties:{title:name}})});
  await gSetupSheet(ss.spreadsheetId);
  await gLink(ss.spreadsheetId,name);
}
/* نافذة اختيار الشيت من جوجل بتطلع برا الشاشة بالصفحات العربية، فبنثبتها بالنص */
const pickerCss=document.createElement('style');
pickerCss.textContent='.picker-dialog-bg{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;z-index:2000!important}'+
  '.picker-dialog{position:fixed!important;top:50%!important;left:50%!important;right:auto!important;transform:translate(-50%,-50%)!important;max-width:100vw;max-height:100vh;direction:ltr;z-index:2001!important}';
document.head.appendChild(pickerCss);
async function gPick(){
  const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setMimeTypes('application/vnd.google-apps.spreadsheet');
  new google.picker.PickerBuilder().setDeveloperKey(G_KEY).setAppId(G_APP).setOAuthToken(gToken)
    .setLocale('ar').setSize(Math.min(1000,window.innerWidth-16),Math.min(620,window.innerHeight-16))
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
    localStorage.removeItem('diyoni_sheet');localStorage.removeItem('diyoni_email');dropToken();lastError='';refresh();return;
  }
  gAuth({connect:gConnect,pick:gPick,sync:gSync}[g]);
});

/* إذا خلص الإذن، بنجدده مع أول تنقل بين الصفحات (جوجل بتشترط ضغطة من المستخدم) */
document.addEventListener('click',e=>{
  if(!e.target.closest||!e.target.closest('a[href^="#"]'))return;
  expire();
  if(gToken||renewTried||!gClient||!navigator.onLine||!gCfg()||!localStorage.getItem('diyoni_email'))return;
  renewTried=true;askToken(gSync);
},true);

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
if(gToken&&!localStorage.getItem('diyoni_email'))rememberEmail();
refresh();
gInit().catch(()=>{});
if(gToken&&gCfg())gSync();
})();
