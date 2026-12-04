/* =========================================================================
   피클 합동 비서실 · office.js
   -------------------------------------------------------------------------
   탑다운 픽셀아트 오피스 맵.
   - 320×200 논리 픽셀 캔버스를 CSS로 확대(image-rendering: pixelated)
   - 로비(소파·러그) / 회의실(큰 회의 테이블) / 작업실(책상·모니터)
   - 방을 누르면 내 캐릭터가 통로를 지나 자기 자리까지 걸어갑니다.
   - Firebase presence 의 room/x/y/seat 로 다른 피클의 이동을 그립니다.
   빌드 도구 없이 그대로 동작합니다.
   ========================================================================= */

(function () {
  'use strict';

  /* =====================================================================
     1. 레이아웃 (논리 픽셀)
     ===================================================================== */

  var W = 320;
  var H = 200;

  var ROOMS = {
    lobby: { key: 'lobby', label: '로비', emoji: '🛋️', rect: { x: 10, y: 14, w: 120, h: 172 } },
    meeting: { key: 'meeting', label: '회의실', emoji: '🗓️', rect: { x: 190, y: 14, w: 120, h: 82 } },
    work: { key: 'work', label: '작업실', emoji: '🛠️', rect: { x: 190, y: 102, w: 120, h: 84 } }
  };
  var ROOM_KEYS = ['lobby', 'meeting', 'work'];

  var SPEED = 92;          // 논리 픽셀 / 초

  /* 자리(발 위치)와 그 자리로 이어지는 통로 노드 */
  var SEATS = {
    lobby: [
      { x: 42, y: 63, face: 'down', link: 'sofaLane' },
      { x: 60, y: 63, face: 'down', link: 'sofaLane' },
      { x: 78, y: 63, face: 'down', link: 'sofaLane' },
      { x: 31, y: 110, face: 'right', link: 'rug' },
      { x: 90, y: 110, face: 'left', link: 'rugRight' },
      { x: 60, y: 138, face: 'down', link: 'rug' },
      { x: 102, y: 159, face: 'right', link: 'lobbyBottom' }
    ],
    meeting: [
      { x: 228, y: 42, face: 'down', link: 'topLane' },
      { x: 248, y: 42, face: 'down', link: 'topLane' },
      { x: 268, y: 42, face: 'down', link: 'topLane' },
      { x: 228, y: 86, face: 'up', link: 'botLane' },
      { x: 248, y: 86, face: 'up', link: 'botLane' },
      { x: 268, y: 86, face: 'up', link: 'botLane' },
      { x: 205, y: 58, face: 'right', link: 'meetIn' },
      { x: 289, y: 58, face: 'left', link: 'meetRight' }
    ],
    work: [
      { x: 212, y: 132, face: 'down', link: 'deskLane' },
      { x: 250, y: 132, face: 'down', link: 'deskLane' },
      { x: 288, y: 132, face: 'down', link: 'deskLane' },
      { x: 204, y: 159, face: 'down', link: 'workLeft' },
      { x: 232, y: 167, face: 'down', link: 'workLeft' },
      { x: 296, y: 150, face: 'left', link: 'workRight' }
    ]
  };

  /* =====================================================================
     2. 통로 그래프 (방 ↔ 복도 ↔ 방)
     ===================================================================== */

  var NODES = {};

  function N(id, x, y) {
    NODES[id] = { id: id, x: x, y: y, links: [] };
  }

  function E(a, b) {
    if (!NODES[a] || !NODES[b]) return;
    NODES[a].links.push(b);
    NODES[b].links.push(a);
  }

  N('lobbyIn', 124, 101);
  N('lobbyDoor', 133, 101);
  N('corrL', 142, 101);
  N('corrMid', 160, 101);
  N('corrUp', 160, 55);
  N('corrDown', 160, 149);
  N('meetCorr', 178, 55);
  N('meetDoor', 187, 55);
  N('meetIn', 196, 55);
  N('workCorr', 178, 149);
  N('workDoor', 187, 149);
  N('workIn', 196, 149);
  N('lobbyAisle', 110, 101);
  N('sofaLane', 104, 63);
  N('rug', 60, 122);
  N('rugRight', 100, 116);
  N('lobbyBottom', 100, 142);
  N('topLane', 204, 38);
  N('botLane', 204, 88);
  N('meetRight', 298, 58);
  N('meetCorner', 298, 86);
  N('deskLane', 250, 140);
  N('workLeft', 216, 160);
  N('workRight', 298, 142);

  E('lobbyIn', 'lobbyDoor');
  E('lobbyDoor', 'corrL');
  E('corrL', 'corrMid');
  E('corrMid', 'corrUp');
  E('corrUp', 'meetCorr');
  E('meetCorr', 'meetDoor');
  E('meetDoor', 'meetIn');
  E('corrMid', 'corrDown');
  E('corrDown', 'workCorr');
  E('workCorr', 'workDoor');
  E('workDoor', 'workIn');
  E('lobbyIn', 'lobbyAisle');
  E('lobbyAisle', 'sofaLane');
  E('lobbyAisle', 'rugRight');
  E('lobbyAisle', 'lobbyBottom');
  E('rugRight', 'rug');
  E('rug', 'lobbyBottom');
  E('meetIn', 'topLane');
  E('meetIn', 'botLane');
  E('meetRight', 'meetCorner');
  E('meetCorner', 'botLane');
  E('workIn', 'deskLane');
  E('deskLane', 'workRight');
  E('deskLane', 'workLeft');

  /* =====================================================================
     3. 색
     ===================================================================== */

  var P = {
    bg: '#e4d5bf',
    wall: '#efdfc5',
    wallHi: '#fff8ea',
    wallLo: '#d2b995',
    wallEdge: 'rgba(150,115,80,0.20)',
    wood: '#e6c7a0',
    woodLine: '#d5b487',
    woodGrain: '#dcbe95',
    woodJoint: 'rgba(179,144,104,0.32)',
    tileA: '#f4ecde',
    tileB: '#eae0cf',
    tileLine: '#ded3c0',
    green: '#c6d5bd',
    greenDark: '#aac0a2',
    greenLight: '#d8e4d1',
    blue: '#c6d1e3',
    blueDark: '#aab9d3',
    blueLight: '#dbe3f0',
    rug: '#f0cfb2',
    rugDark: '#d9a982',
    rugLight: '#f8e1cd',
    sofa: '#dd8b73',
    sofaDark: '#b9644e',
    sofaLight: '#efa78d',
    sofaLine: '#8c4636',
    chairBlue: '#7ba0c4',
    chairBlueDark: '#5c7ea2',
    chairBlueLight: '#9dbfe0',
    chairGreen: '#8aa97a',
    chairGreenDark: '#6a8a5a',
    chairGreenLight: '#a8c597',
    table: '#c08d5e',
    tableDark: '#9a6a41',
    tableLight: '#d5a678',
    metal: '#b9c0c7',
    metalDark: '#8b939b',
    screen: '#2c3745',
    screenGlow: '#7fd3dd',
    plant: '#6f9c5c',
    plantDark: '#527d3f',
    plantLight: '#8dba72',
    pot: '#c0764d',
    potDark: '#95542f',
    paper: '#fffdf8',
    ink: '#4a4038'
  };

  var HAIRS = ['#4a3527', '#5d3f2b', '#2f2a28', '#7a4c30', '#3c3550', '#8a6642'];

  /* =====================================================================
     4. 작은 도구들
     ===================================================================== */

  function fill(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }

  function frame(g, x, y, w, h, t, c) {
    fill(g, x, y, w, t, c);
    fill(g, x, y + h - t, w, t, c);
    fill(g, x, y, t, h, c);
    fill(g, x + w - t, y, t, h, c);
  }

  function rrect(g, x, y, w, h, r, c) {
    g.fillStyle = c;
    for (var i = 0; i < h; i++) {
      var cut = 0;
      if (i < r) cut = r - i;
      else if (i >= h - r) cut = i - (h - r) + 1;
      if (cut < 0) cut = 0;
      if (w - cut * 2 > 0) g.fillRect(x + cut, y + i, w - cut * 2, 1);
    }
  }

  function hash(value) {
    var text = String(value || '');
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function shade(hex, amount) {
    var match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!match) return hex;
    var n = parseInt(match[1], 16);
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    var target = amount < 0 ? 0 : 255;
    var p = Math.abs(amount);
    r = Math.round(r + (target - r) * p);
    g = Math.round(g + (target - g) * p);
    b = Math.round(b + (target - b) * p);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  }

  /* =====================================================================
     5. 길찾기 (작은 그래프라 다익스트라면 충분합니다)
     ===================================================================== */

  function nearestNode(x, y) {
    var best = null;
    var bestDist = Infinity;
    Object.keys(NODES).forEach(function (id) {
      var node = NODES[id];
      var dx = node.x - x;
      var dy = node.y - y;
      var dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = id;
      }
    });
    return best;
  }

  function shortestPath(startNode, goalNode) {
    if (!startNode || !goalNode) return [];
    if (startNode === goalNode) return [goalNode];

    var dist = {};
    var prev = {};
    var open = {};

    Object.keys(NODES).forEach(function (id) {
      dist[id] = Infinity;
      prev[id] = null;
    });

    dist[startNode] = 0;
    open[startNode] = true;

    while (Object.keys(open).length) {
      var current = null;
      var currentDist = Infinity;
      Object.keys(open).forEach(function (id) {
        if (dist[id] < currentDist) {
          currentDist = dist[id];
          current = id;
        }
      });
      if (current == null) break;
      delete open[current];
      if (current === goalNode) break;

      NODES[current].links.forEach(function (next) {
        var a = NODES[current];
        var b = NODES[next];
        var step = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
        var alt = dist[current] + step;
        if (alt < dist[next]) {
          dist[next] = alt;
          prev[next] = current;
          open[next] = true;
        }
      });
    }

    if (dist[goalNode] === Infinity) return [];
    var path = [];
    var cursor = goalNode;
    while (cursor) {
      path.unshift(cursor);
      cursor = prev[cursor];
    }
    return path;
  }

  function buildPath(from, linkNode, seat) {
    var startNode = nearestNode(from.x, from.y);
    var chain = shortestPath(startNode, linkNode);
    var points = [];
    chain.forEach(function (id) {
      var node = NODES[id];
      if (node && Math.abs(node.x - from.x) + Math.abs(node.y - from.y) > 1) {
        points.push({ x: node.x, y: node.y });
      }
    });
    points.push({ x: seat.x, y: seat.y });
    return points;
  }

  /* =====================================================================
     6. 장면 그리기 (한 번만 그려 두고 매 프레임 복사)
     ===================================================================== */

  function lightPatch(g, x, y, w, h) {
    g.fillStyle = 'rgba(255,247,216,0.32)';
    for (var i = 0; i < h; i++) {
      var inset = Math.floor(i * 0.32);
      g.fillRect(x + inset, y + i, Math.max(2, w - inset * 2), 1);
    }
  }

  function drawWood(g, r) {
    fill(g, r.x, r.y, r.w, r.h, P.wood);
    for (var y = r.y; y < r.y + r.h; y += 7) {
      fill(g, r.x, y, r.w, 1, P.woodLine);
      for (var k = 0; k < 4; k++) {
        var gx = r.x + 6 + ((k * 29 + y * 13) % Math.max(1, r.w - 18));
        fill(g, gx, y + 3, 7, 1, P.woodGrain);
      }
    }
    for (var x = r.x + 17; x < r.x + r.w - 5; x += 34) {
      for (var y2 = r.y; y2 < r.y + r.h; y2 += 7) {
        fill(g, x, y2 + 1, 1, 6, P.woodJoint);
      }
    }
    for (var i = 0; i < 3; i++) {
      fill(g, r.x, r.y + i, r.w, 1, 'rgba(120,90,60,' + (0.10 - i * 0.03).toFixed(2) + ')');
    }
  }

  function drawTiles(g, r) {
    var row = 0;
    for (var y = r.y; y < r.y + r.h; y += 8, row++) {
      var col = 0;
      for (var x = r.x; x < r.x + r.w; x += 8, col++) {
        fill(g, x, y, Math.min(8, r.x + r.w - x), Math.min(8, r.y + r.h - y),
          (row + col) % 2 === 0 ? P.tileA : P.tileB);
      }
    }
    for (var y2 = r.y; y2 < r.y + r.h; y2 += 8) fill(g, r.x, y2, r.w, 1, P.tileLine);
    for (var x2 = r.x; x2 < r.x + r.w; x2 += 8) fill(g, x2, r.y, 1, r.h, P.tileLine);
  }

  function drawCarpet(g, r, base, dark, light) {
    fill(g, r.x, r.y, r.w, r.h, base);
    for (var y = r.y + 3; y < r.y + r.h - 2; y += 3) {
      for (var x = r.x + 3; x < r.x + r.w - 2; x += 3) {
        if ((x * 7 + y * 11) % 31 === 0) fill(g, x, y, 1, 1, light);
      }
    }
    frame(g, r.x, r.y, r.w, r.h, 2, dark);
    fill(g, r.x + 2, r.y + 2, r.w - 4, r.h - 4, base);
    for (var y2 = r.y + 2; y2 < r.y + r.h - 2; y2 += 3) {
      for (var x2 = r.x + 2; x2 < r.x + r.w - 2; x2 += 3) {
        if ((x2 * 7 + y2 * 11) % 31 === 0) fill(g, x2, y2, 1, 1, light);
      }
    }
  }

  function drawWallBox(g, x, y, w, h) {
    fill(g, x, y, w, h, P.wall);
    fill(g, x, y, w, 2, P.wallHi);
    if (w > h) {
      fill(g, x, y + h - 2, w, 2, P.wallLo);
      fill(g, x, y, w, 1, P.wallEdge);
    } else {
      fill(g, x + w - 2, y, 2, h, P.wallLo);
      fill(g, x, y, 1, h, '#f9f0de');
      fill(g, x, y, w, 1, P.wallEdge);
    }
  }

  function drawWindow(g, x, y, w) {
    fill(g, x - 1, y + 1, w + 2, 7, '#fdf5e6');
    fill(g, x, y + 2, w, 5, '#84b9c7');
    fill(g, x, y + 3, w, 2, '#bfe6ef');
    fill(g, x + 2, y + 3, Math.max(4, w - 14), 1, '#eaf9fb');
    fill(g, x + Math.floor(w / 2) - 1, y + 2, 2, 5, '#fdf5e6');
    fill(g, x - 1, y + 1, w + 2, 1, '#fffdf7');
  }

  function drawPlant(g, x, y) {
    fill(g, x + 1, y + 7, 8, 5, P.pot);
    fill(g, x + 1, y + 7, 8, 1, '#d68c62');
    fill(g, x + 2, y + 11, 6, 1, P.potDark);
    fill(g, x + 3, y + 3, 4, 5, P.plantDark);
    fill(g, x + 1, y + 4, 2, 4, P.plant);
    fill(g, x + 7, y + 4, 2, 4, P.plant);
    fill(g, x + 4, y + 1, 2, 3, P.plantLight);
    fill(g, x + 2, y + 2, 2, 2, P.plant);
    fill(g, x + 6, y + 2, 2, 2, P.plantLight);
  }

  function drawSofa(g, x, y) {
    fill(g, x + 2, y + 21, 56, 2, 'rgba(90,60,35,0.16)');
    fill(g, x - 1, y - 1, 62, 24, P.sofaLine);
    fill(g, x, y, 60, 22, P.sofaDark);
    fill(g, x + 2, y + 1, 56, 4, P.sofaLight);
    fill(g, x + 2, y + 8, 26, 12, P.sofa);
    fill(g, x + 32, y + 8, 26, 12, P.sofa);
    fill(g, x + 3, y + 9, 24, 3, P.sofaLight);
    fill(g, x + 33, y + 9, 24, 3, P.sofaLight);
    fill(g, x + 2, y + 19, 26, 2, 'rgba(140,70,54,0.28)');
    fill(g, x + 32, y + 19, 26, 2, 'rgba(140,70,54,0.28)');
    fill(g, x, y + 6, 5, 16, P.sofaDark);
    fill(g, x + 55, y + 6, 5, 16, P.sofaDark);
    fill(g, x + 1, y + 7, 3, 5, P.sofaLight);
    fill(g, x + 56, y + 7, 3, 5, P.sofaLight);
    fill(g, x + 8, y + 9, 7, 6, '#f4d79a');
    fill(g, x + 8, y + 9, 7, 1, '#fbe9b9');
    fill(g, x + 45, y + 9, 7, 6, '#a8c6a1');
    fill(g, x + 45, y + 9, 7, 1, '#c2dcbb');
    fill(g, x + 3, y + 21, 3, 2, '#6b452d');
    fill(g, x + 54, y + 21, 3, 2, '#6b452d');
  }

  function drawArmchair(g, x, y, w, h, c, cDark, cLight, facing) {
    fill(g, x + 1, y + h, w - 2, 1, 'rgba(90,60,35,0.16)');
    fill(g, x, y, w, h, cDark);
    fill(g, x + 1, y + 1, w - 2, h - 2, c);
    if (facing === 'right') {
      fill(g, x + 1, y + 1, 5, h - 2, shade(c, 0.12));
      fill(g, x + 1, y + 1, 1, h - 2, shade(c, 0.32));
      fill(g, x + 6, y + 1, w - 7, 3, cDark);
      fill(g, x + 6, y + h - 4, w - 7, 3, cDark);
      fill(g, x + 6, y + 4, w - 7, h - 8, cLight);
      fill(g, x + 7, y + 4, w - 9, 1, shade(cLight, 0.4));
    } else {
      fill(g, x + w - 6, y + 1, 5, h - 2, shade(c, 0.12));
      fill(g, x + w - 2, y + 1, 1, h - 2, shade(c, 0.32));
      fill(g, x + 1, y + 1, w - 7, 3, cDark);
      fill(g, x + 1, y + h - 4, w - 7, 3, cDark);
      fill(g, x + 1, y + 4, w - 7, h - 8, cLight);
      fill(g, x + 2, y + 4, w - 9, 1, shade(cLight, 0.4));
    }
  }

  function drawShelf(g, x, y, w, h) {
    fill(g, x, y, w, h, '#8d623d');
    fill(g, x + 1, y + 1, w - 2, h - 2, '#b9885b');
    var colors = ['#d97d62', '#7fa3c9', '#e0bb63', '#8db07d', '#b48fcf', '#e39b63'];
    for (var row = 0; row < Math.floor((h - 4) / 9); row++) {
      var ry = y + 3 + row * 9;
      for (var b = 0; b < 4; b++) {
        var bx = x + 2 + b * 2;
        fill(g, bx, ry + 1, 2, 6, colors[(row * 4 + b + x) % colors.length]);
        fill(g, bx, ry + 1, 1, 1, 'rgba(255,255,255,0.45)');
      }
      fill(g, x + 1, ry + 8, w - 2, 1, '#8d623d');
    }
  }

  function drawRug(g, x, y, w, h) {
    rrect(g, x, y, w, h, 6, '#c98c64');
    rrect(g, x + 1, y + 1, w - 2, h - 2, 6, '#eec9a6');
    frame(g, x + 4, y + 4, w - 8, h - 8, 2, '#f8e2cb');
    frame(g, x + 8, y + 8, w - 16, h - 16, 1, '#d79b73');
    /* 가운데 다이아몬드 무늬 */
    var cx = x + Math.floor(w / 2);
    var cy = y + Math.floor(h / 2);
    for (var i = -5; i <= 5; i++) {
      var half = 5 - Math.abs(i);
      fill(g, cx - half, cy + i, half * 2 + 1, 1, '#d79b73');
    }
    for (var j = -3; j <= 3; j++) {
      var inner = 3 - Math.abs(j);
      fill(g, cx - inner, cy + j, inner * 2 + 1, 1, '#eec9a6');
    }
    /* 모서리 점 */
    [[x + 6, y + 6], [x + w - 7, y + 6], [x + 6, y + h - 7], [x + w - 7, y + h - 7]].forEach(function (p) {
      fill(g, p[0], p[1], 1, 1, '#f8e2cb');
      fill(g, p[0] - 1, p[1], 1, 1, '#d79b73');
      fill(g, p[0] + 1, p[1], 1, 1, '#d79b73');
    });
    /* 가장자리 술 */
    for (var s = x + 5; s < x + w - 4; s += 4) {
      fill(g, s, y - 1, 1, 1, '#dcae88');
      fill(g, s, y + h, 1, 1, '#dcae88');
    }
  }

  function drawCoffeeTable(g, x, y) {
    fill(g, x + 2, y + 11, 26, 2, 'rgba(90,60,35,0.16)');
    rrect(g, x, y, 30, 12, 2, '#7c5233');
    rrect(g, x + 1, y + 1, 28, 10, 2, P.tableDark);
    rrect(g, x + 2, y + 1, 26, 8, 2, P.tableLight);
    fill(g, x + 3, y + 2, 24, 1, '#e2bb90');
    /* 머그컵 */
    fill(g, x + 5, y + 3, 4, 4, '#fffdf7');
    fill(g, x + 5, y + 3, 4, 1, '#e8e0d4');
    fill(g, x + 6, y + 4, 2, 2, '#b9714f');
    fill(g, x + 9, y + 4, 1, 2, '#fffdf7');
    /* 잡지 */
    fill(g, x + 14, y + 4, 10, 5, '#fffdf7');
    fill(g, x + 15, y + 5, 8, 1, '#d8cdbd');
    fill(g, x + 15, y + 7, 6, 1, '#d8cdbd');
    fill(g, x + 26, y + 4, 2, 5, '#a8c6a1');
  }

  function drawCat(g, x, y) {
    fill(g, x + 1, y + 3, 9, 4, '#b56f34');
    fill(g, x + 2, y + 2, 8, 3, '#e2a45f');
    fill(g, x + 2, y + 2, 6, 1, '#eeb671');
    fill(g, x + 6, y + 1, 3, 3, '#eeb671');
    fill(g, x + 7, y - 1, 1, 2, '#b56f34');
    fill(g, x + 9, y - 1, 1, 2, '#b56f34');
    fill(g, x + 3, y + 3, 1, 1, '#8a5a34');
    fill(g, x + 5, y + 3, 1, 1, '#8a5a34');
    fill(g, x + 10, y + 5, 3, 1, '#b56f34');
    fill(g, x + 12, y + 2, 1, 3, '#b56f34');
    fill(g, x + 2, y + 6, 7, 1, '#b56f34');
  }

  function drawLamp(g, x, y) {
    fill(g, x - 3, y + 2, 12, 8, 'rgba(255,226,168,0.22)');
    fill(g, x, y + 4, 10, 8, 'rgba(255,226,168,0.16)');
    fill(g, x + 2, y + 6, 6, 2, '#8a6a4c');
    fill(g, x + 4, y + 8, 2, 12, '#a8876a');
    fill(g, x + 1, y + 19, 8, 2, '#8a6a4c');
    fill(g, x + 3, y + 2, 4, 5, '#ffe1a8');
  }

  function drawMat(g, x, y, w, h) {
    fill(g, x, y, w, h, '#c9a97f');
    fill(g, x + 1, y + 1, w - 2, h - 2, '#dcc199');
    for (var i = 0; i < w - 4; i += 3) {
      fill(g, x + 2 + i, y + 2, 1, h - 4, '#c9a97f');
    }
  }

  function drawChair(g, x, y, w, h, c, cDark, flip) {
    fill(g, x + 1, y + h, w - 2, 1, 'rgba(90,60,35,0.15)');
    fill(g, x, y, w, h, cDark);
    fill(g, x + 1, y + 1, w - 2, h - 2, c);
    if (flip) {
      fill(g, x + 1, y + h - 3, w - 2, 2, shade(c, 0.2));
      fill(g, x + 2, y + 2, w - 4, h - 5, shade(c, 0.14));
    } else {
      fill(g, x + 1, y + 1, w - 2, 2, shade(c, 0.2));
      fill(g, x + 2, y + 4, w - 4, h - 5, shade(c, 0.14));
    }
  }

  function drawBeanbag(g, x, y) {
    fill(g, x + 1, y + 11, 14, 1, 'rgba(90,60,35,0.16)');
    rrect(g, x, y, 16, 12, 6, '#a8794f');
    rrect(g, x + 1, y + 1, 14, 10, 6, '#d6b189');
    fill(g, x + 3, y + 2, 7, 3, '#e7cba7');
    fill(g, x + 4, y + 3, 4, 1, '#f2dcbd');
    fill(g, x + 5, y + 9, 6, 1, '#b98a5c');
  }

  function drawRoundTable(g, x, y) {
    fill(g, x + 1, y + 9, 12, 1, 'rgba(90,60,35,0.15)');
    fill(g, x, y, 14, 10, '#8a5f3b');
    rrect(g, x + 1, y + 1, 12, 8, 4, P.tableLight);
    fill(g, x + 2, y + 2, 10, 1, '#e2bb90');
    fill(g, x + 3, y + 3, 3, 3, '#fffdf7');
    fill(g, x + 3, y + 3, 3, 1, '#e8e0d4');
    fill(g, x + 8, y + 4, 4, 3, '#a8c6a1');
  }

  function drawCounter(g, x, y, w, h) {
    fill(g, x, y, w, h, '#8a5f3b');
    fill(g, x + 1, y + 1, w - 2, h - 2, '#c49a6c');
    fill(g, x + 1, y + 1, w - 2, 4, '#e6c39a');
    fill(g, x + 1, y + 4, w - 2, 1, '#a97c52');
    /* 커피 머신 */
    fill(g, x + 3, y + 6, 8, 7, '#4a5563');
    fill(g, x + 4, y + 7, 6, 3, '#8fa6b8');
    fill(g, x + 5, y + 11, 4, 1, '#2f3a47');
    fill(g, x + 10, y + 7, 1, 2, '#e8b07a');
    /* 컵 */
    fill(g, x + 13, y + 6, 3, 3, '#fffdf7');
    fill(g, x + 17, y + 6, 3, 3, '#fffdf7');
    fill(g, x + 13, y + 13, 4, 3, '#f2e3cf');
    /* 싱크대 */
    fill(g, x + 3, y + 16, 12, 7, '#b9c6cf');
    fill(g, x + 4, y + 17, 10, 5, '#dfe9ef');
    fill(g, x + 5, y + 18, 4, 3, '#c9d9e2');
    fill(g, x + 9, y + 14, 1, 3, '#8fa0ab');
    /* 수납 손잡이 */
    fill(g, x + 5, y + 27, 10, 1, '#8a5f3b');
    fill(g, x + 5, y + 32, 10, 1, '#8a5f3b');
  }

  function drawDesk(g, x, y) {
    var w = 32;
    fill(g, x + 2, y + 13, w - 4, 2, 'rgba(90,60,35,0.16)');
    fill(g, x, y, w, 13, '#7c5233');
    fill(g, x + 1, y + 1, w - 2, 11, P.table);
    fill(g, x + 1, y + 1, w - 2, 2, P.tableLight);
    fill(g, x + 2, y + 12, w - 4, 1, P.tableDark);
    /* 모니터 (책상 위) */
    fill(g, x + 15, y + 8, 2, 2, P.metalDark);
    fill(g, x + 12, y + 9, 8, 1, P.metal);
    fill(g, x + 9, y + 1, 14, 7, '#3a4350');
    fill(g, x + 10, y + 2, 12, 5, P.screen);
    fill(g, x + 11, y + 3, 10, 1, 'rgba(127,211,221,0.55)');
    fill(g, x + 11, y + 5, 4, 1, 'rgba(127,211,221,0.30)');
    fill(g, x + 17, y + 4, 4, 1, 'rgba(255,255,255,0.16)');
    /* 키보드 */
    fill(g, x + 8, y + 10, 16, 2, '#e7e2d8');
    fill(g, x + 9, y + 11, 14, 1, '#c9c2b4');
    /* 마우스 */
    fill(g, x + 25, y + 10, 3, 2, '#e7e2d8');
    /* 머그 */
    fill(g, x + 25, y + 4, 4, 3, '#fffdf7');
    fill(g, x + 29, y + 4, 1, 2, '#fffdf7');
    fill(g, x + 26, y + 4, 2, 1, '#b9714f');
    /* 서류 */
    fill(g, x + 2, y + 5, 5, 4, P.paper);
    fill(g, x + 2, y + 6, 4, 1, '#d8cdbd');
  }

  function drawWhiteboard(g, x, y, w) {
    fill(g, x - 1, y - 1, w + 2, 8, '#a7a294');
    fill(g, x, y, w, 6, '#fbfcfb');
    fill(g, x, y + 5, w, 1, '#e4e7e3');
    var marks = ['#d97d62', '#6c8fd6', '#7fae72', '#d8a44b'];
    for (var i = 0; i < Math.floor((w - 6) / 8); i++) {
      fill(g, x + 3 + i * 8, y + 2, 3 + (i % 3), 1, marks[i % marks.length]);
      if (i % 2 === 0) fill(g, x + 3 + i * 8, y + 4, 5, 1, '#c9cfc8');
    }
    fill(g, x + w - 6, y + 6, 5, 1, '#8f949a');
  }

  function drawCorkboard(g, x, y, w) {
    fill(g, x - 1, y - 1, w + 2, 7, '#a8845c');
    fill(g, x, y, w, 5, '#c79b68');
    for (var i = 0; i < Math.floor((w - 4) / 7); i++) {
      fill(g, x + 3 + i * 7, y + 1, 4, 3, i % 2 ? '#fffdf7' : '#f4e3c8');
      fill(g, x + 4 + i * 7, y + 1, 1, 1, i % 3 ? '#d97d62' : '#6c8fd6');
    }
  }

  function paintScene(g) {
    fill(g, 0, 0, W, H, P.bg);
    /* 방 바닥 */
    drawWood(g, ROOMS.lobby.rect);
    drawTiles(g, { x: 136, y: 14, w: 48, h: 172 });
    drawCarpet(g, ROOMS.meeting.rect, P.green, P.greenDark, P.greenLight);
    drawCarpet(g, ROOMS.work.rect, P.blue, P.blueDark, P.blueLight);

    /* 창문 빛 */
    lightPatch(g, 36, 16, 46, 26);
    lightPatch(g, 272, 16, 34, 20);

    /* ---- 로비 가구 ---- */
    drawRug(g, 24, 58, 84, 68);
    drawShelf(g, 10, 34, 12, 38);
    drawSofa(g, 30, 40);
    drawCoffeeTable(g, 46, 74);
    drawArmchair(g, 18, 96, 20, 18, P.chairBlue, P.chairBlueDark, P.chairBlueLight, 'right');
    drawArmchair(g, 82, 96, 20, 18, P.chairGreen, P.chairGreenDark, P.chairGreenLight, 'left');
    drawPlant(g, 110, 22);
    drawLamp(g, 112, 96);
    drawCat(g, 84, 118);
    /* 바닥 방석 */
    rrect(g, 52, 128, 16, 10, 4, '#c9a471');
    rrect(g, 53, 129, 14, 8, 4, '#e3c69e');
    fill(g, 55, 130, 6, 1, '#f2dcbd');
    /* 커피 코너 */
    drawCounter(g, 10, 140, 22, 36);
    /* 벽 쪽 낮은 수납장 */
    fill(g, 44, 176, 34, 10, '#8a5f3b');
    fill(g, 45, 177, 32, 7, '#b9885b');
    fill(g, 45, 177, 32, 2, '#d8b287');
    fill(g, 48, 180, 12, 1, '#8a5f3b');
    fill(g, 62, 180, 12, 1, '#8a5f3b');
    fill(g, 48, 172, 7, 5, '#d97d62');
    fill(g, 49, 172, 5, 1, '#ecab8f');
    fill(g, 57, 173, 6, 4, '#7fa3c9');
    drawPlant(g, 66, 166);
    /* 독서 자리 */
    drawArmchair(g, 94, 146, 18, 16, '#c98562', '#a4613f', '#e3a684', 'right');
    drawRoundTable(g, 114, 150);
    drawPlant(g, 116, 166);
    drawMat(g, 118, 92, 12, 18);

    /* ---- 회의실 가구 ---- */
    drawWhiteboard(g, 212, 7, 52);
    /* 의자 (테이블 뒤쪽 먼저) */
    drawChair(g, 224, 34, 10, 9, '#8fa6b8', '#6d8296', false);
    drawChair(g, 244, 34, 10, 9, '#8fa6b8', '#6d8296', false);
    drawChair(g, 264, 34, 10, 9, '#8fa6b8', '#6d8296', false);
    drawChair(g, 224, 73, 10, 9, '#8fa6b8', '#6d8296', true);
    drawChair(g, 244, 73, 10, 9, '#8fa6b8', '#6d8296', true);
    drawChair(g, 264, 73, 10, 9, '#8fa6b8', '#6d8296', true);
    drawChair(g, 200, 52, 10, 9, '#8fa6b8', '#6d8296', false);
    drawChair(g, 284, 52, 10, 9, '#8fa6b8', '#6d8296', false);
    /* 테이블 */
    fill(g, 215, 73, 66, 2, 'rgba(90,60,35,0.16)');
    rrect(g, 213, 43, 70, 30, 4, '#7c5233');
    rrect(g, 214, 44, 68, 28, 4, P.tableDark);
    rrect(g, 215, 44, 66, 26, 4, P.table);
    fill(g, 217, 45, 62, 2, P.tableLight);
    fill(g, 217, 68, 62, 1, 'rgba(120,80,50,0.28)');
    /* 테이블 위 소품 */
    fill(g, 223, 49, 12, 7, '#3a4350');
    fill(g, 224, 49, 10, 5, P.screen);
    fill(g, 225, 50, 8, 1, 'rgba(127,211,221,0.6)');
    fill(g, 222, 56, 14, 1, '#5a6472');
    fill(g, 244, 62, 12, 8, P.paper);
    fill(g, 245, 64, 10, 1, '#cfc5b5');
    fill(g, 245, 66, 8, 1, '#cfc5b5');
    fill(g, 245, 68, 9, 1, '#cfc5b5');
    fill(g, 263, 48, 5, 5, P.paper);
    fill(g, 264, 49, 3, 1, '#cfc5b5');
    fill(g, 264, 51, 2, 1, '#cfc5b5');
    drawPlant(g, 246, 49);
    fill(g, 273, 62, 4, 4, '#fffdf7');
    fill(g, 274, 63, 2, 2, '#b9714f');
    drawPlant(g, 296, 82);

    /* ---- 작업실 가구 ---- */
    rrect(g, 204, 142, 88, 34, 5, '#93a08f');
    rrect(g, 205, 143, 86, 32, 5, '#c4cdb9');
    frame(g, 209, 147, 78, 24, 1, '#dde4d6');
    drawCorkboard(g, 254, 97, 40);
    drawDesk(g, 196, 104);
    drawDesk(g, 234, 104);
    drawDesk(g, 272, 104);
    drawChair(g, 206, 122, 12, 9, '#9db4c9', '#78919f', true);
    drawChair(g, 244, 122, 12, 9, '#9db4c9', '#78919f', true);
    drawChair(g, 282, 122, 12, 9, '#9db4c9', '#78919f', true);
    /* 푹신한 방석 */
    drawBeanbag(g, 196, 152);
    drawBeanbag(g, 224, 160);
    /* 서랍장 + 프린터 */
    fill(g, 190, 166, 12, 18, '#8a5f3b');
    fill(g, 191, 167, 10, 16, '#b98a5c');
    fill(g, 192, 169, 8, 4, '#e6ded2');
    fill(g, 192, 173, 8, 1, '#c9c2b4');
    fill(g, 192, 176, 8, 4, '#e6ded2');
    /* 물통 */
    fill(g, 300, 166, 8, 6, '#dfe7ee');
    fill(g, 301, 160, 6, 7, '#a9d5e6');
    fill(g, 302, 161, 2, 5, '#cfeaf4');
    fill(g, 301, 172, 6, 12, '#e6ecf1');
    fill(g, 302, 173, 4, 10, '#f5f8fa');
    /* 책장 */
    drawShelf(g, 254, 168, 12, 16);
    drawShelf(g, 268, 168, 14, 16);

    /* ---- 복도 ---- */
    /* 입구 문 */
    fill(g, 150, 186, 20, 8, '#8a5f3b');
    fill(g, 152, 187, 16, 7, '#b98a5c');
    fill(g, 152, 187, 16, 1, '#d8b287');
    fill(g, 158, 190, 4, 1, '#6b452d');
    drawMat(g, 148, 176, 24, 9);
    /* 화분 */
    drawPlant(g, 138, 20);
    drawPlant(g, 172, 20);
    drawPlant(g, 138, 170);
    drawPlant(g, 172, 170);
    /* 콘솔 */
    fill(g, 136, 96, 8, 22, '#8a5f3b');
    fill(g, 137, 97, 6, 20, '#b98a5c');
    fill(g, 138, 99, 4, 6, '#e6ded2');
    fill(g, 138, 108, 4, 5, '#dcc199');
    drawPlant(g, 170, 108);
    /* 바닥 조명 */
    fill(g, 152, 53, 16, 4, 'rgba(255,238,196,0.20)');
    fill(g, 146, 98, 28, 6, 'rgba(255,238,196,0.16)');
    fill(g, 152, 146, 16, 4, 'rgba(255,238,196,0.20)');

    /* ---- 벽 ---- */
    drawWallBox(g, 4, 6, 312, 8);
    drawWallBox(g, 4, 186, 312, 8);
    drawWallBox(g, 4, 6, 6, 188);
    drawWallBox(g, 310, 6, 6, 188);
    /* 벽 A (로비 | 복도) + 문 */
    drawWallBox(g, 130, 14, 6, 78);
    drawWallBox(g, 130, 110, 6, 76);
    /* 벽 B (복도 | 회의실·작업실) + 문 2개 */
    drawWallBox(g, 184, 14, 6, 32);
    drawWallBox(g, 184, 64, 6, 76);
    drawWallBox(g, 184, 158, 6, 28);
    /* 벽 C (회의실 | 작업실) */
    drawWallBox(g, 190, 96, 120, 6);
    /* 창문 */
    drawWindow(g, 36, 6, 46);
    drawWindow(g, 272, 6, 34);
    /* 문틀 */
    fill(g, 130, 92, 6, 1, '#c9ab86');
    fill(g, 130, 109, 6, 1, '#c9ab86');
    fill(g, 184, 46, 6, 1, '#c9ab86');
    fill(g, 184, 63, 6, 1, '#c9ab86');
    fill(g, 184, 140, 6, 1, '#c9ab86');
    fill(g, 184, 157, 6, 1, '#c9ab86');
    /* 문턱 */
    fill(g, 130, 93, 6, 16, '#d9b98a');
    fill(g, 184, 47, 6, 16, '#d9b98a');
    fill(g, 184, 141, 6, 16, '#d9b98a');
    fill(g, 130, 93, 1, 16, '#c9a471');
    fill(g, 184, 47, 1, 16, '#c9a471');
    fill(g, 184, 141, 1, 16, '#c9a471');

    /* 방 안쪽 그림자 */
    [ROOMS.lobby.rect, ROOMS.meeting.rect, ROOMS.work.rect].forEach(function (r) {
      fill(g, r.x, r.y, r.w, 2, 'rgba(110,80,50,0.07)');
      fill(g, r.x, r.y, 2, r.h, 'rgba(110,80,50,0.05)');
      fill(g, r.x, r.y + r.h - 2, r.w, 2, 'rgba(110,80,50,0.05)');
      fill(g, r.x + r.w - 2, r.y, 2, r.h, 'rgba(110,80,50,0.05)');
    });
  }

  /* =====================================================================
     7. 캐릭터 그리기
     ===================================================================== */

  function drawChar(g, ch, now) {
    var x = Math.round(ch.px);
    var y = Math.round(ch.py);
    var walking = ch.moving;
    var phase = ch.walkPhase * 9;
    var step = walking ? Math.sin(phase) : 0;
    var movingBob = walking ? (Math.abs(step) > 0.5 ? -1 : 0) : 0;
    var idleBob = !walking && Math.sin(now / 820 + ch.seed) > 0.6 ? -1 : 0;
    var bob = movingBob + idleBob;
    var sit = ch.sit && !walking;
    var shirt = ch.color;
    var shirtDark = shade(shirt, -0.24);
    var shirtLight = shade(shirt, 0.28);
    var pants = '#535e6b';
    var shoe = '#3b332b';
    var skin = '#f8d6b6';
    var skinDark = '#e8b992';
    var hair = ch.hair;
    var hairDark = shade(hair, -0.28);

    /* 그림자 */
    g.fillStyle = 'rgba(80,55,35,0.17)';
    g.fillRect(x - 5, y - 1, 10, 2);

    /* 내 캐릭터 표시 */
    if (ch.me) {
      g.fillStyle = 'rgba(232,116,59,0.22)';
      g.beginPath();
      g.ellipse(x, y - 1, 8, 4, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(232,116,59,0.55)';
      g.fillRect(x - 6, y - 4, 1, 1);
      g.fillRect(x + 5, y - 4, 1, 1);
    }

    var oy = y - 14 + bob;

    function R(lx, ly, w, h, c) {
      g.fillStyle = c;
      g.fillRect(x - 5 + lx, oy + ly, w, h);
    }

    var dir = ch.dir;

    if (dir === 'up') {
      R(2, 0, 6, 1, hair);
      R(1, 1, 8, 1, hair);
      R(0, 2, 10, 5, hair);
      R(1, 2, 8, 1, shade(hair, 0.18));
      R(3, 6, 4, 1, skinDark);
    } else if (dir === 'left' || dir === 'right') {
      var flip = dir === 'left';
      var L = function (lx, ly, w, h, c) { R(flip ? 9 - lx - w : lx, ly, w, h, c); };
      L(2, 0, 6, 1, hair);
      L(1, 1, 8, 1, hair);
      L(1, 2, 8, 1, hair);
      L(1, 3, 2, 3, hair);
      L(3, 3, 6, 3, skin);
      L(4, 4, 1, 1, '#3b2b23');
      L(7, 5, 1, 1, '#dd9a86');
      L(3, 6, 5, 1, skinDark);
    } else {
      R(2, 0, 6, 1, hair);
      R(1, 1, 8, 1, hair);
      R(1, 2, 8, 1, hair);
      R(1, 3, 1, 3, hair);
      R(8, 3, 1, 3, hair);
      R(2, 3, 6, 3, skin);
      R(3, 4, 1, 1, '#3b2b23');
      R(6, 4, 1, 1, '#3b2b23');
      R(4, 5, 1, 1, '#dd9a86');
      R(3, 6, 4, 1, skinDark);
    }

    /* 몸통 */
    R(3, 7, 4, 1, shirtLight);
    R(2, 8, 6, 3, shirt);
    R(2, 9, 6, 1, shirtDark);
    R(1, 8, 1, 3, shirtDark);
    R(8, 8, 1, 3, shirtDark);
    R(3, 10, 4, 1, shirt);

    /* 다리 */
    if (sit) {
      R(2, 11, 2, 1, pants);
      R(6, 11, 2, 1, pants);
      R(2, 12, 2, 1, shoe);
      R(6, 12, 2, 1, shoe);
    } else {
      var liftLeft = walking && step > 0 ? 1 : 0;
      var liftRight = walking && step <= 0 ? 1 : 0;
      R(2, 11, 2, 3 - liftLeft, pants);
      R(6, 11, 2, 3 - liftRight, pants);
      R(2, 13 - liftLeft, 2, 1, shoe);
      R(6, 13 - liftRight, 2, 1, shoe);
    }

    /* 걷기 팔 흔들기 */
    if (walking) {
      R(1, 8 + (step > 0 ? 0 : 1), 1, 2, shirtDark);
      R(8, 8 + (step > 0 ? 1 : 0), 1, 2, shirtDark);
    }
  }

  /* =====================================================================
     8. 모듈 상태
     ===================================================================== */

  var state = {
    canvas: null,
    ctx: null,
    scene: null,
    sceneCtx: null,
    stage: null,
    charsEl: null,
    ctaEl: null,
    hits: [],
    active: false,
    raf: null,
    lastTime: 0,
    now: 0,
    size: { w: 320, h: 200 },
    obstacles: [],
    previewMode: false,
    chars: {},
    order: [],
    meId: null,
    profile: { name: '', icon: 'ㅍ', color: '#e8743b', status: '' },
    room: 'lobby',
    moving: false,
    ctaRoom: null,
    ctaDismissed: false,
    wanderTimer: null,
    callbacks: {},
    ready: false
  };

  /* =====================================================================
     9. 캐릭터 상태
     ===================================================================== */

  function pickSeat(clientId, roomKey) {
    var seats = SEATS[roomKey] || SEATS.lobby;
    var index = hash(clientId) % seats.length;
    return { index: index, seat: seats[index] };
  }

  function freeSeat(ch, roomKey) {
    var seats = SEATS[roomKey] || SEATS.lobby;
    var used = {};
    Object.keys(state.chars).forEach(function (id) {
      var other = state.chars[id];
      if (other && other !== ch && other.room === roomKey && other.seatIndex != null) {
        used[other.seatIndex] = true;
      }
    });
    var start = ch.seatIndex != null ? ch.seatIndex : (hash(ch.id) % seats.length);
    for (var i = 0; i < seats.length; i++) {
      var index = (start + i) % seats.length;
      if (!used[index]) return { index: index, seat: seats[index] };
    }
    return { index: start, seat: seats[start] };
  }

  function createChar(person, seat) {
    var ch = {
      id: person.id,
      name: person.name,
      icon: person.icon,
      color: person.color,
      status: person.status || '',
      me: Boolean(person.me),
      demo: Boolean(person.demo),
      room: person.room,
      reportedRoom: person.room,
      targetRoom: person.room,
      seatIndex: seat.index,
      seat: seat.seat,
      px: seat.seat.x,
      py: seat.seat.y,
      path: [],
      moving: false,
      dir: seat.seat.face,
      sit: true,
      walkPhase: 0,
      seed: (hash(person.id) % 628) / 100,
      hair: HAIRS[hash(person.id) % HAIRS.length],
      label: null,
      micro: null,
      nextShuffle: 3000 + Math.random() * 6000,
      nextBlink: 2000 + Math.random() * 4000,
      blinkUntil: 0,
      arrivedAt: 0
    };
    return ch;
  }

  function attachLabel(ch) {
    if (!state.charsEl || ch.label) return;
    var el = document.createElement('div');
    el.className = 'office-char';
    el.innerHTML =
      '<span class="oc-name"><i class="oc-avatar" aria-hidden="true"></i><b class="oc-label"></b></span>' +
      '<span class="oc-status" hidden></span>';
    el.style.setProperty('--c', ch.color);
    ch.label = el;
    state.charsEl.appendChild(el);
  }

  function updateLabel(ch) {
    var el = ch.label;
    if (!el) return;
    el.setAttribute('data-me', ch.me ? '1' : '0');
    el.setAttribute('data-demo', ch.demo ? '1' : '0');
    el.setAttribute('data-moving', ch.moving ? '1' : '0');
    el.style.setProperty('--c', ch.color);
    var avatar = el.querySelector('.oc-avatar');
    if (avatar) avatar.textContent = ch.icon;
    var name = el.querySelector('.oc-label');
    if (name) name.textContent = ch.name;
    var status = el.querySelector('.oc-status');
    if (status) {
      status.textContent = ch.status || '';
      status.hidden = !ch.status;
    }
    var room = ROOMS[ch.room] ? ROOMS[ch.room].label : '오피스';
    el.setAttribute('aria-label', ch.name + (ch.status ? ' · ' + ch.status : '') + ' · ' + room);
  }

  function removeChar(id) {
    var ch = state.chars[id];
    if (!ch) return;
    if (ch.label && ch.label.parentNode) ch.label.parentNode.removeChild(ch.label);
    delete state.chars[id];
  }

  function startWalk(ch, roomKey) {
    if (!ROOMS[roomKey]) return false;
    ch.room = roomKey;
    ch.reportedRoom = roomKey;
    ch.targetRoom = roomKey;
    var pick = freeSeat(ch, roomKey);
    ch.seatIndex = pick.index;
    ch.seat = pick.seat;
    ch.path = buildPath({ x: ch.px, y: ch.py }, pick.seat.link, pick.seat);
    ch.moving = true;
    ch.sit = false;
    ch.micro = null;
    ch.walkPhase = 0;
    if (ch.me) {
      state.room = roomKey;
      state.moving = true;
      state.ctaRoom = null;
      hideCta();
      fire('onMove', roomKey);
    } else {
      renderCounts();
    }
    return true;
  }

  function arrive(ch) {
    ch.moving = false;
    ch.dir = ch.seat ? ch.seat.face : 'down';
    ch.sit = true;
    ch.arrivedAt = state.now;
    if (ch.me) {
      state.moving = false;
      fire('onArrive', ch.room);
      if (ch.room !== 'lobby') showCta(ch.room);
    } else {
      renderCounts();
    }
  }

  function stepChar(ch, dt) {
    if (!ch.path.length) {
      arrive(ch);
      return;
    }
    var remaining = SPEED * dt;
    ch.walkPhase += dt;
    while (remaining > 0 && ch.path.length) {
      var target = ch.path[0];
      var dx = target.x - ch.px;
      var dy = target.y - ch.py;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.4) {
        ch.px = target.x;
        ch.py = target.y;
        ch.path.shift();
        continue;
      }
      var step = Math.min(dist, remaining);
      ch.px += (dx / dist) * step;
      ch.py += (dy / dist) * step;
      if (Math.abs(dx) > Math.abs(dy)) {
        ch.dir = dx > 0 ? 'right' : 'left';
      } else {
        ch.dir = dy > 0 ? 'down' : 'up';
      }
      remaining -= step;
      if (dist - step < 0.4) {
        ch.px = target.x;
        ch.py = target.y;
        ch.path.shift();
      }
    }
    if (!ch.path.length) arrive(ch);
  }

  var easeInOut = function (t) {
    return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
  };

  function idleChar(ch, dt, now) {
    if (ch.micro) {
      ch.micro.t += dt;
      var t = clamp(ch.micro.t / ch.micro.dur, 0, 1);
      var e = easeInOut(t);
      ch.px = ch.micro.x0 + ch.micro.dx * e;
      ch.py = ch.micro.y0 + ch.micro.dy * e;
      if (t >= 1) {
        ch.px = ch.micro.x0;
        ch.py = ch.micro.y0;
        ch.micro = null;
      }
      return;
    }

    if (now > ch.nextShuffle) {
      ch.nextShuffle = now + 4500 + Math.random() * 8000;
      if (!ch.moving && ch.path.length === 0 && ch.seat) {
        var side = Math.random() < 0.5 ? -1 : 1;
        var toward = ch.dir === 'left' || ch.dir === 'right';
        ch.micro = {
          x0: ch.px,
          y0: ch.py,
          dx: toward ? 0 : side * 2,
          dy: toward ? side * 1 : 0,
          t: 0,
          dur: 0.75
        };
        ch.sit = false;
      }
    }
  }

  /* =====================================================================
     10. 사람 동기화
     ===================================================================== */

  function setPeople(people, myId) {
    state.meId = myId;
    var seen = {};
    var list = Array.isArray(people) ? people : [];

    list.forEach(function (person) {
      if (!person || !person.id) return;
      seen[person.id] = true;
      var ch = state.chars[person.id];

      if (!ch) {
        var seat = pickSeat(person.id, person.room);
        ch = createChar(person, seat);
        state.chars[person.id] = ch;
        attachLabel(ch);
      }

      ch.name = person.name || ch.name;
      ch.icon = person.icon || ch.icon;
      ch.color = person.color || ch.color;
      ch.status = person.status || '';
      ch.demo = Boolean(person.demo);
      ch.me = Boolean(person.me) || person.id === myId;

      if (ch.me) {
        ch.color = state.profile.color || ch.color;
        ch.icon = state.profile.icon || ch.icon;
        ch.name = state.profile.name || ch.name;
        ch.status = state.profile.status || '';
      }

      var reported = ROOMS[person.room] ? person.room : 'lobby';
      if (!ch.me && !ch.demo && reported !== ch.reportedRoom && reported !== ch.targetRoom) {
        startWalk(ch, reported);
      } else if (!ch.me && !ch.demo) {
        ch.reportedRoom = reported;
      }

      updateLabel(ch);
    });

    Object.keys(state.chars).forEach(function (id) {
      if (!seen[id]) removeChar(id);
    });

    /* 내 캐릭터는 presence 응답이 오기 전에도 먼저 만들어 둡니다. */
    if (myId && !state.chars[myId]) {
      var myRoom = ROOMS[state.room] ? state.room : 'lobby';
      var mySeat = pickSeat(myId, myRoom);
      var meChar = createChar({
        id: myId,
        name: state.profile.name || '나',
        icon: state.profile.icon || 'ㅍ',
        color: state.profile.color || '#e8743b',
        status: state.profile.status || '',
        room: myRoom,
        me: true
      }, mySeat);
      state.chars[myId] = meChar;
      attachLabel(meChar);
      updateLabel(meChar);
    }

    state.order = Object.keys(state.chars);

    renderCounts();
  }

  function renderCounts() {
    ROOM_KEYS.forEach(function (roomKey) {
      var count = 0;
      Object.keys(state.chars).forEach(function (id) {
        var ch = state.chars[id];
        if (ch && ch.room === roomKey) count += 1;
      });
      document.querySelectorAll('[data-count="' + roomKey + '"]').forEach(function (node) {
        node.textContent = String(count);
      });
      var hit = state.hits.filter(function (el) { return el.getAttribute('data-room') === roomKey; })[0];
      if (hit) {
        var meta = ROOMS[roomKey];
        hit.setAttribute('aria-label', meta.label + ' · ' + count + '명 · 눌러서 내 피클을 ' + meta.label + '로 이동');
      }
    });
  }

  /* =====================================================================
     11. 그리기 · 루프
     ===================================================================== */

  function measure() {
    if (!state.stage) return;
    var rect = state.stage.getBoundingClientRect();
    state.size.w = rect.width || 320;
    state.size.h = rect.height || 200;
    /* 방 이름표 위치는 자주 바뀌지 않으니 여기서 한 번만 재어 둡니다. */
    state.obstacles = [];
    state.hits.forEach(function (hit) {
      Array.prototype.forEach.call(hit.children, function (child) {
        var box = child.getBoundingClientRect();
        if (!box.width) return;
        state.obstacles.push({
          x: box.left - rect.left + 1,
          y: box.top - rect.top + 1,
          w: box.width - 2,
          h: box.height - 2
        });
      });
    });
  }

  function positionLabels() {
    if (!state.stage) return;
    var sx = state.size.w / W;
    var sy = state.size.h / H;

    /* 방 이름표는 장애물로 두고 캐릭터 이름표가 겹치지 않게 위로 밀어 줍니다. */
    var boxes = state.obstacles.slice();

    var items = [];
    Object.keys(state.chars).forEach(function (id) {
      var ch = state.chars[id];
      if (!ch.label) return;
      items.push({
        ch: ch,
        el: ch.label,
        x: ch.px * sx,
        y: (ch.py - 16) * sy,
        w: ch.label.offsetWidth || 60,
        h: ch.label.offsetHeight || 16
      });
    });

    items.sort(function (a, b) { return (b.ch.me ? 1 : 0) - (a.ch.me ? 1 : 0); });

    items.forEach(function (item) {
      function overlaps(box) {
        return boxes.some(function (b) {
          return !(box.x + box.w < b.x || b.x + b.w < box.x ||
            box.y + box.h < b.y || b.y + b.h < box.y);
        });
      }

      var shift = 0;
      for (var guard = 0; guard < 4; guard++) {
        var box = {
          x: item.x - item.w / 2,
          y: item.y - item.h - shift,
          w: item.w,
          h: item.h
        };
        if (!overlaps(box)) break;
        shift += item.h + 2;
      }

      /* 머리 위가 막혀 있으면 발밑에 붙여 봅니다. */
      var below = null;
      if (shift > 0) {
        var belowBox = { x: item.x - item.w / 2, y: item.y + 2, w: item.w, h: item.h };
        if (!overlaps(belowBox)) below = belowBox;
      }

      if (below) {
        item.el.style.transform = 'translate(-50%, 0) translate(' +
          item.x.toFixed(1) + 'px, ' + (item.y + 2).toFixed(1) + 'px)';
        boxes.push(below);
      } else {
        item.el.style.transform = 'translate(-50%, -100%) translate(' +
          item.x.toFixed(1) + 'px, ' + (item.y - shift).toFixed(1) + 'px)';
        boxes.push({
          x: item.x - item.w / 2,
          y: item.y - item.h - shift,
          w: item.w,
          h: item.h
        });
      }
    });
  }

  function draw() {
    var ctx = state.ctx;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(state.scene, 0, 0);

    var list = state.order.map(function (id) { return state.chars[id]; }).filter(Boolean);
    list.sort(function (a, b) { return a.py - b.py; });
    list.forEach(function (ch) { drawChar(ctx, ch, state.now); });
  }

  function tick(now) {
    var dt = Math.min(0.05, (now - state.lastTime) / 1000);
    state.lastTime = now;
    state.now = now;

    Object.keys(state.chars).forEach(function (id) {
      var ch = state.chars[id];
      if (ch.moving) stepChar(ch, dt);
      else idleChar(ch, dt, now);
    });

    draw();
    positionLabels();

    if (state.active) {
      state.raf = window.requestAnimationFrame(tick);
    } else {
      state.raf = null;
    }
  }

  function play() {
    if (state.raf != null || !state.active) return;
    state.lastTime = window.performance.now();
    state.raf = window.requestAnimationFrame(tick);
  }

  function pause() {
    if (state.raf != null) {
      window.cancelAnimationFrame(state.raf);
      state.raf = null;
    }
  }

  /* =====================================================================
     12. 미리보기 모드의 심심하지 않은 움직임
     ===================================================================== */

  function startWander() {
    stopWander();
    if (!state.previewMode) return;
    state.wanderTimer = window.setInterval(function () {
      var demos = Object.keys(state.chars).map(function (id) { return state.chars[id]; })
        .filter(function (ch) { return ch.demo && !ch.me && !ch.moving; });
      if (!demos.length) return;
      var ch = demos[Math.floor(Math.random() * demos.length)];
      var options = ROOM_KEYS.filter(function (key) { return key !== ch.room; });
      if (!options.length) return;
      var room = options[Math.floor(Math.random() * options.length)];
      /* 가끔은 같은 방 안에서 자리만 바꿔요. */
      if (Math.random() < 0.35) {
        var pick = freeSeat(ch, ch.room);
        ch.seatIndex = pick.index;
        ch.seat = pick.seat;
        ch.path = buildPath({ x: ch.px, y: ch.py }, pick.seat.link, pick.seat);
        ch.moving = true;
        ch.sit = false;
      } else {
        startWalk(ch, room);
      }
    }, 7000);
  }

  function stopWander() {
    if (state.wanderTimer) {
      window.clearInterval(state.wanderTimer);
      state.wanderTimer = null;
    }
  }

  /* =====================================================================
     13. CTA (도착 후 방 열기)
     ===================================================================== */

  function fire(name, payload) {
    var fn = state.callbacks[name];
    if (typeof fn === 'function') {
      try {
        fn(payload);
      } catch (err) {
        console.error('[pickle-office] callback ' + name, err);
      }
    }
  }

  function showCta(roomKey) {
    if (!state.ctaEl || !ROOMS[roomKey] || roomKey === 'lobby') return;
    if (state.ctaRoom === roomKey && !state.ctaEl.hidden) return;
    var meta = ROOMS[roomKey];
    state.ctaRoom = roomKey;
    state.ctaEl.innerHTML =
      '<span class="cta-emoji" aria-hidden="true">' + meta.emoji + '</span>' +
      '<span class="cta-text">' + meta.label + '에 도착했어요</span>' +
      '<button class="cta-btn" type="button">' + meta.label + ' 열기 →</button>';
    state.ctaEl.hidden = false;
    var button = state.ctaEl.querySelector('button');
    if (button) {
      button.addEventListener('click', function () {
        hideCta();
        fire('onEnter', roomKey);
      });
    }
  }

  function hideCta() {
    if (state.ctaEl) state.ctaEl.hidden = true;
    state.ctaRoom = null;
  }

  /* =====================================================================
     14. 공개 API
     ===================================================================== */

  var api = {
    init: function (options) {
      options = options || {};
      state.callbacks = {
        onMove: options.onMove,
        onArrive: options.onArrive,
        onEnter: options.onEnter
      };
      state.canvas = options.canvas;
      state.stage = options.stage;
      state.charsEl = options.charsEl;
      state.ctaEl = options.ctaEl;
      state.hits = options.hits ? Array.prototype.slice.call(options.hits) : [];
      state.previewMode = Boolean(options.preview);
      if (!state.canvas) return;

      state.ctx = state.canvas.getContext('2d');
      state.canvas.width = W;
      state.canvas.height = H;

      state.scene = document.createElement('canvas');
      state.scene.width = W;
      state.scene.height = H;
      state.sceneCtx = state.scene.getContext('2d');
      state.sceneCtx.imageSmoothingEnabled = false;
      paintScene(state.sceneCtx);

      /* 방 누르기 영역을 논리 좌표 그대로 배치합니다. */
      ROOM_KEYS.forEach(function (roomKey) {
        var rect = ROOMS[roomKey].rect;
        state.hits.forEach(function (hit) {
          if (hit.getAttribute('data-room') !== roomKey) return;
          hit.style.left = (rect.x / W * 100) + '%';
          hit.style.top = (rect.y / H * 100) + '%';
          hit.style.width = (rect.w / W * 100) + '%';
          hit.style.height = (rect.h / H * 100) + '%';
          if (!hit.getAttribute('data-bound')) {
            hit.setAttribute('data-bound', '1');
            hit.addEventListener('click', function () {
              api.pick(roomKey);
            });
          }
        });
      });

      measure();
      if (window.ResizeObserver) {
        var observer = new ResizeObserver(function () { measure(); positionLabels(); });
        observer.observe(state.stage);
      } else {
        window.addEventListener('resize', function () { measure(); positionLabels(); });
      }

      state.ready = true;
      draw();
      positionLabels();
      if (state.previewMode) startWander();
    },

    setPreview: function (on) {
      state.previewMode = Boolean(on);
      if (state.previewMode) startWander();
      else stopWander();
    },

    setPeople: setPeople,

    setProfile: function (profile) {
      state.profile = profile || state.profile;
      var me = state.chars[state.meId];
      if (me) {
        me.color = state.profile.color || me.color;
        me.icon = state.profile.icon || me.icon;
        me.name = state.profile.name || me.name;
        me.status = state.profile.status || '';
        updateLabel(me);
        draw();
      }
    },

    pick: function (roomKey) {
      if (!ROOMS[roomKey]) return;
      var me = state.chars[state.meId];
      if (!me) return;
      if (me.moving) {
        if (me.targetRoom === roomKey) return;
        startWalk(me, roomKey);
        return;
      }
      if (me.room === roomKey) {
        if (roomKey === 'lobby') {
          fire('onSameRoom', roomKey);
          return;
        }
        fire('onEnter', roomKey);
        return;
      }
      startWalk(me, roomKey);
    },

    goTo: function (roomKey) {
      var me = state.chars[state.meId];
      if (!me || !ROOMS[roomKey]) return;
      if (me.room === roomKey && !me.moving) {
        if (state.active) {
          if (roomKey !== 'lobby') showCta(roomKey);
        }
        return;
      }
      /* 맵을 보고 있지 않을 때는 바로 그 자리로 옮겨 둡니다. */
      if (!state.active) {
        api.teleport(roomKey);
        return;
      }
      startWalk(me, roomKey);
    },

    teleport: function (roomKey) {
      var me = state.chars[state.meId];
      if (!me || !ROOMS[roomKey]) return;
      var pick = freeSeat(me, roomKey);
      me.room = roomKey;
      me.reportedRoom = roomKey;
      me.targetRoom = roomKey;
      me.seatIndex = pick.index;
      me.seat = pick.seat;
      me.px = pick.seat.x;
      me.py = pick.seat.y;
      me.dir = pick.seat.face;
      me.path = [];
      me.moving = false;
      me.sit = true;
      state.room = roomKey;
      state.moving = false;
      hideCta();
      fire('onMove', roomKey);
      draw();
      positionLabels();
    },

    room: function () {
      var me = state.chars[state.meId];
      return me ? me.room : state.room;
    },

    isMoving: function () {
      var me = state.chars[state.meId];
      return me ? me.moving : false;
    },

    position: function () {
      var me = state.chars[state.meId];
      if (!me) return null;
      return { x: me.px, y: me.py, room: me.room, seat: me.seatIndex };
    },

    roster: function () {
      return Object.keys(state.chars).map(function (id) {
        var ch = state.chars[id];
        return { name: ch.name, room: ch.room, status: ch.status || '', me: Boolean(ch.me) };
      });
    },

    setActive: function (active) {
      state.active = Boolean(active);
      if (state.active) {
        measure();
        play();
        if (!state.ctaRoom) {
          var me = state.chars[state.meId];
          if (me && !me.moving && me.room !== 'lobby') showCta(me.room);
        }
      } else {
        pause();
      }
    },

    showCta: showCta,
    hideCta: hideCta,

    destroy: function () {
      pause();
      stopWander();
      state.ready = false;
    }
  };

  window.PickleOffice = api;
})();
