(() => {
  const CACHE_KEY = 'sister-school-portal-data';
  const $ = (selector) => document.querySelector(selector);
  const escape = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[char]);

  function activate(name) {
    document.querySelectorAll('.panel').forEach(panel => panel.classList.toggle('is-active', panel.id === `panel-${name}`));
    document.querySelectorAll('[data-page]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.page === name)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => activate(button.dataset.page)));

  function setStatus(type, text) {
    const dot = $('#status-dot'); dot.className = `dot ${type}`;
    $('#status-text').textContent = text;
  }
  function showNotice(text) { const notice = $('#data-notice'); notice.textContent = text; notice.hidden = false; }
  function hideNotice() { $('#data-notice').hidden = true; }

  function jsonp(url) {
    return new Promise((resolve, reject) => {
      const callback = `portalData_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      const cleanUp = () => { delete window[callback]; script.remove(); };
      const timer = setTimeout(() => { cleanUp(); reject(new Error('시간 내 응답이 없습니다.')); }, 12000);
      window[callback] = (data) => { clearTimeout(timer); cleanUp(); resolve(data); };
      script.onerror = () => { clearTimeout(timer); cleanUp(); reject(new Error('데이터 API에 연결할 수 없습니다.')); };
      script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${callback}&_=${Date.now()}`;
      document.head.appendChild(script);
    });
  }

  // 자리마다 까닭을 적는다. 불러오지 못했으면 다시 시도 단추를 함께 둔다.
  const AREAS = { '#schedule-list': '일정을', '#ceremonies-list': '식순을', '#notes-list': '참고사항을' };
  function fillAreas(text, retry) {
    Object.entries(AREAS).forEach(([id, what]) => {
      $(id).innerHTML = `<p class="area-note">${escape(what)} ${escape(text)}</p>${retry ? '<button type="button" class="retry">다시 시도</button>' : ''}`;
      const button = $(id).querySelector('.retry');
      if (button) button.addEventListener('click', load);
    });
  }

  function drawSchedule(items = []) {
    if (!items || items.length === 0) { $('#schedule-list').innerHTML = '<p class="area-note">등록된 일정이 없습니다.</p>'; return; }
    const groups = items.reduce((all, item) => ((all[item.date] ||= []).push(item), all), Object.create(null));
    $('#schedule-list').innerHTML = Object.entries(groups).map(([date, rows]) => `<section class="date-group"><div class="date-label">${escape(date)}</div>${rows.map(row => `<article class="schedule-item"><div class="time">${escape(row.time)}</div><div><p>${escape(row.activity)}</p><div class="meta">${row.dress ? `<span>복장 · ${escape(row.dress)}</span>` : ''}${row.note ? `<span>${escape(row.note)}</span>` : ''}</div></div></article>`).join('')}</section>`).join('');
  }
  function drawNotes(items = []) { if (!items || items.length === 0) { $('#notes-list').innerHTML = '<p class="area-note">등록된 참고사항이 없습니다.</p>'; return; } $('#notes-list').innerHTML = items.map(item => `<article class="card note-item"><b>●</b><span>${escape(item.text)}</span></article>`).join(''); }
  function drawCeremonies(items = []) {
    const list = $('#ceremonies-list');
    if (!items || items.length === 0) {
      list.innerHTML = '<article class="card"><p>식순 정보가 없습니다.</p></article>';
      return;
    }
    list.innerHTML = items.map(block => `<article class="card"><h3>${escape(block.title)}</h3><div class="meta" style="margin-bottom:1rem;">${block.time ? `<span>시간 · ${escape(block.time)}</span>` : ''}${block.dress ? `<span>복장 · ${escape(block.dress)}</span>` : ''}</div><ul class="ceremony-items" style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:0.5rem;">${block.items.map(item => `<li>${escape(item)}</li>`).join('')}</ul></article>`).join('');
  }
  function render(data) {
    drawSchedule(data.schedule); drawCeremonies(data.ceremonies); drawNotes(data.notes);
    setStatus('live', '일정과 안내 자료를 불러왔습니다.'); hideNotice();
  }
  function clearLegacyCache() {
    try { localStorage.removeItem(CACHE_KEY); } catch (_) {}
  }
  async function load() {
    clearLegacyCache();
    const apiUrl = (window.PortalConfig && window.PortalConfig.apiUrl) || '';
    if (!apiUrl) {
      setStatus('alert', '시트 연동 준비 중입니다. 기존 교육 자료는 바로 이용할 수 있습니다.');
      showNotice('관리자가 데이터 연동을 설정하는 동안에는 일정 자료를 이 화면에 표시하지 않습니다.');
      fillAreas('아직 표시하지 않습니다.', false);
      return;
    }
    setStatus('', '일정 자료를 불러오고 있습니다.'); hideNotice(); fillAreas('불러오는 중입니다.', false);
    try {
      const data = await jsonp(apiUrl);
      render(data);
      clearLegacyCache();
    } catch (_) {
      setStatus('alert', '일정 자료를 불러오지 못했습니다.');
      showNotice('지금은 일정을 불러올 수 없습니다. 네트워크 상태를 확인한 뒤 잠시 후 다시 시도해 주세요.');
      fillAreas('불러오지 못했습니다.', true);
    }
  }
  clearLegacyCache(); load();
})();
