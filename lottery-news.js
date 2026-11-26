// PARTY GUILD | Latest lottery results on the homepage.
// Read-only Firebase sync, with the existing published JS file as an offline fallback.
(()=>{
  'use strict';
  const root = document.getElementById('lotteryNewsList');
  if (!root) return;

  const fallback = Array.isArray(window.PARTY_LOTTERY_RESULTS)
    ? window.PARTY_LOTTERY_RESULTS : [];

  function validItems(items) {
    return items.filter(item => item && Array.isArray(item.winners) && item.winners.length > 0);
  }

  function sortTime(item) {
    return String(item.published_at || item.started_at_kst || '');
  }

  function drawId(item) {
    return 'draw-' + encodeURIComponent(String(item.started_at_kst || ''));
  }

  function dateLabel(item) {
    const value = String(item.started_at_kst || item.published_at || '');
    const match = value.match(/(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${Number(match[2])}/${Number(match[3])}` : '추첨 결과';
  }

  function render(items) {
    const results = validItems(items).slice()
      .sort((a,b) => sortTime(b).localeCompare(sortTime(a)))
      .slice(0,5);
    root.replaceChildren();

    if (!results.length) {
      const empty = document.createElement('p');
      empty.className = 'lottery-news-empty';
      empty.textContent = '아직 게시된 당첨 결과가 없습니다.';
      root.append(empty);
      return;
    }

    for (const item of results) {
      const link = document.createElement('a');
      link.className = 'lottery-news-item';
      link.href = 'lottery-results.html#' + drawId(item);

      const date = document.createElement('span');
      date.className = 'lottery-news-date';
      date.textContent = dateLabel(item);

      const title = document.createElement('span');
      title.className = 'lottery-news-title';
      title.textContent = item.post_title || `${item.reward_name || '문파 보상'} 분배 당첨자`;

      const arrow = document.createElement('span');
      arrow.className = 'lottery-news-arrow';
      arrow.textContent = '↗';

      link.append(date,title,arrow);
      root.append(link);
    }
  }

  // First paint: preserve previously published results even when Firebase is offline.
  render(fallback);

  // Cloud document is the same one the Hall of Fame page already reads.
  // This page only listens; it never writes, modifies, or deletes results.
  import('./party-firebase-shared.js').then(({refs,onSnapshot}) => {
    onSnapshot(refs.draws, snapshot => {
      if (!snapshot.exists()) return;  // Keep static fallback.
      const records = snapshot.data()?.data;
      if (!Array.isArray(records)) {
        console.warn('문파 추첨 결과 데이터 형식이 올바르지 않아 기존 목록을 유지합니다.');
        return;
      }
      render(records);
    }, error => {
      console.warn('Firebase 추첨 결과 목록을 읽지 못해 기존 게시 결과를 표시합니다:',error?.code || error?.message || error);
    });
  }).catch(error => {
    console.warn('Firebase 연결을 시작하지 못해 기존 게시 결과를 표시합니다:',error?.message || error);
  });
})();
