(()=>{'use strict';
// 공개 Firebase 문서만 읽는다. 쓰기 / 삭제 / 관리자 데이터 접근 없음.
const $=id=>document.getElementById(id);
const area=$('attendView'),stamp=$('stamp'),dateSelect=$('dateSelect'),dateMeta=$('dateMeta');
const older=$('olderDate'),newer=$('newerDate');
const dialog=$('attendanceDialog'),dialogTitle=$('dialogTitle'),dialogSubtitle=$('dialogSubtitle');
const roundNav=$('roundNav'),summaryBar=$('statusSummary'),filterArea=$('statusFilters'),memberList=$('memberList'),modeGuide=$('modeGuide');
const order=['요신토벌령','결계지방어','미혹의 정원','신기 쟁탈전'];
const labels={present:'참석',absent:'불참',exempt:'제외',missing:'미입력'};
const displayOrder=['present','absent','exempt','missing'];
const RANK_CONTENTS=new Set(['요신토벌령','신기 쟁탈전']);
const contributionRank=m=>Number.isInteger(m?.contributionRank)&&m.contributionRank>=1&&m.contributionRank<=10&&statusKey(m.status)==='present'&&m.mode==='direct'?m.contributionRank:null;
const rankedMembers=s=>RANK_CONTENTS.has(s?.content)?(s.members||[]).filter(m=>contributionRank(m)!==null).slice().sort((a,b)=>contributionRank(a)-contributionRank(b)||String(a.name).localeCompare(String(b.name),'ko')):[];
const TICKET_START='2026-10-30';
const isPvP=s=>s.content==='신기 쟁탈전'||s.content==='미혹의 정원';
const showModes=s=>s.date>=TICKET_START;
function modeInfo(member,session){
 if(statusKey(member.status)!=='present')return null;
 if(!showModes(session))return {kind:'legacy',text:'기존 기준 · 1장',tickets:1};
 const pv=isPvP(session),mode=member.mode;
 const legacy=session.date<'2026-12-07';
 const fallback=legacy?(pv?(mode==='auto'?1:2):(mode==='clone'?0:1)):
  session.content==='신기 쟁탈전'?(mode==='auto'?1:4):session.content==='미혹의 정원'?(mode==='auto'?1:3):1;
 const tickets=Number.isSafeInteger(member.tickets)&&member.tickets>=0?member.tickets:fallback;
 if(mode==='direct')return {kind:'direct',text:`직접 참여 · ${tickets}장`,tickets};
 if(pv&&mode==='auto')return {kind:'auto',text:`오토 방어 · ${tickets}장`,tickets};
 if(!pv&&mode==='clone')return {kind:'clone',text:`분신 등록 · ${tickets}장`,tickets};
 return {kind:'unconfirmed',text:`방식 확인 필요 · 임시 ${tickets}장`,tickets};
}
function modeStats(session){
 const info={direct:0,auto:0,clone:0,unconfirmed:0,provisional:0,tickets:0};
 for(const member of session.members||[]){const m=modeInfo(member,session);if(!m)continue;info.tickets+=m.tickets;if(m.kind in info)info[m.kind]++;if(m.kind==='unconfirmed')info.provisional+=m.tickets;}
 return info;
}
const mk=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=String(content);return n};
const statusKey=raw=>Object.prototype.hasOwnProperty.call(labels,raw)?raw:'missing';
const dateText=raw=>{if(!/^\d{4}-\d\d-\d\d$/.test(raw||''))return raw||'날짜 미지정';const d=new Date(raw+'T12:00:00');return Number.isNaN(d.getTime())?raw:d.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short'})};
const stat=s=>{const result={present:0,absent:0,exempt:0,missing:0};for(const m of s.members||[])result[statusKey(m.status)]++;return result};
const requestedDate=new URLSearchParams(window.location.search).get('date')||'';
let sessions=[],dates=[],activeDate='',activeSession=null,activeFilter='all',lastOpener=null;let userSelectedDate=false;
function showError(message){stamp.textContent=message;area.replaceChildren(mk('p','empty','출석 정보를 가져오지 못했어. 페이지를 새로고침해도 계속된다면 문주에게 알려줘.'));dateSelect.disabled=older.disabled=newer.disabled=true;}
function prepare(raw){
 if(!raw||!Array.isArray(raw.sessions)){showError('공개 출석 데이터를 불러오지 못했어.');return}
 sessions=raw.sessions.filter(s=>s&&typeof s.content==='string'&&Array.isArray(s.members)).map((s,index)=>({...s,_index:index}));
 if(!sessions.length){showError('아직 공개된 출석 회차가 없어.');return}
 dates=[...new Set(sessions.map(s=>s.date||'날짜 미지정'))].sort((a,b)=>b.localeCompare(a));
 let published='';try{published=new Date(raw.publishedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}catch{}
 stamp.textContent='마지막 게시: '+(published||'날짜 확인 불가')+' · 공개된 회차 '+sessions.length+'건';
 dateSelect.replaceChildren(...dates.map(date=>{const opt=mk('option','',dateText(date));opt.value=date;return opt}));
 dateSelect.disabled=false;older.disabled=false;newer.disabled=false;activeDate=dates.includes(requestedDate)?requestedDate:dates[0];dateSelect.value=activeDate;renderDate();
}
function latestFirst(a,b){return (b.date||'').localeCompare(a.date||'')||b._index-a._index}
// 카드의 회차 번호와 상세 창의 번호를 모두 '해당 콘텐츠의 전체 누적 회차'로 맞춘다.
function sessionChronology(a,b){
 if(Number.isSafeInteger(a.round)&&a.round>0&&Number.isSafeInteger(b.round)&&b.round>0)return a.round-b.round;
 return (a.date||'').localeCompare(b.date||'')||a._index-b._index;
}
function contentRoundIndex(s){
 const sorted=sessions.filter(item=>item.content===s.content).sort(sessionChronology);
 return {number:Number.isSafeInteger(s.round)&&s.round>0?s.round:sorted.findIndex(item=>item._index===s._index)+1,total:sorted.length};
}
function renderDate(){
 dateSelect.value=activeDate;const position=dates.indexOf(activeDate);
 older.disabled=position===dates.length-1;newer.disabled=position===0;
 const inDate=sessions.filter(s=>(s.date||'날짜 미지정')===activeDate);
 const byContent=new Map();for(const s of inDate){if(!byContent.has(s.content))byContent.set(s.content,[]);byContent.get(s.content).push(s)}
 const contents=[...byContent.keys()].sort((a,b)=>{
  const x=order.indexOf(a),y=order.indexOf(b);
  return (x<0?999:x)-(y<0?999:y)||a.localeCompare(b);
 });
 dateMeta.textContent=`${dateText(activeDate)} · ${contents.length}개 콘텐츠 / ${inDate.length}개 회차`;
 area.replaceChildren();
 if(!contents.length){area.append(mk('p','empty','선택한 날짜의 공개 기록이 없어.'));return}
 for(const content of contents){const entries=byContent.get(content).sort(latestFirst),s=entries[0],count=stat(s);
  const round=contentRoundIndex(s);
  const card=mk('section','overview-card'+(contents.length===1?' one':''));
  const heading=mk('div','card-heading'),text=mk('div'),h2=mk('h2','',content),sub=mk('div','round-label',s.label||'회차 정보 없음'),pill=mk('span','round-pill',round.number+'회차');
  text.append(h2,sub);heading.append(text,pill);card.append(heading);
  const stats=mk('div','card-stats');for(const key of displayOrder){const item=mk('div','card-stat '+key);item.append(mk('strong','',count[key]),mk('span','',labels[key]));stats.append(item)}card.append(stats);
  if(showModes(s)){const m=modeStats(s);const detail=mk('p','card-ticket-info',`추첨권 합계 ${m.tickets}장${m.unconfirmed?` · 방식 확인 필요 ${m.unconfirmed}명 (임시 포함)`:''}`);card.append(detail)}
 if(RANK_CONTENTS.has(s.content)&&rankedMembers(s).length){card.append(mk('p','card-rank-info',`🏆 개인 기여도 ${rankedMembers(s).length}명 기록 · 상세창에서 순위 확인`))}
  const view=mk('button','view-button','출석 현황 크게 보기 ↗');view.type='button';view.setAttribute('aria-label',`${content} ${dateText(activeDate)} 출석 현황 크게 보기`);view.addEventListener('click',()=>openDetail(s,view));card.append(view);
  // Dedicated Storage image, linked by content/date/round; no Firestore image data.
  if(window.PARTY_ATTENDANCE_PROOF?.path(s)){
   const proofBtn=mk('button','proof-card-button','📷 게임 기여도 원본 사진 보기');proofBtn.type='button';
   proofBtn.addEventListener('click',()=>openProof(s));card.append(proofBtn);
  }
  area.append(card);
 }
}
function openDetail(s,opener){
 lastOpener=opener;activeSession=s;activeFilter='all';renderDetail();
 if(typeof dialog.showModal==='function'){dialog.showModal();document.body.style.overflow='hidden';$('closeDialog').focus()}
 else{dialog.setAttribute('open','');document.body.style.overflow='hidden'}
}
function renderDetail(){
 const s=activeSession;if(!s)return;
 const ofContent=sessions.filter(item=>item.content===s.content).sort(sessionChronology);
 const idx=ofContent.findIndex(item=>item._index===s._index);
 dialogTitle.textContent=s.content;
 dialogSubtitle.textContent=dateText(s.date)+' · '+(s.label||`${Number.isSafeInteger(s.round)&&s.round>0?s.round:idx+1}회차`);
 roundNav.replaceChildren();
 const prev=mk('button','','‹ 이전 회차');prev.type='button';prev.disabled=idx<=0;
 const current=mk('span','',`${Number.isSafeInteger(s.round)&&s.round>0?s.round:idx+1}회차 / 총 ${ofContent.length}회차`);
 const next=mk('button','','다음 회차 ›');next.type='button';next.disabled=idx>=ofContent.length-1;
 prev.addEventListener('click',()=>{activeSession=ofContent[idx-1];activeFilter='all';renderDetail()});
 next.addEventListener('click',()=>{activeSession=ofContent[idx+1];activeFilter='all';renderDetail()});
 roundNav.append(prev,current,next);
 const info=modeStats(s);
 const rules=s.date<'2026-12-07'?(isPvP(s)?'직접 2장 · 오토 1장':'직접 1장 · 분신 0장'):(s.content==='신기 쟁탈전'?'직접 4장 · 오토 1장':s.content==='미혹의 정원'?'직접 3장 · 오토 1장':'참여 1장 (직접·분신)');
 modeGuide.textContent=showModes(s)?`${rules} · 참석자 추첨권 합계 ${info.tickets}장${info.unconfirmed?` (참여 방식 미확인 ${info.unconfirmed}명 · 임시 계산 포함)`:''}`:'10월 30일 이전 회차 · 기존 기준 (참석 1회당 1장)';
 const totals=stat(s);summaryBar.replaceChildren();
 for(const key of displayOrder){const item=mk('div','summary-item '+key);item.append(mk('strong','',totals[key]),mk('span','',labels[key]));summaryBar.append(item)}
 const proofBtn=$('proofDetailButton');const canView=!!window.PARTY_ATTENDANCE_PROOF?.path(s);
 proofBtn.hidden=!canView;if(canView)proofBtn.onclick=()=>openProof(s);
 renderFilters();renderMembers();
}
function renderFilters(){
 filterArea.replaceChildren(); const count=rankedMembers(activeSession).length;
 const options=[['all','전체'],...displayOrder.map(k=>[k,labels[k]])];
 if(RANK_CONTENTS.has(activeSession?.content)&&activeSession.date>='2026-12-07')options.push(['rank',`🏆 기여도 순위 (${count}명)`]);
 for(const [value,label] of options){const btn=mk('button','',label);btn.type='button';btn.setAttribute('aria-pressed',String(activeFilter===value));btn.addEventListener('click',()=>{activeFilter=value;renderFilters();renderMembers()});filterArea.append(btn)}
}
function renderMembers(){
 memberList.replaceChildren();
 const members=activeFilter==='rank'?rankedMembers(activeSession):(activeSession?.members||[]).filter(m=>activeFilter==='all'||statusKey(m.status)===activeFilter);
 memberList.classList.toggle('rank-list',activeFilter==='rank');
 if(!members.length){memberList.append(mk('p','filter-empty',activeFilter==='rank'?'해당 회차에 공개된 개인 기여도 순위가 없어. 문주가 순위를 입력하고 Firebase 저장을 완료하면 여기에 표시돼.':'해당 상태인 문파원이 없어.'));return}
 if(activeFilter==='rank')memberList.append(mk('p','rank-explainer','게임 내 주간 개인 기여도 순위 · 공동 순위는 동일 점수 / 누적 보상 순위와 별개'));
 for(const member of members){
  const rank=RANK_CONTENTS.has(activeSession?.content)?contributionRank(member):null;
  const row=mk('div','member-row'+(rank!==null?' has-rank':'')),name=mk('span','member-name',member.name||'이름 없음'),key=statusKey(member.status),status=mk('span','state '+key,labels[key]);
  const tags=mk('span','member-tags');
  if(rank!==null)tags.append(mk('span','rank-tag',`${rank}위 · +${11-rank}점`));
  if(activeFilter!=='rank'){
   tags.append(status);
   const detail=modeInfo(member,activeSession);if(detail)tags.append(mk('span','mode-tag '+detail.kind,detail.text));
  }
  row.append(name,tags);memberList.append(row);
 }
}
// Storage images are read separately; missing photos never block attendance visibility.
const proofDialog=$('proofDialog');let proofRequest=0;
async function openProof(s){
 const path=window.PARTY_ATTENDANCE_PROOF?.path(s);if(!path)return;
 const request=++proofRequest;
 const image=$('proofImage'),link=$('proofOpenOriginal'),hint=$('proofHint');
 image.hidden=true;image.removeAttribute('src');link.hidden=true;link.removeAttribute('href');
 $('proofSubtitle').textContent=`${dateText(s.date)} · ${s.content} · ${s.round}회차`;
 hint.hidden=false;hint.textContent='Firebase Storage에서 이 회차의 스크린샷을 확인 중…';
 if(!proofDialog.open){if(typeof proofDialog.showModal==='function')proofDialog.showModal();else proofDialog.setAttribute('open','')}
 try{
  const [{getApps},{getStorage,ref,getDownloadURL}]=await Promise.all([
   import('https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js'),
   import('https://www.gstatic.com/firebasejs/13.0.0/firebase-storage.js')
  ]);
  const app=getApps().find(a=>a.name==='party-attendance-live-public');
  if(!app)throw Error('공개 출석 Firebase 연결을 확인해 줘.');
  const url=await getDownloadURL(ref(getStorage(app),path));
  if(request!==proofRequest||!proofDialog.open)return;
  image.onload=()=>{if(request===proofRequest){hint.hidden=true;}};
  image.onerror=()=>{if(request===proofRequest){image.hidden=true;hint.hidden=false;hint.textContent='사진을 표시하지 못했어. 새 창에서 열어봐.';}};
  image.alt=`${s.date} ${s.content} 개인 기여도 순위 스크린샷`;
  image.src=url;image.hidden=false;link.href=url;link.hidden=false;
 }catch(e){if(request!==proofRequest)return;
  // An initial screenshot from the guild owner's 2026-12-11 battle ships with this patch.
  const fallback=window.PARTY_ATTENDANCE_PROOF?.fallback(s);
  if(fallback){
   image.onload=()=>{if(request===proofRequest)hint.hidden=true};
   image.onerror=()=>{if(request===proofRequest){image.hidden=true;hint.hidden=false;hint.textContent='기본 스크린샷 파일이 없어. GitHub에 함께 포함된 이미지도 올려 줘.'}};
   image.src=fallback;image.hidden=false;link.href=fallback;link.hidden=false;
   hint.textContent='12월 11일 신기쟁탈전 원본 스크린샷 불러오는 중…';return;
  }
  hint.textContent=e.code==='storage/object-not-found'?'아직 이 회차에 등록된 스크린샷이 없어. 문주가 업로드하면 여기서 볼 수 있어.':`사진을 확인할 수 없어: ${e.code||e.message}`;
 }
}
function closeProof(){proofRequest++;if(proofDialog.open&&typeof proofDialog.close==='function')proofDialog.close();else proofDialog.removeAttribute('open')}
$('closeProof').addEventListener('click',closeProof);
$('bottomCloseProof').addEventListener('click',closeProof);
proofDialog.addEventListener('click',e=>{if(e.target===proofDialog)closeProof()});
proofDialog.addEventListener('close',()=>{proofRequest++;});
function closeDetail(){if(dialog.open&&typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');document.body.style.overflow='';lastOpener?.focus()}}
$('closeDialog').addEventListener('click',closeDetail);$('bottomCloseDialog').addEventListener('click',closeDetail);
dialog.addEventListener('close',()=>{document.body.style.overflow='';lastOpener?.focus()});
dialog.addEventListener('click',e=>{if(e.target===dialog)closeDetail()});
dateSelect.addEventListener('change',()=>{userSelectedDate=true;activeDate=dateSelect.value;renderDate()});
older.addEventListener('click',()=>{const idx=dates.indexOf(activeDate);if(idx<dates.length-1){userSelectedDate=true;activeDate=dates[idx+1];renderDate()}});
newer.addEventListener('click',()=>{const idx=dates.indexOf(activeDate);if(idx>0){userSelectedDate=true;activeDate=dates[idx-1];renderDate()}});
// Stage 7 public page: published Firebase public document is the only data source.
// The old attendance-public-data.js and original attendance-view.js remain available for rollback.
(async()=>{
 try {
  const {initializeApp,getApps}=await import('https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js');
  const {getFirestore,doc,onSnapshot}=await import('https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js');
  const config={apiKey:'AIzaSyD_JzuNnKKuc-NU26KatxO2jqZCUVAebPE',authDomain:'party-guild.firebaseapp.com',projectId:'party-guild',storageBucket:'party-guild.firebasestorage.app',messagingSenderId:'465332308360',appId:'1:465332308360:web:50b5663dc1563df3d6923d'};
  const app=getApps().find(a=>a.name==='party-attendance-live-public')||initializeApp(config,'party-attendance-live-public');
  const ref=doc(getFirestore(app),'publicContent','attendancePublicLiveV1');
  onSnapshot(ref,{includeMetadataChanges:true},snap=>{
   if(!snap.exists()){
    showError('Firebase 공개 출석 장부가 없어. 문주에게 문의해 줘.');
    return;
   }
   const wrapper=snap.data(),raw=wrapper.payload;
   if(wrapper.format!=='party-attendance-public-v2'||raw?.version!==2||!Array.isArray(raw.sessions)){
    showError('Firebase 공개 출석 데이터 형식이 올바르지 않아.');return;
   }
   // Firebase first sends cached data, then the up-to-date server data.
   // Never pin a stale cached date unless the visitor explicitly selected it.
   if(dialog.open)closeDetail();
   const oldDate=activeDate;
   prepare(raw);
   if(userSelectedDate && dates.includes(oldDate)){
    activeDate=oldDate;renderDate();
   }
   if(snap.metadata.fromCache){stamp.textContent+=' · 네트워크 확인 중(임시 캐시)';}
   else{stamp.textContent+=' · Firebase 서버 동기화됨';}
  },err=>{showError('Firebase 공개 출석 문서 읽기 실패: '+(err.code||err.message));});
 }catch(e){showError('Firebase 연결 실패: '+(e.code||e.message));}
})();
})();
