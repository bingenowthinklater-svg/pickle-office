/* 긴 캡처 이어 붙이기 — Canvas로만 합성, 사진은 기기 밖으로 나가지 않음 */
(function () {
  'use strict';

  var MAX_SIDE = 32000;      // 캔버스 한 변 최대
  var MAX_AREA = 200000000;  // 캔버스 전체 픽셀 한계(안전값)
  var items = [];            // {id, name, bitmap, w, h, thumbUrl}
  var fmt = 'png';
  var quality = 0.9;
  var lastBlob = null;
  var lastUrl = null;
  var previewTimer = null;

  function $(sel) { return document.querySelector(sel); }
  function uid() { return 'i' + Math.random().toString(36).slice(2) + Date.now().toString(36); }
  function fmtBytes(n) {
    if (!n) return '0 KB';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------- 이미지 불러오기 ---------- */
  function loadBitmap(file) {
    if (window.createImageBitmap) {
      var opts = { imageOrientation: 'from-image' };
      return createImageBitmap(file, opts).catch(function () { return createImageBitmap(file); })
        .catch(function () { return loadWithImage(file); });
    }
    return loadWithImage(file);
  }

  function loadWithImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve(img); URL.revokeObjectURL(url); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image-failed')); };
      img.src = url;
    });
  }

  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
      return f && /^image\//.test(f.type);
    });
    if (!files.length) { toast('이미지 파일을 골라 주세요.'); return; }
    var tasks = files.map(function (f) {
      return loadBitmap(f).then(function (bmp) {
        var w = bmp.width || bmp.naturalWidth;
        var h = bmp.height || bmp.naturalHeight;
        return { id: uid(), name: f.name || '이미지', bitmap: bmp, w: w, h: h };
      }).catch(function () { return null; });
    });
    Promise.all(tasks).then(function (loaded) {
      var ok = loaded.filter(Boolean);
      var failed = loaded.length - ok.length;
      ok.forEach(function (it) { items.push(it); });
      renderThumbs();
      schedulePreview();
      if (failed) toast(failed + '장은 열지 못했어요. (JPG·PNG로 저장해서 다시 시도해 보세요)');
      else if (ok.length) toast(ok.length + '장을 더했어요.');
    });
  }

  /* ---------- 계산 ---------- */
  function targetWidth() {
    if (!items.length) return 0;
    var mode = $('#widthMode').value;
    if (mode === 'custom') {
      var v = parseInt($('#customWidth').value, 10);
      return Math.min(4000, Math.max(100, v || 390));
    }
    var widths = items.map(function (i) { return i.w; });
    return mode === 'wide' ? Math.max.apply(null, widths) : Math.min.apply(null, widths);
  }

  function layout() {
    var W = targetWidth();
    if (!W) return null;
    var topPct = Number($('#cropTop').value) / 100;
    var botPct = Number($('#cropBottom').value) / 100;
    var skipFirstTop = $('#skipFirstTop').checked;
    var skipLastBottom = $('#skipLastBottom').checked;
    var rows = [];
    var y = 0;
    items.forEach(function (it, idx) {
      var cropTopPx = (idx === 0 && skipFirstTop) ? 0 : Math.round(it.h * topPct);
      var cropBottomPx = (idx === items.length - 1 && skipLastBottom) ? 0 : Math.round(it.h * botPct);
      var srcH = it.h - cropTopPx - cropBottomPx;
      if (srcH < 8) srcH = Math.min(it.h, Math.max(8,
        it.h - Math.round(it.h * topPct * 0.5) - Math.round(it.h * botPct * 0.5)));
      var scale = W / it.w;
      var outH = Math.max(1, Math.round(srcH * scale));
      rows.push({ item: it, sx: 0, sy: cropTopPx, sw: it.w, sh: srcH, scale: scale, outH: outH, y: y });
      y += outH;
    });
    return { width: W, height: y, rows: rows };
  }

  /* ---------- 미리보기 ---------- */
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(drawPreview, 120);
  }

  function drawPreview() {
    var canvas = $('#previewCanvas');
    var empty = $('#previewEmpty');
    var box = layout();
    if (!box || !items.length) {
      canvas.hidden = true;
      empty.hidden = false;
      $('#sizeInfo').textContent = '이미지를 넣어 주세요';
      return;
    }
    var maxW = 320;
    var previewScale = Math.min(1, maxW / box.width);
    var cw = Math.max(1, Math.round(box.width * previewScale));
    var ch = Math.max(1, Math.round(box.height * previewScale));
    // 미리보기 캔버스가 너무 길어지지 않도록 제한
    if (ch > 6000) {
      var k = 6000 / ch;
      cw = Math.max(1, Math.round(cw * k));
      ch = 6000;
      previewScale = previewScale * k;
    }
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    box.rows.forEach(function (r) {
      var dy = Math.round(r.y * previewScale);
      var dh = Math.round(r.outH * previewScale);
      try {
        ctx.drawImage(r.item.bitmap, r.sx, r.sy, r.sw, r.sh, 0, dy, cw, dh);
      } catch (err) { /* 그리기 실패한 장은 건너뜀 */ }
    });
    canvas.hidden = false;
    empty.hidden = true;
    $('#sizeInfo').textContent = box.width + ' × ' + box.height + 'px · ' + items.length + '장';
    $('#stitchBtn').disabled = false;
  }

  /* ---------- 실제 합성 ---------- */
  function stitch() {
    var box = layout();
    if (!box || !items.length) { toast('이미지를 먼저 넣어 주세요.'); return; }
    if (box.height > MAX_SIDE || box.width * box.height > MAX_AREA) {
      toast('결과 이미지가 너무 커요. 폭을 줄이거나 장 수를 줄여 주세요.');
      return;
    }
    var btn = $('#stitchBtn');
    btn.disabled = true;
    btn.textContent = '이어 붙이는 중…';

    setTimeout(function () {
      var canvas = document.createElement('canvas');
      canvas.width = box.width;
      canvas.height = box.height;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      var okCount = 0;
      box.rows.forEach(function (r) {
        try {
          ctx.drawImage(r.item.bitmap, r.sx, r.sy, r.sw, r.sh, 0, r.y, box.width, r.outH);
          okCount += 1;
        } catch (err) { /* 무시 */ }
      });

      var type = fmt === 'jpeg' ? 'image/jpeg' : 'image/png';
      canvas.toBlob(function (blob) {
        btn.disabled = false;
        btn.textContent = '한 장으로 이어 붙이기';
        if (!blob) { toast('이미지를 만들지 못했어요. 폭을 줄여 다시 시도해 보세요.'); return; }
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastBlob = blob;
        lastUrl = URL.createObjectURL(blob);

        var img = $('#resultImg');
        img.src = lastUrl;
        $('#resultInfo').textContent = box.width + ' × ' + box.height + 'px · ' + fmtBytes(blob.size) +
          ' · ' + (fmt === 'jpeg' ? 'JPG' : 'PNG') + ' · ' + okCount + '장 합침';
        var a = $('#downloadBtn');
        var stamp = new Date();
        var name = 'long-stitch-' + stamp.getFullYear() + String(stamp.getMonth() + 1).padStart(2, '0') +
          String(stamp.getDate()).padStart(2, '0') + '-' + String(stamp.getHours()).padStart(2, '0') +
          String(stamp.getMinutes()).padStart(2, '0') + (fmt === 'jpeg' ? '.jpg' : '.png');
        a.href = lastUrl;
        a.download = name;
        $('#result').hidden = false;
        $('#result').scrollIntoView({ block: 'nearest' });
        toast('한 장으로 만들었어요. 아래에서 저장하세요.');
        window.__stitchLast = { width: box.width, height: box.height, size: blob.size, type: type, count: okCount };
      }, type, quality);
    }, 30);
  }

  /* ---------- 썸네일 ---------- */
  function renderThumbs() {
    var list = $('#thumbs');
    list.textContent = '';
    $('#imgCount').textContent = String(items.length);
    $('#emptyState').hidden = items.length > 0;

    items.forEach(function (it, idx) {
      var li = document.createElement('li');
      li.className = 'thumb';
      li.setAttribute('data-id', it.id);

      var no = document.createElement('span');
      no.className = 'no';
      no.textContent = String(idx + 1);

      var img = document.createElement('img');
      img.alt = '';
      if (!it.thumbUrl) it.thumbUrl = thumbOf(it);
      img.src = it.thumbUrl;

      var meta = document.createElement('div');
      meta.className = 'meta';
      var nm = document.createElement('div');
      nm.className = 'nm';
      nm.textContent = it.name;
      var sz = document.createElement('div');
      sz.className = 'sz';
      sz.textContent = it.w + ' × ' + it.h + 'px';
      meta.appendChild(nm);
      meta.appendChild(sz);

      var ops = document.createElement('div');
      ops.className = 'ops';
      var up = document.createElement('button');
      up.type = 'button'; up.className = 'ibtn'; up.textContent = '↑';
      up.setAttribute('data-act', 'up');
      up.setAttribute('aria-label', '위로');
      up.disabled = idx === 0;
      var down = document.createElement('button');
      down.type = 'button'; down.className = 'ibtn'; down.textContent = '↓';
      down.setAttribute('data-act', 'down');
      down.setAttribute('aria-label', '아래로');
      down.disabled = idx === items.length - 1;
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'ibtn del'; del.textContent = '✕';
      del.setAttribute('data-act', 'remove');
      del.setAttribute('aria-label', '삭제');
      ops.appendChild(up); ops.appendChild(down); ops.appendChild(del);

      li.appendChild(no);
      li.appendChild(img);
      li.appendChild(meta);
      li.appendChild(ops);
      list.appendChild(li);
    });
  }

  function thumbOf(it) {
    try {
      var c = document.createElement('canvas');
      var w = 88;
      var h = Math.max(1, Math.round(it.h * (w / it.w)));
      c.width = w;
      c.height = Math.min(h, 300);
      var ctx = c.getContext('2d');
      ctx.drawImage(it.bitmap, 0, 0, it.w, Math.min(it.h, Math.round(c.height * it.w / w)), 0, 0, w, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    } catch (e) { return ''; }
  }

  /* ---------- 이벤트 ---------- */
  function openPicker() { $('#fileInput').value = ''; $('#fileInput').click(); }
  $('#pickBtn').addEventListener('click', openPicker);
  $('#pickBtn2').addEventListener('click', openPicker);
  $('#fileInput').addEventListener('change', function (e) { addFiles(e.target.files); });

  $('#thumbs').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var box = btn.closest('.thumb');
    var id = box ? box.getAttribute('data-id') : null;
    var idx = items.findIndex(function (i) { return i.id === id; });
    if (idx === -1) return;
    var act = btn.getAttribute('data-act');
    if (act === 'remove') {
      items.splice(idx, 1);
    } else if (act === 'up' && idx > 0) {
      var tmp = items[idx - 1];
      items[idx - 1] = items[idx];
      items[idx] = tmp;
    } else if (act === 'down' && idx < items.length - 1) {
      var tmp2 = items[idx + 1];
      items[idx + 1] = items[idx];
      items[idx] = tmp2;
    }
    $('#result').hidden = true;
    renderThumbs();
    schedulePreview();
  });

  function syncCropLabels() {
    var t = Number($('#cropTop').value);
    var b = Number($('#cropBottom').value);
    var sample = items[0];
    $('#topVal').textContent = t ? t + '%' + (sample ? ' (약 ' + Math.round(sample.h * t / 100) + 'px)' : '') : '안 함';
    $('#bottomVal').textContent = b ? b + '%' + (sample ? ' (약 ' + Math.round(sample.h * b / 100) + 'px)' : '') : '안 함';
  }

  ['#cropTop', '#cropBottom', '#skipFirstTop', '#skipLastBottom', '#widthMode', '#customWidth'].forEach(function (sel) {
    $(sel).addEventListener('input', function () {
      syncCropLabels();
      $('#result').hidden = true;
      schedulePreview();
    });
    $(sel).addEventListener('change', function () {
      syncCropLabels();
      $('#result').hidden = true;
      schedulePreview();
    });
  });

  $('#widthMode').addEventListener('change', function () {
    $('#customWidthWrap').hidden = $('#widthMode').value !== 'custom';
  });

  function setFmt(next) {
    fmt = next;
    $('#fmtPng').classList.toggle('on', fmt === 'png');
    $('#fmtJpg').classList.toggle('on', fmt === 'jpeg');
    $('#fmtPng').setAttribute('aria-pressed', fmt === 'png' ? 'true' : 'false');
    $('#fmtJpg').setAttribute('aria-pressed', fmt === 'jpeg' ? 'true' : 'false');
    $('#qualityWrap').hidden = fmt !== 'jpeg';
    $('#result').hidden = true;
  }
  $('#fmtPng').addEventListener('click', function () { setFmt('png'); });
  $('#fmtJpg').addEventListener('click', function () { setFmt('jpeg'); });
  $('#quality').addEventListener('input', function (e) {
    quality = Number(e.target.value) / 100;
    $('#qualityVal').textContent = e.target.value + '%';
  });

  $('#stitchBtn').addEventListener('click', stitch);

  syncCropLabels();
  drawPreview();

  /* 테스트용 노출 */
  window.__stitch = {
    layout: layout,
    items: function () { return items; },
    addFiles: addFiles,
    last: function () { return window.__stitchLast || null; }
  };

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
