/* PARTY ATTENDANCE EVIDENCE - image in Firebase Storage, no image bytes in Firestore. */
(function(global){'use strict';
 const START='2026-12-11';
 function path(session){
  if(!session||typeof session.date!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(session.date)||session.date<START)return null;
  const slugs={'신기 쟁탈전':'singi','요신토벌령':'yosin'};
  const slug=slugs[session.content];const round=Number(session.round);
  if(!slug||!Number.isSafeInteger(round)||round<1||round>9999)return null;
  return `attendance-proofs/${session.date}/${slug}-${round}.webp`;
 }
 // The 2026-12-11 Shingi screenshot supplied by the guild master is shipped as an initial proof.
 function fallback(session){return session?.date==='2026-12-11'&&session?.content==='신기 쟁탈전'&&Number(session?.round)===9?'attendance-proof-20261211-singi-9.webp':null;}
 global.PARTY_ATTENDANCE_PROOF={path,fallback,START};
})(typeof window!=='undefined'?window:globalThis);
