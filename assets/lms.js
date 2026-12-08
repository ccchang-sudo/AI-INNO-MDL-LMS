/* 課程教材系統（類 Moodle）
 * 學生：讀取 data/course.json，只能瀏覽、下載、標記完成。
 * 教師：用 GitHub Token 登入（需對此倉庫有寫入權限）後，可新增／編輯／刪除／排序教材、切換顯示或隱藏、發公告。
 * 所有變更都會透過 GitHub API 提交到倉庫（data/course.json 與 materials/）。 */
(function(){
'use strict';
var ROOT=window.SITE_ROOT||'', OKEY='mdl-teacher-v2', EKEY='mdl-edit-mode', PKEY='mdl-done-v1', API='https://api.github.com';
var S={data:{sections:[],announcements:[]},sha:null,cfg:null,teacher:false,edit:true,chain:Promise.resolve(),q:'',onlyTodo:false};

/* ---------- 小工具 ---------- */
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return [].slice.call((r||document).querySelectorAll(s))}
function el(t,a,kids){var e=document.createElement(t);a=a||{};Object.keys(a).forEach(function(k){
  if(k==='class')e.className=a[k];else if(k==='text')e.textContent=a[k];else if(k==='html')e.innerHTML=a[k];
  else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),a[k]);else if(a[k]!==false&&a[k]!=null)e.setAttribute(k,a[k]===true?'':a[k]);});
  (kids||[]).forEach(function(c){if(c==null)return;e.appendChild(typeof c==='string'?document.createTextNode(c):c)});return e}
