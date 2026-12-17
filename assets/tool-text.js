/* 글자수·바이트 계산기 + 글 정리 */
(function () {
  'use strict';
  var C = window.WaglCalc;
  var $ = function (id) { return document.getElementById(id); };
  var X = {};
  var UNIT_LABEL = { chars: '자(공백 포함)', 'chars-nospace': '자(공백 제외)', bytes: '바이트(EUC-KR)', utf8: '바이트(UTF-8)' };

  function txt(id, v) { var el = $(id); if (el) el.textContent = v; }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  function measure(unit, stats) {
    if (unit === 'chars-nospace') return stats.charsNoSpace;
    if (unit === 'bytes') return stats.eucKrBytes;
    if (unit === 'utf8') return stats.utf8Bytes;
    return stats.chars;
  }

  X.compute = function () {
    var text = val('txt-input');
    var s = C.textStats(text);
    txt('st-chars', C.comma(s.chars));
    txt('st-chars-nospace', C.comma(s.charsNoSpace));
    txt('st-words', C.comma(s.words));
    txt('st-lines', C.comma(s.lines));
    txt('st-sentences', C.comma(s.sentences));
    txt('st-utf8', C.comma(s.utf8Bytes));
    txt('st-euckr', C.comma(s.eucKrBytes));
    txt('st-wongoji', C.comma(s.wonGoJi) + '매');
    txt('st-read', s.readingMinutes + '분');

    var unit = val('txt-limit-unit') || 'chars';
    var limit = C.toNumber(val('txt-limit'));
    var current = measure(unit, s);
    var gauge = $('txt-gauge');
    var bar = $('txt-gauge-bar');
    if (limit > 0) {
      var pct = Math.min(100, Math.round((current / limit) * 100));
      if (bar) bar.style.width = pct + '%';
      if (gauge && gauge.classList) {
        if (current > limit) gauge.classList.add('over'); else gauge.classList.remove('over');
      }
      var over = current - limit;
      txt('txt-remain', over > 0
        ? '초과 ' + C.comma(over) + ' ' + (unit === 'chars' || unit === 'chars-nospace' ? '자' : '바이트')
        : C.comma(limit - current) + ' ' + (unit === 'chars' || unit === 'chars-nospace' ? '자' : '바이트') + ' 남음');
      txt('txt-limit-note', UNIT_LABEL[unit] + ' 기준 ' + C.comma(limit) + '까지 · 현재 ' + C.comma(current));
    } else {
      if (bar) bar.style.width = '0%';
      if (gauge && gauge.classList) gauge.classList.remove('over');
      txt('txt-remain', '제한을 넣으면 남은 글자·바이트를 계산합니다');
      txt('txt-limit-note', '자소서·과제 안내에 있는 "공백 제외 1,000자" 같은 기준을 그대로 넣어 보세요.');
    }

    txt('txt-note', s.eucKrUnrepresentable > 0
      ? '이모지 등 EUC-KR로 저장할 수 없는 문자 ' + s.eucKrUnrepresentable + '개가 있습니다. 일부 입력창은 이 문자를 받지 않습니다.'
      : '');
    return s;
  };

  X.clean = function () {
    var el = $('txt-input');
    if (!el) return '';
    var out = C.normalizeText(el.value, {
      collapseSpaces: checked('opt-spaces'),
      trimLines: checked('opt-lines'),
      removeEmptyLines: checked('opt-empty-lines'),
      unifyQuotes: checked('opt-quotes'),
      removeZeroWidth: true,
      stripEmoji: checked('opt-emoji')
    });
    el.value = out;
    X.compute();
    return out;
  };

  var SAMPLE = '고객의 불편을 먼저 발견하는 사람이 되고 싶습니다.\n\n' +
    '대학 시절 동아리 회비 관리가 매달 엑셀로 흔어지던 문제를 보고, 구글 스프레드시트로 자동 정산표를 만들어 3년간 이어 왔습니다. ' +
    '회비 누락은 없어졌고, 정산에 쓰던 주말 두 시간도 사라졌습니다.\n\n' +
    '이후 인턴으로 근무하며 보고서 작성 시간을 줄이는 매크로를 만들어 팀에 공유했고, 지금도 그 파일이 쓰이고 있다는 말을 들었습니다. ' +
    '앞으로도 숫자와 반복 작업 사이에서 생기는 작은 불편을 줄이는 일을 하고 싶습니다.';

  function init() {
    var input = $('txt-input');
    if (input) {
      input.addEventListener('input', function () { X.compute(); });
    }
    var controls = document.querySelectorAll('[data-text-input]');
    for (var i = 0; i < controls.length; i++) {
      controls[i].addEventListener('input', function () { X.compute(); });
      controls[i].addEventListener('change', function () { X.compute(); });
    }
    var cleanBtn = $('txt-clean');
    if (cleanBtn) cleanBtn.addEventListener('click', function () { X.clean(); });
    var copyBtn = $('txt-copy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      if (window.WN && window.WN.copyText) window.WN.copyText(val('txt-input'), '본문을 복사했어요');
    });
    var saveBtn = $('txt-save');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      if (!window.WN || !window.WN.download) return;
      var blob = new Blob([val('txt-input')], { type: 'text/plain;charset=utf-8' });
      window.WN.download(blob, 'waglnet-text.txt');
    });
    var clearBtn = $('txt-clear');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      var el = $('txt-input');
      if (el) { el.value = ''; X.compute(); }
    });
    var fills = document.querySelectorAll('[data-fill]');
    for (var k = 0; k < fills.length; k++) {
      fills[k].addEventListener('click', function () {
        var el = $('txt-input');
        if (el) { el.value = SAMPLE; X.compute(); }
      });
    }
    var limits = document.querySelectorAll('[data-limit]');
    for (var m = 0; m < limits.length; m++) {
      limits[m].addEventListener('click', function () {
        var l = $('txt-limit');
        var u = $('txt-limit-unit');
        if (l) l.value = this.getAttribute('data-limit');
        if (u) u.value = this.getAttribute('data-unit');
        X.compute();
      });
    }
    X.compute();
  }

  window.WNText = X;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
