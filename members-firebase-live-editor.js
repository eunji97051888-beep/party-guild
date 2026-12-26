(()=>{'use strict';
const KEY='party-guild-firebase-live-editor-v1';const $=id=>document.getElementById(id);
const CONTENTS=['요신토벌령','결계지방어','미혹의 정원','신기 쟁탈전'];
const EMPTY=()=>({version:1,members:[],sessions:[],attendance:{},participationModes:{},contributionRanks:{},contributionTieDraws:{}});
let state;let activeSession=null;let sessionFilter="all";let editingSessionId=null;const roundSelection={};
let attendanceSearchQuery="";
let attendanceSearchSession=null;
const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'m'+Date.now().toString(36)+Math.random().toString(36).slice(2);
const validDate=v=>typeof v==='string'&&(/^\d{4}-\d{2}-\d{2}$/.test(v)||v==='');
const beforeJoin=(m,s)=>!!m.joinDate&&s.date<(m.eligibleFrom||m.joinDate)&&!state.attendance[s.id]?.[m.id];
// 2026-10-30부터 새 정산 규칙. 기존 출석 값은 그대로 보존하며 참여 방식만 별도 저장한다.
const TICKET_START='2026-10-30';
const NEW_TICKET_START='2026-12-07';
const isPvP=s=>s.content==='신기 쟁탈전'||s.content==='미혹의 정원';
const ticketCount=(s,status,mode)=>{
 if(status!=='present')return 0;
 if(s.date<TICKET_START)return 1;
 if(s.date<NEW_TICKET_START)return isPvP(s)?(mode==='auto'?1:2):(mode==='clone'?0:1);
 if(s.content==='신기 쟁탈전')return mode==='auto'?1:4;
 if(s.content==='미혹의 정원')return mode==='auto'?1:3;
 return 1; // 2026-12-07 이후 요신/결계는 분신도 기본 1장. 직접 만근은 별도.
};

const nowDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const validRound=n=>Number.isSafeInteger(n)&&n>=1&&n<=9999;
const validTime=v=>typeof v==='string'&&(!v||/^([01]\d|2[0-3]):[0-5]\d$/.test(v));
// 이전 버전의 회차 메모에서 번호/시간/특이사항을 읽되, 원본 label은 별도로 보존한다.
function parseLegacyLabel(raw){
 let remainder=String(raw||'').trim();let round=0,startTime='';
 const roundMatch=remainder.match(/(\d{1,4})\s*회차/);
 if(roundMatch){round=Number(roundMatch[1]);remainder=remainder.replace(roundMatch[0],' ')}
 const timeMatch=remainder.match(/(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분)?\s*(?:시작)?/);
 const clockMatch=!timeMatch&&remainder.match(/\b(\d{1,2}):(\d{2})\s*(?:시작)?/);
 const matched=timeMatch||clockMatch;
 if(matched){
  let hour=Number(timeMatch?timeMatch[2]:clockMatch[1]);const minute=Number(timeMatch?(timeMatch[3]||0):clockMatch[2]);
  const daypart=timeMatch?(timeMatch[1]||''):'';
  // 기존 기록의 "8시"는 게임의 저녁 일정이므로 20시로 읽는다. 오전이 명시된 경우는 그대로 둔다.
  if(daypart==='오후'||daypart==='저녁'||daypart==='밤'||(!daypart&&timeMatch&&hour>=6&&hour<=11))hour=hour%12+12;
  if((daypart==='오전'||daypart==='아침')&&hour===12)hour=0;
  if(hour<=23&&minute<=59)startTime=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
  remainder=remainder.replace(matched[0],' ');
 }
 return {round:validRound(round)?round:0,startTime,memo:remainder.replace(/^[\s/·|,–-]+|[\s/·|,–-]+$/g,'').replace(/\s*[/|·]\s*/g,' · ').trim()};
}
function formatSessionLabel(s){return `${s.round}회차${s.startTime?' / '+s.startTime+' 시작':''}${s.memo?' / '+s.memo:''}`}
function nextRound(content,skipId){return Math.max(0,...state.sessions.filter(s=>s.content===content&&s.id!==skipId).map(s=>s.round||0))+1}
function sessionDescription(s){return [s.date,s.startTime?s.startTime+' 시작':'시간 미정'].join(' · ')}
function attendanceCounts(s){const records=state.attendance[s.id]||{};let present=0,absent=0,exempt=0,missing=0;
 for(const m of state.members){if(!m.active&&!Object.prototype.hasOwnProperty.call(records,m.id))continue;if(beforeJoin(m,s))continue;
  const value=records[m.id];if(value==='present')present++;else if(value==='absent')absent++;else if(value==='exempt')exempt++;else missing++}
 return {present,absent,exempt,missing};}
// Only current, active members with a truly blank attendance state may be bulk-filled.
// Existing present / absent / exempt statuses, former members and pre-join members stay untouched.
function uncheckedAttendanceMembers(session){
 if(!session)return [];
 const records=state.attendance?.[session.id]||{};
 return state.members.filter(m=>m.active&&!beforeJoin(m,session)&&!Object.prototype.hasOwnProperty.call(records,m.id));
}
function el(tag,className,value){const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=String(value);return node}
function editField(label,type,value,maxLength){const wrap=el('label');wrap.append(document.createTextNode(label));const input=document.createElement('input');input.type=type;input.value=value;if(maxLength)input.maxLength=maxLength;if(type==='number'){input.min='1';input.max='9999';input.step='1'}wrap.append(input);return {wrap,input}}
function safeData(x){if(!x||typeof x!=='object'||!Array.isArray(x.members)||!Array.isArray(x.sessions)||!x.attendance||typeof x.attendance!=='object'||Array.isArray(x.attendance))throw Error('문파원/회차/출석 자료 형식이 올바르지 않아.');
if(x.members.length>500||x.sessions.length>5000)throw Error('데이터 개수가 너무 많아.');const ids=new Set();const members=x.members.map(m=>{if(typeof m?.id!=='string'||!m.id||ids.has(m.id)||typeof m.name!=='string'||!m.name.trim()||m.name.length>35||typeof m.active!=='boolean')throw Error('문파원 정보가 올바르지 않아.');ids.add(m.id);if(m.joinDate!==undefined&&!validDate(m.joinDate))throw Error('가입일 형식 오류');if(m.eligibleFrom!==undefined&&!validDate(m.eligibleFrom))throw Error('출석 대상 시작일 형식 오류');return {id:m.id,name:m.name,active:m.active,joinDate:m.joinDate||'',eligibleFrom:m.eligibleFrom||''}});
const sessionIds=new Set();const sessions=x.sessions.map(s=>{if(typeof s?.id!=='string'||!s.id||sessionIds.has(s.id)||!CONTENTS.includes(s.content)||typeof s.date!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s.date)||typeof s.label!=='string'||s.label.length>160)throw Error('회차 정보가 올바르지 않아.');
 if(s.round!==undefined&&!validRound(s.round))throw Error('회차 번호 형식 오류');if(s.startTime!==undefined&&!validTime(s.startTime))throw Error('시작 시간 형식 오류');if(s.memo!==undefined&&(typeof s.memo!=='string'||s.memo.length>80))throw Error('회차 메모 형식 오류');
 sessionIds.add(s.id);const old=parseLegacyLabel(s.label);return {id:s.id,content:s.content,date:s.date,label:s.label,round:s.round||old.round,startTime:s.startTime!==undefined?s.startTime:old.startTime,memo:s.memo!==undefined?s.memo:old.memo}});
 // 회차 번호가 없는 구버전 JSON도 복원 가능. 날짜순으로 고유 번호를 한 번만 할당한다.
 for(const content of CONTENTS){const used=new Set();const ordered=sessions.filter(s=>s.content===content).sort((a,b)=>a.date.localeCompare(b.date)||sessions.indexOf(a)-sessions.indexOf(b));for(const entry of ordered){let n=entry.round;if(!validRound(n)||used.has(n)){n=1;while(used.has(n)&&n<9999)n++}entry.round=n;used.add(n)}}
const attendance={};for(const [sessionId,records] of Object.entries(x.attendance)){if(!sessionIds.has(sessionId))continue;if(!records||typeof records!=='object'||Array.isArray(records))throw Error('출석 기록이 올바르지 않아.');attendance[sessionId]={};for(const [id,v] of Object.entries(records)){if(ids.has(id)&&['present','absent','exempt'].includes(v))attendance[sessionId][id]=v}}const participationModes={};const rawModes=x.participationModes||{};
if(typeof rawModes!=='object'||Array.isArray(rawModes))throw Error('참여 방식 기록 형식이 올바르지 않아.');
for(const [sessionId,modes] of Object.entries(rawModes)){
 if(!sessionIds.has(sessionId))continue;
 if(!modes||typeof modes!=='object'||Array.isArray(modes))throw Error('참여 방식 기록이 올바르지 않아.');
 for(const [memberId,mode] of Object.entries(modes)){
  if(ids.has(memberId)&&attendance[sessionId]?.[memberId]==='present'&&['direct','auto','clone'].includes(mode)){
   (participationModes[sessionId]??={})[memberId]=mode;
  }
 }
}
const contributionRanks={};
 if(x.contributionRanks!==undefined){
  if(!x.contributionRanks||typeof x.contributionRanks!=='object'||Array.isArray(x.contributionRanks))throw Error('기여도 기록 형식 오류');
  for(const [sid,rows] of Object.entries(x.contributionRanks)){
   if(!sessionIds.has(sid))continue;
   if(!rows||typeof rows!=='object'||Array.isArray(rows))throw Error('기여도 회차 기록 오류');
   for(const [mid,n] of Object.entries(rows)){
    if(ids.has(mid)&&Number.isInteger(n)&&n>=1&&n<=10)(contributionRanks[sid]??={})[mid]=n;
   }
  }
 }
 const contributionTieDraws={};
 if(x.contributionTieDraws!==undefined){
  if(!x.contributionTieDraws||typeof x.contributionTieDraws!=='object'||Array.isArray(x.contributionTieDraws))throw Error('동점 추첨 기록 형식 오류');
  for(const [key,record] of Object.entries(x.contributionTieDraws)){
   if(key.length>100||!record||typeof record!=='object'||typeof record.snapshot!=='string'||!Array.isArray(record.order)||record.order.length>500)continue;
   contributionTieDraws[key]={snapshot:record.snapshot.slice(0,20000),order:record.order.filter(id=>ids.has(id)),at:String(record.at||'').slice(0,40)};
  }
 }
 return {version:1,members,sessions,attendance,participationModes,contributionRanks,contributionTieDraws}};
try{state=safeData(JSON.parse(localStorage.getItem(KEY)||'null'))}catch{state=EMPTY()}
function save(){try{window.PARTY_HISTORY?.beforeSave(KEY,JSON.stringify(state));localStorage.setItem(KEY,JSON.stringify(state));window.PARTY_LIVE_SYNC?.(state);$('saveStatus').textContent='Firebase 원본·공개 장부 저장 대기';$('saveStatus').style.color='#e6c892';return true}catch(e){$('saveStatus').textContent='저장 실패! 백업 필요';alert('브라우저 저장에 실패했어: '+e.message);return false}}
function update(){save();render()}
function resetSelected(){if(activeSession&&!state.sessions.some(s=>s.id===activeSession))activeSession=null;if(!activeSession&&state.sessions.length)activeSession=state.sessions[0].id}
// Search only filters rendered rows; it never changes attendance or Firebase state.
function attendanceSearchKey(value){return String(value??'').normalize('NFC').trim().toLocaleLowerCase('ko-KR')}
function applyAttendanceSearch(area){
 const query=attendanceSearchKey(attendanceSearchQuery);
 const rows=[...area.querySelectorAll('.attendrow[data-attendance-name]')];
 let visible=0;
 for(const row of rows){
  const matches=!query||attendanceSearchKey(row.dataset.attendanceName).includes(query);
  row.hidden=!matches;
  if(matches)visible++;
 }
 const count=$('attendanceSearchCount');
 if(count)count.textContent=visible+' / '+rows.length+'명 표시';
 const empty=$('attendanceSearchEmpty');
 if(empty)empty.hidden=!query||visible>0;
 const clear=$('attendanceSearchClear');
 if(clear)clear.disabled=!attendanceSearchQuery;
}
function addAttendanceSearch(area,session){
 if(attendanceSearchSession!==session.id){attendanceSearchSession=session.id;attendanceSearchQuery=''}
 const toolbar=el('div','attendance-search-toolbar');
 const input=document.createElement('input');
 input.id='attendanceSearchInput';
 input.type='search';
 input.placeholder='문파원 닉네임 검색';
 input.setAttribute('aria-label','문파원 닉네임 검색');
 input.autocomplete='off';
 input.value=attendanceSearchQuery;
 const clear=el('button','btn secondary','초기화');
 clear.id='attendanceSearchClear';clear.type='button';
 const count=el('span','attendance-search-count');
 count.id='attendanceSearchCount';count.setAttribute('aria-live','polite');
 input.addEventListener('input',()=>{attendanceSearchQuery=input.value;applyAttendanceSearch(area)});
 input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();clear.click()}});
 clear.onclick=()=>{input.value='';attendanceSearchQuery='';applyAttendanceSearch(area);input.focus()};
 toolbar.append(input,clear,count);
 area.append(toolbar);
 const note=el('p','help attendance-search-note','검색은 목록에만 적용돼. 일괄 참석 처리는 현재 회차 전체 미입력자에게 적용돼.');
 area.append(note);
 const empty=el('p','help attendance-search-empty','검색 결과가 없어. 닉네임을 다시 확인해 줘.');
 empty.id='attendanceSearchEmpty';empty.hidden=true;area.append(empty);
}
function render(){resetSelected();const members=state.members.filter(m=>m.active||$('showInactive').checked);$('memberCount').textContent=`재적 ${state.members.filter(m=>m.active).length}명 / 전체 ${state.members.length}명`;
const list=$('memberList');list.replaceChildren();if(!members.length){const p=document.createElement('p');p.className='muted';p.textContent='문파원을 먼저 추가해 줘.';list.append(p)}
for(const m of members){const line=document.createElement('div');line.className='memberrow'+(m.active?'':' inactive');const input=document.createElement('input');input.value=m.name;input.maxLength=35;input.setAttribute('aria-label','닉네임 수정');const btn=document.createElement('button');btn.className='btn secondary';btn.textContent='닉네임 저장';btn.onclick=()=>{const name=input.value.trim();if(!name){alert('닉네임을 입력해 줘.');return}if(state.members.some(other=>other.id!==m.id&&other.name.toLowerCase()===name.toLowerCase())){alert('이미 사용 중인 닉네임이야.');return}m.name=name;update()};const toggle=document.createElement('button');toggle.className='btn '+(m.active?'danger':'secondary');toggle.textContent=m.active?'탈퇴 처리':'복귀';toggle.onclick=()=>{if(m.active&&!confirm(`${m.name} 문파원을 탈퇴 처리할까? 과거 출석 기록은 보존돼.`))return;m.active=!m.active;update()};const dateWrap=document.createElement('label');dateWrap.className='member-date-field';dateWrap.textContent='가입일 ';const joined=document.createElement('input');joined.type='date';joined.value=m.joinDate||'';joined.title='기존 문파원은 날짜를 몰라도 비워둘 수 있어';dateWrap.append(joined);
const eligibleWrap=document.createElement('label');eligibleWrap.className='member-date-field';eligibleWrap.textContent='출석 대상 시작일 ';const eligible=document.createElement('input');eligible.type='date';eligible.value=m.eligibleFrom||'';eligible.title='가입 당일 콘텐츠 종료 후 합류했다면 다음 날을 선택';eligibleWrap.append(eligible);
const dateBtn=document.createElement('button');dateBtn.className='btn secondary';dateBtn.textContent='가입정보 저장';dateBtn.onclick=()=>{if(joined.value&&eligible.value&&eligible.value<joined.value){alert('출석 대상 시작일은 가입일보다 빠를 수 없어.');return}m.joinDate=joined.value;m.eligibleFrom=eligible.value;update()};
line.append(input,btn,dateWrap,eligibleWrap,dateBtn,toggle);if(!m.active){const tag=document.createElement('span');tag.textContent='탈퇴';tag.className='tag';line.append(tag)}list.append(line)}
renderSessionManager();
const session=state.sessions.find(s=>s.id===activeSession);
// Separate Firebase Storage screenshot; no attendance JSON changes.
window.PARTY_PROOF_EDITOR?.render(session);
ensureContributionRankStyles();
const bulk=$('confirmUnclassifiedBtn');
if(bulk){const unknown=session&&session.date>=TICKET_START?state.members.filter(m=>state.attendance[session.id]?.[m.id]==='present'&&!state.participationModes?.[session.id]?.[m.id]):[];bulk.style.display=unknown.length?'inline-block':'none';bulk.textContent=`미확인 ${unknown.length}명 직접 참여로 확정`;}
const fillBtn=$('fillUncheckedPresentBtn');
if(fillBtn){
 const unchecked=uncheckedAttendanceMembers(session);
 fillBtn.disabled=!session||unchecked.length===0;
 fillBtn.textContent=session?`✅ 미입력 ${unchecked.length}명 모두 참석 처리`:'회차 선택 후 일괄 참석 처리';
 fillBtn.title='선택된 회차의 미입력자만 참석·직접 참여로 설정합니다. 기존 참석/불참/제외, 오토·분신, 기여도 순위는 유지됩니다.';
 const fillHelp=$('bulkAttendanceHelp');
 if(fillHelp)fillHelp.textContent=session?
  `현재 회차의 미입력자 ${unchecked.length}명만 참석·직접 참여로 입력합니다. 이미 체크한 참석·불참·제외와 기존 참여 방식·순위는 바뀌지 않습니다.`:
  '회차를 선택하면 미입력 문파원을 한꺼번에 참석 처리할 수 있습니다.';
}
$('currentSessionLabel').textContent=session?`${session.content} · ${session.round}회차 · ${sessionDescription(session)}`:'회차를 선택해 줘';const area=$('attendanceArea');area.replaceChildren();if(session){
 if(CONTRIBUTION_CONTENTS.has(session.content)){
  // 실제로 점수가 인정되는 직접 참여자만 집계한다. 공동 순위면 10명을 넘을 수도 있다.
  const rankedDirect=Object.entries(state.contributionRanks?.[session.id]||{}).filter(([mid,rank])=>Number.isInteger(rank)&&rank>=1&&rank<=10&&contributionIsDirect(mid,session));
  const scoredCount=rankedDirect.length;
  const hint=el('div','help contribution-rank-hint');
  hint.setAttribute('aria-live','polite');
  const guide=el('div','contribution-rank-guide','🏆 '+session.content+' · 이름 옆에서 1~10위 순위만 선택해 줘. 선택하지 않으면 11위 이하(0점)이며, 직접 참여만 기여도에 반영돼.');
  const counter=el('div','contribution-rank-count');
  counter.append(el('span','contribution-rank-count-label','기여도 점수 기록'),el('strong','contribution-rank-count-number',scoredCount+'명'));
  if(scoredCount>10)counter.append(el('small','contribution-rank-tie-note','공동 순위 포함'));
  hint.append(guide,counter);
  area.append(hint);
 }
 addAttendanceSearch(area,session);
 const records=state.attendance[session.id]||{};const sessionMembers=state.members.filter(m=>m.active||Object.prototype.hasOwnProperty.call(records,m.id));if(!sessionMembers.length){const p=document.createElement('p');p.className='muted';p.textContent='먼저 문파원을 추가해 줘.';area.append(p)}for(const m of sessionMembers){
 const r=document.createElement('div');r.className='attendrow'+(session.date>=TICKET_START?' ticket-mode-row':'');r.dataset.attendanceName=m.name;
 const name=document.createElement('strong');name.textContent=m.name+(m.active?'':' (탈퇴)');
  const storedScoreRank=state.contributionRanks?.[session.id]?.[m.id];
  const hasScoredRank=CONTRIBUTION_CONTENTS.has(session.content)&&Number.isInteger(storedScoreRank)&&storedScoreRank>=1&&storedScoreRank<=10&&contributionIsDirect(m.id,session);
  if(hasScoredRank){
   r.classList.add('contribution-scored-row');
   name.append(el('span','contribution-earned-badge','🏅 +'+(11-storedScoreRank)+'점'));
  }
 const sel=document.createElement('select');sel.setAttribute('aria-label',m.name+' 출석');
 for(const [value,label] of [['','미입력'],['present','참석'],['absent','불참'],['exempt','제외']]){
  const o=document.createElement('option');o.value=value;o.textContent=label;sel.append(o)
 }
 sel.value=records[m.id]||'';
 const joinedLate=beforeJoin(m,session);
 if(joinedLate){sel.disabled=true;sel.title='가입 전: 출석 대상 아님';const na=document.createElement('span');na.className='prejoin-tag';na.textContent='가입 전';r.append(na)}
 sel.onchange=()=>{
  state.attendance[session.id]??={};
  if(sel.value)state.attendance[session.id][m.id]=sel.value;else delete state.attendance[session.id][m.id];
  state.participationModes??={};
  if(sel.value==='present'){
   (state.participationModes[session.id]??={})[m.id]='direct';
  }else if(state.participationModes[session.id]){
   delete state.participationModes[session.id][m.id];
  }
  update();
 };
 r.append(name,sel);
 if(session.date>=TICKET_START){
  const wrap=document.createElement('div');wrap.className='attendance-ticket-wrap';
  const mode=document.createElement('select');mode.setAttribute('aria-label',m.name+' 참여 방식');
  const choices=isPvP(session)?[['','⚠ 참여 방식 확인 필요'],['direct',`직접 참여 · ${ticketCount(session,'present','direct')}장`],['auto','오토 방어 · 1장']]:[['','⚠ 참여 방식 확인 필요'],['direct','직접 참여 · 1장'],['clone',`분신 등록 · ${ticketCount(session,'present','clone')}장`]];
  for(const [value,label] of choices){const o=document.createElement('option');o.value=value;o.textContent=label;mode.append(o)}
  const stored=state.participationModes?.[session.id]?.[m.id];
  mode.value=choices.some(c=>c[0]===stored)?stored:'';
  const note=document.createElement('small');note.className='ticket-mode-note';
  if(sel.value!=='present')note.textContent='참석 체크 후 방식 선택';
  else if(!stored)note.textContent=`방식 확인 필요 · 추첨기는 임시 ${ticketCount(session,'present','direct')}장으로 계산`;
  else note.textContent=`추첨권 ${ticketCount(session,'present',mode.value)}장`;
  mode.disabled=sel.value!=='present'||joinedLate;
  mode.onchange=()=>{state.participationModes[session.id]??={};if(mode.value)state.participationModes[session.id][m.id]=mode.value;else delete state.participationModes[session.id][m.id];update()};
  wrap.append(mode,note);r.append(wrap);
 }
 if(CONTRIBUTION_CONTENTS.has(session.content)){
  r.classList.add('contribution-input-row');
  const rankWrap=document.createElement('div');rankWrap.className='contribution-rank-input';
  const rankLabel=document.createElement('label');rankLabel.textContent='개인 기여도 순위';
  const rankSel=document.createElement('select');rankSel.setAttribute('aria-label',m.name+' 개인 기여도 순위');
  const defaultOption=document.createElement('option');defaultOption.value='';defaultOption.textContent='— 11위 이하 (0점) —';rankSel.append(defaultOption);
  for(let n=1;n<=10;n++){
   const option=document.createElement('option');option.value=String(n);option.textContent=n+'위 · '+(11-n)+'점';rankSel.append(option);
  }
  rankSel.value=String(state.contributionRanks?.[session.id]?.[m.id]||'');
  const direct=contributionIsDirect(m.id,session);
  rankSel.disabled=!direct||joinedLate;
  rankSel.title=!direct?'출석을 참석으로, 참여 방식을 직접으로 선택해야 기여도 순위를 입력할 수 있어':'공동 순위도 기록할 수 있어';
  rankSel.onchange=()=>{
   if(!contributionIsDirect(m.id,session)){alert('직접 참여한 문파원만 순위를 기록할 수 있어.');render();return;}
   state.contributionRanks??={};
   if(rankSel.value)(state.contributionRanks[session.id]??={})[m.id]=Number(rankSel.value);
   else if(state.contributionRanks[session.id])delete state.contributionRanks[session.id][m.id];
   update();
  };
  rankLabel.append(rankSel);
  rankWrap.append(rankLabel);
  const rankNote=document.createElement('small');rankNote.className='ticket-mode-note';
  rankNote.textContent=direct?'빈칸은 자동으로 11위 이하':'직접 참여 시 입력 가능';
  if(!direct&&state.contributionRanks?.[session.id]?.[m.id]){
   rankNote.textContent='직접 참여가 아니어서 집계에서 제외됨';rankNote.style.color='#ffcf90';
  }
  rankWrap.append(rankNote);r.append(rankWrap);
 }
 area.append(r)
 }
 applyAttendanceSearch(area);
}
const stats=$('statsBody');stats.replaceChildren();for(const m of state.members.filter(m=>m.active||$('showInactive').checked)){const counts={present:0,absent:0,exempt:0,missing:0,prejoin:0};for(const s of state.sessions){if(beforeJoin(m,s)){counts.prejoin++;continue}const v=state.attendance[s.id]?.[m.id];if(v==='present')counts.present++;else if(v==='absent')counts.absent++;else if(v==='exempt')counts.exempt++;else counts.missing++}const denom=counts.present+counts.absent;const cells=[m.name+(m.active?'':' (탈퇴)'),m.joinDate||'미확인',counts.present,counts.absent,counts.exempt,counts.missing,counts.prejoin,`${counts.present}/${denom}`,denom?Math.round(counts.present/denom*100)+'%':'—'];const tr=document.createElement('tr');for(const t of cells){const td=document.createElement('td');td.textContent=String(t);tr.append(td)}stats.append(tr)}
renderContentStats();renderContributionPanel();}
// 회차 삭제는 해당 session ID에 연결된 자료만 정리한다. 다른 회차·문파원은 변경하지 않는다.
function deleteSessionWithConfirmation(s){
 if(!state.sessions.some(row=>row.id===s.id))return alert('이미 삭제된 회차야. 목록을 새로고침해 줘.');
 if(window.PARTY_LIVE_SYNC&&window.PARTY_LIVE_SYNC_READY!==true)return alert('Firebase 이전 변경사항의 저장이 끝난 후 삭제해 줘. 상단의 동기화 완료 표시를 먼저 확인해.');
 // Firebase 운영 장부의 최소 회차 개수 안전 검사와 동일하게 유지한다.
 if(window.PARTY_LIVE_SYNC&&state.sessions.length<=14)return alert('Firebase 장부 안전 검사에 필요한 최소 회차 수(14개)를 유지해야 해. 이 회차는 삭제할 수 없어.');
 const sid=s.id;
 const attendanceCount=Object.keys(state.attendance?.[sid]||{}).length;
 const modeCount=Object.keys(state.participationModes?.[sid]||{}).length;
 const rankCount=Object.keys(state.contributionRanks?.[sid]||{}).length;
 const message=`⚠ 정말 이 회차를 삭제할까?\n\n${s.content} · ${s.round}회차 · ${s.date}\n\n함께 삭제되는 기록\n- 출석 ${attendanceCount}건\n- 직접/오토/분신 ${modeCount}건\n- 개인 기여도 순위 ${rankCount}건\n\n다른 회차의 출석·기여도 기록은 유지돼.\n삭제된 회차는 백업이 없으면 복구할 수 없어. 먼저 JSON 백업을 권장해.`;
 if(!confirm(message))return;
 // 저장 실패 시 편집기 내부 원본을 되돌릴 수 있도록 관련 객체를 복사한다.
 const previous={sessions:state.sessions,attendance:state.attendance,participationModes:state.participationModes,contributionRanks:state.contributionRanks};
 state.sessions=state.sessions.filter(row=>row.id!==sid);
 state.attendance={...state.attendance};delete state.attendance[sid];
 state.participationModes={...(state.participationModes||{})};delete state.participationModes[sid];
 state.contributionRanks={...(state.contributionRanks||{})};delete state.contributionRanks[sid];
 // 이미 뽑은 동점 추첨 이력은 감사 기록으로 보존한다. 집계 스냅샷이 달라지면 자동으로 무효 처리된다.
 if(!save()){
  Object.assign(state,previous);
  render();
  return;
 }
 if(activeSession===sid)activeSession=null;
 if(editingSessionId===sid)editingSessionId=null;
 for(const key of Object.keys(roundSelection))if(roundSelection[key]===sid)delete roundSelection[key];
 render();refreshDraftRound();
}
function renderSessionManager(){
 const total=state.sessions.length;$('sessionTotal').textContent=`전체 ${total}회차`;
 const overview=$('sessionOverview');overview.replaceChildren();
 for(const content of CONTENTS){
  const sessions=state.sessions.filter(s=>s.content===content);
  const button=el('button','session-overview-button');button.type='button';button.setAttribute('aria-pressed',String(sessionFilter===content));
  button.append(el('span','session-overview-name',content),el('strong','session-overview-number',sessions.length?sessions.reduce((v,s)=>Math.max(v,s.round),0)+'회차':'0회차'));
  button.title=`${content} · 등록 ${sessions.length}건`;button.onclick=()=>{sessionFilter=sessionFilter===content?'all':content;renderSessionManager()};overview.append(button);
 }
 const filters=$('sessionFilter');filters.replaceChildren();
 for(const name of ['all',...CONTENTS]){const button=el('button','',name==='all'?'전체':name);button.type='button';button.setAttribute('aria-pressed',String(sessionFilter===name));button.onclick=()=>{sessionFilter=name;renderSessionManager()};filters.append(button)}
 const sorted=state.sessions.filter(s=>sessionFilter==='all'||s.content===sessionFilter).slice().sort((a,b)=>b.date.localeCompare(a.date)||(b.startTime||'').localeCompare(a.startTime||'')||b.round-a.round||CONTENTS.indexOf(a.content)-CONTENTS.indexOf(b.content));
 $('sessionVisibleCount').textContent=`${sorted.length}개 표시`;
 const list=$('sessionList');list.replaceChildren();
 if(!sorted.length)list.append(el('p','muted',total?'해당 콘텐츠에 등록된 회차가 없어.':'등록된 회차가 없어. 위에서 첫 회차를 만들어 줘.'));
 for(const s of sorted){
  const line=el('div','sessionrow'+(s.id===activeSession?' selected':''));
  const main=el('div','sessionrow-main');const info=el('div','session-info');
  const name=el('strong','session-name',s.content);const meta=el('span','session-meta',sessionDescription(s));info.append(name,meta);
  if(s.memo)info.append(el('span','session-note','메모 · '+s.memo));
  const counts=attendanceCounts(s);info.append(el('span','session-attendance',`참석 ${counts.present} · 불참 ${counts.absent} · 제외 ${counts.exempt} · 미입력 ${counts.missing}`));
  main.append(el('span','session-round-badge',`${s.round}회차`),info);
  const actions=el('div','session-row-actions');
  const choose=el('button','btn secondary',s.id===activeSession?'선택됨':'출석 체크');choose.type='button';choose.onclick=()=>{activeSession=s.id;editingSessionId=null;render();$('attendanceArea').scrollIntoView({block:'center',behavior:'smooth'})};
  const edit=el('button','btn secondary',editingSessionId===s.id?'수정 닫기':'수정');edit.type='button';edit.setAttribute('aria-expanded',String(editingSessionId===s.id));edit.onclick=()=>{editingSessionId=editingSessionId===s.id?null:s.id;renderSessionManager()};
  // 운영 화면에는 danger 버튼 숨김 CSS가 있으므로, 회차 삭제 버튼만 예외로 표시한다.
  const del=el('button','btn danger session-delete-button','삭제');del.type='button';
  del.style.setProperty('display','inline-flex','important');
  del.setAttribute('aria-label',`${s.content} ${s.round}회차 삭제`);
  del.title='해당 회차의 출석·참여 방식·기여도 기록도 함께 삭제';
  del.onclick=()=>deleteSessionWithConfirmation(s);
  actions.append(choose,edit,del);line.append(main,actions);
  if(editingSessionId===s.id){const panel=el('div','session-edit');panel.append(el('h4','',`${s.content} · ${s.round}회차 수정`));const grid=el('div','session-edit-grid');
   const round=editField('회차 번호','number',s.round),date=editField('참여 날짜','date',s.date),time=editField('시작 시간','time',s.startTime),memo=editField('특이사항 메모','text',s.memo,60);memo.wrap.className='wide';grid.append(round.wrap,date.wrap,time.wrap,memo.wrap);panel.append(grid);
   const buttons=el('div','session-edit-buttons'),apply=el('button','btn primary','변경 저장'),cancel=el('button','btn secondary','취소');apply.type=cancel.type='button';
   apply.onclick=()=>{const n=Number(round.input.value);const d=date.input.value;const t=time.input.value;const m=memo.input.value.trim();if(!validRound(n)||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!validTime(t)){alert('회차 번호(1~9999), 날짜, 시간을 확인해 줘.');return}if(state.sessions.some(other=>other.id!==s.id&&other.content===s.content&&other.round===n)){alert('해당 콘텐츠에 이미 같은 회차 번호가 있어.');return}s.round=n;s.date=d;s.startTime=t;s.memo=m;s.label=formatSessionLabel(s);editingSessionId=null;update();refreshDraftRound()};
   cancel.onclick=()=>{editingSessionId=null;renderSessionManager()};buttons.append(apply,cancel);panel.append(buttons);line.append(panel)}
  list.append(line);
 }
}
function refreshDraftRound(){$('sessionRound').value=String(nextRound($('contentSelect').value));updateSessionPreview()}
function updateSessionPreview(){const content=$('contentSelect').value,date=$('sessionDate').value,round=Number($('sessionRound').value),time=$('sessionTime').value,memo=$('sessionLabel').value.trim();
 $('sessionPreview').textContent=`등록 미리보기 · ${content} · ${validRound(round)?round+'회차':'회차 번호 확인'} · ${date||'날짜 미정'}${time?' · '+time+' 시작':''}${memo?' · '+memo:''}`;}