function uid(){return 'm'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function fmtSize(b){if(!b)return '';return b<1024?b+' B':b<1048576?(b/1024).toFixed(0)+' KB':(b/1048576).toFixed(1)+' MB'}
function fmtDate(s){if(!s)return '';var d=new Date(s);return isNaN(d)?'':(d.getMonth()+1)+'/'+d.getDate()}
function store(){return JSON.parse(localStorage.getItem(PKEY)||'{}')}
function done(id){try{return !!store()[id]}catch(e){return false}}
function setDone(id,v){try{var s=store();if(v)s[id]=1;else delete s[id];localStorage.setItem(PKEY,JSON.stringify(s))}catch(e){}}
function linkify(t){return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener">$1</a>')}
var toastT;function toast(msg,cls){var t=$('#lms-toast');if(!t){t=el('div',{id:'lms-toast',role:'status'});document.body.appendChild(t)}
  t.textContent=msg+(cls==='bad'?'（點此關閉）':'');t.className='show '+(cls||'');t.onclick=function(){t.className=''};clearTimeout(toastT);if(cls!=='busy'&&cls!=='bad')toastT=setTimeout(function(){t.className=''},5200)}

/* ---------- 設定／登入狀態 ---------- */
function getCfg(){try{return JSON.parse(sessionStorage.getItem(OKEY)||localStorage.getItem(OKEY))}catch(e){return null}}
function setCfg(c,remember){clearCfg();try{(remember?localStorage:sessionStorage).setItem(OKEY,JSON.stringify(c))}catch(e){}}
function clearCfg(){try{localStorage.removeItem(OKEY);sessionStorage.removeItem(OKEY)}catch(e){}}
var DKEY='mdl-teacher-device';
function deviceFlag(){try{return localStorage.getItem(DKEY)==='1'}catch(e){return false}}
function setDevice(v){try{if(v)localStorage.setItem(DKEY,'1');else localStorage.removeItem(DKEY)}catch(e){}}
function getEdit(){try{return sessionStorage.getItem(EKEY)!=='0'}catch(e){return true}}
function setEdit(v){try{sessionStorage.setItem(EKEY,v?'1':'0')}catch(e){}}

/* ---------- GitHub API ---------- */
function api(c,path,opt){opt=opt||{};opt.headers=Object.assign({'Authorization':'Bearer '+c.token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},opt.headers||{});
  return fetch(API+path,opt).then(function(r){return r.json().catch(function(){return{}}).then(function(j){
    if(!r.ok){var e=new Error((j&&j.message)||('HTTP '+r.status));e.status=r.status;throw e}return j})})}
function cpath(c,p){return '/repos/'+c.owner+'/'+c.repo+'/contents/'+(c.prefix+p).split('/').map(encodeURIComponent).join('/')}
function verify(c){return api(c,'/repos/'+c.owner+'/'+c.repo).then(function(j){c.branch=c.branch||j.default_branch;return c})}
/* 把 GitHub 的錯誤翻成看得懂、可照做的說明 */
function explain(err,what){var m=(err&&err.message)||'',st=err&&err.status;
  if(st===401)return 'Token 無效、已過期或貼錯（前後不要有空白）。請重新產生並貼上。';
  if(st===403&&/not accessible|resource/i.test(m))return 'Token 沒有「寫入」權限。請到 GitHub 編輯這個 Token：Repository access 選「Only select repositories」並勾選本倉庫；Permissions → Contents 設為「Read and write」。（若 Repository access 是「Public repositories (read-only)」就只能讀、不能改）';
  if(st===403&&/rate limit/i.test(m))return 'GitHub 請求次數暫時達上限，請稍後再試。';
  if(st===403&&/SSO|SAML|organization/i.test(m))return '此倉庫屬於組織，Token 需要組織核准或 SSO 授權：'+m;
  if(st===403)return 'GitHub 拒絕此操作（403）：'+m;
  if(st===404)return (what==='write'?'Token 看得到倉庫但無法寫入（GitHub 對「無權限」也會回 404）。請確認 Token 的 Contents 為 Read and write，且已選取本倉庫。':'找不到倉庫或檔案。請確認帳號、倉庫名稱、Token 已授權此倉庫，以及網站檔案放在倉庫根目錄（若放在 docs/ 請在進階設定填入）。');
  if(st===409||st===422){if(/protected|pull request|rule/i.test(m))return '這個分支開啟了保護規則（需要 Pull Request 才能修改）。請到倉庫 Settings → Branches / Rules，允許直接推送，或關閉對 main 的保護。原始訊息：'+m;return '儲存發生衝突或格式錯誤（'+st+'）：'+m}
  if(!st)return '連不上 GitHub（網路或瀏覽器擴充功能擋掉了 api.github.com）：'+m;
  return m}
/* 找出 data/course.json 在倉庫中的位置（例如網站放在 docs/ 或子資料夾） */
function detectPrefix(c){return api(c,'/repos/'+c.owner+'/'+c.repo+'/git/trees/'+encodeURIComponent(c.branch)+'?recursive=1').then(function(j){
  var hit=(j.tree||[]).filter(function(x){return /(^|\/)data\/course\.json$/.test(x.path)})[0];if(!hit)return null;return hit.path.replace(/data\/course\.json$/,'')}).catch(function(){return null})}
/* 實際寫入測試（寫回與原本完全相同的內容，不會改動資料） */
function probeWrite(c,r){return api(c,cpath(c,'data/course.json'),{method:'PUT',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({message:'教師登入權限檢查（內容未變）',content:r.raw,sha:r.sha,branch:c.branch})}).then(function(){return true},function(e){
  if(e.status===409||(e.status===422&&!/protected|pull request|rule/i.test(e.message)))return true;e.writeProbe=true;throw e})}
function b64d(s){return decodeURIComponent(escape(atob(s.replace(/\n/g,''))))}
function b64e(s){return btoa(unescape(encodeURIComponent(s)))}
function getJson(c){return api(c,cpath(c,'data/course.json')+'?ref='+encodeURIComponent(c.branch)+'&t='+Date.now(),{cache:'no-store'}).then(function(j){
  var d={};try{d=JSON.parse(b64d(j.content))}catch(e){}d.sections=d.sections||[];d.announcements=d.announcements||[];return{sha:j.sha,doc:d,raw:String(j.content||'').replace(/\n/g,'')}})}
function putJson(c,doc,sha,msg){return api(c,cpath(c,'data/course.json'),{method:'PUT',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({message:msg,content:b64e(JSON.stringify(doc,null,1)+'\n'),sha:sha,branch:c.branch})})}
function putFile(c,path,b64,msg){return api(c,cpath(c,path),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:msg,content:b64,branch:c.branch})})}
function delFile(c,path,msg){return api(c,cpath(c,path)+'?ref='+encodeURIComponent(c.branch)).then(function(j){
  return api(c,cpath(c,path),{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:msg,sha:j.sha,branch:c.branch})})}).catch(function(){})}

/* 以「讀最新 → 套用 → 寫回」方式修改，遇衝突自動重試 */
function mutate(fn,msg){
  fn(S.data);render();toast('儲存中…','busy');
  S.chain=S.chain.then(function(){return attempt(fn,msg,0)}).then(function(){toast('✅ 已儲存到 GitHub；學生端約 1–2 分鐘後更新','ok')},function(err){
    toast('❌ 儲存失敗：'+explain(err,'write'),'bad');
    return getJson(S.cfg).then(function(r){S.data=r.doc;S.sha=r.sha;render()}).catch(function(){})});
  return S.chain}
function attempt(fn,msg,n){return getJson(S.cfg).then(function(r){var d=r.doc;fn(d);d.updated=new Date().toISOString();
  return putJson(S.cfg,d,r.sha,msg).then(function(res){S.data=d;S.sha=res.content.sha;render()})})
  .catch(function(e){if((e.status===409||e.status===422)&&n<3)return attempt(fn,msg,n+1);throw e})}

