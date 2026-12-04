/* 더치페이 계산기 — 모든 계산은 브라우저 안에서만 */
(function () {
  'use strict';

  var STORE_KEY = 'dutchpay.v1';
  var MAX_PEOPLE = 20;
  var MAX_ITEMS = 40;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function fmt(n) { return (Number(n) || 0).toLocaleString('ko-KR'); }
  function won(n) { return fmt(n) + '원'; }
  function digitsToNumber(str) {
    var d = String(str == null ? '' : str).replace(/[^0-9]/g, '');
    if (!d) return 0;
    var n = parseInt(d, 10);
    return isNaN(n) ? 0 : Math.min(n, 99999999);
  }

  /* ---------- 상태 ---------- */
  var state = load();

  function load() {
    var blank = { people: [], items: [], account: '' };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return blank;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return blank;
      var people = Array.isArray(d.people) ? d.people.filter(function (p) { return p && p.id; }).map(function (p) {
        return { id: String(p.id), name: String(p.name == null ? '' : p.name).slice(0, 12) };
      }).slice(0, MAX_PEOPLE) : [];
      var ids = people.map(function (p) { return p.id; });
      var items = Array.isArray(d.items) ? d.items.filter(function (i) { return i && i.id; }).map(function (i) {
        return {
          id: String(i.id),
          name: String(i.name == null ? '' : i.name).slice(0, 24),
          price: Math.max(0, Number(i.price) || 0),
          eaters: Array.isArray(i.eaters) ? i.eaters.filter(function (id) { return ids.indexOf(String(id)) !== -1; }).map(String) : []
        };
      }).slice(0, MAX_ITEMS) : [];
      return { people: people, items: items, account: typeof d.account === 'string' ? d.account.slice(0, 60) : '' };
    } catch (e) { return blank; }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 저장 공간 부족 등은 조용히 무시 */ }
  }

  /* ---------- 계산 ---------- */
  // 메뉴별로 정확히 나눈 뒤, 나누어떨어지지 않는 1원은 해당 메뉴를 먹은 사람에게 순서대로 담는다.
  // 이렇게 하면 사람별 합계를 모두 더했을 때 총액과 정확히 일치한다.
  function compute() {
    var shares = {};
    state.people.forEach(function (p) {
      shares[p.id] = { total: 0, extra: 0, parts: [] };
    });
    var total = 0;
    var activeItems = 0;
    var extraTotal = 0;
    state.items.forEach(function (item) {
      var eaters = item.eaters.filter(function (id) { return !!shares[id]; });
      if (item.price <= 0 || eaters.length === 0) return;
      total += item.price;
      activeItems += 1;
      var base = Math.floor(item.price / eaters.length);
      var rest = item.price - base * eaters.length;
      eaters.forEach(function (id) {
        var extra = rest > 0 ? 1 : 0;
        if (extra) { rest -= 1; extraTotal += 1; }
        var s = shares[id];
        s.total += base + extra;
        s.extra += extra;
        s.parts.push({
          name: item.name || '메뉴',
          share: base + extra,
          price: item.price,
          n: eaters.length
        });
      });
    });
    return { shares: shares, total: total, activeItems: activeItems, extraTotal: extraTotal };
  }

  function roundNoteText(res) {
    if (!res.extraTotal) return '';
    var named = state.people.filter(function (p) { return res.shares[p.id] && res.shares[p.id].extra > 0; })
      .map(function (p) {
        var e = res.shares[p.id].extra;
        return (p.name || '이름없음') + (e > 1 ? ' +' + e + '원' : '');
      });
    return '나누어떨어지지 않은 잔돈 ' + won(res.extraTotal) + '은 ' + named.join(', ') +
      '에게 1원 단위로 더 담았어요. 사람별 금액을 모두 더하면 총액과 정확히 같습니다.';
  }

  function buildMessage() {
    var res = compute();
    if (!state.people.length || res.total <= 0) return '';
    var lines = [];
    lines.push('🍽 더치페이 정산');
    lines.push('');
    lines.push('총 ' + won(res.total) + ' · ' + state.people.length + '명');
    lines.push('');
    state.people.forEach(function (p) {
      var s = res.shares[p.id];
      lines.push((p.name || '이름없음') + ' ' + won(s.total));
    });
    var items = state.items.filter(function (i) { return i.price > 0 && i.eaters.length > 0; });
    if (items.length) {
      lines.push('');
      items.forEach(function (i) {
        lines.push('· ' + (i.name || '메뉴') + ' ' + won(i.price) + ' (' + i.eaters.length + '명)');
      });
    }
    if (res.extraTotal) {
      lines.push('');
      lines.push('(잔돈 ' + won(res.extraTotal) + '은 1원 단위로 나눠 담았어요)');
    }
    var acc = (state.account || '').trim();
    if (acc) {
      lines.push('');
      lines.push('💰 ' + acc);
    }
    return lines.join('\n');
  }

  /* ---------- 렌더 ---------- */
  function initial(name) {
    var t = (name || '').trim();
    return t ? t.slice(0, 1) : '?';
  }

  function renderPeople() {
    var list = $('#peopleList');
    list.textContent = '';
    state.people.forEach(function (p) {
      var li = document.createElement('li');
      li.className = 'person';
      li.setAttribute('data-id', p.id);

      var av = document.createElement('span');
      av.className = 'avatar';
      av.setAttribute('aria-hidden', 'true');
      av.textContent = initial(p.name);

      var input = document.createElement('input');
      input.type = 'text';
      input.value = p.name;
      input.placeholder = '이름';
      input.maxLength = 12;
      input.setAttribute('aria-label', '참여자 이름');
      input.setAttribute('data-act', 'rename');
      input.autocomplete = 'off';

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'iconbtn';
      del.setAttribute('data-act', 'remove-person');
      del.setAttribute('aria-label', (p.name || '참여자') + ' 삭제');
      del.textContent = '✕';

      li.appendChild(av);
      li.appendChild(input);
      li.appendChild(del);
      list.appendChild(li);
    });
    $('#peopleCount').textContent = String(state.people.length);
    $('#peopleEmpty').hidden = state.people.length > 0;
  }

  function renderItems() {
    var wrap = $('#itemsList');
    wrap.textContent = '';
    state.items.forEach(function (item) {
      var box = document.createElement('div');
      box.className = 'item';
      box.setAttribute('data-id', item.id);

      var top = document.createElement('div');
      top.className = 'item-top';

      var name = document.createElement('input');
      name.type = 'text';
      name.className = 'item-name';
      name.value = item.name;
      name.placeholder = '메뉴 이름';
      name.maxLength = 24;
      name.setAttribute('data-act', 'item-name');
      name.setAttribute('aria-label', '메뉴 이름');
      name.autocomplete = 'off';

      var priceBox = document.createElement('label');
      priceBox.className = 'pricebox';
      var price = document.createElement('input');
      price.type = 'text';
      price.inputMode = 'numeric';
      price.value = item.price ? fmt(item.price) : '';
      price.placeholder = '0';
      price.setAttribute('data-act', 'item-price');
      price.setAttribute('aria-label', '메뉴 가격');
      price.autocomplete = 'off';
      var unit = document.createElement('span');
      unit.textContent = '원';
      priceBox.appendChild(price);
      priceBox.appendChild(unit);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'iconbtn';
      del.setAttribute('data-act', 'remove-item');
      del.setAttribute('aria-label', '메뉴 삭제');
      del.textContent = '✕';

      top.appendChild(name);
      top.appendChild(priceBox);
      top.appendChild(del);

      var chips = document.createElement('div');
      chips.className = 'chips';

      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'chip all';
      all.setAttribute('data-act', 'toggle-all');
      var allOn = state.people.length > 0 && state.people.every(function (p) { return item.eaters.indexOf(p.id) !== -1; });
      all.setAttribute('aria-pressed', allOn ? 'true' : 'false');
      all.textContent = '전체';
      chips.appendChild(all);

      if (!state.people.length) {
        var none = document.createElement('span');
        none.className = 'help';
        none.textContent = '참여자를 먼저 추가해 주세요';
        chips.appendChild(none);
      }

      state.people.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.setAttribute('data-act', 'toggle-eater');
        b.setAttribute('data-person', p.id);
        b.setAttribute('aria-pressed', item.eaters.indexOf(p.id) !== -1 ? 'true' : 'false');
        b.textContent = p.name || '이름없음';
        chips.appendChild(b);
      });

      box.appendChild(top);
      box.appendChild(chips);
      wrap.appendChild(box);
    });
    $('#noItems').hidden = state.items.length > 0;
  }

  function renderResult() {
    var res = compute();
    var list = $('#sharesList');
    list.textContent = '';
    var empty = $('#resultEmpty');
    var hasData = state.people.length > 0 && res.total > 0;

    empty.hidden = hasData;
    $('#resultPill').textContent = won(res.total);
    $('#roundNote').hidden = !res.extraTotal;
    $('#roundNote').textContent = res.extraTotal ? roundNoteText(res) : '';

    if (!hasData) {
      list.hidden = true;
      if (state.people.length && !res.total) {
        empty.textContent = '메뉴 가격과 먹은 사람을 넣으면 1인당 금액이 나와요.';
      } else if (!state.people.length) {
        empty.textContent = '참여자를 먼저 추가해 주세요.';
      }
      return;
    }
    list.hidden = false;

    state.people.forEach(function (p) {
      var s = res.shares[p.id];
      var li = document.createElement('li');
      li.className = 'share';

      var who = document.createElement('div');
      who.className = 'who';
      var nm = document.createElement('div');
      nm.className = 'name';
      nm.textContent = p.name || '이름없음';
      var parts = document.createElement('div');
      parts.className = 'parts';
      parts.textContent = s.parts.length
        ? s.parts.map(function (pt) { return pt.name + ' ' + fmt(pt.share) + '원' + (pt.n > 1 ? ' (÷' + pt.n + ')' : ''); }).join(' · ')
        : '먹은 메뉴 없음';
      who.appendChild(nm);
      who.appendChild(parts);

      var amount = document.createElement('div');
      amount.className = 'amount';
      amount.textContent = fmt(s.total);
      var small = document.createElement('small');
      small.textContent = '원';
      amount.appendChild(small);

      li.appendChild(who);
      li.appendChild(amount);
      list.appendChild(li);
    });
  }

  function renderMessage() {
    var box = $('#messageBox');
    var msg = buildMessage();
    box.value = msg;
    var shareBtn = $('#shareBtn');
    var canShare = !!(navigator.share && msg);
    shareBtn.hidden = !canShare;
  }

  function renderAll() {
    renderPeople();
    renderItems();
    renderResult();
    renderMessage();
  }
  function renderDerived() {
    renderResult();
    renderMessage();
  }

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  /* ---------- 사람 ---------- */
  function addPerson(name) {
    var trimmed = (name || '').trim();
    if (!trimmed) { toast('이름을 넣어 주세요.'); return; }
    if (state.people.length >= MAX_PEOPLE) { toast('참여자는 ' + MAX_PEOPLE + '명까지 넣을 수 있어요.'); return; }
    state.people.push({ id: uid(), name: trimmed.slice(0, 12) });
    save();
    renderAll();
    var input = $('#personName');
    if (input) input.focus();
  }

  function removePerson(id) {
    state.people = state.people.filter(function (p) { return p.id !== id; });
    state.items.forEach(function (i) {
      i.eaters = i.eaters.filter(function (e) { return e !== id; });
    });
    save();
    renderAll();
  }

  /* ---------- 메뉴 ---------- */
  function addItem() {
    if (state.items.length >= MAX_ITEMS) { toast('메뉴는 ' + MAX_ITEMS + '개까지 넣을 수 있어요.'); return; }
    state.items.push({
      id: uid(),
      name: '',
      price: 0,
      eaters: state.people.map(function (p) { return p.id; })
    });
    save();
    renderItems();
    renderDerived();
    var inputs = document.querySelectorAll('#itemsList .item-name');
    var last = inputs[inputs.length - 1];
    if (last) last.focus();
  }

  function removeItem(id) {
    state.items = state.items.filter(function (i) { return i.id !== id; });
    save();
    renderItems();
    renderDerived();
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (!act) return;
    var box = btn.closest('.item, .person');
    var id = box ? box.getAttribute('data-id') : null;
    var item = id ? state.items.filter(function (i) { return i.id === id; })[0] : null;

    if (act === 'remove-person') { removePerson(id); return; }
    if (act === 'remove-item') { removeItem(id); return; }
    if (act === 'toggle-all' && item) {
      var allOn = state.people.length > 0 && state.people.every(function (p) { return item.eaters.indexOf(p.id) !== -1; });
      item.eaters = allOn ? [] : state.people.map(function (p) { return p.id; });
      save();
      renderItems();
      renderDerived();
      return;
    }
    if (act === 'toggle-eater' && item) {
      var pid = btn.getAttribute('data-person');
      var idx = item.eaters.indexOf(pid);
      if (idx === -1) item.eaters.push(pid); else item.eaters.splice(idx, 1);
      save();
      btn.setAttribute('aria-pressed', idx === -1 ? 'true' : 'false');
      // '전체' 칩 상태도 함께 갱신
      var chips = btn.closest('.chips');
      var all = chips ? chips.querySelector('.chip.all') : null;
      if (all) {
        var every = state.people.length > 0 && state.people.every(function (p) { return item.eaters.indexOf(p.id) !== -1; });
        all.setAttribute('aria-pressed', every ? 'true' : 'false');
      }
      renderDerived();
      return;
    }
  });

  // 이름·메뉴명 입력 (포커스를 잃지 않도록 목록은 다시 그리지 않음)
  document.addEventListener('input', function (e) {
    var el = e.target;
    var act = el.getAttribute && el.getAttribute('data-act');
    if (!act) return;
    var box = el.closest('.item, .person');
    var id = box ? box.getAttribute('data-id') : null;
    if (!id) return;

    if (act === 'rename') {
      var person = state.people.filter(function (p) { return p.id === id; })[0];
      if (!person) return;
      person.name = el.value.slice(0, 12);
      var av = box.querySelector('.avatar');
      if (av) av.textContent = initial(person.name);
      save();
      renderItems(); // 칩 이름 갱신
      renderDerived();
      return;
    }
    if (act === 'item-name') {
      var item = state.items.filter(function (i) { return i.id === id; })[0];
      if (!item) return;
      item.name = el.value.slice(0, 24);
      save();
      renderDerived();
      return;
    }
    if (act === 'item-price') {
      var it = state.items.filter(function (i) { return i.id === id; })[0];
      if (!it) return;
      var n = digitsToNumber(el.value);
      it.price = n;
      var formatted = n ? fmt(n) : '';
      if (el.value !== formatted) el.value = formatted;
      save();
      renderDerived();
    }
  });

  // 이름 입력 후 포커스 아웃 시 빈 이름이면 안내만 (삭제는 직접)
  $('#addPersonForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('#personName');
    addPerson(input.value);
    input.value = '';
  });

  $('#addItemBtn').addEventListener('click', addItem);

  $('#accountInput').addEventListener('input', function (e) {
    state.account = e.target.value.slice(0, 60);
    save();
    renderMessage();
  });

  $('#seedExample').addEventListener('click', function () {
    state.people = [
      { id: uid(), name: '지민' },
      { id: uid(), name: '수아' },
      { id: uid(), name: '도윤' }
    ];
    var ids = state.people.map(function (p) { return p.id; });
    state.items = [
      { id: uid(), name: '김치찌개', price: 9000, eaters: ids.slice() },
      { id: uid(), name: '된장찌개', price: 8000, eaters: [ids[0], ids[1]] },
      { id: uid(), name: '공기밥', price: 3000, eaters: ids.slice() }
    ];
    save();
    renderAll();
    toast('예시를 넣었어요. 이름과 금액을 고쳐서 쓰세요.');
  });

  /* 복사 */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    if (!ok) throw new Error('copy-failed');
  }

  function currentMessage() {
    var box = $('#messageBox');
    var text = box.value;
    if (!text) text = buildMessage();
    return text;
  }

  $('#copyBtn').addEventListener('click', function () {
    var text = currentMessage();
    if (!text) { toast('정산할 내용이 없어요. 참여자와 메뉴를 먼저 넣어 주세요.'); return; }
    var done = function () { toast('복사했어요. 카카오톡에 붙여넣기 하세요!'); };
    var fail = function () { toast('자동 복사가 안 됐어요. 문구를 길게 눌러 직접 복사해 주세요.'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        try { fallbackCopy(text); done(); } catch (e) { fail(); }
      });
    } else {
      try { fallbackCopy(text); done(); } catch (e) { fail(); }
    }
  });

  $('#shareBtn').addEventListener('click', function () {
    var text = currentMessage();
    if (!text) { toast('공유할 내용이 없어요.'); return; }
    navigator.share({ title: '더치페이 정산', text: text }).catch(function () { /* 사용자가 취소 */ });
  });

  $('#resetAll').addEventListener('click', function () {
    if (!window.confirm('입력한 참여자·메뉴·계좌를 이 기기에서 모두 지울까요?')) return;
    state = { people: [], items: [], account: '' };
    save();
    $('#accountInput').value = '';
    renderAll();
    toast('모두 지웠어요.');
  });

  /* 시작 */
  $('#accountInput').value = state.account || '';
  renderAll();

  /* 서비스 워커 (홈 화면 추가·오프라인) */
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 등록 실패는 조용히 */ });
    });
  }

  /* 테스트용 노출 (계산 로직 확인) */
  window.__dutch = { compute: compute, buildMessage: buildMessage, state: function () { return state; } };
})();