function renderContentStats(){
 const container=$('contentStats');container.replaceChildren();
 const visible=state.members.filter(m=>m.active||$('showInactive').checked);
 for(const content of CONTENTS){
  const sessions=state.sessions.filter(s=>s.content===content);
  const section=document.createElement('section');section.className='content-stat-card';
  const header=document.createElement('div');header.className='content-stat-head';
  const h=document.createElement('h3');h.textContent=content;
  const sub=document.createElement('span');sub.className='pill';sub.textContent=sessions.length+'회차';
  header.append(h,sub);section.append(header);
  // 회차별 상세보기: 콘텐츠별로 독립된 이전/다음 선택을 유지한다.
  const details=document.createElement('div');details.className='round-details';
  const ordered=sessions.slice().sort((a,b)=>a.round-b.round||a.date.localeCompare(b.date)||(a.startTime||'').localeCompare(b.startTime||''));
  if(!ordered.length){const note=document.createElement('p');note.className='muted';note.textContent='아직 등록된 회차가 없어.';details.append(note)}
  else{
   const wanted=roundSelection[content];let index=ordered.findIndex(v=>v.id===wanted);
   if(index<0)index=ordered.length-1;
   const selected=ordered[index];roundSelection[content]=selected.id;
   const nav=document.createElement('div');nav.className='round-nav';
   const prev=document.createElement('button');prev.type='button';prev.className='btn secondary round-btn';prev.textContent='‹ 이전';prev.disabled=index===0;
   prev.setAttribute('aria-label',content+' 이전 회차');prev.onclick=()=>{roundSelection[content]=ordered[index-1].id;renderContentStats()};
   const label=document.createElement('div');label.className='round-current';
   const title=document.createElement('strong');title.textContent=`${selected.round}회차 / 총 ${ordered.length}회차`;
   const date=document.createElement('small');date.textContent=sessionDescription(selected)+(selected.memo?' · '+selected.memo:'');
   label.append(title,date);
   const next=document.createElement('button');next.type='button';next.className='btn secondary round-btn';next.textContent='다음 ›';next.disabled=index===ordered.length-1;
   next.setAttribute('aria-label',content+' 다음 회차');next.onclick=()=>{roundSelection[content]=ordered[index+1].id;renderContentStats()};
   nav.append(prev,label,next);details.append(nav);
   const detailWrap=document.createElement('div');detailWrap.className='tablewrap';
   const detailTable=document.createElement('table');detailTable.className='round-table';
   const thead=document.createElement('thead');const headings=document.createElement('tr');
   for(const text of ['문파원','해당 회차 출석']){const th=document.createElement('th');th.textContent=text;headings.append(th)}
   thead.append(headings);detailTable.append(thead);
   const tbody=document.createElement('tbody');const counters={present:0,absent:0,exempt:0,missing:0};
   if(!visible.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=2;td.textContent='문파원을 추가해 줘.';tr.append(td);tbody.append(tr)}
   for(const m of visible){
    const status=state.attendance[selected.id]?.[m.id]||'';
    const key=beforeJoin(m,selected)?'prejoin':['present','absent','exempt'].includes(status)?status:'missing';if(key!=='prejoin')counters[key]++;
    const tr=document.createElement('tr');const name=document.createElement('td');name.textContent=m.name+(m.active?'':' (탈퇴)');
    const cell=document.createElement('td');const badge=document.createElement('span');
    badge.className='attendance-state state-'+key;
    badge.textContent=({present:'참석',absent:'불참',exempt:'제외',missing:'미입력',prejoin:'가입 전'})[key];
    cell.append(badge);tr.append(name,cell);tbody.append(tr);
   }
   detailTable.append(tbody);detailWrap.append(detailTable);details.append(detailWrap);
   const totals=document.createElement('p');totals.className='round-totals';
   totals.textContent=`참석 ${counters.present}명 · 불참 ${counters.absent}명 · 제외 ${counters.exempt}명 · 미입력 ${counters.missing}명`;
   details.append(totals);
  }
  section.append(details);container.append(section);
 }
}
function addMembers(raw){const names=raw.split(/\r?\n/).map(n=>n.trim()).filter(Boolean);if(!names.length){alert('닉네임을 입력해 줘.');return}let skipped=[];let added=0;for(const name of names){if(name.length>35||state.members.some(m=>m.name.toLowerCase()===name.toLowerCase())){skipped.push(name);continue}state.members.push({id:uid(),name,active:true,joinDate:nowDate(),eligibleFrom:nowDate()});added++}update();if(skipped.length)alert(`${added}명 추가됨. 중복/긴 닉네임 ${skipped.length}명은 건너뜀: ${skipped.slice(0,8).join(', ')}`)}
$('memberName').addEventListener('keydown',e=>{if(e.key==='Enter')$('addMember').click()});$('addMember').onclick=()=>{addMembers($('memberName').value);$('memberName').value=''};$('bulkAdd').onclick=()=>{addMembers($('bulkNames').value);$('bulkNames').value=''};$('showInactive').onchange=render;
for(const text of CONTENTS){const opt=document.createElement('option');opt.value=text;opt.textContent=text;$('contentSelect').append(opt)}
$('sessionDate').value=nowDate();$('contentSelect').onchange=refreshDraftRound;
for(const id of ['sessionDate','sessionTime','sessionRound','sessionLabel'])$(id).addEventListener('input',updateSessionPreview);
$('addSession').onclick=()=>{const content=$('contentSelect').value,date=$('sessionDate').value,time=$('sessionTime').value,round=Number($('sessionRound').value),memo=$('sessionLabel').value.trim();
 if(!content||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validTime(time)||!validRound(round)){alert('콘텐츠, 날짜, 회차 번호와 시작 시간을 확인해 줘.');return}
 if(state.sessions.some(s=>s.content===content&&s.round===round)){alert(`${content} ${round}회차는 이미 등록돼 있어. 다른 회차 번호를 선택해 줘.`);$('sessionRound').focus();return}
 const s={id:uid(),content,date,round,startTime:time,memo,label:''};s.label=formatSessionLabel(s);
 state.sessions.push(s);activeSession=s.id;editingSessionId=null;sessionFilter=content;$('sessionLabel').value='';$('sessionTime').value='';update();refreshDraftRound()};