/* ---------- 資料查詢 ---------- */
function secById(id){return S.data.sections.filter(function(s){return s.id===id})[0]}
function findByKey(k){for(var i=0;i<S.data.sections.length;i++){var s=S.data.sections[i];for(var j=0;j<s.materials.length;j++)if(s.materials[j].key===k)return{s:s,m:s.materials[j]}}return null}
function editing(){return S.teacher&&S.edit}
function secVisible(s){return editing()||s.visible!==false}
function matVisible(s,m){return editing()||(s.visible!==false&&m.visible!==false)}
function href(m){return m.type==='link'?m.url:m.type==='file'?ROOT+m.path:null}
function icon(m){if(m.type==='link')return /youtu/.test(m.url||'')?'🎬':'🔗';if(m.type==='text')return '📝';
  var e=((m.fileName||m.path||'').split('.').pop()||'').toLowerCase();
  return {doc:'📄',docx:'📄',xls:'📊',xlsx:'📊',csv:'📊',ppt:'📽️',pptx:'📽️',pdf:'📕',zip:'🗜️',png:'🖼️',jpg:'🖼️',jpeg:'🖼️',gif:'🖼️',mp4:'🎬',mp3:'🎧'}[e]||'📎'}
var TYPE={file:'檔案',link:'連結',text:'文字說明'};

/* ---------- 對話框 ---------- */
function dialog(title,body,opts){opts=opts||{};
  var d=el('dialog',{class:'lms-dlg'});var h=el('div',{class:'lms-dh'},[el('b',{text:title}),el('button',{type:'button',class:'lms-x','aria-label':'關閉',text:'✕',onclick:function(){d.close()}})]);
  d.appendChild(h);d.appendChild(body);document.body.appendChild(d);
  d.addEventListener('close',function(){d.remove()});
  if(d.showModal)d.showModal();else d.setAttribute('open','');return d}
function confirmDlg(msg,okText){return new Promise(function(res){
  var b=el('div',{class:'lms-db'},[el('p',{text:msg}),el('div',{class:'lms-row end'},[
    el('button',{type:'button',class:'btn sm',text:'取消',onclick:function(){d.close();res(false)}}),
    el('button',{type:'button',class:'btn sm primary danger',text:okText||'確定',onclick:function(){d.close();res(true)}})])]);
  var d=dialog('請確認',b);d.addEventListener('cancel',function(){res(false)})})}

/* ---------- 登入 ---------- */
function guessRepo(){var m=location.hostname.match(/^(.+)\.github\.io$/);var p=new URL(ROOT||'./',location.href).pathname.split('/').filter(Boolean);
  return m?{owner:m[1],repo:p[0]||(m[1]+'.github.io')}:{owner:'',repo:''}}
function loginDialog(){var g=guessRepo();
  var f=el('form',{class:'lms-db',autocomplete:'off'},[
    el('p',{class:'muted sm',text:'教師登入後，可新增、刪除教材與切換開放。學生不需登入，只能瀏覽與下載。'}),
    el('label',{class:'fl'},['GitHub 帳號（倉庫擁有人）',el('input',{name:'owner',required:true,value:g.owner,placeholder:'your-name'})]),
    el('label',{class:'fl'},['倉庫名稱',el('input',{name:'repo',required:true,value:g.repo,placeholder:'course-site'})]),
    el('label',{class:'fl'},['教師密碼（GitHub Personal Access Token）',el('input',{name:'token',type:'password',required:true,placeholder:'github_pat_…',autocomplete:'off'})]),
    el('label',{class:'chk'},[el('input',{type:'checkbox',name:'remember',checked:true}),' 在這台電腦記住登入']),
    el('details',{class:'adv'},[el('summary',{text:'進階設定'}),
      el('label',{class:'fl'},['網站在倉庫中的資料夾（網站放在倉庫根目錄請留空；放在 docs/ 請填 docs/）',el('input',{name:'prefix',placeholder:'docs/'})]),
      el('label',{class:'fl'},['分支（留空＝預設分支）',el('input',{name:'branch',placeholder:'main'})])]),
    el('details',{class:'adv'},[el('summary',{text:'如何取得教師密碼（Token）？'}),el('ol',{class:'sm',html:'<li>GitHub → 頭像 → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token</li><li><b>Repository access：務必選「Only select repositories」並勾選本課程倉庫</b>（不要選 Public repositories (read-only)，那只能讀）</li><li>Permissions → 展開 Repository permissions → <b>Contents 改為 Read and write</b>（預設是 No access，一定要改）</li><li>Expiration 選夠長的期限（例如 90 天）</li><li>產生後複製貼上。Token 只存在你的瀏覽器，不會寫進網站。</li>'})]),
    el('p',{class:'lmsg',role:'status'}),
    el('div',{class:'lms-row end'},[el('button',{type:'button',class:'btn sm',text:'隱藏此裝置的登入按鈕',title:'之後要再登入，請在網址後面加上 #teacher',onclick:function(){setDevice(false);d.close();render();toast('已隱藏。要再登入請在網址後面加上 #teacher','ok')}}),el('button',{type:'submit',class:'btn primary sm',text:'登入'})])]);
  var d=dialog('👩‍🏫 教師登入',f);
  f.addEventListener('submit',function(e){e.preventDefault();var v=new FormData(f),msg=$('.lmsg',f);msg.className='lmsg';msg.textContent='驗證中…';
    var pre=(v.get('prefix')||'').trim();if(pre&&pre.slice(-1)!=='/')pre+='/';
    var c={owner:v.get('owner').trim(),repo:v.get('repo').trim(),token:v.get('token').trim(),prefix:pre,branch:(v.get('branch')||'').trim()};
    verify(c).then(function(c){
      return getJson(c).catch(function(e){if(e.status!==404||c.prefix)throw e;
        return detectPrefix(c).then(function(pf){if(pf===null)throw e;c.prefix=pf;msg.textContent='已自動找到網站資料夾：'+(pf||'（根目錄）')+'，驗證中…';return getJson(c)})})
        .then(function(r){msg.textContent='檢查寫入權限…';return probeWrite(c,r).then(function(){return[c,r]})})
    }).then(function(x){
      setCfg(x[0],!!v.get('remember'));S.cfg=x[0];S.teacher=true;S.edit=true;setEdit(true);S.data=x[1].doc;S.sha=x[1].sha;d.close();render();toast('✅ 已登入教師模式','ok');
    }).catch(function(err){msg.className='lmsg bad';msg.textContent='❌ '+explain(err,err.writeProbe?'write':'read')})})}
