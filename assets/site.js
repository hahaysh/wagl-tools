/* 와글넷(WaglNet) — 사이트 공통 스크립트
 * 탭 전환 · 금액 입력 서식 · 광고 슬롯 · 복사/저장 같은 잔심부름만 담당한다.
 * 계산은 calc.js, 도구별 화면은 tool-*.js에 있다. */
(function () {
  'use strict';

  var CFG = window.WAGLNET_CONFIG || {};
  window.WN = window.WN || {};

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    var list = (root || document).querySelectorAll(sel);
    return Array.prototype.slice.call(list || []);
  };
  window.WN.$ = $;
  window.WN.$$ = $$;

  /* ---------- 탭 ---------- */
  function setupTabs() {
    $$('[data-tabs]').forEach(function (bar) {
      var tabs = $$('[role="tab"]', bar);
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          activate(bar, tab.getAttribute('data-tab') || tab.getAttribute('aria-controls'));
        });
        tab.addEventListener('keydown', function (e) {
          var i = tabs.indexOf(tab);
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            var next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
            next.focus();
            next.click();
            e.preventDefault();
          }
        });
      });
    });

    function activate(bar, targetId) {
      if (!targetId) return;
      $$('[role="tab"]', bar).forEach(function (t) {
        var on = t.getAttribute('aria-controls') === targetId || t.getAttribute('data-tab') === targetId;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      var panels = $$('[role="tabpanel"]', bar.parentNode);
      panels.forEach(function (p) { p.hidden = p.id !== targetId; });
    }
    window.WN.activateTab = function (targetId) {
      var bar = $('[data-tabs]');
      if (bar) activate(bar, targetId);
    };
  }

  /* 첫 탭이 아니면 감춘다 */
  function initPanels() {
    $$('[data-tabs]').forEach(function (bar) {
      var panelRoot = bar.parentNode;
      $$('[role="tabpanel"]', panelRoot).forEach(function (p, i) { p.hidden = i !== 0; });
    });
  }

  /* ---------- 금액 입력 서식 ---------- */
  function setupMoneyInputs() {
    $$('input[data-money]').forEach(function (el) {
      el.addEventListener('input', function () {
        var digits = String(el.value).replace(/[^\d]/g, '');
        el.value = digits === '' ? '' : Number(digits).toLocaleString('en-US');
      });
    });
  }

  /* ---------- 복사 ---------- */
  window.WN.copyText = function (text, okMsg, failMsg) {
    var t = String(text == null ? '' : text);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(t).then(function () {
        toast(okMsg || '복사했어요');
        return true;
      }).catch(function () {
        toast(failMsg || '복사하지 못했어요. 직접 선택해 복사해 주세요.');
        return false;
      });
    }
    toast(failMsg || '이 브라우저는 자동 복사를 지원하지 않아요.');
    return Promise.resolve(false);
  };

  var toastTimer = null;
  function toast(msg) {
    var el = $('#wn-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wn-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }
  window.WN.toast = toast;

  /* ---------- 파일 내려받기 ---------- */
  window.WN.download = function (blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 1500);
  };

  /* ---------- 광고 슬롯 ---------- */
  function setupAds() {
    var client = CFG.adsenseClient;
    var slots = $$('[data-ad]');
    if (!client) return;                       // 승인 전에는 자리 안내문만 남긴다
    var scriptLoaded = false;
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad');
      var id = (CFG.adsenseSlots || {})[key];
      if (!id) return;
      var ph = slot.querySelector('.ad-ph');
      if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', client);
      ins.setAttribute('data-ad-slot', id);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      slot.appendChild(ins);
      if (!scriptLoaded) {
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
        s.crossOrigin = 'anonymous';
        document.head.appendChild(s);
        scriptLoaded = true;
      }
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 환경 */ }
    });
  }

  /* ---------- 제휴 자리 ---------- */
  function setupAffiliates() {
    $$('[data-affiliate]').forEach(function (box) {
      var key = box.getAttribute('data-affiliate');
      var href = (CFG.affiliates || {})[key];
      var btn = box.querySelector('a.btn');
      if (!btn) return;
      if (href) btn.setAttribute('href', href);
      else {
        btn.addEventListener('click', function (e) { e.preventDefault(); });
        btn.setAttribute('aria-disabled', 'true');
      }
    });
    $$('[data-studio-link]').forEach(function (box) {
      var btn = box.querySelector('a.btn');
      if (!btn) return;
      if (CFG.studioUrl) btn.setAttribute('href', CFG.studioUrl);
      else {
        btn.addEventListener('click', function (e) { e.preventDefault(); });
        btn.textContent = '곧 만나요';
        btn.setAttribute('aria-disabled', 'true');
      }
    });
  }

  /* ---------- 연도 ---------- */
  function setupYear() {
    $$('[data-year]').forEach(function (el) {
      el.textContent = String(new Date().getFullYear());
    });
  }

  function boot() {
    initPanels();
    setupTabs();
    setupMoneyInputs();
    setupAds();
    setupAffiliates();
    setupYear();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
