/* 영상 도구 — 소리 추출(WAV)과 움짤(GIF) 모두 브라우저 안에서, 외부 요청 없이 */
(function () {
  'use strict';

  function $(sel) { return document.querySelector(sel); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtBytes(n) {
    if (!n && n !== 0) return '-';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  function fmtTime(sec) {
    if (!isFinite(sec)) return '0:00';
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ':' + pad2(s);
  }

  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  /* =====================================================================
     1) WAV 만들기 (16bit PCM)
     ===================================================================== */
  function encodeWav(audioBuffer) {
    var channels = audioBuffer.numberOfChannels;
    var sampleRate = audioBuffer.sampleRate;
    var frames = audioBuffer.length;
    var bytesPerSample = 2;
    var blockAlign = channels * bytesPerSample;
    var dataSize = frames * blockAlign;
    var view = new DataView(new ArrayBuffer(44 + dataSize));

    function writeStr(offset, str) {
      for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);            // PCM
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    var chans = [];
    for (var c = 0; c < channels; c++) chans.push(audioBuffer.getChannelData(c));

    var offset = 44;
    for (var i = 0; i < frames; i++) {
      for (var ch = 0; ch < channels; ch++) {
        var s = Math.max(-1, Math.min(1, chans[ch][i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([view.buffer], { type: 'audio/wav' });
  }

  /* =====================================================================
     2) GIF89a 인코더 (앱에 포함된 순수 JS, LZW + 메디안컷 양자화)
     ===================================================================== */
  function ByteWriter() {
    this.buf = new Uint8Array(1 << 16);
    this.len = 0;
  }
  ByteWriter.prototype.ensure = function (n) {
    if (this.len + n <= this.buf.length) return;
    var size = this.buf.length;
    while (size < this.len + n) size *= 2;
    var next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  };
  ByteWriter.prototype.byte = function (b) { this.ensure(1); this.buf[this.len++] = b & 0xff; };
  ByteWriter.prototype.bytes = function (arr) {
    this.ensure(arr.length);
    for (var i = 0; i < arr.length; i++) this.buf[this.len++] = arr[i] & 0xff;
  };
  ByteWriter.prototype.u16 = function (v) { this.byte(v & 0xff); this.byte((v >> 8) & 0xff); };
  ByteWriter.prototype.str = function (s) { for (var i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); };
  ByteWriter.prototype.result = function () { return this.buf.slice(0, this.len); };

  function buildPalette(frames, maxColors) {
    var totalPx = 0;
    for (var i = 0; i < frames.length; i++) totalPx += frames[i].width * frames[i].height;
    var step = Math.max(1, Math.floor(totalPx / 20000));
    var samples = [];
    for (var f = 0; f < frames.length; f++) {
      var d = frames[f].data;
      var px = frames[f].width * frames[f].height;
      for (var p = 0; p < px; p += step) {
        var o = p * 4;
        samples.push([d[o], d[o + 1], d[o + 2]]);
      }
    }
    if (!samples.length) samples.push([0, 0, 0]);

    var boxes = [samples];
    while (boxes.length < maxColors) {
      var best = -1;
      var bestScore = -1;
      for (var b = 0; b < boxes.length; b++) {
        var box = boxes[b];
        if (box.length < 2) continue;
        var mn = [255, 255, 255];
        var mx = [0, 0, 0];
        for (var k = 0; k < box.length; k++) {
          for (var c = 0; c < 3; c++) {
            if (box[k][c] < mn[c]) mn[c] = box[k][c];
            if (box[k][c] > mx[c]) mx[c] = box[k][c];
          }
        }
        var range = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
        var score = range * Math.log(box.length + 1);
        if (score > bestScore) { bestScore = score; best = b; }
      }
      if (best < 0 || bestScore <= 0) break;
      var target = boxes[best];
      var mins = [255, 255, 255];
      var maxs = [0, 0, 0];
      for (var t = 0; t < target.length; t++) {
        for (var c2 = 0; c2 < 3; c2++) {
          if (target[t][c2] < mins[c2]) mins[c2] = target[t][c2];
          if (target[t][c2] > maxs[c2]) maxs[c2] = target[t][c2];
        }
      }
      var ch = 0;
      var maxRange = -1;
      for (var c3 = 0; c3 < 3; c3++) {
        var r = maxs[c3] - mins[c3];
        if (r > maxRange) { maxRange = r; ch = c3; }
      }
      if (maxRange === 0) break;
      target.sort(function (a, b2) { return a[ch] - b2[ch]; });
      var mid = Math.floor(target.length / 2);
      boxes.splice(best, 1, target.slice(0, mid), target.slice(mid));
    }

    var palette = boxes.map(function (box) {
      var r = 0, g = 0, bl = 0;
      for (var i2 = 0; i2 < box.length; i2++) { r += box[i2][0]; g += box[i2][1]; bl += box[i2][2]; }
      var n = box.length || 1;
      return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
    });
    while (palette.length < 256) palette.push([0, 0, 0]);
    return palette;
  }

  function nearestColor(palette, r, g, b) {
    var best = 0;
    var bestDist = Infinity;
    for (var i = 0; i < 256; i++) {
      var p = palette[i];
      var dr = p[0] - r, dg = p[1] - g, db = p[2] - b;
      var dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
      if (dist < bestDist) { bestDist = dist; best = i; }
    }
    return best;
  }

  function quantizeFrame(frame, palette, cache) {
    var px = frame.width * frame.height;
    var out = new Uint8Array(px);
    var d = frame.data;
    for (var p = 0, o = 0; p < px; p++, o += 4) {
      var r = d[o], g = d[o + 1], b = d[o + 2];
      var key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      var idx = cache[key];
      if (idx === -1) {
        idx = nearestColor(palette, r, g, b);
        cache[key] = idx;
      }
      out[p] = idx;
    }
    return out;
  }

  function lzwEncode(indices, minCodeSize, writer) {
    var clearCode = 1 << minCodeSize;
    var eoiCode = clearCode + 1;
    var codeSize = minCodeSize + 1;
    var nextCode = eoiCode + 1;
    var dict = new Map();
    var out = [];
    var bitBuf = 0;
    var bitLen = 0;

    function emit(code) {
      bitBuf |= code << bitLen;
      bitLen += codeSize;
      while (bitLen >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>>= 8;
        bitLen -= 8;
      }
    }

    emit(clearCode);
    var prefix = indices[0] || 0;
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i];
      var key = (prefix << 8) | k;
      var found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode += 1;
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize += 1;
      } else {
        emit(clearCode);
        dict = new Map();
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoiCode);
    if (bitLen > 0) out.push(bitBuf & 0xff);

    for (var j = 0; j < out.length; j += 255) {
      var chunk = out.slice(j, j + 255);
      writer.byte(chunk.length);
      writer.bytes(chunk);
    }
    writer.byte(0);
  }

  function encodeGif(frames, width, height, delayCs, loop) {
    var w = new ByteWriter();
    var palette = buildPalette(frames, 256);
    var cache = new Int16Array(32768);
    cache.fill(-1);

    w.str('GIF89a');
    w.u16(width);
    w.u16(height);
    w.byte(0xf7);  // 전역 색상표 있음, 256색
    w.byte(0x00);  // 배경색
    w.byte(0x00);  // 픽셀 비율
    for (var i = 0; i < 256; i++) {
      var c = palette[i];
      w.byte(c[0]); w.byte(c[1]); w.byte(c[2]);
    }
    // 반복 재생
    w.byte(0x21); w.byte(0xff); w.byte(0x0b);
    w.str('NETSCAPE2.0');
    w.byte(0x03); w.byte(0x01); w.u16(loop || 0); w.byte(0x00);

    for (var f = 0; f < frames.length; f++) {
      var frame = frames[f];
      var indices = quantizeFrame(frame, palette, cache);
      // 그래픽 제어 확장 (프레임 지연)
      w.byte(0x21); w.byte(0xf9); w.byte(0x04);
      w.byte(0x04);              // 폐기 방법 1, 투명색 없음
      w.u16(delayCs);
      w.byte(0x00);
      w.byte(0x00);
      // 이미지 디스크립터
      w.byte(0x2c);
      w.u16(0); w.u16(0);
      w.u16(width); w.u16(height);
      w.byte(0x00);
      w.byte(8);                 // LZW 최소 코드 길이
      lzwEncode(indices, 8, w);
    }
    w.byte(0x3b);
    return w.result();
  }

  /* =====================================================================
     3) 화면 조작
     ===================================================================== */
  var currentFile = null;
  var videoUrl = null;
  var audioBlobUrl = null;
  var gifBlobUrl = null;
  var video = $('#video');
  var duration = 0;

  function resetResults() {
    $('#audioResult').hidden = true;
    $('#gifResult').hidden = true;
    $('#audioWarn').hidden = true;
    $('#gifWarn').hidden = true;
    $('#audioProgress').hidden = true;
    $('#gifProgress').hidden = true;
  }

  $('#pickBtn').addEventListener('click', function () {
    $('#fileInput').value = '';
    $('#fileInput').click();
  });

  $('#fileInput').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!/^(video|audio)\//.test(file.type) && !/\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name)) {
      toast('영상 파일을 골라 주세요.');
      return;
    }
    currentFile = file;
    // 이전 파일의 미디어/결과를 먼저 정리하고 URL을 해제한다
    try { video.pause(); } catch (e) { /* 무시 */ }
    video.removeAttribute('src');
    video.load();
    if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = null; }
    if (audioBlobUrl) { URL.revokeObjectURL(audioBlobUrl); audioBlobUrl = null; }
    if (gifBlobUrl) { URL.revokeObjectURL(gifBlobUrl); gifBlobUrl = null; }
    $('#audioPlayer').removeAttribute('src');
    $('#gifPreview').removeAttribute('src');
    $('#audioDownload').removeAttribute('href');
    $('#gifDownload').removeAttribute('href');
    videoUrl = URL.createObjectURL(file);
    resetResults();
    $('#videoWrap').hidden = false;
    $('#fileMeta').textContent = fmtBytes(file.size);
    video.src = videoUrl;
    video.load();
    $('#audioBtn').disabled = false;
    $('#gifBtn').disabled = false;
    video.onloadedmetadata = function () {
      duration = video.duration || 0;
      $('#videoInfo').textContent = '길이 ' + fmtTime(duration) + ' · ' + video.videoWidth + '×' + video.videoHeight +
        ' · ' + (file.name.length > 26 ? file.name.slice(0, 24) + '…' : file.name);
      var endInput = $('#endSec');
      endInput.value = String(Math.min(duration || 5, 5).toFixed(1));
      $('#startSec').value = '0';
    };
  });

  /* ---------- 소리 추출 ---------- */
  function setAudioProgress(pct, text) {
    $('#audioProgress').hidden = false;
    $('#audioBar').style.width = Math.max(0, Math.min(100, pct)) + '%';
    if (text) $('#audioStatus').textContent = text;
  }

  $('#audioBtn').addEventListener('click', function () {
    if (!currentFile) { toast('영상을 먼저 골라 주세요.'); return; }
    var btn = $('#audioBtn');
    btn.disabled = true;
    $('#audioResult').hidden = true;
    $('#audioWarn').hidden = true;
    setAudioProgress(8, '파일을 읽는 중…');

    currentFile.arrayBuffer().then(function (buf) {
      setAudioProgress(30, '영상에서 소리를 찾는 중…');
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('no-audiocontext');
      var ctx = new Ctx();
      var copy = buf.slice(0);
      return ctx.decodeAudioData(copy).then(function (audioBuffer) {
        setAudioProgress(70, 'WAV 파일로 만드는 중…');
        return new Promise(function (resolve) {
          setTimeout(function () {
            var blob;
            try {
              blob = encodeWav(audioBuffer);
            } catch (err) {
              resolve({ error: 'encode' });
              return;
            }
            resolve({ blob: blob, buffer: audioBuffer });
          }, 40);
        });
      }).catch(function () {
        return { error: 'decode' };
      }).then(function (res) {
        if (ctx.close) ctx.close();
        return res;
      });
    }).then(function (res) {
      btn.disabled = false;
      if (!res || res.error) {
        $('#audioProgress').hidden = true;
        $('#audioWarn').hidden = false;
        $('#audioWarn').textContent = res && res.error === 'encode'
          ? 'WAV 파일을 만드는 중 문제가 생겼어요. 영상 길이를 줄이거나 다른 파일로 시도해 주세요.'
          : '이 영상에는 소리가 없거나, 브라우저가 이 소리 형식을 읽지 못했어요. (MP4의 AAC, WebM의 Opus·Vorbis는 보통 됩니다)';
        return;
      }
      setAudioProgress(100, '완료');
      if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
      audioBlobUrl = URL.createObjectURL(res.blob);
      $('#audioPlayer').src = audioBlobUrl;
      var b = res.buffer;
      $('#audioInfo').textContent = '길이 ' + fmtTime(Math.round(b.duration)) + ' · ' +
        (b.numberOfChannels === 1 ? '모노' : b.numberOfChannels === 2 ? '스테레오' : b.numberOfChannels + '채널') +
        ' · ' + Math.round(b.sampleRate / 100) / 10 + 'kHz · ' + fmtBytes(res.blob.size);
      var a = $('#audioDownload');
      a.href = audioBlobUrl;
      a.download = (currentFile.name.replace(/\.[^.]+$/, '') || 'sound') + '.wav';
      $('#audioResult').hidden = false;
      setTimeout(function () { $('#audioProgress').hidden = true; }, 600);
      toast('소리를 뽑았어요. 재생해서 들어 보세요.');
    }).catch(function () {
      btn.disabled = false;
      $('#audioProgress').hidden = true;
      $('#audioWarn').hidden = false;
      $('#audioWarn').textContent = '파일을 읽지 못했어요. 다시 시도해 주세요.';
    });
  });

  /* ---------- 움짤 만들기 ---------- */
  function setGifProgress(pct, text) {
    $('#gifProgress').hidden = false;
    $('#gifBar').style.width = Math.max(0, Math.min(100, pct)) + '%';
    if (text) $('#gifStatus').textContent = text;
  }

  function seekTo(t) {
    return new Promise(function (resolve) {
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', finish);
        resolve();
      }
      video.addEventListener('seeked', finish);
      try {
        video.currentTime = Math.max(0, Math.min(t, Math.max(0, (video.duration || t) - 0.05)));
      } catch (e) { finish(); }
      setTimeout(finish, 2000);
    });
  }

  function captureFrames(start, end, fps, width, onProgress) {
    var ratio = (video.videoHeight || 9) / (video.videoWidth || 16);
    var height = Math.max(2, Math.round(width * ratio / 2) * 2);
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var count = Math.max(1, Math.round((end - start) * fps));
    var frames = [];
    var i = 0;

    function next() {
      if (i >= count) return Promise.resolve(frames);
      var t = start + i / fps;
      return seekTo(t).then(function () {
        ctx.drawImage(video, 0, 0, width, height);
        frames.push(ctx.getImageData(0, 0, width, height));
        i += 1;
        onProgress(i, count);
        return new Promise(function (r) { setTimeout(r, 0); }).then(next);
      });
    }
    return next().then(function (list) {
      return { frames: list, width: width, height: height };
    });
  }

  $('#useCurrent').addEventListener('click', function () {
    $('#startSec').value = String((video.currentTime || 0).toFixed(1));
  });
  $('#useFull').addEventListener('click', function () {
    if (duration) $('#endSec').value = String(duration.toFixed(1));
  });

  $('#gifBtn').addEventListener('click', function () {
    if (!currentFile || !video.videoWidth) { toast('영상을 먼저 골라 주세요.'); return; }
    var start = Math.max(0, Number($('#startSec').value) || 0);
    var end = Number($('#endSec').value) || 0;
    var fps = Number($('#fps').value) || 8;
    var width = Number($('#gifWidth').value) || 320;
    var maxEnd = duration || end;
    if (end > maxEnd) end = maxEnd;
    if (end - start < 0.2) { toast('끝 시간이 시작보다 뒤여야 해요.'); return; }

    var frameCount = Math.round((end - start) * fps);
    if (frameCount > 240) {
      toast('구간이 너무 길어요. 30초 이내로 줄이거나 FPS를 낮춰 주세요.');
      return;
    }

    var btn = $('#gifBtn');
    btn.disabled = true;
    $('#gifResult').hidden = true;
    $('#gifWarn').hidden = true;
    setGifProgress(0, '프레임을 모으는 중… 0/' + frameCount);

    video.pause();
    captureFrames(start, end, fps, width, function (done, total) {
      setGifProgress(Math.round((done / total) * 80), '프레임을 모으는 중… ' + done + '/' + total);
    }).then(function (res) {
      setGifProgress(84, 'GIF로 압축하는 중… (' + res.frames.length + '장)');
      return new Promise(function (resolve) {
        setTimeout(function () {
          var bytes;
          try {
            var delayCs = Math.max(2, Math.round(100 / fps));
            bytes = encodeGif(res.frames, res.width, res.height, delayCs, 0);
          } catch (err) {
            resolve({ error: String(err && err.message || err) });
            return;
          }
          resolve({ bytes: bytes, width: res.width, height: res.height, count: res.frames.length });
        }, 50);
      });
    }).then(function (res) {
      btn.disabled = false;
      if (!res || res.error) {
        $('#gifProgress').hidden = true;
        $('#gifWarn').hidden = false;
        $('#gifWarn').textContent = '움짤을 만드는 중 문제가 생겼어요. 구간을 짧게 하고 다시 시도해 주세요.';
        return;
      }
      var blob = new Blob([res.bytes], { type: 'image/gif' });
      if (gifBlobUrl) URL.revokeObjectURL(gifBlobUrl);
      gifBlobUrl = URL.createObjectURL(blob);
      $('#gifPreview').src = gifBlobUrl;
      $('#gifInfo').textContent = res.width + ' × ' + res.height + 'px · ' + res.count + '장 · ' +
        fmtBytes(blob.size) + ' · ' + fps + 'fps';
      var a = $('#gifDownload');
      a.href = gifBlobUrl;
      a.download = (currentFile.name.replace(/\.[^.]+$/, '') || 'animation') + '.gif';
      $('#gifResult').hidden = false;
      setGifProgress(100, '완료');
      setTimeout(function () { $('#gifProgress').hidden = true; }, 600);
      toast('움짤을 만들었어요. 아래 미리보기에서 확인하세요.');
      window.__gifLast = { width: res.width, height: res.height, count: res.count, size: blob.size };
    }).catch(function () {
      btn.disabled = false;
      $('#gifProgress').hidden = true;
      $('#gifWarn').hidden = false;
      $('#gifWarn').textContent = '프레임을 읽지 못했어요. 다른 구간으로 다시 시도해 주세요.';
    });
  });

  /* 테스트용 노출 */
  window.__video = {
    encodeGif: encodeGif,
    encodeWav: encodeWav,
    lzwEncode: lzwEncode,
    buildPalette: buildPalette
  };

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