function logout(){clearCfg();S.cfg=null;S.teacher=false;loadPublic().then(render)}

/* ---------- 教材新增／編輯 ---------- */
function sectionOptions(sel){return S.data.sections.map(function(s){return el('option',{value:s.id,selected:s.id===sel,text:s.title})})}
function readB64(file){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result).split(',')[1])};r.onerror=rej;r.readAsDataURL(file)})}
function matDialog(secId,mat){
  var isEdit=!!mat;mat=mat||{type:'file',visible:true};
  var type=mat.type;
  var typeSel=el('div',{class:'seg',role:'radiogroup'},['file','link','text'].map(function(t){
    return el('label',{},[el('input',{type:'radio',name:'type',value:t,checked:t===type,disabled:isEdit&&t!==type}),el('span',{text:({file:'📎 上傳檔案',link:'🔗 連結',text:'📝 文字說明'})[t]})])}));
  var f=el('form',{class:'lms-db'},[
    isEdit?null:typeSel,
    el('label',{class:'fl'},['標題',el('input',{name:'title',required:true,value:mat.title||'',maxlength:120,placeholder:'例如：第4週投影片'})]),
    el('label',{class:'fl'},['說明（選填）',el('textarea',{name:'desc',rows:2,maxlength:400,text:mat.desc||''})]),
    el('div',{class:'ty ty-file'},[el('label',{class:'fl'},[isEdit&&mat.type==='file'?'更換檔案（不選＝保留原檔：'+(mat.fileName||'')+'）':'選擇檔案（單檔 25MB 內）',el('input',{type:'file',name:'file'})])]),
    el('div',{class:'ty ty-link'},[el('label',{class:'fl'},['連結網址',el('input',{name:'url',type:'url',value:mat.url||'',placeholder:'https://…（Google Drive、YouTube、Canva 等）'})])]),
    el('div',{class:'ty ty-text'},[el('label',{class:'fl'},['內容',el('textarea',{name:'text',rows:6,text:mat.text||''})])]),
    el('label',{class:'fl'},['放在哪一週',el('select',{name:'section'},sectionOptions(secId))]),
    el('label',{class:'chk'},[el('input',{type:'checkbox',name:'visible',checked:mat.visible!==false}),' 開放給學生看到']),
    el('p',{class:'lmsg',role:'status'}),
    el('div',{class:'lms-row end'},[el('button',{type:'submit',class:'btn primary sm',text:isEdit?'儲存':'新增教材'})])]);
  var d=dialog(isEdit?'編輯教材':'新增教材',f);
  function sync(){var t=isEdit?mat.type:($('input[name=type]:checked',f)||{}).value;$$('.ty',f).forEach(function(x){x.hidden=!x.classList.contains('ty-'+t)})}
  $$('input[name=type]',f).forEach(function(r){r.addEventListener('change',sync)});sync();
  f.addEventListener('submit',function(e){e.preventDefault();
    var v=new FormData(f),msg=$('.lmsg',f),t=isEdit?mat.type:v.get('type'),title=v.get('title').trim(),btn=$('button[type=submit]',f);
    var m={id:isEdit?mat.id:uid(),type:t,title:title,desc:(v.get('desc')||'').trim(),visible:!!v.get('visible')};
    if(isEdit){m.key=mat.key;m.created=mat.created;}else m.created=new Date().toISOString();
    var target=v.get('section'),file=f.file.files[0],oldPath=null,work=Promise.resolve();
    if(t==='link'){m.url=(v.get('url')||'').trim();if(!/^https?:\/\//i.test(m.url)){msg.className='lmsg bad';msg.textContent='請輸入以 http(s):// 開頭的網址';return}}
    if(t==='text'){m.text=v.get('text')||'';if(!m.text.trim()){msg.className='lmsg bad';msg.textContent='請輸入內容';return}}
    if(t==='file'){
      if(!file&&!isEdit){msg.className='lmsg bad';msg.textContent='請選擇要上傳的檔案';return}
      if(file&&file.size>25*1048576){msg.className='lmsg bad';msg.textContent='檔案超過 25MB，請改用雲端連結（Google Drive 等）';return}
      if(isEdit){m.path=mat.path;m.fileName=mat.fileName;m.size=mat.size}
      if(file){var ext=(file.name.match(/\.[A-Za-z0-9]{1,8}$/)||[''])[0].toLowerCase();var np='materials/'+m.id+'-'+Date.now().toString(36)+ext;
        oldPath=isEdit?mat.path:null;btn.disabled=true;msg.className='lmsg';msg.textContent='上傳中…請稍候（'+fmtSize(file.size)+'）';
        work=readB64(file).then(function(b){return putFile(S.cfg,np,b,'上傳教材：'+title)}).then(function(){m.path=np;m.fileName=file.name;m.size=file.size})}}
    work.then(function(){d.close();
      mutate(function(doc){
        var placed=false;
        doc.sections.forEach(function(sx){var i=sx.materials.map(function(x){return x.id}).indexOf(m.id);
          if(i>-1){if(sx.id===target){sx.materials[i]=m;placed=true}else sx.materials.splice(i,1)}});
        if(!placed){var ts=doc.sections.filter(function(sx){return sx.id===target})[0]||doc.sections[0];ts.materials.push(m)}
      },(isEdit?'編輯教材：':'新增教材：')+title).then(function(){if(oldPath)delFile(S.cfg,oldPath,'移除舊檔：'+title)});
    }).catch(function(err){btn.disabled=false;msg.className='lmsg bad';msg.textContent='❌ '+err.message})});
}
function editMat(sec,m){matDialog(sec.id,m)}

function delMat(sec,m){confirmDlg('確定刪除「'+m.title+'」？'+(m.type==='file'?'\n（倉庫中的檔案也會一併刪除，無法復原）':''),'刪除').then(function(ok){if(!ok)return;
  mutate(function(doc){doc.sections.forEach(function(s){s.materials=s.materials.filter(function(x){return x.id!==m.id})})},'刪除教材：'+m.title)
   .then(function(){if(m.type==='file'&&m.path)delFile(S.cfg,m.path,'刪除檔案：'+m.title)})})}
function toggleMat(m){var v=m.visible===false;mutate(function(doc){doc.sections.forEach(function(s){s.materials.forEach(function(x){if(x.id===m.id)x.visible=v})})},'切換顯示：'+m.title)}
function moveMat(sec,m,dir){mutate(function(doc){var s=doc.sections.filter(function(x){return x.id===sec.id})[0];if(!s)return;var i=s.materials.map(function(x){return x.id}).indexOf(m.id),j=i+dir;
  if(i<0||j<0||j>=s.materials.length)return;var t=s.materials[i];s.materials[i]=s.materials[j];s.materials[j]=t},'調整順序：'+m.title)}
function toggleSec(sec){var v=sec.visible===false;mutate(function(doc){var s=doc.sections.filter(function(x){return x.id===sec.id})[0];if(s)s.visible=v},'切換單元：'+sec.title)}
function allSec(sec,v){mutate(function(doc){var s=doc.sections.filter(function(x){return x.id===sec.id})[0];if(s){s.visible=true;s.materials.forEach(function(m){m.visible=v})}},(v?'全部顯示：':'全部隱藏：')+sec.title)}

/* ---------- 渲染：教材項目 ---------- */
function itemEl(sec,m,i,n){
  var li=el('li',{class:'lms-item'+(m.visible===false||sec.visible===false?' hid':'')+(done(m.id)?' ok':''),id:'m-'+m.id});
  var h=href(m),title;
  if(m.type==='text'){title=el('button',{type:'button',class:'lms-tt',text:m.title,'aria-expanded':'false',onclick:function(){var b=$('.lms-body',li);b.hidden=!b.hidden;this.setAttribute('aria-expanded',!b.hidden)}})}
  else title=el('a',{class:'lms-tt',href:h,target:m.type==='link'?'_blank':false,rel:m.type==='link'?'noopener':false,download:m.type==='file'?(m.fileName||''):false,text:m.title});
  var meta=[TYPE[m.type]];if(m.type==='file'&&m.size)meta.push(fmtSize(m.size));if(m.created)meta.push(fmtDate(m.created)+' 更新');
  var main=el('div',{class:'lms-main'},[title,m.desc?el('div',{class:'lms-d',text:m.desc}):null,el('div',{class:'lms-m',text:meta.join('・')}),
    m.type==='text'?el('div',{class:'lms-body',hidden:true,html:linkify(m.text||'').replace(/\n/g,'<br>')}):null]);
  var tag=(m.visible===false||sec.visible===false)&&editing()?el('span',{class:'lms-badge',text:'👁‍🗨 學生看不到'}):null;
  var side=el('div',{class:'lms-side'},[tag]);
  if(editing()){
    var bar=el('div',{class:'lms-act'},[
      el('button',{type:'button',title:m.visible===false?'設為顯示':'設為隱藏','aria-label':'切換顯示',class:'sw'+(m.visible!==false?' on':''),onclick:function(){toggleMat(m)}},[el('span',{text:m.visible!==false?'顯示':'隱藏'})]),
      el('button',{type:'button',title:'編輯','aria-label':'編輯',text:'✎',onclick:function(){editMat(sec,m)}}),
      el('button',{type:'button',title:'上移','aria-label':'上移',text:'↑',disabled:i===0,onclick:function(){moveMat(sec,m,-1)}}),
      el('button',{type:'button',title:'下移','aria-label':'下移',text:'↓',disabled:i===n-1,onclick:function(){moveMat(sec,m,1)}}),
      el('button',{type:'button',title:'刪除','aria-label':'刪除',class:'del',text:'🗑',onclick:function(){delMat(sec,m)}})]);
    side.appendChild(bar);
  }else{
    side.appendChild(el('label',{class:'lms-chk',title:'標記為已完成（只存在你的瀏覽器）'},[el('input',{type:'checkbox',checked:done(m.id),onchange:function(){setDone(m.id,this.checked);li.classList.toggle('ok',this.checked);updProgress()}}),el('span',{text:'完成'})]));
  }
  li.appendChild(el('span',{class:'lms-ico',text:icon(m),'aria-hidden':'true'}));li.appendChild(main);li.appendChild(side);return li}

function listFor(sec){var vis=sec.materials.filter(function(m){return matVisible(sec,m)});
  var q=S.q;if(q)vis=vis.filter(function(m){return ((m.title||'')+(m.desc||'')).toLowerCase().indexOf(q)>-1});
  if(S.onlyTodo&&!editing())vis=vis.filter(function(m){return !done(m.id)});return vis}
function updProgress(){var t=0,d=0;S.data.sections.forEach(function(s){if(!secVisible(s))return;s.materials.forEach(function(m){if(matVisible(s,m)){t++;if(done(m.id))d++}})});
  var p=$('#lms-prog');if(p){var pc=t?Math.round(d/t*100):0;$('i',p).style.width=pc+'%';$('span',p).textContent='已完成 '+d+' / '+t+' 項教材（'+pc+'%）'}}

function secBlock(sec,single){
  var items=listFor(sec),all=sec.materials.filter(function(m){return matVisible(sec,m)});
  var head=el('div',{class:'lms-sh'},[el('h3',{},[el('span',{text:sec.title})]),el('span',{class:'lms-cnt',text:all.length+' 項'})]);
  if(sec.visible===false&&editing())head.appendChild(el('span',{class:'lms-badge',text:'👁‍🗨 整個單元學生看不到'}));
  if(editing()){
    var t=el('div',{class:'lms-st'},[
      el('button',{type:'button',class:'btn sm primary',text:'＋ 新增教材',onclick:function(){matDialog(sec.id)}}),
      el('button',{type:'button',class:'btn sm',text:'全部顯示',onclick:function(){allSec(sec,true)}}),
      el('button',{type:'button',class:'btn sm',text:'全部隱藏',onclick:function(){allSec(sec,false)}}),
      single?null:el('button',{type:'button',class:'btn sm',text:sec.visible===false?'顯示此單元':'隱藏此單元',onclick:function(){toggleSec(sec)}})]);
    head.appendChild(t)}
  var ul=el('ul',{class:'lms-list'});items.forEach(function(m,i){ul.appendChild(itemEl(sec,m,sec.materials.indexOf(m),sec.materials.length))});
  var box=el('section',{class:'lms-sec '+(sec.cls||''),id:'sec-'+sec.id},[head,items.length?ul:el('p',{class:'lms-empty',text:(S.q||S.onlyTodo)?'沒有符合的教材':'尚無教材'})]);return box}

/* ---------- 渲染：各容器 ---------- */
function renderMaterials(){var box=$('#lms-materials');if(!box)return;box.innerHTML='';
  var secs=S.data.sections.filter(function(s){return secVisible(s)&&(!s.holiday||s.materials.length||editing())});
  var side=el('nav',{class:'lms-idx','aria-label':'課程目錄'},[el('b',{text:'課程目錄'})]);
  secs.forEach(function(s){var n=s.materials.filter(function(m){return matVisible(s,m)}).length;
    side.appendChild(el('a',{href:'#sec-'+s.id,class:s.holiday?'off':''},[el('span',{text:s.short||s.title}),n?el('em',{text:String(n)}):null]))});
  var tools=el('div',{class:'lms-tools'},[el('input',{type:'search',placeholder:'🔍 搜尋教材…',value:S.q,'aria-label':'搜尋教材',oninput:function(){S.q=this.value.trim().toLowerCase();var p=this.selectionStart;renderMaterials();var n=$('#lms-materials input[type=search]');if(n){n.focus();n.setSelectionRange(p,p)}}}),
    editing()?null:el('label',{class:'chk'},[el('input',{type:'checkbox',checked:S.onlyTodo,onchange:function(){S.onlyTodo=this.checked;renderMaterials()}}),' 只看未完成']),
    editing()?null:el('div',{id:'lms-prog',class:'lms-prog'},[el('div',{class:'bar'},[el('i')]),el('span')])]);
  var main=el('div',{class:'lms-mainc'},[tools]);
  secs.forEach(function(s){main.appendChild(secBlock(s))});
  box.appendChild(el('div',{class:'lms-grid'},[side,main]));updProgress()}
function renderWeek(){var b=$('#lms-week');if(!b)return;b.innerHTML='';var s=secById(b.dataset.section);
  if(!s){b.appendChild(el('p',{class:'lms-empty',text:'尚無教材'}));return}
  var blk=secBlock(s,true);$('.lms-sh h3',blk).remove();b.appendChild(blk)}
function renderNews(){$$('#lms-news').forEach(function(box){box.innerHTML='';var lim=+box.dataset.limit||5;
  var list=(S.data.announcements||[]).filter(function(a){return editing()||a.visible!==false}).sort(function(a,b){return (b.date||'').localeCompare(a.date||'')}).slice(0,lim);
  var h=el('div',{class:'lms-nh'},[el('h3',{text:'📢 課程公告'}),editing()?el('button',{type:'button',class:'btn sm primary',text:'＋ 新增公告',onclick:newsDialog}):null]);
  box.appendChild(h);
  if(!list.length){box.appendChild(el('p',{class:'lms-empty',text:'目前沒有公告'}));return}
  list.forEach(function(a){var it=el('article',{class:'lms-news'+(a.visible===false?' hid':'')},[
    el('div',{class:'lms-nt'},[el('b',{text:a.title}),el('span',{class:'lms-m',text:fmtDate(a.date)}),a.visible===false?el('span',{class:'lms-badge',text:'👁‍🗨 學生看不到'}):null]),
    el('div',{class:'lms-nb',html:linkify(a.body||'').replace(/\n/g,'<br>')})]);
    if(editing())it.appendChild(el('div',{class:'lms-act'},[
      el('button',{type:'button',class:'sw'+(a.visible!==false?' on':''),onclick:function(){var v=a.visible===false;mutate(function(d){d.announcements.forEach(function(x){if(x.id===a.id)x.visible=v})},'切換公告')}},[el('span',{text:a.visible!==false?'顯示':'隱藏'})]),
      el('button',{type:'button',title:'刪除',class:'del',text:'🗑',onclick:function(){confirmDlg('確定刪除公告「'+a.title+'」？','刪除').then(function(ok){if(ok)mutate(function(d){d.announcements=d.announcements.filter(function(x){return x.id!==a.id})},'刪除公告')})}})]));
    box.appendChild(it)})})}
function newsDialog(){var f=el('form',{class:'lms-db'},[el('label',{class:'fl'},['標題',el('input',{name:'t',required:true,maxlength:100})]),el('label',{class:'fl'},['內容',el('textarea',{name:'b',rows:5,required:true})]),
  el('div',{class:'lms-row end'},[el('button',{type:'submit',class:'btn primary sm',text:'發布'})])]);var d=dialog('新增公告',f);
  f.addEventListener('submit',function(e){e.preventDefault();var v=new FormData(f),a={id:uid(),title:v.get('t').trim(),body:v.get('b').trim(),date:new Date().toISOString(),visible:true};d.close();
    mutate(function(doc){if(!doc.announcements.some(function(x){return x.id===a.id}))doc.announcements.push(a)},'新增公告：'+a.title)})}

/* 範本連結（data-release="教材 key"） */
function renderAnchors(){$$('a[data-release],span[data-lockkey]').forEach(function(a){
  var key=a.dataset.release||a.dataset.lockkey,r=findByKey(key),ok=r&&matVisible(r.s,r.m),m=r&&r.m;
  var isLock=a.tagName==='SPAN';
  if(ok){
    if(isLock){var n=el('a',{class:a.className.replace(/\blocked\b/,'').trim(),'data-release':key});n.textContent=a.dataset.label||'下載';a.parentNode.replaceChild(n,a);a=n}
    if(!a.dataset.label)a.dataset.label=a.textContent;
    a.href=href(m);if(m.type==='link'){a.target='_blank';a.rel='noopener';a.removeAttribute('download')}else if(m.fileName)a.setAttribute('download',m.fileName);
    a.classList.remove('locked');var nx=a.nextSibling;if(nx&&nx.classList&&nx.classList.contains('lms-badge'))nx.remove();
    if(editing()&&(m.visible===false||r.s.visible===false))a.parentNode.insertBefore(el('span',{class:'lms-badge',text:'👁‍🗨 學生看不到'}),a.nextSibling);
  }else if(!isLock){
    var s=el('span',{class:a.className+' locked','data-lockkey':key,'data-label':a.textContent,'aria-disabled':'true',text:'🔒 尚未開放'});
    a.parentNode.replaceChild(s,a);var f=s.closest('.file');if(f)f.classList.add('is-locked');
  }
  var f2=(a.closest&&a.closest('.file'));if(f2&&ok)f2.classList.remove('is-locked');
});document.documentElement.classList.add('gated')}

/* 頁首：登入／教師工具列 */
function renderAuth(){var nav=$('#nav');if(!nav)return;var old=$('.lms-auth',nav);if(old)old.remove();
  var w=el('span',{class:'lms-auth'});
  if(S.teacher){
    w.appendChild(el('label',{class:'lms-edit',title:'關閉後可預覽學生看到的畫面'},[el('input',{type:'checkbox',checked:S.edit,onchange:function(){S.edit=this.checked;setEdit(S.edit);render()}}),el('span',{text:'編輯模式'})]));
    w.appendChild(el('button',{type:'button',class:'lms-lo',text:'登出',onclick:logout}));
  }else if(deviceFlag())w.appendChild(el('button',{type:'button',class:'lms-li',text:'🔑 教師登入',onclick:loginDialog}));
  nav.appendChild(w);
  document.documentElement.classList.toggle('teacher',S.teacher&&S.edit);
  var bar=$('#lms-bar');if(S.teacher&&!bar){bar=el('div',{id:'lms-bar'});document.body.insertBefore(bar,document.body.firstChild.nextSibling)}
  if(bar)bar.innerHTML=S.teacher?(S.edit?'👩‍🏫 教師編輯模式：你可以新增、刪除、排序教材並切換開放。學生看不到這條提示。 ':'👀 正在預覽學生畫面（編輯功能已暫時關閉） '):'';if(bar){bar.hidden=!S.teacher;if(S.teacher)bar.appendChild(el('button',{type:'button',class:'lms-dg',text:'🩺 檢查權限',onclick:diagnose}))}}

function render(){renderAuth();renderAnchors();renderMaterials();renderWeek();renderNews()}

/* ---------- 啟動 ---------- */
function loadPublic(){return fetch(ROOT+'data/course.json?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.json():Promise.reject()}).catch(function(){return{sections:[],announcements:[]}}).then(function(d){d.sections=d.sections||[];d.announcements=d.announcements||[];S.data=d})}
function entry(){if(/(^|[#?&])teacher(=|&|$)/.test(location.hash+location.search)&&!S.teacher){setDevice(true);render();loginDialog()}}
function boot(){S.edit=getEdit();var c=getCfg();
  if(!c)return loadPublic().then(function(){render();entry()});
  return verify(c).then(function(c){return getJson(c).then(function(r){S.cfg=c;S.teacher=true;S.data=r.doc;S.sha=r.sha;render()})})
    .catch(function(err){if(err.status===401||err.status===403||err.status===404||/寫入權限/.test(err.message))clearCfg();return loadPublic().then(render)})}
function diagnose(){var c=S.cfg;if(!c)return;var ul=el('ul',{class:'diag'}),b=el('div',{class:'lms-db'},[el('p',{class:'muted sm',text:'正在逐項檢查登入權限…'}),ul]);var d=dialog('🩺 權限檢查',b);
  function add(ok,t,hint){ul.appendChild(el('li',{class:ok?'ok':'bad'},[el('b',{text:(ok?'✅ ':'❌ ')+t}),hint?el('div',{class:'sm',text:hint}):null]))}
  api(c,'/repos/'+c.owner+'/'+c.repo).then(function(j){add(true,'讀取倉庫 '+c.owner+'/'+c.repo+'（預設分支 '+j.default_branch+'）');
    return getJson(c)}).then(function(r){add(true,'讀取教材資料 '+c.prefix+'data/course.json');return probeWrite(c,r).then(function(){add(true,'寫入權限正常，可以新增、刪除與切換教材')})})
  .catch(function(e){add(false,e.writeProbe?'寫入失敗':'讀取失敗',explain(e,e.writeProbe?'write':'read'))});}
window.LMS={login:loginDialog,diagnose:diagnose};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
