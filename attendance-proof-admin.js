/* Guild owner: attach a compressed screenshot to an existing dated attendance session.
   A fixed, non-user-controlled Storage path is derived from date/content/round.
   Does not touch Firebase attendance documents or cached attendance JSON. */
(function(global){'use strict';
 const OWNER_UID='KkmihHrjJ3X82JLrdzymrkEUZyE3';
 const $=id=>document.getElementById(id);
 let rendered=null,nonce=0,uploading=false;
 const guard=()=>global.PARTY_ATTENDANCE_PROOF;
 const ui=()=>$('proofEditor');
 const getSdk=async()=>{
  const [{getApps},{getAuth},{getStorage,ref,uploadBytes,getDownloadURL}]=await Promise.all([
   import('https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js'),
   import('https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js'),
   import('https://www.gstatic.com/firebasejs/13.0.0/firebase-storage.js')
  ]);
  const app=getApps().find(a=>a.name==='party-attendance-live-editor-v1');
  if(!app)throw Error('Firebase 출석 관리자를 먼저 열어 줘.');
  return {auth:getAuth(app),storage:getStorage(app),ref,uploadBytes,getDownloadURL};
 };
 async function compressed(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('PNG, JPG, WebP 이미지만 업로드할 수 있어.');
  if(file.size>15*1024*1024)throw Error('원본은 15MB 이하 이미지를 선택해 줘.');
  const url=URL.createObjectURL(file);
  try{
   const image=new Image();image.src=url;await image.decode();
   if(image.width<300||image.height<150)throw Error('순위를 확인할 수 있는 원본 화면을 선택해 줘.');
   const scale=Math.min(1,2000/Math.max(image.width,image.height));
   const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
   canvas.getContext('2d',{alpha:false}).drawImage(image,0,0,canvas.width,canvas.height);
   const result=await new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('사진 변환에 실패했어.')),'image/webp',0.85));
   if(result.size>3*1024*1024)throw Error('압축 후 사진이 3MB를 넘어. 캡처 범위를 조금 줄여 줘.');
   return result;
  }finally{URL.revokeObjectURL(url)}
 }
 async function checkProof(session,request){
  try{
   const sdk=await getSdk(),url=await sdk.getDownloadURL(sdk.ref(sdk.storage,guard().path(session)));
   if(request!==nonce)return;
   const status=$('proofStatus'),link=$('proofCurrent');status.textContent='✅ 이 회차의 증빙 스크린샷이 이미 등록되어 있어.';
   link.href=url;link.hidden=false;
  }catch(err){if(request!==nonce)return;const status=$('proofStatus');
   if(err.code==='storage/object-not-found'){
    const fallback=guard().fallback?.(session);
    status.textContent=fallback?'📷 12월 11일 신기쟁탈전 기본 증빙 사진이 홈페이지 파일에 포함되어 있어. 이곳에 새 사진을 올리면 교체되어 표시돼.':'아직 등록된 스크린샷이 없어.';
    if(fallback){const link=$('proofCurrent');link.href=fallback;link.hidden=false;}
    return;
   }
   status.textContent='사진 조회 불가: '+(err.code||err.message)+' (저장된 출석 기록에는 영향 없음)';
  }
 }
 function render(session){
  let panel=ui();const path=guard()?.path(session);
  if(!path){if(panel)panel.remove();rendered=null;nonce++;return}
  if(!panel){panel=document.createElement('section');panel.id='proofEditor';panel.className='proof-editor';
   panel.innerHTML='<h3>📷 기여도 순위 원본 스크린샷</h3><p class="help">게임 내 요신·신기 개인 기여도 화면을 캡처한 사진을 첨부해. 출석 기록과 추첨권에는 영향을 주지 않아.</p><div class="proof-actions"><input id="proofFile" type="file" accept="image/png,image/jpeg,image/webp" aria-label="기여도 스크린샷 파일 선택"><button class="btn primary" id="proofUpload" type="button">📷 이 회차 사진 올리기</button><a id="proofCurrent" target="_blank" rel="noopener noreferrer" hidden>등록된 사진 보기 ↗</a></div><p id="proofStatus" role="status" class="proof-status"></p>';
   const area=$('attendanceArea');area.parentElement.insertBefore(panel,area);
   $('proofUpload').addEventListener('click',upload);
  }
  if(rendered===path)return;
  rendered=path;const req=++nonce;panel.dataset.storagePath=path;
  $('proofFile').value='';$('proofCurrent').hidden=true;
  $('proofStatus').textContent=`${session.date} · ${session.content} ${session.round}회차 · 등록 여부 확인 중…`;
  checkProof({...session},req);
 }
 async function upload(){
  if(uploading)return;
  const panel=ui(),path=panel?.dataset.storagePath,file=$('proofFile')?.files?.[0];
  if(!path||!file)return alert('업로드할 스크린샷 파일을 선택해 줘.');
  if(global.PARTY_LIVE_SYNC_READY!==true)return alert('상단 Firebase 출석 장부 동기화 완료를 먼저 확인해 줘.');
  const currentPath=path,sessionContext=$('currentSessionLabel')?.textContent||'현재 회차';
  if(!confirm(`${sessionContext}\n이 회차의 기여도 스크린샷을 공개 출석 게시판에 게시할까?\n\n같은 회차에 기존 사진이 있다면 교체돼.`))return;
  uploading=true;$('proofUpload').disabled=true;$('proofStatus').textContent='이미지 압축 중…';
  try{
   const sdk=await getSdk();if(sdk.auth.currentUser?.uid!==OWNER_UID)throw Error('문주 Google 계정만 사진을 등록할 수 있어.');
   const image=await compressed(file);
   $('proofStatus').textContent=`Firebase Storage에 사진 업로드 중… (${Math.round(image.size/1024)}KB)`;
   const object=sdk.ref(sdk.storage,path);
   await sdk.uploadBytes(object,image,{contentType:'image/webp',cacheControl:'no-store',customMetadata:{ownerUid:OWNER_UID}});
   const url=await sdk.getDownloadURL(object);
   if(ui()?.dataset.storagePath===currentPath){$('proofStatus').textContent='✅ 사진 업로드 완료! 공개 출석 게시판에서 해당 회차를 열면 볼 수 있어.';const link=$('proofCurrent');link.href=url;link.hidden=false;}
  }catch(err){if(ui()?.dataset.storagePath===currentPath){$('proofStatus').textContent='❌ 업로드 실패: '+(err.code||err.message)+' · 출석 장부는 변경되지 않았어. 권한 오류라면 Storage 규칙 확인이 필요해.';}}
  finally{uploading=false;if($('proofUpload'))$('proofUpload').disabled=false}
 }
 global.PARTY_PROOF_EDITOR={render};
})(window);
