/* 구독 결제 관리 — 결제일 계산과 저장 모두 브라우저 안에서 */
(function () {
  'use strict';

  var STORE_KEY = 'subs.v1';
  var MS_DAY = 86400000;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function won(n) { return fmt(n) + '원'; }
  function clampText(s, n) { return String(s == null ? '' : s).slice(0, n); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function toISODate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISODate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function clampDate(y, m, day) { return new Date(y, m, Math.min(day, daysInMonth(y, m))); }
  function todayStart() { return startOfDay(new Date()); }

  // 다음 결제일: 매달은 같은 '일'에서 말일 보정, 매년은 같은 월·일에 윤년 보정
  function nextPaymentDate(sub, today) {
    var base = today ? startOfDay(today) : todayStart();
    var anchor = parseISODate(sub && sub.anchor);
    if (!anchor) return null;
    var day = anchor.getDate();
    if (sub.cycle === 'yearly') {
      var y = base.getFullYear();
      var d = clampDate(y, anchor.getMonth(), day);
      if (d.getTime() < base.getTime()) d = clampDate(y + 1, anchor.getMonth(), day);
      return d;
    }
    var yy = base.getFullYear();
    var mm = base.getMonth();
    var cand = clampDate(yy, mm, day);
    if (cand.getTime() < base.getTime()) {
      mm += 1;
      if (mm > 11) { mm = 0; yy += 1; }
      cand = clampDate(yy, mm, day);
    }
    return cand;
  }

  function daysUntil(date, today) {
    var base = today ? startOfDay(today) : todayStart();
    return Math.round((startOfDay(date) - base) / MS_DAY);
  }

  function monthlyEquivalent(sub) {
    var amount = Math.max(0, Number(sub.amount) || 0);
    return sub.cycle === 'yearly' ? amount / 12 : amount;
  }
  function yearlyEquivalent(sub) {
    var amount = Math.max(0, Number(sub.amount) || 0);
    return sub.cycle === 'yearly' ? amount : amount * 12;
  }

  /* ---------- 상태 ---------- */
  var state = load();

  function load() {
    var blank = { subs: [] };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return blank;
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.subs)) return blank;
      var subs = d.subs.filter(function (s) { return s && s.id && s.anchor; }).map(function (s) {
        return {
          id: String(s.id),
          name: clampText(s.name, 24) || '구독',
          amount: Math.max(0, Number(s.amount) || 0),
          cycle: s.cycle === 'yearly' ? 'yearly' : 'monthly',
          anchor: String(s.anchor),
          category: clampText(s.category, 12) || '기타'
        };
      });
      return { subs: subs };
    } catch (e) { return blank; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  /* ---------- 렌더 ---------- */
  function ddayLabel(date) {
    var diff = daysUntil(date);
    if (diff <= 0) return { text: '오늘 결제', cls: 'dday today' };
    if (diff === 1) return { text: '내일', cls: 'dday soon3' };
    return { text: 'D-' + diff, cls: 'dday' + (diff <= 3 ? ' soon3' : '') };
  }
  function dateLabel(d) {
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  function renderSummary() {
    var monthly = 0;
    var yearly = 0;
    var thisMonth = 0;
    var now = todayStart();
    var soonest = null;

    state.subs.forEach(function (s) {
      monthly += monthlyEquivalent(s);
      yearly += yearlyEquivalent(s);
      var next = nextPaymentDate(s);
      if (!next) return;
      if (next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth()) {
        thisMonth += Math.max(0, Number(s.amount) || 0);
      }
      if (!soonest || next.getTime() < soonest.date.getTime()) soonest = { sub: s, date: next };
    });

    $('#monthlyTotal').textContent = fmt(monthly);
    $('#thisMonthTotal').textContent = won(thisMonth);
    $('#yearTotal').textContent = won(yearly);

    var nextEl = $('#nextUp');
    if (soonest) {
      var dd = ddayLabel(soonest.date);
      nextEl.textContent = '다음 결제: ' + soonest.sub.name + ' · ' + dateLabel(soonest.date) + ' (' + dd.text + ')';
    } else {
      nextEl.textContent = '구독을 추가하면 다음 결제일을 알려 드려요.';
    }
    $('#subCount').textContent = String(state.subs.length);
    $('#subEmpty').hidden = state.subs.length > 0;
  }

  function renderSoon() {
    var now = todayStart();
    var rows = [];
    state.subs.forEach(function (s) {
      var next = nextPaymentDate(s);
      if (!next) return;
      var diff = daysUntil(next);
      if (diff <= 7) rows.push({ sub: s, date: next, diff: diff });
    });
    rows.sort(function (a, b) { return a.date - b.date; });
    var card = $('#soonCard');
    card.hidden = rows.length === 0;
    var list = $('#soonList');
    list.textContent = '';
    rows.forEach(function (r) {
      var li = document.createElement('li');
      var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = r.sub.name;
      var dd = document.createElement('span');
      var d = ddayLabel(r.date);
      dd.className = d.cls; dd.textContent = d.text;
      var am = document.createElement('span'); am.className = 'am'; am.textContent = won(r.sub.amount);
      li.appendChild(nm); li.appendChild(dd); li.appendChild(am);
      list.appendChild(li);
    });
  }

  function renderSubs() {
    var list = $('#subList');
    list.textContent = '';
    var rows = state.subs.map(function (s) {
      return { sub: s, next: nextPaymentDate(s) };
    }).sort(function (a, b) {
      if (!a.next) return 1;
      if (!b.next) return -1;
      return a.next - b.next;
    });

    rows.forEach(function (r) {
      var s = r.sub;
      var li = document.createElement('li');
      li.className = 'sub';
      li.setAttribute('data-id', s.id);

      var top = document.createElement('div');
      top.className = 'sub-top';

      var logo = document.createElement('div');
      logo.className = 'sub-logo';
      logo.setAttribute('aria-hidden', 'true');
      logo.textContent = (s.name || '구').slice(0, 1).toUpperCase();

      var main = document.createElement('div');
      main.className = 'sub-main';
      var nm = document.createElement('div'); nm.className = 'sub-name'; nm.textContent = s.name;
      var meta = document.createElement('div'); meta.className = 'sub-meta';
      meta.textContent = (s.cycle === 'yearly' ? '매년 결제 · 1년 ' : '매달 결제 · 1년 ') + won(yearlyEquivalent(s));
      main.appendChild(nm); main.appendChild(meta);

      var price = document.createElement('div');
      price.className = 'sub-price';
      var am = document.createElement('div'); am.className = 'am'; am.textContent = won(s.amount);
      var cy = document.createElement('div'); cy.className = 'cy';
      cy.textContent = s.cycle === 'yearly' ? '/ 년' : '/ 월';
      price.appendChild(am); price.appendChild(cy);

      top.appendChild(logo); top.appendChild(main); top.appendChild(price);

      var bottom = document.createElement('div');
      bottom.className = 'sub-bottom';

      var nextEl = document.createElement('span');
      nextEl.className = 'sub-next';
      if (r.next) {
        var dd = ddayLabel(r.next);
        nextEl.textContent = dd.text;
        var dt = document.createElement('span');
        dt.className = 'date';
        dt.textContent = dateLabel(r.next);
        nextEl.appendChild(dt);
      } else {
        nextEl.textContent = '결제일 확인 필요';
      }

      var cat = document.createElement('span');
      cat.className = 'cat';
      cat.textContent = s.category;

      var actions = document.createElement('div');
      actions.className = 'sub-actions';
      var edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'tiny'; edit.textContent = '수정';
      edit.setAttribute('data-act', 'edit');
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'tiny del'; del.textContent = '삭제';
      del.setAttribute('data-act', 'delete');
      actions.appendChild(edit); actions.appendChild(del);

      bottom.appendChild(nextEl);
      bottom.appendChild(cat);
      bottom.appendChild(actions);

      li.appendChild(top);
      li.appendChild(bottom);
      list.appendChild(li);
    });
  }

  function renderAll() {
    renderSummary();
    renderSoon();
    renderSubs();
  }

  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  /* ---------- 시트 ---------- */
  var editingId = null;
  var cycle = 'monthly';

  var PRESETS = {
    netflix: { name: '넷플릭스', amount: 13500, category: '동영상' },
    youtube: { name: '유튜브 프리미엄', amount: 14900, category: '동영상' },
    coupang: { name: '쿠팡 로켓와우', amount: 7890, category: '쇼핑' },
    melon: { name: '멜론', amount: 10900, category: '음악' },
    tving: { name: '티빙', amount: 5500, category: '동영상' },
    disney: { name: '디즈니+', amount: 9900, category: '동영상' },
    spotify: { name: '스포티파이', amount: 8990, category: '음악' }
  };

  function setCycle(next) {
    cycle = next === 'yearly' ? 'yearly' : 'monthly';
    $('#cycleMonthly').classList.toggle('on', cycle === 'monthly');
    $('#cycleYearly').classList.toggle('on', cycle === 'yearly');
    $('#cycleMonthly').setAttribute('aria-pressed', cycle === 'monthly' ? 'true' : 'false');
    $('#cycleYearly').setAttribute('aria-pressed', cycle === 'yearly' ? 'true' : 'false');
    $('#anchorHelp').textContent = cycle === 'yearly'
      ? '매년 같은 날짜에 결제돼요. 2월 29일은 윤년이 아닌 해에 2월 28일로 계산해요.'
      : '매달 같은 날짜에 결제돼요. 31일처럼 없는 날은 그 달 마지막 날로 계산해요.';
  }

  function openSheet(sub) {
    editingId = sub ? sub.id : null;
    $('#sheetTitle').textContent = sub ? '구독 수정' : '구독 추가';
    $('#deleteSub').hidden = !sub;
    $('#saveSub').textContent = sub ? '수정 저장' : '저장';
    $('#fName').value = sub ? sub.name : '';
    $('#fAmount').value = sub && sub.amount ? fmt(sub.amount) : '';
    $('#fAnchor').value = sub ? sub.anchor : toISODate(todayStart());
    $('#fCategory').value = sub ? sub.category : '동영상';
    setCycle(sub ? sub.cycle : 'monthly');
    $('#sheetBackdrop').hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { $('#fName').focus(); }, 60);
  }

  function closeSheet() {
    $('#sheetBackdrop').hidden = true;
    document.body.style.overflow = '';
    editingId = null;
  }

  /* ---------- 저장 ---------- */
  $('#subForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#fName').value.trim();
    var amount = Number(String($('#fAmount').value).replace(/[^0-9]/g, '')) || 0;
    var anchor = $('#fAnchor').value;
    var anchorDate = parseISODate(anchor);

    if (!name) { toast('서비스 이름을 넣어 주세요.'); $('#fName').focus(); return; }
    if (amount <= 0) { toast('결제 금액을 넣어 주세요.'); $('#fAmount').focus(); return; }
    if (!anchorDate) { toast('결제일을 골라 주세요.'); $('#fAnchor').focus(); return; }

    var data = {
      name: clampText(name, 24),
      amount: amount,
      cycle: cycle,
      anchor: anchor,
      category: $('#fCategory').value
    };

    if (editingId) {
      var i = state.subs.findIndex(function (s) { return s.id === editingId; });
      if (i !== -1) {
        data.id = editingId;
        state.subs[i] = data;
      }
      toast('수정했어요.');
    } else {
      data.id = uid();
      state.subs.push(data);
      toast('구독을 추가했어요.');
    }
    save();
    renderAll();
    closeSheet();
  });

  $('#fAmount').addEventListener('input', function (e) {
    var n = Number(String(e.target.value).replace(/[^0-9]/g, '')) || 0;
    var formatted = n ? fmt(n) : '';
    if (e.target.value !== formatted) e.target.value = formatted;
  });

  $('#cycleMonthly').addEventListener('click', function () { setCycle('monthly'); });
  $('#cycleYearly').addEventListener('click', function () { setCycle('yearly'); });

  $('#presets').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-preset]');
    if (!btn) return;
    var p = PRESETS[btn.getAttribute('data-preset')];
    if (!p) return;
    $('#fName').value = p.name;
    $('#fAmount').value = fmt(p.amount);
    $('#fCategory').value = p.category;
    setCycle('monthly');
  });

  $('#openAddTop').addEventListener('click', function () { openSheet(null); });
  $('#addBtn').addEventListener('click', function () { openSheet(null); });
  $('#closeSheet').addEventListener('click', closeSheet);
  $('#sheetBackdrop').addEventListener('click', function (e) {
    if (e.target === $('#sheetBackdrop')) closeSheet();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#sheetBackdrop').hidden) closeSheet();
  });

  $('#deleteSub').addEventListener('click', function () {
    if (!editingId) return;
    var sub = state.subs.find(function (s) { return s.id === editingId; });
    if (!window.confirm((sub ? sub.name : '이 구독') + '을(를) 목록에서 지울까요?')) return;
    state.subs = state.subs.filter(function (s) { return s.id !== editingId; });
    save();
    renderAll();
    closeSheet();
    toast('삭제했어요.');
  });

  $('#subList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var box = btn.closest('.sub');
    var id = box ? box.getAttribute('data-id') : null;
    var sub = state.subs.find(function (s) { return s.id === id; });
    if (!sub) return;
    if (btn.getAttribute('data-act') === 'edit') { openSheet(sub); return; }
    if (btn.getAttribute('data-act') === 'delete') {
      if (!window.confirm(sub.name + '을(를) 목록에서 지울까요?')) return;
      state.subs = state.subs.filter(function (s) { return s.id !== id; });
      save();
      renderAll();
      toast('삭제했어요.');
    }
  });

  $('#seedExample').addEventListener('click', function () {
    var d = todayStart();
    state.subs = [
      { id: uid(), name: '넷플릭스', amount: 13500, cycle: 'monthly', anchor: toISODate(new Date(d.getFullYear(), d.getMonth(), 10)), category: '동영상' },
      { id: uid(), name: '쿠팡 로켓와우', amount: 7890, cycle: 'monthly', anchor: toISODate(new Date(d.getFullYear(), d.getMonth(), 22)), category: '쇼핑' },
      { id: uid(), name: '유튜브 프리미엄', amount: 14900, cycle: 'monthly', anchor: toISODate(new Date(d.getFullYear(), d.getMonth(), Math.min(5, daysInMonth(d.getFullYear(), d.getMonth())))), category: '동영상' }
    ];
    save();
    renderAll();
    toast('예시를 넣었어요. 금액과 결제일을 고쳐 쓰세요.');
  });

  renderAll();

  /* 테스트용 노출 */
  window.__subs = {
    nextPaymentDate: nextPaymentDate,
    daysUntil: daysUntil,
    monthlyEquivalent: monthlyEquivalent,
    state: function () { return state; }
  };

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
