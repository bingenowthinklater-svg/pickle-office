/* 카드 문자 가계부 — 문자 파싱과 저장 모두 브라우저 안에서 */
(function () {
  'use strict';

  var STORE_KEY = 'cardledger.v1';
  var CATEGORIES = ['식비', '카페/간식', '교통', '쇼핑/생활', '구독/통신', '의료/건강', '기타'];
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- 카드사 ---------- */
  var CARD_BRANDS = [
    { re: /신한/, name: '신한카드' },
    { re: /삼성/, name: '삼성카드' },
    { re: /현대/, name: '현대카드' },
    { re: /(KB|국민)/, name: 'KB국민카드' },
    { re: /롯데/, name: '롯데카드' },
    { re: /우리/, name: '우리카드' },
    { re: /하나/, name: '하나카드' },
    { re: /(NH|농협)/, name: 'NH농협카드' },
    { re: /카카오뱅크/, name: '카카오뱅크' },
    { re: /토스뱅크/, name: '토스뱅크' },
    { re: /(BC|비씨)/, name: 'BC카드' },
    { re: /(IBK|기업은행)/, name: 'IBK기업은행' },
    { re: /(씨티|시티)/, name: '씨티카드' },
    { re: /광주/, name: '광주은행' },
    { re: /전북/, name: '전북은행' },
    { re: /수협/, name: '수협카드' },
    { re: /새마을/, name: '새마을금고' },
    { re: /제주/, name: '제주은행' },
    { re: /우체국/, name: '우체국' },
    { re: /케이뱅크/, name: '케이뱅크' }
  ];

  var STATUS_WORDS = ['승인취소', '승인', '취소', '일시불', '할부', '부분취소', '체크', '후불', '교통',
    '무승인', '정상', '전표', '매출', '승인요청', '결제', '자동결제', '해외', '원화', '달러', 'USD'];

  var AMOUNT_RE = /([0-9][0-9,\.]{2,})\s*원/;
  var TIME_RE = /(\d{1,2})\s*[:：]\s*(\d{2})/;
  var DATE_RE = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*(?:[\/.\-]?\s*)?$|(\d{1,2})\s*[\/.\-]\s*(\d{1,2})(?=\s|$|\D)/;

  /* ---------- 분류 키워드 (긴 키워드 우선) ---------- */
  var KEYWORDS = {
    '식비': ['김밥천국', '배달의민족', '쿠팡이츠', '이삭토스트', '롯데리아', '맥도날드', '버거킹', '파파존스', '도미노피자',
      '김치찌개', '삼겹살', '쌀국수', '마라탕', '칼국수', '냉면', '족발', '보쌈', '순대국', '국밥', '분식', '떡볶이', '도시락',
      '백반', '뷔페', '치킨', '교촌', '비비큐', 'BBQ', '피자', '초밥', '스시', '우동', '만두', '갈비', '구이', '식당', '반점',
      '요기요', '배민', '땡겨요', '한식', '중식', '일식', '양식', '고기', '국수', '찌개', '토스트', '샌드위치', '서브웨이', '식사'],
    '카페/간식': ['스타벅스', '투썸플레이스', '메가커피', '컴포즈커피', '베스킨라빈스', '파리바게뜨', '뚜레쥬르', '던킨',
      '크리스피크림', '아이스크림', '요거트', '폴바셋', '탐앤탐스', '할리스', '엔제리너스', '더벤티', '커피빈', '이디야',
      '설빙', '빙수', '공차', '제과', '베이커리', '디저트', '도넛', '카페', '커피', '빵'],
    '교통': ['카카오T', '카카오택시', 'GS칼텍스', 'SK에너지', 'S-OIL', '오일뱅크', '코레일', '공항철도', '하이패스', '주차장',
      '티머니', '캐시비', '따릉이', '킥보드', '쏘카', '그린카', '지하철', '버스', '택시', '주유', '주차', 'KTX', 'SRT', '우버'],
    '쇼핑/생활': ['마켓컬리', '홈플러스', '롯데마트', '이마트24', '세븐일레븐', '스마트스토어', '코스트코', '트레이더스',
      '올리브영', '무신사', '지그재그', '유니클로', '오피스디포', '알파문구', '다이소', '쿠팡', '이마트', 'GS25', 'CU',
      '편의점', '백화점', '11번가', 'G마켓', '옥션', '네이버', '컬리', '리빙', '문구', '마트', '슈퍼', '아이케어', 'SSG',
      'IKEA', '이케아', '롯데온'],
    '구독/통신': ['넷플릭스', '유튜브프리미엄', '유튜브', '유투브', '스포티파이', '지니뮤직', '쿠팡와우', '로켓와우', '쿠팡플레이',
      '디즈니플러스', '디즈니', '왓챠', '라프텔', '밀리의서재', '애플뮤직', '아이클라우드', 'iCloud', 'ChatGPT', '챗GPT',
      '오픈AI', 'OpenAI', '어도비', 'Adobe', '마이크로소프트', 'MS365', '넷플릭', '멜론', '티빙', '웨이브', '프리미엄',
      '알뜰폰', '유플러스', '클로바', '네이버플러스', '리디', '통신', 'SKT', 'KT', 'LGU', '구글', '애플'],
    '의료/건강': ['한의원', '피부과', '정형외과', '내과', '안과', '치과', '의원', '병원', '약국', '클리닉', '필라테스',
      '헬스장', '트레이너', '영양제', '건강', '검진', '요가', '헬스', '약', '짐']
  };

  var KEY_LIST = [];
  Object.keys(KEYWORDS).forEach(function (cat) {
    KEYWORDS[cat].forEach(function (kw) { KEY_LIST.push({ kw: kw, cat: cat }); });
  });
  KEY_LIST.sort(function (a, b) { return b.kw.length - a.kw.length; });

  function classify(merchant, raw) {
    var text = (merchant || '') + ' ' + (raw || '');
    var lower = text.toLowerCase();
    for (var i = 0; i < KEY_LIST.length; i++) {
      if (lower.indexOf(KEY_LIST[i].kw.toLowerCase()) !== -1) return KEY_LIST[i].cat;
    }
    return '기타';
  }

  /* ---------- 파서 ---------- */
  function stripBrackets(s) { return String(s || '').replace(/[\[\]]/g, ' '); }

  function findCard(text) {
    for (var i = 0; i < CARD_BRANDS.length; i++) {
      if (CARD_BRANDS[i].re.test(text)) return CARD_BRANDS[i].name;
    }
    return '';
  }

  function findAmount(text) {
    var m = AMOUNT_RE.exec(text);
    if (!m) {
      // "12500원" 처럼 쉼표 없는 경우, 또는 "12,500 원"
      var m2 = /([0-9][0-9,\.]{1,})\s*원/.exec(text);
      if (!m2) return null;
      m = m2;
    }
    var value = parseInt(String(m[1]).replace(/[,\.]/g, ''), 10);
    if (!value || value <= 0) return null;
    return { value: value, index: m.index, end: m.index + m[0].length };
  }

  function inferYear(month, day, now) {
    var y = now.getFullYear();
    var cand = new Date(y, month - 1, day, 23, 59);
    // 미래 날짜가 2일 이상 앞서면 지난해 결제로 본다
    if (cand.getTime() - now.getTime() > 2 * 86400000) y -= 1;
    return y;
  }

  function findDateTime(text, now) {
    var out = { date: null, time: null, lastIndex: -1 };
    var tm = null;
    var re = /(\d{1,2})\s*[:：]\s*(\d{2})/g;
    var m;
    while ((m = re.exec(text)) !== null) { tm = m; }
    if (tm) {
      out.time = { h: Number(tm[1]), min: Number(tm[2]) };
      out.lastIndex = tm.index + tm[0].length;
    }
    var dm = null;
    var dre = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})/g;
    while ((m = dre.exec(text)) !== null) {
      var mm = Number(m[1]);
      var dd = Number(m[2]);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) dm = m;
    }
    var ym = /(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/.exec(text);
    if (ym) {
      out.date = new Date(Number(ym[1]), Number(ym[2]) - 1, Number(ym[3]));
    } else if (dm) {
      out.date = new Date(inferYear(Number(dm[1]), Number(dm[2]), now), Number(dm[1]) - 1, Number(dm[2]));
    }
    return out;
  }

  function cleanMerchant(text) {
    var s = ' ' + text + ' ';
    s = s.replace(/\([^)]*\)/g, ' ');
    s = s.replace(/\d{1,2}\s*[:：]\s*\d{2}/g, ' ');
    s = s.replace(/\d{1,2}\s*[\/.\-]\s*\d{1,2}/g, ' ');
    s = s.replace(/\d{4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}/g, ' ');
    s = s.replace(/[0-9][0-9,\.]*\s*원/g, ' ');
    s = s.replace(/\d{4,}/g, ' ');
    s = s.replace(/[\[\]]/g, ' ');
    s = s.replace(/Web\s*발신|web발신/gi, ' ');
    STATUS_WORDS.forEach(function (w) {
      s = s.split(w).join(' ');
    });
    s = s.replace(/\b(승인|취소)\b/g, ' ');
    s = s.replace(/님/g, ' ');
    s = s.replace(/[,;:·•\-–—/\\|]+/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function parseRecord(raw, now) {
    now = now || new Date();
    var text = stripBrackets(raw);
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) return null;

    var amount = findAmount(text);
    if (!amount) return null;

    var card = findCard(text);
    var dt = findDateTime(text, now);

    // 가게명: 마지막 시각 뒤쪽을 우선, 없으면 금액 뒤쪽, 그래도 없으면 남은 토큰
    var merchant = '';
    if (dt.lastIndex >= 0 && dt.lastIndex < text.length) {
      merchant = cleanMerchant(text.slice(dt.lastIndex));
    }
    if (!merchant && amount.end < text.length) {
      merchant = cleanMerchant(text.slice(amount.end));
    }
    if (!merchant && amount.index > 0) {
      merchant = cleanMerchant(text.slice(0, amount.index));
    }
    if (!merchant) merchant = '가게 이름 없음';

    // 가게명에 카드사 이름이 섞여 있으면 걷어낸다
    CARD_BRANDS.forEach(function (b) {
      merchant = merchant.replace(new RegExp(b.name, 'g'), ' ');
      merchant = merchant.replace(new RegExp('^\\s*' + b.re.source + '\\s*', 'g'), ' ');
    });
    merchant = merchant.replace(/\s+/g, ' ').trim();
    if (!merchant) merchant = '가게 이름 없음';

    var canceled = /취소/.test(text);
    var ts = new Date(now.getTime());
    if (dt.date) {
      ts = new Date(dt.date.getFullYear(), dt.date.getMonth(), dt.date.getDate(),
        dt.time ? dt.time.h : 0, dt.time ? dt.time.min : 0);
    } else if (dt.time) {
      ts = new Date(now.getFullYear(), now.getMonth(), now.getDate(), dt.time.h, dt.time.min);
    }

    return {
      id: uid(),
      ts: ts.getTime(),
      merchant: merchant.slice(0, 40),
      amount: canceled ? -amount.value : amount.value,
      canceled: canceled,
      card: card || '카드',
      category: classify(merchant, text),
      raw: String(raw).slice(0, 200)
    };
  }

  function splitRecords(text) {
    var clean = String(text || '').replace(/\r/g, '');
    var chunks = clean.split(/\[?\s*Web\s*발신\s*\]?/gi);
    var records = [];
    chunks.forEach(function (chunk) {
      var lines = chunk.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;
      var withAmount = lines.filter(function (l) { return AMOUNT_RE.test(l); });
      if (withAmount.length <= 1) {
        var joined = lines.join(' ');
        if (AMOUNT_RE.test(joined)) records.push(joined);
      } else {
        lines.forEach(function (l) { if (AMOUNT_RE.test(l)) records.push(l); });
      }
    });
    return records;
  }

  function parseText(text, now) {
    var records = splitRecords(text);
    var parsed = [];
    var failed = 0;
    records.forEach(function (rec) {
      var one = parseRecord(rec, now);
      if (one) parsed.push(one); else failed += 1;
    });
    return { entries: parsed, failed: failed, records: records.length };
  }

  /* ---------- 상태 ---------- */
  var state = load();
  var uiMonth = monthKey(new Date());
  var search = '';

  function monthKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return { entries: [] };
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.entries)) return { entries: [] };
      var entries = d.entries.filter(function (e) { return e && e.id && e.ts; }).map(function (e) {
        return {
          id: String(e.id),
          ts: Number(e.ts) || Date.now(),
          merchant: String(e.merchant == null ? '가게 이름 없음' : e.merchant).slice(0, 40),
          amount: Number(e.amount) || 0,
          canceled: !!e.canceled,
          card: String(e.card == null ? '카드' : e.card).slice(0, 20),
          category: String(e.category == null ? '기타' : e.category).slice(0, 12),
          raw: String(e.raw == null ? '' : e.raw).slice(0, 200)
        };
      });
      return { entries: entries };
    } catch (e) { return { entries: [] }; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  /* ---------- 렌더 ---------- */
  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  function entriesForMonth(key) {
    return state.entries.filter(function (e) {
      var d = new Date(e.ts);
      return monthKey(d) === key;
    });
  }

  function renderSummary() {
    var parts = uiMonth.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    $('#monthLabel').textContent = y + '년 ' + m + '월';

    var list = entriesForMonth(uiMonth);
    var total = list.reduce(function (sum, e) { return sum + e.amount; }, 0);
    var spend = list.filter(function (e) { return e.amount > 0; });
    $('#monthTotal').textContent = fmt(total);
    $('#monthMeta').textContent = spend.length
      ? spend.length + '건 결제 · 하루 평균 ' + fmt(total / new Date(y, m, 0).getDate()) + '원'
      : '이 달 기록이 없어요';
    $('#entryCount').textContent = String(list.length);

    var byCat = {};
    list.forEach(function (e) {
      if (e.amount <= 0) return;
      byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    });
    var rows = Object.keys(byCat).map(function (c) { return { cat: c, sum: byCat[c] }; })
      .sort(function (a, b) { return b.sum - a.sum; });
    var max = rows.length ? rows[0].sum : 1;

    var bars = $('#bars');
    bars.textContent = '';
    rows.slice(0, 6).forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'bar-row';
      var top = document.createElement('div');
      top.className = 'bar-top';
      var nm = document.createElement('span'); nm.className = 'nm';
      nm.textContent = r.cat + ' ' + Math.round((r.sum / (rows.reduce(function (s, x) { return s + x.sum; }, 0) || 1)) * 100) + '%';
      var am = document.createElement('span'); am.className = 'am';
      am.textContent = fmt(r.sum) + '원';
      top.appendChild(nm); top.appendChild(am);
      var track = document.createElement('div'); track.className = 'bar-track';
      var fill = document.createElement('div'); fill.className = 'bar-fill';
      fill.style.width = Math.max(4, Math.round((r.sum / max) * 100)) + '%';
      track.appendChild(fill);
      row.appendChild(top);
      row.appendChild(track);
      bars.appendChild(row);
    });
  }

  function categorySelect(entry) {
    var sel = document.createElement('select');
    sel.className = 'cat-select';
    sel.setAttribute('data-act', 'category');
    sel.setAttribute('aria-label', '분류 바꾸기');
    var cats = CATEGORIES.slice();
    if (cats.indexOf(entry.category) === -1) cats.push(entry.category);
    cats.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      if (c === entry.category) o.selected = true;
      sel.appendChild(o);
    });
    var custom = document.createElement('option');
    custom.value = '__custom__';
    custom.textContent = '＋ 직접 입력';
    sel.appendChild(custom);
    return sel;
  }

  function renderLedger() {
    var wrap = $('#ledger');
    wrap.textContent = '';
    var q = search.trim().toLowerCase();

    var list = state.entries.slice();
    if (q) {
      list = list.filter(function (e) {
        return e.merchant.toLowerCase().indexOf(q) !== -1 ||
          e.category.toLowerCase().indexOf(q) !== -1 ||
          e.card.toLowerCase().indexOf(q) !== -1 ||
          String(e.amount).indexOf(q) !== -1;
      });
    } else {
      list = list.filter(function (e) { return monthKey(new Date(e.ts)) === uiMonth; });
    }
    list.sort(function (a, b) { return b.ts - a.ts; });

    var empty = $('#ledgerEmpty');
    empty.hidden = list.length > 0;
    $('#searchHint').hidden = !q;
    if (q) empty.firstElementChild.innerHTML = '찾는 내역이 없어요.';

    var byDate = {};
    list.forEach(function (e) {
      var d = new Date(e.ts);
      var key = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push(e);
    });
    var keys = Object.keys(byDate).sort().reverse();

    keys.forEach(function (k) {
      var d = new Date(byDate[k][0].ts);
      var group = document.createElement('div');
      group.className = 'group';
      var head = document.createElement('div');
      head.className = 'group-head';
      var left = document.createElement('span');
      left.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
      var right = document.createElement('span');
      right.className = 'sm';
      var dayTotal = byDate[k].reduce(function (s, e) { return s + e.amount; }, 0);
      right.textContent = fmt(dayTotal) + '원';
      head.appendChild(left); head.appendChild(right);
      group.appendChild(head);

      var ul = document.createElement('ul');
      byDate[k].forEach(function (e) {
        var d2 = new Date(e.ts);
        var li = document.createElement('li');
        li.className = 'row';
        li.setAttribute('data-id', e.id);

        var main = document.createElement('div');
        main.className = 'row-main';
        var nm = document.createElement('div');
        nm.className = 'row-name';
        nm.textContent = e.merchant;
        var sub = document.createElement('div');
        sub.className = 'row-sub';
        var t = document.createElement('span');
        t.textContent = pad2(d2.getHours()) + ':' + pad2(d2.getMinutes());
        var dot1 = document.createElement('span'); dot1.className = 'dot'; dot1.textContent = '·';
        var card = document.createElement('span');
        card.textContent = e.card;
        sub.appendChild(t); sub.appendChild(dot1); sub.appendChild(card);
        if (e.canceled) {
          var b = document.createElement('span');
          b.className = 'dot'; b.textContent = '·';
          var c = document.createElement('span');
          c.textContent = '취소';
          sub.appendChild(b); sub.appendChild(c);
        }
        main.appendChild(nm);
        main.appendChild(sub);

        var right2 = document.createElement('div');
        right2.className = 'row-right';
        var am = document.createElement('span');
        am.className = 'row-amount' + (e.amount < 0 ? ' neg' : '');
        am.textContent = (e.amount < 0 ? '-' : '') + fmt(Math.abs(e.amount)) + '원';
        right2.appendChild(am);
        right2.appendChild(categorySelect(e));

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'delbtn';
        del.setAttribute('data-act', 'delete');
        del.setAttribute('aria-label', e.merchant + ' 내역 삭제');
        del.textContent = '✕';

        li.appendChild(main);
        li.appendChild(right2);
        li.appendChild(del);
        ul.appendChild(li);
      });
      group.appendChild(ul);
      wrap.appendChild(group);
    });
  }

  function renderAll() {
    renderSummary();
    renderLedger();
  }

  /* ---------- 이벤트 ---------- */
  $('#parseBtn').addEventListener('click', function () {
    var text = $('#pasteBox').value;
    if (!text.trim()) { toast('결제 문자를 붙여 넣어 주세요.'); $('#pasteBox').focus(); return; }
    var res = parseText(text, new Date());
    if (!res.entries.length) {
      toast('금액(예: 12,500원)이 들어간 결제 문자를 찾지 못했어요.');
      return;
    }
    var added = 0;
    var dup = 0;
    res.entries.forEach(function (e) {
      var exists = state.entries.some(function (x) {
        return x.raw === e.raw && x.amount === e.amount && Math.abs(x.ts - e.ts) < 60000 && x.merchant === e.merchant;
      });
      if (exists) { dup += 1; return; }
      state.entries.push(e);
      added += 1;
    });
    save();
    renderAll();
    if (added) {
      $('#pasteBox').value = '';
      uiMonth = monthKey(new Date(res.entries[0].ts));
      renderAll();
      var msg = added + '건을 가계부에 담았어요.';
      if (dup) msg += ' (이미 있는 ' + dup + '건은 건너뜀)';
      toast(msg);
    } else {
      toast('이미 담긴 문자예요. 새로 추가된 건이 없어요.');
    }
  });

  $('#clearPaste').addEventListener('click', function () {
    $('#pasteBox').value = '';
    $('#pasteBox').focus();
  });

  $('#prevMonth').addEventListener('click', function () {
    var p = uiMonth.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 2, 1);
    uiMonth = monthKey(d);
    renderAll();
  });
  $('#nextMonth').addEventListener('click', function () {
    var p = uiMonth.split('-');
    var d = new Date(Number(p[0]), Number(p[1]), 1);
    uiMonth = monthKey(d);
    renderAll();
  });
  $('#todayBtn').addEventListener('click', function () {
    uiMonth = monthKey(new Date());
    search = '';
    $('#searchInput').value = '';
    renderAll();
  });

  $('#searchInput').addEventListener('input', function (e) {
    search = e.target.value;
    renderLedger();
  });

  $('#ledger').addEventListener('change', function (e) {
    var sel = e.target.closest('[data-act="category"]');
    if (!sel) return;
    var row = sel.closest('.row');
    var id = row ? row.getAttribute('data-id') : null;
    var entry = state.entries.find(function (x) { return x.id === id; });
    if (!entry) return;
    var value = sel.value;
    if (value === '__custom__') {
      var input = window.prompt('분류 이름을 적어 주세요 (예: 반려동물)', entry.category);
      var name = (input || '').trim().slice(0, 12);
      if (!name) { sel.value = entry.category; return; }
      entry.category = name;
    } else {
      entry.category = value;
    }
    save();
    renderAll();
  });

  $('#ledger').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act="delete"]');
    if (!btn) return;
    var row = btn.closest('.row');
    var id = row ? row.getAttribute('data-id') : null;
    var entry = state.entries.find(function (x) { return x.id === id; });
    if (!entry) return;
    if (!window.confirm(entry.merchant + ' ' + fmt(entry.amount) + '원 내역을 지울까요?')) return;
    state.entries = state.entries.filter(function (x) { return x.id !== id; });
    save();
    renderAll();
    toast('지웠어요.');
  });

  renderAll();

  /* 테스트용 노출 */
  window.__ledger = {
    parseText: parseText,
    parseRecord: parseRecord,
    classify: classify,
    state: function () { return state; }
  };

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