refreshDraftRound();
$('backupBtn').onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`party-attendance-${nowDate()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)};
$('restoreInput').onchange=async()=>{const file=$('restoreInput').files?.[0];if(!file)return;try{if(file.size>4*1024*1024)throw Error('백업 파일이 너무 커.');const incoming=safeData(JSON.parse(await file.text()));if(!confirm('현재 이 브라우저의 모든 문파원/회차/출석 데이터를 백업 파일 내용으로 바꿀까? 기존 기록은 덮어써져.'))return;const previous=state;state=incoming;if(!save()){state=previous;return}activeSession=null;editingSessionId=null;sessionFilter='all';render();refreshDraftRound();alert('백업을 불러왔어.')}catch(e){alert('백업을 불러오지 못했어: '+e.message)}finally{$('restoreInput').value=''}};
const bulkConfirm=$('confirmUnclassifiedBtn');
if(bulkConfirm)bulkConfirm.onclick=()=>{
 const session=state.sessions.find(s=>s.id===activeSession);if(!session||session.date<TICKET_START)return;
 const unknown=state.members.filter(m=>state.attendance[session.id]?.[m.id]==='present'&&!state.participationModes?.[session.id]?.[m.id]);
 if(!unknown.length){alert('참여 방식 미확인 참석자가 없어.');return}
 if(!confirm(`${session.content} ${session.date} · 참여 방식 미확인 ${unknown.length}명을 모두 직접 참여로 확정할까?\n실제로 오토·분신이었던 사람은 먼저 구분하거나 확정 후 반드시 수정해 줘.`))return;
 state.participationModes[session.id]??={};for(const m of unknown)state.participationModes[session.id][m.id]='direct';update();
};
// Fill only unchecked attendees in the selected session; never overwrite statuses or ranks.
const fillUncheckedBtn=$('fillUncheckedPresentBtn');
if(fillUncheckedBtn)fillUncheckedBtn.onclick=()=>{
 const session=state.sessions.find(s=>s.id===activeSession);
 if(!session){alert('먼저 출석 체크할 회차를 선택해 줘.');return;}
 if(window.PARTY_LIVE_SYNC&&window.PARTY_LIVE_SYNC_READY!==true){alert('Firebase 장부가 준비된 뒤 일괄 참석 처리를 해 줘.');return;}
 const unchecked=uncheckedAttendanceMembers(session);
 if(!unchecked.length){alert('이 회차에 미입력 문파원이 없어.');return;}
 if(!confirm(`${session.content} · ${session.round}회차 · ${session.date}\n\n미입력 ${unchecked.length}명만 참석 · 직접 참여로 바꿀까?\n\n✔ 이미 체크한 참석 / 불참 / 제외는 그대로 유지\n✔ 오토·분신 및 기여도 순위 기록은 그대로 유지\n✔ 가입 전·탈퇴 문파원은 자동 처리하지 않음\n\n오토·분신인 분은 처리 후 따로 변경해 줘.`))return;
 const previous={attendance:state.attendance,participationModes:state.participationModes};
 const sid=session.id;
 state.attendance={...state.attendance,[sid]:{...(state.attendance[sid]||{})}};
 state.participationModes={...(state.participationModes||{}),[sid]:{...(state.participationModes?.[sid]||{})}};
 for(const m of unchecked){
  state.attendance[sid][m.id]='present';
  state.participationModes[sid][m.id]='direct';
 }
 if(!save()){Object.assign(state,previous);render();return;}
 render();
};
// CONTRIBUTION RANKS (2026-12): stored alongside the private attendance state.
// Never updates attendance, historical sessions or the public attendance payload.
const CONTRIBUTION_CONTENTS=new Set(['요신토벌령','신기 쟁탈전']);
const CONTRIBUTION_ALL=['요신토벌령','결계지방어','미혹의 정원','신기 쟁탈전'];
function contributionPeriod(){
 const start=$('lotteryStart')?.value||'2026-12-07',end=$('lotteryEnd')?.value||nowDate();
 return {start,end,valid:/^\d{4}-\d\d-\d\d$/.test(start)&&/^\d{4}-\d\d-\d\d$/.test(end)&&start<=end};
}
function contributionIsDirect(memberId,s){
 return state.attendance?.[s.id]?.[memberId]==='present'&&state.participationModes?.[s.id]?.[memberId]==='direct';
}
function contributionReport(start,end){
 const periodSessions=state.sessions.filter(s=>s.date>=start&&s.date<=end);
 const rankedSessions=periodSessions.filter(s=>CONTRIBUTION_CONTENTS.has(s.content));
 const periodComplete=CONTRIBUTION_ALL.every(c=>periodSessions.some(s=>s.content===c));
 const members=state.members.filter(m=>m.active).map(m=>{
  const tally=Array(11).fill(0);let score=0,directCount=0,recordedCount=0;
  for(const session of periodSessions)if(contributionIsDirect(m.id,session))directCount++;
  for(const session of rankedSessions){
   const rank=state.contributionRanks?.[session.id]?.[m.id];
   if(!Number.isInteger(rank)||rank<1||rank>10)continue;
   recordedCount++;
   if(!contributionIsDirect(m.id,session))continue;
   tally[rank]++;
   score+=11-rank;
  }
  const allDirect=periodComplete&&periodSessions.length>0&&directCount===periodSessions.length;
  return {id:m.id,name:m.name,score,tally,directCount,allDirect,recordedCount};
 }).filter(m=>m.score>0);
 // Total score comes first; attendance is considered only when scores match.
 const compare=(a,b)=>b.score-a.score||Number(b.allDirect)-Number(a.allDirect)||b.directCount-a.directCount||
  (()=>{for(let i=1;i<=10;i++){const diff=b.tally[i]-a.tally[i];if(diff)return diff}return 0})();
 const tieKey=m=>JSON.stringify([m.score,m.allDirect,m.directCount,...m.tally.slice(1)]);
 members.sort((a,b)=>compare(a,b)||a.id.localeCompare(b.id));
 const snapshot=JSON.stringify(members.map(m=>[m.id,m.score,m.allDirect,m.directCount,...m.tally.slice(1)]));
 const periodKey=start+'|'+end;
 const drawn=state.contributionTieDraws?.[periodKey];
 const drawValid=drawn?.snapshot===snapshot&&Array.isArray(drawn.order)&&drawn.order.length===members.length&&new Set(drawn.order).size===members.length&&members.every(m=>drawn.order.includes(m.id));
 if(drawValid){const position=new Map(drawn.order.map((id,i)=>[id,i]));members.sort((a,b)=>compare(a,b)||position.get(a.id)-position.get(b.id));}
 const unresolved=[];
 for(let i=0;i<members.length;){let j=i+1;while(j<members.length&&compare(members[i],members[j])===0)j++;
  if(j-i>1&&i<5&&!drawValid)unresolved.push({start:i,end:j,names:members.slice(i,j).map(m=>m.name)});
  i=j;
 }
 const invalidRanks=rankedSessions.reduce((n,s)=>n+Object.keys(state.contributionRanks?.[s.id]||{}).filter(id=>!contributionIsDirect(id,s)).length,0);
 return {members,top:members.slice(0,5),unresolved,drawValid,periodKey,snapshot,periodSessions,rankedSessions,periodComplete,invalidRanks,compare,tieKey};
}
function contributionDrawTies(){
 const {start,end,valid}=contributionPeriod();if(!valid)return alert('분배 기간 날짜를 확인해 줘.');
 const result=contributionReport(start,end);
 if(!result.unresolved.length)return alert('동점 추첨이 필요한 구간이 없어.');
 if(!confirm('누적 기여도·직접 만근·직접 참여 횟수·주간 1~10위 기록까지 같은 문파원끼리 마지막 순위를 추첨할까? 추첨 결과는 Firebase 장부에 보존돼.'))return;
 const members=result.members,order=[];
 for(let i=0;i<members.length;){let j=i+1;while(j<members.length&&result.compare(members[i],members[j])===0)j++;
  const group=members.slice(i,j).map(m=>m.id);
  if(group.length>1){const arr=new Uint32Array(group.length);crypto.getRandomValues(arr);const keys=group.map((id,k)=>({id,r:arr[k]}));keys.sort((a,b)=>a.r-b.r||a.id.localeCompare(b.id));order.push(...keys.map(k=>k.id));}
  else order.push(...group);
  i=j;
 }
 state.contributionTieDraws??={};
 state.contributionTieDraws[result.periodKey]={snapshot:result.snapshot,order,at:new Date().toISOString()};
 update();
}
function contributionDownload(){
 const {start,end,valid}=contributionPeriod();if(!valid)return alert('집계 날짜를 확인해 줘.');
 const result=contributionReport(start,end);
 if(result.top.length!==5||result.unresolved.length)return alert('후보 5명이 확정되지 않았어. 순위를 입력하고 최종 동점 추첨을 마쳐 줘.');
 if(window.PARTY_LIVE_SYNC_READY!==true)return alert('Firebase 서버 저장 완료 표시를 확인한 후 다운로드해 줘.');
 const weights=[6,5,4,3,2];const participants={};
 result.top.forEach((m,i)=>{participants[m.name]=weights[i]});
 const payload={schema_version:2,settlement_period:$('lotteryPeriod')?.value||start.slice(0,7),attendance_range:{start,end},content_filter:'contribution_top5',source_session_ids:result.rankedSessions.map(s=>s.id),policy:'party-contribution-top5-v1',ranks:result.top.map((m,i)=>({position:i+1,name:m.name,score:m.score,tickets:weights[i],directAll:m.allDirect,directCount:m.directCount})),tie_draw:state.contributionTieDraws?.[result.periodKey]?.snapshot===result.snapshot?state.contributionTieDraws[result.periodKey].at:null,participants};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`party-contribution-top5-${start}-${end}.json`;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function ensureContributionRankStyles(){
 if($('partyRankInputStyles'))return;
 const style=document.createElement('style');style.id='partyRankInputStyles';
 style.textContent=`
 #attendanceArea .attendrow[hidden],#attendanceSearchEmpty[hidden]{display:none!important}
 .attendance-search-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0 4px}
 .attendance-search-toolbar input{flex:1 1 200px;min-width:0;max-width:420px;width:100%;padding:10px 12px;background:#202a3d;border:1px solid #65728a;border-radius:7px;color:#f5f6fa;font-size:14px}
 .attendance-search-toolbar input:focus{outline:2px solid #d7b672;outline-offset:1px}
 .attendance-search-toolbar input::placeholder{color:#aeb9cd}
 .attendance-search-count{font-size:12px;color:#e9cf9b;white-space:nowrap;margin-left:auto;font-variant-numeric:tabular-nums}
 .attendance-search-note{margin:3px 0 10px}
 .attendance-search-empty{padding:12px;text-align:center}
 .attendrow.ticket-mode-row.contribution-input-row{grid-template-columns:minmax(90px,1fr) minmax(125px,180px) minmax(175px,245px) minmax(160px,200px);gap:10px}
 .attendrow.contribution-input-row:not(.ticket-mode-row){grid-template-columns:minmax(100px,1fr) minmax(150px,270px) minmax(160px,220px);gap:10px}
 .contribution-rank-input{display:grid;gap:4px;min-width:0}
 .contribution-rank-input label{display:grid;gap:4px;font-size:11px;color:#f2d498;font-weight:600}
 .contribution-rank-input select{max-width:100%;min-width:0;width:100%;padding:8px 6px;color:#fff;border:1px solid #867254;border-radius:7px;background:#25324a;font-size:13px}
 .contribution-rank-input select:disabled{opacity:.5;cursor:not-allowed}
 .contribution-rank-hint{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:9px;border-left:3px solid #debb79;background:#2a364b;padding:10px 12px;border-radius:5px;margin:7px 0 12px}
 .contribution-rank-guide{flex:1 1 390px;line-height:1.6}
 .contribution-rank-count{display:flex;align-items:center;flex-wrap:wrap;gap:8px;background:#45371f;border:1px solid #bb9854;color:#ffebba;padding:7px 12px;border-radius:8px;font-variant-numeric:tabular-nums}
 .contribution-rank-count-label{font-size:12px;font-weight:600}
 .contribution-rank-count-number{font-size:19px;color:#ffe19b;white-space:nowrap}
 .contribution-rank-tie-note{color:#ffdc90;font-size:11px}
 .attendrow.contribution-input-row.contribution-scored-row{background:linear-gradient(90deg,rgba(144,104,44,.30),rgba(88,81,65,.12));border-left:4px solid #f1c66e!important;border-radius:8px;padding-left:12px;box-shadow:inset 0 0 0 1px rgba(231,186,93,.23)}
 .contribution-scored-row > strong{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .contribution-earned-badge{display:inline-flex;align-items:center;gap:3px;background:#815e25;color:#fff4d6;font-size:11px;font-weight:750;line-height:1.35;padding:4px 7px;border:1px solid #dfb861;border-radius:20px;white-space:nowrap}
 .contribution-scored-row .contribution-rank-input select{background:#584322;border-color:#ebc06a;color:#fff5d5;font-weight:750}
 .contribution-scored-row .contribution-rank-input label{color:#ffe1a0}
 @media(max-width:850px){.attendrow.ticket-mode-row.contribution-input-row,.attendrow.contribution-input-row:not(.ticket-mode-row){grid-template-columns:1fr;gap:6px}.contribution-rank-input label{font-size:12px}.contribution-rank-hint{align-items:stretch}.contribution-rank-count{justify-content:center}.attendrow.contribution-input-row.contribution-scored-row{padding-left:10px}}
 `;
 document.head.append(style);
}
function contributionPanel(){
 let panel=$('partyContributionPanel');if(panel)return panel;
 panel=document.createElement('section');panel.id='partyContributionPanel';panel.className='panel';
 panel.innerHTML=`<div class="panelhead"><div><span class="eyebrow">PARTY CONTRIBUTION · TOP 5</span><h2>🏆 요신·신기 분배 기간 누적 기여도 TOP 5</h2></div></div>
 <p class="help">이제 별도의 1~10위 명단을 작성하지 않아도 돼. <b>요신토벌령 또는 신기 쟁탈전 회차를 출석체크에서 선택</b>하고, 각 문파원 옆의 <b>개인 기여도 순위</b>를 입력해 줘. 선택하지 않은 문파원은 11위 이하(0점)로 처리돼. 출석·참여 방식과 순위를 함께 저장하면 아래 집계 결과가 자동 갱신돼.</p>
 <div id="contributionResult" style="margin-top:18px"></div>`;
 $('lotteryExport').insertAdjacentElement('afterend',panel);
 for(const id of ['lotteryStart','lotteryEnd','lotteryPeriod'])$(id)?.addEventListener('change',contributionRenderResults);
 return panel;
}
function contributionRenderResults(){
 const area=$('contributionResult');if(!area)return;
 const {start,end,valid}=contributionPeriod();area.replaceChildren();
 if(!valid){area.textContent='집계 기간을 확인해 줘.';return}
 const report=contributionReport(start,end);
 const heading=document.createElement('h3');heading.textContent=`📊 ${start} ~ ${end} · 기여도 누적 TOP 5`;area.append(heading);
 const summary=document.createElement('p');summary.className='help';summary.textContent=`요신·신기 ${report.rankedSessions.length}회차 / 입력된 점수 보유자 ${report.members.length}명 · 만근은 해당 기간 4종 컨텐츠 전체 회차 직접 참여 기준`;
 area.append(summary);
 if(report.invalidRanks){const warning=document.createElement('p');warning.className='help';warning.style.color='#ffcf90';warning.textContent=`⚠ 순위는 입력됐지만 직접 참여가 확인되지 않아 제외된 기록 ${report.invalidRanks}건`;area.append(warning)}
 if(!report.periodComplete){const warning=document.createElement('p');warning.className='help';warning.style.color='#ffcf90';warning.textContent='⚠ 집계 기간에 4종 컨텐츠가 모두 포함되지 않았어. 이 기간만으로는 전체 만근 여부를 확정할 수 없어.';area.append(warning)}
 if(!report.members.length){const p=document.createElement('p');p.className='help';p.textContent='해당 기간에 직접 참여로 인정된 기여도 순위 입력이 없어.';area.append(p);return}
 const wrap=document.createElement('div');wrap.className='tablewrap';const table=document.createElement('table');const header=document.createElement('thead');header.innerHTML='<tr><th>누적 순위</th><th>문파원</th><th>기여도</th><th>직접 만근</th><th>직접 참여</th><th>특별 추첨권</th></tr>';table.append(header);
 const tbody=document.createElement('tbody');
 report.members.slice(0,Math.max(5,Math.min(report.members.length,10))).forEach((m,i)=>{
  const tr=document.createElement('tr');const vals=[`${i+1}위${report.unresolved.some(g=>i>=g.start&&i<g.end)?' (동점 추첨 대기)':''}`,m.name,`${m.score}점`,m.allDirect?'✓ 만근':'—',`${m.directCount}/${report.periodSessions.length}회`,i<5&&!report.unresolved.length?`${[6,5,4,3,2][i]}장 (${[30,25,20,15,10][i]}%)`:i<5?'미확정':'—'];
  vals.forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td)});tbody.append(tr);
 });table.append(tbody);wrap.append(table);area.append(wrap);
 if(report.unresolved.length){const warning=document.createElement('p');warning.className='help';warning.style.color='#ffcf90';warning.textContent='⚠ 누적 점수·만근·직접 참여 횟수·주간 세부 순위가 모두 같은 동점자가 있어. 동점 추첨 전에는 최종 TOP 5와 당첨 확률이 확정되지 않아.';area.append(warning)}
 if(report.top.length<5){const warning=document.createElement('p');warning.className='help';warning.textContent=`현재 직접 참여 기여도 기록이 ${report.top.length}명뿐이어서 최종 5명 확정 전이야.`;area.append(warning)}
 const actions=document.createElement('div');actions.className='actions';actions.style.marginTop='12px';
 if(report.unresolved.length){const draw=document.createElement('button');draw.className='btn secondary';draw.type='button';draw.textContent='🎲 완전 동점자 순위 추첨 · 결과 저장';draw.onclick=contributionDrawTies;actions.append(draw)}
 const download=document.createElement('button');download.className='btn primary';download.type='button';download.textContent='🎲 상위 5명 특별 추첨 명단 JSON';download.disabled=report.top.length!==5||!!report.unresolved.length;download.onclick=contributionDownload;actions.append(download);
 area.append(actions);
 const note=document.createElement('p');note.className='help';note.textContent='동점 처리: 직접 만근 → 전체 직접 참여 횟수 → 주간 1위·2위·3위…횟수 → 완전 동점 시 별도 추첨. 후보는 최대 5명, 추첨권 6·5·4·3·2장.';area.append(note);
}
function renderContributionPanel(){
 const checkHelp=$('check')?.querySelector('p.help');
 if(checkHelp)checkHelp.textContent='참석/불참/제외를 기록한 뒤 참여 방식을 선택해 줘. 2026-12-06까지 이전 추첨권 유지, 12-07부터 신기 직접 4장 · 미혹 직접 3장 · 오토 1장, 요신/결계 참여 1장. 모든 회차 직접 만근은 +10장. 요신·신기는 각 문파원 옆 순위에서 1~10위를 선택하면 월간 기여도가 자동 누적돼.';
 const policyHelp=[...($('lotteryExport')?.querySelectorAll('p.help')||[])].find(e=>e.textContent.includes('2026년 10월 28일'));
 if(policyHelp)policyHelp.textContent='📌 기간별 적용: 2026-10-29 이전은 종전 기준, 10/30~12/06은 신기/미혹 직접 2장 · 오토 1장, 요신/결계 직접 1장 · 분신 0장 유지. 12/07 이후 회차만 신기 직접 4장, 미혹 직접 3장, 요신/결계 참여 1장. 전체 컨텐츠 직접 만근 +10장은 분배 기간 모든 회차가 직접 참여로 확인될 때 지급해. 예전 회차는 수정하지 않아.';
 contributionPanel();
 contributionRenderResults();
}

render();})();