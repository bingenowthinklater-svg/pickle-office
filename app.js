/* =========================================================================
   피클 합동 비서실 · app.js
   -------------------------------------------------------------------------
   - 오피스 맵 / 회의실 / 작업실 세 공간
   - Firebase Realtime Database(v10 모듈 SDK)로 실시간 동기화
   - 설정이 비어 있으면 "미리보기 모드"로 이 브라우저에서만 동작
   빌드 도구 없이 그대로 동작하는 순수 스크립트입니다.
   ========================================================================= */

(function () {
  'use strict';

  /* =====================================================================
     1. 상수
     ===================================================================== */

  var FIREBASE_VERSION = '10.14.1';
  var APP_URL = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/firebase-app.js';
  var DATABASE_URL = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/firebase-database.js';

  var PROFILE_KEY = 'pickle-office.profile.v1';
  var CLIENT_KEY = 'pickle-office.client.v1';
  var HEARTBEAT_MS = 30000;
  var STALE_MS = 120000;
  var MAX_MESSAGE = 1000;

  var COLORS = ['#e8743b', '#e0a63c', '#8fae6a', '#4fa39a', '#6c8fd6', '#9b7ede', '#e57a9e', '#7d8a97'];
  var ICONS = ['ㅍ', 'ㄱ', 'ㄴ', 'ㄷ', 'ㅁ', 'ㅇ', 'ㅅ', 'ㅈ', 'ㅋ', 'ㅌ', 'ㅎ', '🐣', '🧸', '🐱', '🐳', '🌱', '🍋', '⭐'];

  var ROOMS = {
    lobby: { key: 'lobby', label: '로비', emoji: '🛋️', tag: '오피스 맵', view: 'map' },
    meeting: { key: 'meeting', label: '회의실', emoji: '🗓️', tag: '대화 · 메모', view: 'meeting' },
    work: { key: 'work', label: '작업실', emoji: '🛠️', tag: '할 일 · 자료', view: 'work' }
  };
  var ROOM_KEYS = ['lobby', 'meeting', 'work'];
  var VIEW_ROOM = { map: 'lobby', meeting: 'meeting', work: 'work' };
  var ROOM_VIEW = { lobby: 'map', meeting: 'meeting', work: 'work' };

  var STATUSES = [
    { key: 'todo', label: '할 일' },
    { key: 'doing', label: '진행 중' },
    { key: 'done', label: '완료' }
  ];
  var STATUS_FLOW = ['todo', 'doing', 'done'];

  var PREVIEW_KEYS = {
    presence: 'pickle-office.preview.presence.v1',
    messages: 'pickle-office.preview.messages.v1',
    notes: 'pickle-office.preview.notes.v1',
    tasks: 'pickle-office.preview.tasks.v1',
    resources: 'pickle-office.preview.resources.v1'
  };

  var DEMO_PEOPLE = [
    { clientId: 'demo-minji', name: '민지', icon: 'ㄱ', color: '#8fae6a', status: '자료 조사 중', room: 'work' },
    { clientId: 'demo-doyun', name: '도윤', icon: 'ㄴ', color: '#6c8fd6', status: '회의 준비 중', room: 'meeting' },
    { clientId: 'demo-hana', name: '하나', icon: 'ㅎ', color: '#e57a9e', status: '잠깐 커피 타임', room: 'lobby' }
  ];

  var ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  var TIME_FORMAT = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  var DAY_FORMAT = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });

  /* =====================================================================
     2. 작은 도구들
     ===================================================================== */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ESCAPE_MAP[ch];
    });
  }

  function safeColor(color) {
    return /^#[0-9a-f]{6}$/i.test(String(color || '')) ? String(color) : COLORS[0];
  }

  function safeIcon(icon) {
    var value = String(icon == null ? '' : icon).trim();
    if (!value) return 'ㅍ';
    return Array.from(value).slice(0, 2).join('');
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return TIME_FORMAT.format(new Date(ts));
    } catch (err) {
      return '';
    }
  }

  function formatDay(ts) {
    if (!ts) return '';
    try {
      return DAY_FORMAT.format(new Date(ts));
    } catch (err) {
      return '';
    }
  }

  function dayKey(ts) {
    var date = new Date(ts || 0);
    return date.getFullYear() + '-' + (date.getMonth() + 1) + '-' + date.getDate();
  }

  function timeAgo(ts) {
    if (!ts) return '';
    var diff = Math.max(0, Date.now() - Number(ts));
    var minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '방금';
    if (minutes < 60) return minutes + '분 전';
    var hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + '시간 전';
    var days = Math.floor(hours / 24);
    if (days < 7) return days + '일 전';
    try {
      return new Date(ts).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
    } catch (err) {
      return '';
    }
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait);
    };
  }

  var memoryStore = {};

  function readStorage(key) {
    if (Object.prototype.hasOwnProperty.call(memoryStore, key)) return memoryStore[key];
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (err) {
      /* 저장소가 막힌 브라우저에서는 이번 탭에서만 기억합니다. */
      memoryStore[key] = value;
    }
  }

  function readJSON(key, fallback) {
    try {
      var raw = readStorage(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (err) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      writeStorage(key, JSON.stringify(value));
    } catch (err) {
      console.warn('[pickle-office] 저장하지 못했어요', err);
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  }

  function normalizeUrl(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
      if (!/^[\w-]+(\.[\w-]+)+/.test(value)) return '';
      value = 'https://' + value;
    }
    try {
      var parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch (err) {
      return '';
    }
  }

  function safeUrl(raw) {
    var value = String(raw || '').trim();
    if (!/^https?:\/\//i.test(value)) return '';
    try {
      var parsed = new URL(value);
      return parsed.href;
    } catch (err) {
      return '';
    }
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (err) {
      return '';
    }
  }

  function describeError(error) {
    if (!error) return '알 수 없는 오류';
    if (error.message) return String(error.message).slice(0, 160);
    return String(error).slice(0, 160);
  }

  /* =====================================================================
     3. 상태
     ===================================================================== */

  function viewFromHash() {
    var hash = String(location.hash || '').replace('#', '');
    return VIEW_ROOM[hash] ? hash : 'map';
  }

  function loadProfile() {
    var saved = readJSON(PROFILE_KEY, null);
    if (saved && typeof saved === 'object') {
      return {
        name: String(saved.name || '').slice(0, 16),
        icon: safeIcon(saved.icon),
        color: safeColor(saved.color),
        status: String(saved.status || '').slice(0, 40)
      };
    }
    return { name: '', icon: 'ㅍ', color: COLORS[0], status: '' };
  }

  function getClientId() {
    var id = readStorage(CLIENT_KEY);
    if (!id) {
      id = 'c-' + uid();
      writeStorage(CLIENT_KEY, id);
    }
    return id;
  }

  var state = {
    mode: 'boot',           // boot | firebase | preview
    connection: 'connecting',
    profile: loadProfile(),
    view: viewFromHash(),
    clientId: getClientId(),
    people: {},
    messages: [],
    notes: { text: '', by: '', updatedAt: 0 },
    tasks: [],
    resources: [],
    backend: null,
    unsubs: [],
    heartbeat: null,
    scrollChat: false,
    draft: null,
    errorShown: false
  };

  /* =====================================================================
     4. 데이터 변환 (Firebase 값 ↔ 화면 데이터)
     ===================================================================== */

  function normalizeNotes(value) {
    if (value == null) return { text: '', by: '', updatedAt: 0 };
    if (typeof value === 'string') return { text: value, by: '', updatedAt: 0 };
    if (typeof value === 'object') {
      return {
        text: String(value.text || ''),
        by: String(value.by || ''),
        updatedAt: Number(value.updatedAt) || 0
      };
    }
    return { text: '', by: '', updatedAt: 0 };
  }

  function mapMessages(value) {
    var result = [];
    if (!value || typeof value !== 'object') return result;
    Object.keys(value).forEach(function (key) {
      var item = value[key];
      if (!item || typeof item !== 'object') return;
      result.push({
        id: key,
        clientId: String(item.clientId || ''),
        name: String(item.name || '이름 없는 피클'),
        icon: safeIcon(item.icon),
        color: safeColor(item.color),
        text: String(item.text || ''),
        createdAt: Number(item.createdAt) || 0
      });
    });
    result.sort(function (a, b) { return a.createdAt - b.createdAt; });
    return result;
  }

  function mapTasks(value) {
    var result = [];
    if (!value || typeof value !== 'object') return result;
    Object.keys(value).forEach(function (key) {
      var item = value[key];
      if (!item || typeof item !== 'object') return;
      var status = STATUS_FLOW.indexOf(item.status) >= 0 ? item.status : 'todo';
      result.push({
        id: key,
        title: String(item.title || ''),
        assignee: String(item.assignee || ''),
        status: status,
        createdBy: String(item.createdBy || ''),
        createdAt: Number(item.createdAt) || 0,
        updatedAt: Number(item.updatedAt) || Number(item.createdAt) || 0
      });
    });
    result.sort(function (a, b) { return a.createdAt - b.createdAt; });
    return result;
  }

  function mapResources(value) {
    var result = [];
    if (!value || typeof value !== 'object') return result;
    Object.keys(value).forEach(function (key) {
      var item = value[key];
      if (!item || typeof item !== 'object') return;
      var url = safeUrl(item.url);
      if (!url) return;
      result.push({
        id: key,
        title: String(item.title || ''),
        url: url,
        createdBy: String(item.createdBy || ''),
        createdAt: Number(item.createdAt) || 0
      });
    });
    result.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return result;
  }

  /* =====================================================================
     5. 백엔드: Firebase Realtime Database
     ===================================================================== */

  async function createFirebaseBackend(config) {
    var appModule = await import(APP_URL);
    var dbModule = await import(DATABASE_URL);

    var app = appModule.initializeApp(config);
    var db = dbModule.getDatabase(app);
    var unsubs = [];

    function listen(target, callback, label) {
      var unsubscribe = dbModule.onValue(target, callback, function (error) {
        console.error('[pickle-office:' + label + ']', error);
        onBackendError(error);
      });
      unsubs.push(unsubscribe);
      return unsubscribe;
    }

    return {
      kind: 'firebase',

      onConnection: function (callback) {
        return listen(dbModule.ref(db, '.info/connected'), function (snapshot) {
          callback(snapshot.val() === true);
        }, '.info/connected');
      },

      join: function (clientId, data) {
        var presenceRef = dbModule.ref(db, 'presence/' + clientId);
        return dbModule.onDisconnect(presenceRef).remove().then(function () {
          return dbModule.set(presenceRef, data);
        });
      },

      setPresence: function (clientId, data) {
        return dbModule.set(dbModule.ref(db, 'presence/' + clientId), data);
      },

      leave: function (clientId) {
        var presenceRef = dbModule.ref(db, 'presence/' + clientId);
        try {
          dbModule.onDisconnect(presenceRef).cancel();
        } catch (err) {
          /* 무시 */
        }
        return dbModule.remove(presenceRef).catch(function () {});
      },

      onPresence: function (callback) {
        return listen(dbModule.ref(db, 'presence'), function (snapshot) {
          callback(snapshot.val() || {});
        }, 'presence');
      },

      onMessages: function (callback) {
        var target = dbModule.query(dbModule.ref(db, 'messages'), dbModule.limitToLast(200));
        return listen(target, function (snapshot) {
          callback(mapMessages(snapshot.val()));
        }, 'messages');
      },

      sendMessage: function (message) {
        return dbModule.push(dbModule.ref(db, 'messages'), message);
      },

      onNotes: function (callback) {
        return listen(dbModule.ref(db, 'meeting/notes'), function (snapshot) {
          callback(normalizeNotes(snapshot.val()));
        }, 'meeting/notes');
      },

      saveNotes: function (text, by) {
        return dbModule.set(dbModule.ref(db, 'meeting/notes'), {
          text: text,
          by: by,
          updatedAt: Date.now()
        });
      },

      onTasks: function (callback) {
        return listen(dbModule.ref(db, 'tasks'), function (snapshot) {
          callback(mapTasks(snapshot.val()));
        }, 'tasks');
      },

      addTask: function (task) {
        var now = Date.now();
        return dbModule.push(dbModule.ref(db, 'tasks'), Object.assign({}, task, {
          createdAt: now,
          updatedAt: now
        }));
      },

      updateTask: function (id, patch) {
        return dbModule.update(dbModule.ref(db, 'tasks/' + id), Object.assign({}, patch, {
          updatedAt: Date.now()
        }));
      },

      deleteTask: function (id) {
        return dbModule.remove(dbModule.ref(db, 'tasks/' + id));
      },

      onResources: function (callback) {
        return listen(dbModule.ref(db, 'resources'), function (snapshot) {
          callback(mapResources(snapshot.val()));
        }, 'resources');
      },

      addResource: function (resource) {
        return dbModule.push(dbModule.ref(db, 'resources'), Object.assign({}, resource, {
          createdAt: Date.now()
        }));
      },

      deleteResource: function (id) {
        return dbModule.remove(dbModule.ref(db, 'resources/' + id));
      },

      dispose: function () {
        unsubs.forEach(function (unsubscribe) {
          try { unsubscribe(); } catch (err) { /* 무시 */ }
        });
        unsubs = [];
      }
    };
  }

  /* =====================================================================
     6. 백엔드: 미리보기(로컬 저장소)
     ---------------------------------------------------------------------
     Firebase 설정 전에도 화면과 조작을 그대로 둘러볼 수 있게 합니다.
     같은 브라우저의 다른 탭과는 storage 이벤트로 동기화됩니다.
     ===================================================================== */

  function demoPresence() {
    var now = Date.now();
    var result = {};
    DEMO_PEOPLE.forEach(function (person) {
      result[person.clientId] = {
        name: person.name,
        icon: person.icon,
        color: person.color,
        status: person.status,
        room: person.room,
        updatedAt: now,
        demo: true
      };
    });
    return result;
  }

  function withDemo(presence) {
    var result = {};
    if (presence && typeof presence === 'object') {
      Object.keys(presence).forEach(function (key) {
        result[key] = presence[key];
      });
    }
    var demo = demoPresence();
    Object.keys(demo).forEach(function (key) {
      if (!result[key]) result[key] = demo[key];
    });
    return result;
  }

  function createLocalBackend() {
    var listeners = { presence: [], messages: [], notes: [], tasks: [], resources: [] };
    var storageHandler = null;

    function read(key, fallback) {
      var value = readJSON(key, null);
      return value == null ? fallback : value;
    }

    function write(key, value) {
      writeJSON(key, value);
    }

    function emit(type, payload) {
      listeners[type].forEach(function (fn) {
        try {
          fn(payload);
        } catch (err) {
          console.error(err);
        }
      });
    }

    function notify(type) {
      if (type === 'presence') emit('presence', withDemo(read(PREVIEW_KEYS.presence, {})));
      else if (type === 'messages') emit('messages', mapMessages(read(PREVIEW_KEYS.messages, {})));
      else if (type === 'notes') emit('notes', normalizeNotes(read(PREVIEW_KEYS.notes, null)));
      else if (type === 'tasks') emit('tasks', mapTasks(read(PREVIEW_KEYS.tasks, {})));
      else if (type === 'resources') emit('resources', mapResources(read(PREVIEW_KEYS.resources, {})));
    }

    function subscribe(type, callback, initial) {
      listeners[type].push(callback);
      try {
        callback(initial);
      } catch (err) {
        console.error(err);
      }
      return function () {
        var index = listeners[type].indexOf(callback);
        if (index >= 0) listeners[type].splice(index, 1);
      };
    }

    function seed() {
      var now = Date.now();

      if (read(PREVIEW_KEYS.notes, null) == null) {
        write(PREVIEW_KEYS.notes, {
          text: '이번 주 합동 회의 안건\n\n1. 각자 맡은 일 공유하기\n2. 새로 생긴 자료 링크 정리\n3. 다음 주 오피스 시간 맞추기\n\n- 회의는 30분 안에 끝내기\n- 결정된 건 작업실 보드에 바로 올리기',
          by: '도윤',
          updatedAt: now - 25 * 60 * 1000
        });
      }

      if (read(PREVIEW_KEYS.messages, null) == null) {
        var messages = {};
        messages['demo-m3'] = {
          clientId: 'demo-hana', name: '하나', icon: 'ㅎ', color: '#e57a9e',
          text: '다들 안녕하세요! 새 합동 비서실 잘 열렸네요 🎉', createdAt: now - 58 * 60 * 1000
        };
        messages['demo-m2'] = {
          clientId: 'demo-minji', name: '민지', icon: 'ㄱ', color: '#8fae6a',
          text: '오피스 맵에서 방을 누르면 캐릭터가 이동하는 거 너무 귀여워요.', createdAt: now - 41 * 60 * 1000
        };
        messages['demo-m1'] = {
          clientId: 'demo-doyun', name: '도윤', icon: 'ㄴ', color: '#6c8fd6',
          text: '회의실 공유 메모에 이번 주 안건 적어 뒀어요. 작업실 보드도 같이 볼까요?', createdAt: now - 17 * 60 * 1000
        };
        write(PREVIEW_KEYS.messages, messages);
      }

      if (read(PREVIEW_KEYS.tasks, null) == null) {
        var tasks = {};
        tasks['demo-t1'] = {
          title: '이번 주 합동 회의 안건 정리', assignee: '하나', status: 'doing',
          createdBy: '하나', createdAt: now - 3 * 60 * 60 * 1000
        };
        tasks['demo-t2'] = {
          title: '공유 링크 목록 정리하기', assignee: '민지', status: 'todo',
          createdBy: '민지', createdAt: now - 2 * 60 * 60 * 1000
        };
        tasks['demo-t3'] = {
          title: '오피스 맵 캐릭터 색 정하기', assignee: '도윤', status: 'done',
          createdBy: '도윤', createdAt: now - 26 * 60 * 60 * 1000
        };
        tasks['demo-t4'] = {
          title: '다음 주 오피스 시간 맞추기', assignee: '', status: 'todo',
          createdBy: '도윤', createdAt: now - 30 * 60 * 1000
        };
        write(PREVIEW_KEYS.tasks, tasks);
      }

      if (read(PREVIEW_KEYS.resources, null) == null) {
        var resources = {};
        resources['demo-r1'] = {
          title: 'Firebase Realtime Database 문서',
          url: 'https://firebase.google.com/docs/database',
          createdBy: '민지', createdAt: now - 5 * 60 * 60 * 1000
        };
        resources['demo-r2'] = {
          title: 'GitHub Pages 사용법',
          url: 'https://docs.github.com/ko/pages',
          createdBy: '도윤', createdAt: now - 4 * 60 * 60 * 1000
        };
        write(PREVIEW_KEYS.resources, resources);
      }
    }

    storageHandler = function (event) {
      if (!event.key) return;
      var type = null;
      Object.keys(PREVIEW_KEYS).forEach(function (key) {
        if (PREVIEW_KEYS[key] === event.key) type = key;
      });
      if (type) notify(type);
    };
    window.addEventListener('storage', storageHandler);

    return {
      kind: 'preview',
      seed: seed,

      join: function (clientId, data) {
        var presence = read(PREVIEW_KEYS.presence, {});
        presence[clientId] = data;
        write(PREVIEW_KEYS.presence, presence);
        notify('presence');
        return Promise.resolve();
      },

      setPresence: function (clientId, data) {
        var presence = read(PREVIEW_KEYS.presence, {});
        presence[clientId] = data;
        write(PREVIEW_KEYS.presence, presence);
        notify('presence');
        return Promise.resolve();
      },

      leave: function (clientId) {
        var presence = read(PREVIEW_KEYS.presence, {});
        if (presence[clientId]) {
          delete presence[clientId];
          write(PREVIEW_KEYS.presence, presence);
        }
        notify('presence');
        return Promise.resolve();
      },

      onPresence: function (callback) {
        return subscribe('presence', callback, withDemo(read(PREVIEW_KEYS.presence, {})));
      },

      onMessages: function (callback) {
        return subscribe('messages', callback, mapMessages(read(PREVIEW_KEYS.messages, {})));
      },

      sendMessage: function (message) {
        var messages = read(PREVIEW_KEYS.messages, {});
        messages['m-' + uid()] = Object.assign({}, message, { createdAt: Date.now() });
        write(PREVIEW_KEYS.messages, messages);
        notify('messages');
        return Promise.resolve();
      },

      onNotes: function (callback) {
        return subscribe('notes', callback, normalizeNotes(read(PREVIEW_KEYS.notes, null)));
      },

      saveNotes: function (text, by) {
        write(PREVIEW_KEYS.notes, { text: text, by: by, updatedAt: Date.now() });
        notify('notes');
        return Promise.resolve();
      },

      onTasks: function (callback) {
        return subscribe('tasks', callback, mapTasks(read(PREVIEW_KEYS.tasks, {})));
      },

      addTask: function (task) {
        var tasks = read(PREVIEW_KEYS.tasks, {});
        var now = Date.now();
        tasks['t-' + uid()] = Object.assign({}, task, { createdAt: now, updatedAt: now });
        write(PREVIEW_KEYS.tasks, tasks);
        notify('tasks');
        return Promise.resolve();
      },

      updateTask: function (id, patch) {
        var tasks = read(PREVIEW_KEYS.tasks, {});
        if (tasks[id]) {
          tasks[id] = Object.assign({}, tasks[id], patch, { updatedAt: Date.now() });
          write(PREVIEW_KEYS.tasks, tasks);
          notify('tasks');
        }
        return Promise.resolve();
      },

      deleteTask: function (id) {
        var tasks = read(PREVIEW_KEYS.tasks, {});
        if (tasks[id]) {
          delete tasks[id];
          write(PREVIEW_KEYS.tasks, tasks);
          notify('tasks');
        }
        return Promise.resolve();
      },

      onResources: function (callback) {
        return subscribe('resources', callback, mapResources(read(PREVIEW_KEYS.resources, {})));
      },

      addResource: function (resource) {
        var resources = read(PREVIEW_KEYS.resources, {});
        resources['r-' + uid()] = Object.assign({}, resource, { createdAt: Date.now() });
        write(PREVIEW_KEYS.resources, resources);
        notify('resources');
        return Promise.resolve();
      },

      deleteResource: function (id) {
        var resources = read(PREVIEW_KEYS.resources, {});
        if (resources[id]) {
          delete resources[id];
          write(PREVIEW_KEYS.resources, resources);
          notify('resources');
        }
        return Promise.resolve();
      },

      dispose: function () {
        if (storageHandler) window.removeEventListener('storage', storageHandler);
        Object.keys(listeners).forEach(function (key) { listeners[key] = []; });
      }
    };
  }

  /* =====================================================================
     7. 연결 · 시작
     ===================================================================== */

  function isConfigured(config) {
    if (!config || typeof config !== 'object') return false;
    var required = ['apiKey', 'databaseURL', 'projectId'];
    return required.every(function (key) {
      var value = String(config[key] || '').trim();
      return value.length > 0 && !/your|example|xxxx|placeholder/i.test(value);
    });
  }

  function presencePayload() {
    var profile = state.profile;
    var office = window.PickleOffice;
    var pos = office && office.position ? office.position() : null;
    var payload = {
      name: profile.name || '새 피클',
      icon: safeIcon(profile.icon),
      color: safeColor(profile.color),
      status: profile.status || (profile.name ? '' : '프로필을 설정해 주세요'),
      room: pos && ROOMS[pos.room] ? pos.room : (VIEW_ROOM[state.view] || 'lobby'),
      updatedAt: Date.now()
    };
    if (pos) {
      payload.x = Math.round(pos.x);
      payload.y = Math.round(pos.y);
      if (pos.seat != null) payload.seat = pos.seat;
    }
    return payload;
  }

  function syncPresence() {
    if (!state.backend) return Promise.resolve();
    return Promise.resolve(state.backend.setPresence(state.clientId, presencePayload()));
  }

  function startHeartbeat() {
    if (state.heartbeat) clearInterval(state.heartbeat);
    state.heartbeat = setInterval(function () {
      syncPresence().catch(function (err) { console.warn('[pickle-office] heartbeat', err); });
    }, HEARTBEAT_MS);
  }

  function setConnection(connection) {
    state.connection = connection;
    var labels = {
      connecting: '연결 중…',
      online: '실시간 연결됨',
      offline: '오프라인',
      preview: '미리보기 모드',
      error: '연결 오류'
    };
    var pill = $('#conn-pill');
    if (pill) pill.setAttribute('data-state', connection);
    var text = $('#conn-text');
    if (text) text.textContent = labels[connection] || connection;
  }

  function showBanner(title, text) {
    var banner = $('#banner');
    if (!banner) return;
    $('#banner-title').textContent = title;
    $('#banner-text').textContent = text;
    banner.hidden = false;
  }

  function hideBanner() {
    var banner = $('#banner');
    if (banner) banner.hidden = true;
  }

  function renderFootNote() {
    var note = $('#foot-note');
    if (!note) return;
    if (state.mode === 'firebase') {
      note.textContent = '실시간 데이터 · Firebase Realtime Database';
    } else if (state.mode === 'preview') {
      note.textContent = '미리보기 · 이 브라우저에만 저장됩니다';
    } else {
      note.textContent = '연결 준비 중…';
    }
  }

  function onBackendError(error) {
    var code = error && error.code ? String(error.code) : '';
    var message = error && error.message ? String(error.message) : String(error || '');
    console.error('[pickle-office]', error);

    if (state.errorShown) return;
    state.errorShown = true;

    if (code === 'PERMISSION_DENIED' || /permission/i.test(message)) {
      setConnection('error');
      showBanner(
        '데이터베이스 권한을 확인해 주세요',
        'Firebase Realtime Database 규칙이 읽기/쓰기를 막고 있어요. 콘솔의 규칙에서 예시 규칙을 적용한 뒤 새로 고쳐 주세요.'
      );
    } else {
      setConnection('error');
      showBanner('연결에 문제가 있어요', message || '잠시 후 다시 연결해 보세요.');
    }
  }

  function unwireBackend() {
    state.unsubs.forEach(function (unsubscribe) {
      try { unsubscribe(); } catch (err) { /* 무시 */ }
    });
    state.unsubs = [];
  }

  function wireBackend() {
    unwireBackend();
    var backend = state.backend;
    if (!backend) return;

    state.unsubs.push(backend.onPresence(function (people) {
      state.people = people && typeof people === 'object' ? people : {};
      renderMap();
      renderRoomPeople();
      renderAssigneeList();
    }));

    state.unsubs.push(backend.onMessages(function (messages) {
      state.messages = Array.isArray(messages) ? messages : [];
      renderMessages();
    }));

    state.unsubs.push(backend.onNotes(function (notes) {
      applyNotes(notes);
    }));

    state.unsubs.push(backend.onTasks(function (tasks) {
      state.tasks = Array.isArray(tasks) ? tasks : [];
      renderTasks();
    }));

    state.unsubs.push(backend.onResources(function (resources) {
      state.resources = Array.isArray(resources) ? resources : [];
      renderResources();
    }));

    if (state.mode === 'firebase' && backend.onConnection) {
      state.unsubs.push(backend.onConnection(function (connected) {
        setConnection(connected ? 'online' : 'offline');
        if (connected && state.backend) {
          state.backend.join(state.clientId, presencePayload()).catch(onBackendError);
        }
      }));
    }
  }

  function startPreview(reason) {
    if (state.backend && state.backend.dispose) {
      try { state.backend.dispose(); } catch (err) { /* 무시 */ }
    }
    unwireBackend();

    state.mode = 'preview';
    var backend = createLocalBackend();
    backend.seed();
    state.backend = backend;
    if (window.PickleOffice) window.PickleOffice.setPreview(true);

    wireBackend();
    backend.join(state.clientId, presencePayload()).catch(function () {});
    setConnection('preview');
    showBanner('미리보기 모드 · 이 브라우저에만 저장돼요', reason);
    startHeartbeat();
    renderFootNote();
    renderAll();
  }

  async function connectFirebase() {
    setConnection('connecting');
    hideBanner();

    var backend = null;
    try {
      backend = await createFirebaseBackend(window.firebaseConfig || {});
    } catch (error) {
      console.error('[pickle-office] firebase init failed', error);
      startPreview('Firebase 설정에 문제가 있어 미리보기로 열었습니다. firebase-config.js의 값을 확인해 주세요.');
      return;
    }

    state.backend = backend;
    state.mode = 'firebase';
    state.errorShown = false;
    if (window.PickleOffice) window.PickleOffice.setPreview(false);

    wireBackend();
    startHeartbeat();
    renderFootNote();

    backend.join(state.clientId, presencePayload()).catch(onBackendError);
    setConnection('connecting');

    /* 네트워크가 막혀 .info/connected 가 오지 않는 경우에도 멈춘 표시를 남기지 않습니다. */
    setTimeout(function () {
      if (state.mode === 'firebase' && state.connection === 'connecting') {
        setConnection('offline');
      }
    }, 15000);

    renderAll();
  }

  /* =====================================================================
     8. 화면 그리기
     ===================================================================== */

  function renderChrome() {
    var profile = state.profile;
    var named = Boolean(profile.name);
    var avatar = $('#top-avatar');
    if (avatar) {
      avatar.textContent = safeIcon(profile.icon);
      avatar.style.setProperty('--c', safeColor(profile.color));
    }
    var nameNode = $('#top-name');
    if (nameNode) nameNode.textContent = named ? profile.name : '프로필 설정';
    var statusNode = $('#top-status');
    if (statusNode) {
      statusNode.textContent = named
        ? (profile.status || '상태 메시지를 남겨 보세요')
        : '나를 소개해 주세요';
    }
    renderFootNote();
  }

  function renderAll() {
    renderChrome();
    renderMap();
    renderRoomPeople();
    renderMessages();
    renderTasks();
    renderResources();
    renderNotesMeta();
    renderAssigneeList();
    renderFootNote();
    updateNotesStateForMode();
  }

  function livePeople() {
    var now = Date.now();
    var list = [];
    Object.keys(state.people).forEach(function (id) {
      var person = state.people[id];
      if (!person || typeof person !== 'object') return;
      var updatedAt = Number(person.updatedAt) || 0;
      if (now - updatedAt > STALE_MS) return;
      list.push({
        id: id,
        name: String(person.name || '이름 없는 피클').slice(0, 24),
        icon: safeIcon(person.icon),
        color: safeColor(person.color),
        status: String(person.status || ''),
        room: ROOM_KEYS.indexOf(person.room) >= 0 ? person.room : 'lobby',
        updatedAt: updatedAt,
        demo: Boolean(person.demo),
        me: id === state.clientId
      });
    });
    list.sort(function (a, b) {
      if (a.me !== b.me) return a.me ? -1 : 1;
      return a.name.localeCompare(b.name, 'ko');
    });
    return list;
  }

  function officeApi() {
    return window.PickleOffice || null;
  }

  function renderMap() {
    var people = livePeople();
    var online = $('#stat-online');
    if (online) online.textContent = String(people.length);

    var office = officeApi();
    if (office) {
      office.setPeople(people, state.clientId);
      office.setProfile(state.profile);
    }

    var myRoom = (office && office.room()) || 'lobby';
    if (!ROOMS[myRoom]) myRoom = 'lobby';
    var roomNode = $('#stat-room');
    if (roomNode) roomNode.textContent = ROOMS[myRoom].label;

    if (!office) {
      ROOM_KEYS.forEach(function (roomKey) {
        var count = people.filter(function (person) { return person.room === roomKey; }).length;
        var countNode = document.querySelector('[data-count="' + roomKey + '"]');
        if (countNode) countNode.textContent = String(count);
      });
    }

    var summary = $('#office-summary');
    if (summary) {
      var roster = office && office.roster ? office.roster() : null;
      if (!roster) {
        roster = people.map(function (person) {
          return { name: person.name, room: person.room };
        });
      }
      summary.textContent = roster.length
        ? '오피스 평면도. ' + roster.map(function (item) {
          return item.name + ' ' + ROOMS[item.room].label;
        }).join(', ')
        : '오피스 평면도. 지금은 아무도 없어요.';
    }
  }

  function renderRoomPeople() {
    var people = livePeople();
    ['meeting', 'work'].forEach(function (roomKey) {
      var container = document.getElementById(roomKey + '-people');
      if (!container) return;
      var roomPeople = people.filter(function (person) { return person.room === roomKey; });
      if (!roomPeople.length) {
        container.innerHTML = '<span class="room-empty">아직 아무도 없어요</span>';
        return;
      }
      var avatars = roomPeople.slice(0, 6).map(function (person) {
        return '<span class="avatar tiny" style="--c:' + safeColor(person.color) + '" title="' + esc(person.name) + '">' + esc(person.icon) + '</span>';
      }).join('');
      container.innerHTML = '<span class="avatar-stack">' + avatars + '</span>' +
        '<span class="room-count">' + roomPeople.length + '명 접속 중</span>';
    });
  }

  function renderMessages() {
    var list = $('#chat-list');
    if (!list) return;

    var nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 90;
    var messages = state.messages;

    if (!messages.length) {
      list.innerHTML = '<div class="empty"><span aria-hidden="true">💬</span><p>아직 대화가 없어요.<br>먼저 인사를 건네 보세요.</p></div>';
    } else {
      var parts = [];
      var lastDay = '';
      messages.forEach(function (message) {
        var currentDay = dayKey(message.createdAt);
        if (currentDay !== lastDay) {
          parts.push('<div class="day-divider"><span>' + esc(formatDay(message.createdAt)) + '</span></div>');
          lastDay = currentDay;
        }
        parts.push(messageHTML(message));
      });
      list.innerHTML = parts.join('');
    }

    var count = $('#chat-count');
    if (count) count.textContent = messages.length ? messages.length + '개 메시지' : '';

    if (nearBottom || state.scrollChat) {
      list.scrollTop = list.scrollHeight;
      state.scrollChat = false;
    }
  }

  function messageHTML(message) {
    var mine = message.clientId
      ? message.clientId === state.clientId
      : message.name === state.profile.name;
    return '<div class="msg' + (mine ? ' mine' : '') + '">' +
      '<span class="avatar small" style="--c:' + safeColor(message.color) + '">' + esc(message.icon) + '</span>' +
      '<div class="msg-body">' +
        '<div class="msg-head">' +
          '<span class="msg-name">' + esc(message.name) + '</span>' +
          '<span class="msg-time">' + esc(formatTime(message.createdAt)) + '</span>' +
        '</div>' +
        '<div class="msg-text">' + esc(message.text) + '</div>' +
      '</div>' +
    '</div>';
  }

  function applyNotes(notes) {
    state.notes = normalizeNotes(notes);
    var input = $('#notes-input');
    if (input) {
      var focused = document.activeElement === input;
      if (!focused && input.value !== state.notes.text) {
        input.value = state.notes.text;
      }
    }
    renderNotesMeta();
  }

  function renderNotesMeta() {
    var meta = $('#notes-meta');
    if (!meta) return;
    var notes = state.notes;
    if (!notes.text) {
      meta.textContent = '아직 메모가 없어요';
      return;
    }
    var who = notes.by ? notes.by + ' 님' : '누군가';
    var when = notes.updatedAt ? formatTime(notes.updatedAt) : '';
    meta.textContent = '마지막 수정 · ' + who + (when ? ' ' + when : '');
  }

  function setNotesState(text, kind) {
    var node = $('#notes-state');
    if (!node) return;
    node.textContent = text;
    node.setAttribute('data-kind', kind || '');
  }

  function updateNotesStateForMode() {
    if (state.mode === 'preview') {
      setNotesState('미리보기 · 이 브라우저에만 저장', 'preview');
    } else if (state.mode === 'firebase' && !state.notes.text) {
      setNotesState('', '');
    }
  }

  function renderTasks() {
    var board = $('#task-board');
    if (!board) return;

    STATUSES.forEach(function (status) {
      var column = board.querySelector('.task-col[data-status="' + status.key + '"]');
      if (!column) return;
      var list = column.querySelector('.task-list');
      var count = column.querySelector('.task-col-count');
      var items = state.tasks.filter(function (task) { return task.status === status.key; });

      if (count) count.textContent = String(items.length);

      if (!items.length) {
        var emptyText = status.key === 'done' ? '완료한 일이 아직 없어요' : '카드를 여기로 끌어다 놓아 보세요';
        list.innerHTML = '<p class="task-empty">' + emptyText + '</p>';
      } else {
        list.innerHTML = items.map(taskCardHTML).join('');
      }
    });

    renderAssigneeList();
  }

  function taskCardHTML(task) {
    var initials = task.assignee ? Array.from(task.assignee).slice(0, 1).join('') : '?';
    var assignee = task.assignee
      ? '<span class="assignee"><span class="assignee-dot">' + esc(initials) + '</span>' + esc(task.assignee) + '</span>'
      : '<span class="assignee muted">담당 미정</span>';
    var nextLabel = task.status === 'todo' ? '시작' : (task.status === 'doing' ? '완료' : '되돌리기');
    return '<article class="task-card' + (task.status === 'done' ? ' is-done' : '') + '" draggable="true" data-id="' + esc(task.id) + '">' +
      '<p class="task-title">' + esc(task.title) + '</p>' +
      '<div class="task-meta">' + assignee + '<span class="task-time">' + esc(timeAgo(task.createdAt)) + '</span></div>' +
      '<div class="task-actions">' +
        '<button class="mini-btn" type="button" data-action="advance">' + nextLabel + ' →</button>' +
        '<button class="mini-btn danger" type="button" data-action="delete" aria-label="할 일 삭제">삭제</button>' +
      '</div>' +
    '</article>';
  }

  function renderAssigneeList() {
    var list = $('#assignee-list');
    if (!list) return;
    var names = {};
    state.tasks.forEach(function (task) {
      if (task.assignee) names[task.assignee] = true;
    });
    livePeople().forEach(function (person) {
      if (person.name) names[person.name] = true;
    });
    if (state.profile.name) names[state.profile.name] = true;
    list.innerHTML = Object.keys(names).sort(function (a, b) {
      return a.localeCompare(b, 'ko');
    }).map(function (name) {
      return '<option value="' + esc(name) + '"></option>';
    }).join('');
  }

  function renderResources() {
    var list = $('#resource-list');
    if (!list) return;

    if (!state.resources.length) {
      list.innerHTML = '<li class="resource-empty">아직 공유된 링크가 없어요. 첫 자료를 올려 보세요.</li>';
      return;
    }

    list.innerHTML = state.resources.map(resourceHTML).join('');
  }

  function resourceHTML(item) {
    var url = safeUrl(item.url);
    var host = hostOf(url);
    var title = item.title || host || '링크';
    var meta = [item.createdBy, timeAgo(item.createdAt)].filter(Boolean).join(' · ');
    return '<li class="resource">' +
      '<a class="resource-link" href="' + esc(url || '#') + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="resource-icon" aria-hidden="true">🔗</span>' +
        '<span class="resource-body"><strong>' + esc(title) + '</strong><span>' + esc(host || item.url) + '</span></span>' +
      '</a>' +
      '<span class="resource-meta">' + esc(meta) + '</span>' +
      '<button class="mini-btn danger" type="button" data-action="delete-resource" data-id="' + esc(item.id) + '" aria-label="링크 삭제">삭제</button>' +
    '</li>';
  }

  /* =====================================================================
     9. 화면 전환
     ===================================================================== */

  function setView(view, initial) {
    if (!VIEW_ROOM[view]) view = 'map';
    state.view = view;
    document.body.setAttribute('data-view', view);

    $$('.tab').forEach(function (tab) {
      var active = tab.getAttribute('data-view') === view;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.classList.toggle('is-active', active);
    });

    $$('.view').forEach(function (section) {
      section.classList.toggle('hidden', section.id !== 'view-' + view);
    });

    if (location.hash !== '#' + view) {
      try {
        history.replaceState(null, '', '#' + view);
      } catch (err) {
        location.hash = view;
      }
    }

    var office = officeApi();
    if (office) office.setActive(view === 'map');

    /* 오피스 캐릭터를 먼저 만든 뒤(setPeople) 방 이동을 처리합니다. */
    renderMap();
    if (office && (view === 'meeting' || view === 'work') && office.room() !== view) {
      office.goTo(view);
    }
    syncPresence().catch(function (err) { console.warn('[pickle-office] presence', err); });

    if (view === 'meeting') {
      var list = $('#chat-list');
      if (list) list.scrollTop = list.scrollHeight;
    }

    if (!initial) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  /* =====================================================================
     10. 프로필
     ===================================================================== */

  function buildIconGrid() {
    var grid = $('#icon-grid');
    if (!grid || grid.childElementCount) return;
    grid.innerHTML = ICONS.map(function (icon) {
      return '<button type="button" class="icon-choice" data-icon="' + esc(icon) + '" aria-label="캐릭터 ' + esc(icon) + '">' + esc(icon) + '</button>';
    }).join('');
  }

  function buildColorGrid() {
    var grid = $('#color-grid');
    if (!grid || grid.childElementCount) return;
    grid.innerHTML = COLORS.map(function (color) {
      return '<button type="button" class="color-choice" data-color="' + color + '" style="--c:' + color + '" aria-label="색상 ' + color + '"></button>';
    }).join('');
  }

  function refreshDraftPreview() {
    var draft = state.draft;
    if (!draft) return;
    var preview = $('#profile-preview');
    if (preview) {
      preview.textContent = safeIcon(draft.icon);
      preview.style.setProperty('--c', safeColor(draft.color));
    }
    var nameNode = $('#preview-name');
    if (nameNode) nameNode.textContent = draft.name || '이름 없는 피클';
    var statusNode = $('#preview-status');
    if (statusNode) statusNode.textContent = draft.status || '상태 메시지가 여기에 보여요';

    $$('#icon-grid .icon-choice').forEach(function (button) {
      button.classList.toggle('is-selected', button.getAttribute('data-icon') === draft.icon);
    });
    $$('#color-grid .color-choice').forEach(function (button) {
      button.classList.toggle('is-selected', button.getAttribute('data-color') === draft.color);
    });
  }

  function openProfileDialog(firstRun) {
    state.draft = {
      name: state.profile.name,
      icon: state.profile.icon,
      color: state.profile.color,
      status: state.profile.status
    };

    var dialog = $('#profile-dialog');
    if (!dialog) return;

    dialog.setAttribute('data-first-run', firstRun ? '1' : '0');
    var title = $('#profile-title');
    if (title) title.textContent = firstRun ? '내 피클 소개하기' : '내 프로필 편집';
    var sub = $('#profile-sub');
    if (sub) {
      sub.textContent = firstRun
        ? '합동 비서실에서 사용할 이름과 캐릭터를 정해 주세요.'
        : '이름, 캐릭터, 상태 메시지는 언제든 바꿀 수 있어요.';
    }

    var nameInput = $('#profile-name');
    if (nameInput) nameInput.value = state.profile.name;
    var iconInput = $('#profile-icon');
    if (iconInput) iconInput.value = '';
    var statusInput = $('#profile-status');
    if (statusInput) statusInput.value = state.profile.status;

    var cancel = $('#profile-cancel');
    if (cancel) cancel.hidden = Boolean(firstRun);
    var close = $('#profile-close');
    if (close) close.hidden = Boolean(firstRun);

    refreshDraftPreview();

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    setTimeout(function () {
      if (nameInput) nameInput.focus();
    }, 60);
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  function saveProfileFromForm(event) {
    event.preventDefault();

    var nameInput = $('#profile-name');
    var name = nameInput ? nameInput.value.trim() : '';
    if (!name) {
      toast('이름을 먼저 정해 주세요');
      if (nameInput) nameInput.focus();
      return;
    }

    var iconInput = $('#profile-icon');
    var customIcon = iconInput ? iconInput.value.trim() : '';
    var statusInput = $('#profile-status');

    state.profile = {
      name: name.slice(0, 16),
      icon: safeIcon(customIcon || (state.draft ? state.draft.icon : 'ㅍ')),
      color: safeColor(state.draft ? state.draft.color : COLORS[0]),
      status: (statusInput ? statusInput.value.trim() : '').slice(0, 40)
    };

    writeJSON(PROFILE_KEY, state.profile);
    renderChrome();
    syncPresence().catch(onBackendError);
    renderMap();
    closeDialog($('#profile-dialog'));
    toast('프로필을 저장했어요');
  }

  /* =====================================================================
     11. 동작: 대화 · 메모 · 할 일 · 링크
     ===================================================================== */

  function sendChat() {
    var input = $('#chat-input');
    if (!input) return;
    var text = input.value.trim();
    if (!text) return;

    if (!state.profile.name) {
      openProfileDialog(true);
      return;
    }
    if (!state.backend) {
      toast('아직 연결되지 않았어요');
      return;
    }

    var message = {
      clientId: state.clientId,
      name: state.profile.name,
      icon: safeIcon(state.profile.icon),
      color: safeColor(state.profile.color),
      text: text.slice(0, MAX_MESSAGE)
    };

    input.value = '';
    autoGrow(input);
    state.scrollChat = true;

    Promise.resolve(state.backend.sendMessage(message)).catch(function (error) {
      onBackendError(error);
      input.value = text;
      autoGrow(input);
    });
  }

  function autoGrow(area) {
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = Math.min(area.scrollHeight, 140) + 'px';
  }

  var saveNotesSoon = debounce(function () {
    var input = $('#notes-input');
    if (!input || !state.backend) return;
    var text = input.value;
    setNotesState('저장 중…', 'saving');
    Promise.resolve(state.backend.saveNotes(text, state.profile.name || '익명'))
      .then(function () {
        setNotesState('저장됨', 'saved');
      })
      .catch(function (error) {
        setNotesState('저장 실패', 'error');
        onBackendError(error);
      });
  }, 700);

  function addTask(event) {
    event.preventDefault();
    if (!state.backend) return toast('아직 연결되지 않았어요');

    var titleInput = $('#task-title');
    var assigneeInput = $('#task-assignee');
    var statusInput = $('#task-status');

    var title = titleInput ? titleInput.value.trim() : '';
    if (!title) {
      toast('할 일 내용을 적어 주세요');
      if (titleInput) titleInput.focus();
      return;
    }

    var status = statusInput ? statusInput.value : 'todo';
    if (STATUS_FLOW.indexOf(status) < 0) status = 'todo';

    state.backend.addTask({
      title: title.slice(0, 120),
      assignee: (assigneeInput ? assigneeInput.value.trim() : '').slice(0, 20),
      status: status,
      createdBy: state.profile.name || '익명'
    }).catch(onBackendError);

    if (titleInput) titleInput.value = '';
    if (assigneeInput) assigneeInput.value = '';
    if (statusInput) statusInput.value = 'todo';
    if (titleInput) titleInput.focus();
  }

  function advanceStatus(id) {
    var task = null;
    state.tasks.forEach(function (item) {
      if (item.id === id) task = item;
    });
    if (!task) return;
    var index = STATUS_FLOW.indexOf(task.status);
    var next = STATUS_FLOW[(index + 1) % STATUS_FLOW.length];
    Promise.resolve(state.backend.updateTask(id, { status: next })).catch(onBackendError);
  }

  function addResource(event) {
    event.preventDefault();
    if (!state.backend) return toast('아직 연결되지 않았어요');

    var titleInput = $('#resource-title');
    var urlInput = $('#resource-url');
    var url = normalizeUrl(urlInput ? urlInput.value : '');
    if (!url) {
      toast('올바른 주소를 입력해 주세요 (http:// 또는 https://)');
      if (urlInput) urlInput.focus();
      return;
    }

    var title = (titleInput ? titleInput.value.trim() : '') || hostOf(url);
    state.backend.addResource({
      title: title.slice(0, 80),
      url: url,
      createdBy: state.profile.name || '익명'
    }).catch(onBackendError);

    if (titleInput) titleInput.value = '';
    if (urlInput) urlInput.value = '';
    if (urlInput) urlInput.focus();
  }

  /* =====================================================================
     12. 토스트
     ===================================================================== */

  var toastTimer = null;

  function toast(message) {
    var node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      node.classList.remove('show');
    }, 2400);
  }

  /* =====================================================================
     13. 이벤트 연결
     ===================================================================== */

  function bindEvents() {
    var profileButton = $('#profile-btn');
    if (profileButton) {
      profileButton.addEventListener('click', function () {
        openProfileDialog(!state.profile.name);
      });
    }

    var bannerSetup = $('#banner-setup');
    if (bannerSetup) {
      bannerSetup.addEventListener('click', function () {
        var dialog = $('#setup-dialog');
        if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
      });
    }
    var bannerRetry = $('#banner-retry');
    if (bannerRetry) bannerRetry.addEventListener('click', function () { location.reload(); });

    var setupClose = $('#setup-close');
    if (setupClose) setupClose.addEventListener('click', function () { closeDialog($('#setup-dialog')); });
    var setupOk = $('#setup-ok');
    if (setupOk) setupOk.addEventListener('click', function () { closeDialog($('#setup-dialog')); });

    /* 프로필 다이얼로그 */
    var profileForm = $('#profile-form');
    if (profileForm) profileForm.addEventListener('submit', saveProfileFromForm);

    var profileClose = $('#profile-close');
    if (profileClose) {
      profileClose.addEventListener('click', function () {
        var dialog = $('#profile-dialog');
        if (dialog && dialog.getAttribute('data-first-run') === '1') return;
        closeDialog(dialog);
      });
    }
    var profileCancel = $('#profile-cancel');
    if (profileCancel) {
      profileCancel.addEventListener('click', function () {
        var dialog = $('#profile-dialog');
        if (dialog && dialog.getAttribute('data-first-run') === '1') return;
        closeDialog(dialog);
      });
    }

    var profileDialog = $('#profile-dialog');
    if (profileDialog) {
      profileDialog.addEventListener('cancel', function (event) {
        if (profileDialog.getAttribute('data-first-run') === '1') event.preventDefault();
      });
    }

    var iconGrid = $('#icon-grid');
    if (iconGrid) {
      iconGrid.addEventListener('click', function (event) {
        var button = event.target.closest('.icon-choice');
        if (!button || !state.draft) return;
        state.draft.icon = button.getAttribute('data-icon');
        var custom = $('#profile-icon');
        if (custom) custom.value = '';
        refreshDraftPreview();
      });
    }

    var iconInput = $('#profile-icon');
    if (iconInput) {
      iconInput.addEventListener('input', function () {
        if (!state.draft) return;
        var value = iconInput.value.trim();
        if (value) state.draft.icon = safeIcon(value);
        refreshDraftPreview();
      });
    }

    var colorGrid = $('#color-grid');
    if (colorGrid) {
      colorGrid.addEventListener('click', function (event) {
        var button = event.target.closest('.color-choice');
        if (!button || !state.draft) return;
        state.draft.color = button.getAttribute('data-color');
        refreshDraftPreview();
      });
    }

    var nameInput = $('#profile-name');
    if (nameInput) {
      nameInput.addEventListener('input', function () {
        if (!state.draft) return;
        state.draft.name = nameInput.value.trim();
        refreshDraftPreview();
      });
    }

    var statusInput = $('#profile-status');
    if (statusInput) {
      statusInput.addEventListener('input', function () {
        if (!state.draft) return;
        state.draft.status = statusInput.value.trim();
        refreshDraftPreview();
      });
    }

    /* 오피스 맵 방 이동은 office.js 가 맡아요. 캐릭터가 걸어간 뒤 안내를 보여 줍니다. */
    if (!window.PickleOffice) {
      $$('.room-hit').forEach(function (hit) {
        hit.addEventListener('click', function () {
          var room = hit.getAttribute('data-room');
          var view = ROOM_VIEW[room];
          if (view) location.hash = view;
        });
      });
    }

    window.addEventListener('hashchange', function () {
      var view = viewFromHash();
      if (view !== state.view) setView(view, false);
    });

    /* 대화 */
    var chatForm = $('#chat-form');
    if (chatForm) {
      chatForm.addEventListener('submit', function (event) {
        event.preventDefault();
        sendChat();
      });
    }

    var chatInput = $('#chat-input');
    if (chatInput) {
      chatInput.addEventListener('input', function () { autoGrow(chatInput); });
      chatInput.addEventListener('keydown', function (event) {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          sendChat();
        }
      });
    }

    /* 공유 메모 */
    var notesInput = $('#notes-input');
    if (notesInput) {
      notesInput.addEventListener('input', function () {
        setNotesState('입력 중…', 'typing');
        saveNotesSoon();
      });
      notesInput.addEventListener('blur', function () {
        if (!state.backend) return;
        if (notesInput.value === state.notes.text) return;
        Promise.resolve(state.backend.saveNotes(notesInput.value, state.profile.name || '익명'))
          .then(function () { setNotesState('저장됨', 'saved'); })
          .catch(onBackendError);
      });
    }

    var notesCopy = $('#notes-copy');
    if (notesCopy) {
      notesCopy.addEventListener('click', function () {
        var input = $('#notes-input');
        var text = input ? input.value : '';
        if (!text) {
          toast('복사할 메모가 없어요');
          return;
        }
        copyText(text).then(function () {
          toast('메모를 복사했어요');
        }).catch(function () {
          toast('복사하지 못했어요');
        });
      });
    }

    /* 할 일 */
    var taskForm = $('#task-form');
    if (taskForm) taskForm.addEventListener('submit', addTask);

    var board = $('#task-board');
    if (board) {
      board.addEventListener('click', function (event) {
        var button = event.target.closest('button[data-action]');
        if (!button) return;
        var card = button.closest('.task-card');
        if (!card) return;
        var id = card.getAttribute('data-id');
        var action = button.getAttribute('data-action');

        if (action === 'advance') {
          advanceStatus(id);
        } else if (action === 'delete') {
          if (window.confirm('이 할 일을 삭제할까요?')) {
            Promise.resolve(state.backend.deleteTask(id)).catch(onBackendError);
          }
        }
      });

      var draggingId = null;

      board.addEventListener('dragstart', function (event) {
        var card = event.target.closest('.task-card');
        if (!card) return;
        draggingId = card.getAttribute('data-id');
        card.classList.add('dragging');
        try {
          event.dataTransfer.setData('text/plain', draggingId);
          event.dataTransfer.effectAllowed = 'move';
        } catch (err) { /* 무시 */ }
      });

      board.addEventListener('dragend', function (event) {
        var card = event.target.closest('.task-card');
        if (card) card.classList.remove('dragging');
        $$('.task-col', board).forEach(function (column) {
          column.classList.remove('drag-over');
        });
        draggingId = null;
      });

      board.addEventListener('dragover', function (event) {
        var column = event.target.closest('.task-col');
        if (!column) return;
        event.preventDefault();
        try { event.dataTransfer.dropEffect = 'move'; } catch (err) { /* 무시 */ }
        $$('.task-col', board).forEach(function (item) {
          item.classList.toggle('drag-over', item === column);
        });
      });

      board.addEventListener('dragleave', function (event) {
        var column = event.target.closest('.task-col');
        if (!column) return;
        if (column.contains(event.relatedTarget)) return;
        column.classList.remove('drag-over');
      });

      board.addEventListener('drop', function (event) {
        var column = event.target.closest('.task-col');
        if (!column) return;
        event.preventDefault();
        var id = draggingId;
        try {
          if (!id) id = event.dataTransfer.getData('text/plain');
        } catch (err) { /* 무시 */ }
        column.classList.remove('drag-over');
        if (!id || !state.backend) return;
        Promise.resolve(state.backend.updateTask(id, { status: column.getAttribute('data-status') }))
          .catch(onBackendError);
      });
    }

    /* 자료 링크 */
    var resourceForm = $('#resource-form');
    if (resourceForm) resourceForm.addEventListener('submit', addResource);

    var resourceList = $('#resource-list');
    if (resourceList) {
      resourceList.addEventListener('click', function (event) {
        var button = event.target.closest('button[data-action="delete-resource"]');
        if (!button) return;
        var id = button.getAttribute('data-id');
        if (window.confirm('이 링크를 삭제할까요?')) {
          Promise.resolve(state.backend.deleteResource(id)).catch(onBackendError);
        }
      });
    }

    /* 탭(해시) 이동은 앵커 기본 동작 + hashchange 로 처리합니다. */
    window.addEventListener('pagehide', function () {
      if (state.backend && state.backend.leave) {
        try {
          state.backend.leave(state.clientId);
        } catch (err) { /* 무시 */ }
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        syncPresence().catch(function (err) { console.warn(err); });
      }
    });
  }

  /* =====================================================================
     13-1. 오피스 맵 연결
     ===================================================================== */

  function initOffice() {
    var canvas = $('#office-canvas');
    if (!window.PickleOffice || !canvas) return;

    window.PickleOffice.init({
      canvas: canvas,
      stage: $('#office-stage'),
      charsEl: $('#office-chars'),
      ctaEl: $('#office-cta'),
      hits: $$('.room-hit'),
      preview: state.mode === 'preview',
      onMove: function () {
        renderMap();
        renderRoomPeople();
        syncPresence().catch(function (err) { console.warn('[pickle-office] presence', err); });
      },
      onArrive: function (room) {
        renderMap();
        syncPresence().catch(function (err) { console.warn('[pickle-office] presence', err); });
        /* 회의실·작업실은 도착 안내 카드가 대신 알려 줘요. */
        if (room === 'lobby') toast('로비에 도착했어요');
      },
      onEnter: function (room) {
        var view = ROOM_VIEW[room];
        if (!view) return;
        if (location.hash === '#' + view) setView(view, false);
        else location.hash = view;
      },
      onSameRoom: function (room) {
        toast('지금 ' + ROOMS[room].label + '에 있어요');
      }
    });
  }

  /* =====================================================================
     14. 시작
     ===================================================================== */

  async function start() {
    buildIconGrid();
    buildColorGrid();
    bindEvents();
    initOffice();
    setView(state.view, true);
    renderAll();

    if (!state.profile.name) {
      openProfileDialog(true);
    }

    /* ?preview=1 로 열면 Firebase 없이 예시 피클들과 함께 구경할 수 있어요. */
    if (/(\?|&)preview=1/.test(location.search)) {
      startPreview('주소에 preview=1이 붙어 있어 예시 피클들과 함께 둘러보는 중이에요. 예시 피클들은 조금씩 자리를 옮겨 다녀요.');
      return;
    }

    if (!isConfigured(window.firebaseConfig)) {
      startPreview('아직 Firebase 설정이 비어 있어요. 지금은 예시 캐릭터와 함께 화면을 둘러보는 미리보기 모드이고, 입력한 내용은 이 브라우저에만 저장됩니다. firebase-config.js의 빈칸을 채우면 진짜 함께 쓰는 오피스가 돼요.');
      return;
    }

    await connectFirebase();
  }

  start().catch(function (error) {
    console.error('[pickle-office] 시작 실패', error);
    setConnection('error');
    showBanner('앱을 시작하지 못했어요', describeError(error));
  });
})();
