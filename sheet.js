// ربط بشيت - ديوني
const G_CLIENT='880782127672-555oe2e70br3hisiqb6fg6h8ir232qhp.apps.googleusercontent.com';
const G_KEY='AIzaSyCMpju3KePsyf_s5Rg9uFKXtJHqppoYTAo';
const G_APP='880782127672';
let gToken=null,gClient=null,gPushTimer=null;
const gCfg=()=>JSON.parse(localStorage.getItem('diyoni_sheet')||'null');
const gSaveCfg=c=>localStorage.setItem('diyoni_sheet',JSON.stringify(c));
function gStatus(t){const e=document.getElementById('gSheetStatus');if(e)e.textContent=t;}
function gLoad(src){return new Promise((r,j)=>{const s=document.createElement('script');s.src=src;s.onload=r;s.onerror=j;document.head.appendChild(s);});}
async function gInit(){
  await gLoad('https://accounts.google.com/gsi/client');
  await gLoad('https://apis.google.com/js/api.js');
  await new Promise(r=>gapi.load('picker',r));
  gClient=google.accounts.oauth2.initTokenClient({client_id:G_CLIENT,
    scope:'https://www.googleapis.com/auth/drive.file openid email profile',
    callback:async res=>{ if(res.error){gStatus('ما تم الربط');return;}
      gToken=res.access_token;
      if(gClient._next){const n=gClient._next;gClient._next=null;n();}
    }});
  gRender();
}
function gAuth(next){gClient._next=next;gClient.requestAccessToken({prompt:gToken?'':'consent'});}
async function gApi(url,opt={}){
  const r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+gToken,'Content-Type':'application/json',...(opt.headers||{})}});
  if(!r.ok)throw new Error(await r.text());
  return r.json();
}
function gSnapshot(){
  const o={};
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);
    if(k!=='diyoni_sheet')o[k]=localStorage.getItem(k);}
  return JSON.stringify(o);
}
async function gPush(){
  const c=gCfg(); if(!c||!gToken)return;
  const txt=gSnapshot(),rows=[];
  for(let i=0;i<txt.length;i+=40000)rows.push([txt.slice(i,i+40000)]);
  if(!rows.length)rows.push(['{}']);
  await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${c.id}/values/${encodeURIComponent('بيانات!A1:A1000')}:clear`,{method:'POST',body:'{}'});
  await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${c.id}/values/${encodeURIComponent('بيانات!A1')}?valueInputOption=RAW`,
    {method:'PUT',body:JSON.stringify({values:rows})});
  gStatus('مربوط بشيت: '+c.name+' - آخر مزامنة هسا');
}
function gQueuePush(){clearTimeout(gPushTimer);gPushTimer=setTimeout(()=>gPush().catch(()=>gStatus('المزامنة وقفت، اربط من جديد')),1500);}
async function gPull(id){
  const d=await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent('بيانات!A1:A1000')}`);
  const txt=(d.values||[]).map(r=>r[0]||'').join('');
  if(!txt||txt==='{}')return false;
  const o=JSON.parse(txt);
  Object.keys(o).forEach(k=>localStorage.setItem(k,o[k]));
  return true;
}
async function gSetupSheet(id){
  const meta=await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${id}`);
  const have=meta.sheets.map(s=>s.properties.title);
  const want={'أشخاص':['الاسم','رقم الجوال','ملاحظات'],'ديون':['الشخص','المبلغ','التاريخ','ملاحظات'],
    'دفعات':['الشخص','المبلغ','التاريخ'],'بيانات':[]};
  const reqs=[];
  Object.keys(want).forEach(t=>{if(!have.includes(t))reqs.push({addSheet:{properties:{title:t}}});});
  if(reqs.length)await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`,
    {method:'POST',body:JSON.stringify({requests:reqs})});
  for(const t of Object.keys(want)){
    if(!want[t].length)continue;
    await gApi(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(t+'!A1')}?valueInputOption=RAW`,
      {method:'PUT',body:JSON.stringify({values:[want[t]]})});
  }
}
async function gCreate(){
  gStatus('جاري إنشاء الشيت...');
  const me=await gApi('https://www.googleapis.com/oauth2/v3/userinfo');
  const name='ديوني - '+(me.name||'');
  const ss=await gApi('https://sheets.googleapis.com/v4/spreadsheets',{method:'POST',
    body:JSON.stringify({properties:{title:name}})});
  await gSetupSheet(ss.spreadsheetId);
  gSaveCfg({id:ss.spreadsheetId,name});
  await gPush(); gRender();
}
function gPick(){
  const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setMimeTypes('application/vnd.google-apps.spreadsheet');
  new google.picker.PickerBuilder().setDeveloperKey(G_KEY).setAppId(G_APP).setOAuthToken(gToken)
    .addView(view).setCallback(async d=>{
      if(d.action!==google.picker.Action.PICKED)return;
      const f=d.docs[0]; gStatus('جاري ربط الشيت...');
      await gSetupSheet(f.id);
      gSaveCfg({id:f.id,name:f.name});
      const has=await gPull(f.id).catch(()=>false);
      if(has && confirm('الشيت فيه بيانات. نجيبها على هادا الجهاز؟')){
        location.reload(); return;
      }
      await gPush(); gRender();
    }).build().setVisible(true);
}
function gRender(){
  if(document.getElementById('gSheetCard')){
    const c=gCfg(); gStatus(c?('مربوط بشيت: '+c.name):'مش مربوط'); return; }
  const card=document.createElement('div');
  card.id='gSheetCard';
  card.style.cssText='background:#fff;border:1px solid #e5e5ea;border-radius:16px;padding:16px;margin:16px;font-family:inherit';
  card.innerHTML=`<div style="font-weight:700;font-size:17px;margin-bottom:6px">ربط بشيت</div>
    <div id="gSheetStatus" style="color:#666;font-size:14px;margin-bottom:12px"></div>
    <button id="gNew" style="background:#2f5fe0;color:#fff;border:0;border-radius:10px;padding:10px 14px;margin-left:8px">إنشاء شيت جديد</button>
    <button id="gOld" style="background:#eee;border:0;border-radius:10px;padding:10px 14px">ربط شيت موجود</button>`;
  document.body.appendChild(card);
  card.querySelector('#gNew').onclick=()=>gAuth(()=>gCreate().catch(e=>gStatus('صار خطأ، جرّب كمان مرة')));
  card.querySelector('#gOld').onclick=()=>gAuth(()=>gPick());
  const c=gCfg(); gStatus(c?('مربوط بشيت: '+c.name+' - اضغط إنشاء/ربط للمزامنة'):'مش مربوط');
}
const _set=localStorage.setItem.bind(localStorage),_del=localStorage.removeItem.bind(localStorage);
localStorage.setItem=(k,v)=>{_set(k,v);if(k!=='diyoni_sheet')gQueuePush();};
localStorage.removeItem=k=>{_del(k);if(k!=='diyoni_sheet')gQueuePush();};
gInit().catch(()=>{});
