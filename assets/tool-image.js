/* 이미지 압축·변환 — 모든 처리는 브라우저 안에서만 (서버 전송 없음) */
(function () {
  'use strict';
  var C = window.WaglCalc;
  var $ = function (id) { return document.getElementById(id); };
  var I = { items: [], seq: 0, running: false };

  var FORMAT = {
    keep:  { mime: null, label: '원본 형식' },
    jpeg:  { mime: 'image/jpeg', label: 'JPG' },
    webp:  { mime: 'image/webp', label: 'WebP' },
    png:   { mime: 'image/png', label: 'PNG' }
  };
  var QUALITY_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.35];
  var MAX_TARGET_ROUNDS = 3;

  function txt(id, v) { var el = $(id); if (el) el.textContent = v; }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function num(id) { return C.toNumber(val(id)); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  /* ---------- 순수 계산부(테스트 대상) ---------- */
  I.planFor = function (width, height, opts) {
    var fit = C.fitWithin(width, height, opts.maxWidth, opts.maxHeight);
    return { width: fit.width, height: fit.height, scale: fit.scale, resized: fit.resized };
  };

  I.pickFormat = function (requested, originalType) {
    if (requested && requested !== 'keep') return FORMAT[requested].mime;
    if (originalType === 'image/png') return 'image/png';
    if (originalType === 'image/webp') return 'image/webp';
    return 'image/jpeg';
  };

  /* ---------- 브라우저 처리 ---------- */
  function canUseCanvas() {
    try {
      var c = document.createElement('canvas');
      return !!(c && typeof c.getContext === 'function' && c.getContext('2d'));
    } catch (e) { return false; }
  }

  function loadBitmap(file) {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () {
        return createImageBitmap(file);
      }).catch(function () { return loadWithImage(file); });
    }
    return loadWithImage(file);
  }

  function loadWithImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        resolve({ width: img.naturalWidth, height: img.naturalHeight, _img: img, _url: url });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했습니다.')); };
      img.src = url;
    });
  }

  function encode(src, width, height, mime, quality) {
    return new Promise(function (resolve, reject) {
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('캔버스를 쓸 수 없습니다.')); return; }
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(src, 0, 0, width, height);
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error('변환에 실패했습니다.')); return; }
          resolve(blob);
        }, mime, quality);
      } else {
        try {
          var dataUrl = canvas.toDataURL(mime, quality);
          var bin = atob(dataUrl.split(',')[1]);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: mime }));
        } catch (e) { reject(e); }
      }
    });
  }

  async function compressOne(item, opts) {
    var src = item.bitmap || (item.bitmap = await loadBitmap(item.file));
    var plan = I.planFor(src.width, src.height, opts);
    var mime = I.pickFormat(opts.format, item.file.type);
    var quality = opts.quality;
    var blob;

    if (opts.targetBytes > 0 && mime !== 'image/png') {
      var steps = [];
      for (var i = 0; i < QUALITY_STEPS.length; i++) {
        var b = await encode(src, plan.width, plan.height, mime, QUALITY_STEPS[i]);
        steps.push({ q: QUALITY_STEPS[i], size: b.size, blob: b });
      }
      var pick = C.chooseStepQuality(steps, opts.targetBytes);
      var found = steps.filter(function (s) { return s.q === pick.quality; })[0];
      blob = found ? found.blob : steps[steps.length - 1].blob;
      quality = pick.quality;

      var round = 0;
      while (blob.size > opts.targetBytes && round < MAX_TARGET_ROUNDS) {
        plan = { width: Math.max(1, Math.round(plan.width * 0.8)), height: Math.max(1, Math.round(plan.height * 0.8)) };
        for (var j = 0; j < 3; j++) {
          var b2 = await encode(src, plan.width, plan.height, mime, QUALITY_STEPS[j + 2]);
          if (b2.size <= opts.targetBytes || j === 2) { blob = b2; quality = QUALITY_STEPS[j + 2]; break; }
        }
        round++;
      }
    } else {
      blob = await encode(src, plan.width, plan.height, mime, quality);
    }

    item.result = {
      blob: blob,
      size: blob.size,
      width: plan.width,
      height: plan.height,
      mime: mime,
      name: C.outputName(item.file.name, mime === 'image/webp' ? 'webp' : (mime === 'image/png' ? 'png' : 'jpeg')),
      quality: quality,
      meetsTarget: opts.targetBytes > 0 ? blob.size <= opts.targetBytes : true
    };
    return item.result;
  }

  /* ---------- 화면 ---------- */
  function renderList() {
    var list = $('img-list');
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    I.items.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'img-item';

      var thumb = document.createElement('img');
      thumb.alt = item.file.name;
      if (item.result) thumb.src = URL.createObjectURL(item.result.blob);
      else if (item.preview) thumb.src = item.preview;
      row.appendChild(thumb);

      var info = document.createElement('div');
      var name = document.createElement('div');
      name.className = 'nm';
      name.textContent = item.file.name;
      info.appendChild(name);

      var size = document.createElement('div');
      size.className = 'sz';
      var before = C.formatBytes(item.file.size);
      if (item.status === 'done' && item.result) {
        var pct = item.file.size > 0 ? Math.round((1 - item.result.size / item.file.size) * 100) : 0;
        size.textContent = before + ' → ' + C.formatBytes(item.result.size) + ' (' + (pct >= 0 ? pct + '%↓' : Math.abs(pct) + '%↑') + ') · ' + item.result.width + '×' + item.result.height;
      } else if (item.status === 'fail') {
        size.textContent = before + ' · 변환 실패';
      } else if (item.status === 'working') {
        size.textContent = before + ' · 처리 중…';
      } else {
        size.textContent = before + ' · 대기';
      }
      info.appendChild(size);
      row.appendChild(info);

      var act = document.createElement('div');
      act.className = 'act';
      if (item.result) {
        var dl = document.createElement('button');
        dl.type = 'button';
        dl.textContent = '저장';
        dl.addEventListener('click', function () { saveItem(item); });
        act.appendChild(dl);
      }
      var del = document.createElement('button');
      del.type = 'button';
      del.textContent = '빼기';
      del.addEventListener('click', function () { removeItem(item); });
      act.appendChild(del);
      row.appendChild(act);

      list.appendChild(row);
    });
    txt('img-count', I.items.length ? I.items.length + '장' : '');
    var zipBtn = $('img-zip');
    if (zipBtn) zipBtn.disabled = !I.items.some(function (i2) { return !!i2.result; });
  }

  function saveItem(item) {
    if (!item.result || !window.WN) return;
    window.WN.download(item.result.blob, item.result.name);
  }

  function addFiles(files) {
    var added = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!/^image\//.test(f.type)) continue;
      I.items.push({ id: ++I.seq, file: f, status: 'wait', result: null, preview: URL.createObjectURL(f) });
      added++;
    }
    renderList();
    if (added) txt('img-note', added + '장을 담았습니다. 설정을 고르고 [압축 시작]을 누르세요.');
    return added;
  }

  function removeItem(item) {
    I.items = I.items.filter(function (x) { return x !== item; });
    if (item.preview) URL.revokeObjectURL(item.preview);
    renderList();
  }

  I.addFiles = addFiles;
  I.removeItem = removeItem;

  I.run = async function () {
    if (I.running) return { processed: 0 };
    I.running = true;
    var opts = {
      format: val('img-format') || 'keep',
      maxWidth: num('img-maxw'),
      maxHeight: num('img-maxh'),
      quality: Math.min(0.95, Math.max(0.2, num('img-quality') / 100 || 0.8)),
      targetBytes: num('img-target') * 1024
    };
    var done = 0, failed = 0;
    for (var i = 0; i < I.items.length; i++) {
      var item = I.items[i];
      item.status = 'working';
      renderList();
      try {
        await compressOne(item, opts);
        item.status = 'done';
        done++;
      } catch (e) {
        item.status = 'fail';
        failed++;
      }
      renderList();
    }
    I.running = false;
    var msg = done + '장을 처리했습니다.';
    if (failed) msg += ' ' + failed + '장은 실패했습니다.';
    txt('img-note', msg + ' 결과는 이 브라우저 안에서만 만들어졌고 서버로 보내지 않았습니다.');
    return { processed: done, failed: failed };
  };

  I.zipAll = function () {
    var ready = I.items.filter(function (x) { return !!x.result; });
    if (!ready.length) return null;
    var files = [];
    var used = {};
    ready.forEach(function (item) {
      var name = item.result.name;
      if (used[name]) { used[name] += 1; name = name.replace(/(\.[^.]+)$/, '-' + used[name] + '$1'); }
      else used[name] = 1;
      var buffer = item._buffer;
      files.push({ name: name, data: new Uint8Array(buffer) });
    });
    var zip = C.zipStore(files);
    var blob = new Blob([zip], { type: 'application/zip' });
    if (window.WN) window.WN.download(blob, 'waglnet-images.zip');
    return blob.size;
  };

  async function prepareZip() {
    for (var i = 0; i < I.items.length; i++) {
      var item = I.items[i];
      if (item.result && !item._buffer) {
        item._buffer = await item.result.blob.arrayBuffer();
      }
    }
    return I.zipAll();
  }

  function init() {
    var q = $('img-quality');
    if (q) q.addEventListener('input', function () { txt('img-quality-val', q.value + '%'); });
    var clearBtn = $('img-clear');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      I.items = [];
      renderList();
      txt('img-note', '목록을 비웠습니다.');
    });
    txt('img-quality-val', (q ? q.value : 80) + '%');
    renderList();

    if (!canUseCanvas()) {
      txt('img-note', '이 브라우저에서는 이미지 변환을 사용할 수 없습니다. 최신 Chrome·Edge·Safari를 써 주세요.');
      return;
    }
    var input = $('img-input');
    if (input) input.addEventListener('change', function () { addFiles(input.files); });
    var drop = $('img-drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); });
      });
      ['dragleave', 'drop'].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
      });
    }
    var q = $('img-quality');
    if (q) q.addEventListener('input', function () { txt('img-quality-val', q.value + '%'); });
    var runBtn = $('img-run');
    if (runBtn) runBtn.addEventListener('click', function () { I.run(); });
    var zipBtn = $('img-zip');
    if (zipBtn) zipBtn.addEventListener('click', function () { prepareZip(); });
    txt('img-quality-val', (q ? q.value : 80) + '%');
    renderList();
  }

  window.WNImage = I;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
