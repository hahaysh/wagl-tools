/* 와글툴 자가진단 — check.html 전용. calc.js가 먼저 로드된 뒤 실행됩니다. */
(function () {
  'use strict';
  var C = window.WaglCalc;
  var results = [];

  function eq(name, actual, expected) {
    var ok = JSON.stringify(actual) === JSON.stringify(expected);
    results.push({ name: name, ok: ok, detail: ok ? '' : ('실제 ' + JSON.stringify(actual) + ' / 기대 ' + JSON.stringify(expected)) });
  }

  function engineChecks() {
    eq('부가세 공급가액 기준', C.vatFromSupply(1000000).total, 1100000);
    eq('부가세 합계 역산', C.vatFromTotal(1100000).supply, 1000000);
    eq('부가세 끝수 처리', C.vatFromTotal(1000001).supply, 909092);
    eq('일반과세 납부세액', C.generalVat({ salesSupply: 10000000, purchaseSupply: 4000000 }).payable, 595000);
    eq('간이과세 15% 세액', C.simplifiedVat({ supplyTotal: 60000000, industryKey: 'retail' }).taxBefore, 900000);
    eq('원천징수 3.3%', C.withholding({ amount: 1000000, type: 'business' }).net, 967000);
    eq('기타소득 8.8%', C.withholding({ amount: 1000000, type: 'other' }).net, 912000);
    eq('4대보험 합계', C.fourInsurance({ monthlyGross: 3000000, nonTaxable: 200000 }).total, 272086);
    eq('실수령액', C.netPay({ annualGross: 36000000, nonTaxable: 200000, dependents: 1 }).monthlyNet, 2632865);
    eq('퇴직금', C.severance({ startDate: '2020-01-01', endDate: '2026-12-31', monthlyWage: 3000000, annualBonus: 6000000, annualLeaveAllowance: 600000 }).pay, 24328629);
    eq('EUC-KR 바이트', C.textStats('안녕하세요 반갑습니다').eucKrBytes, 21);
    eq('ZIP 서명', C.crc32 ? C.crc32(new Uint8Array([49, 50, 51, 52, 53, 54, 55, 56, 57])) : -1, 0xCBF43926);
  }

  function canvasCheck() {
    return new Promise(function (resolve) {
      try {
        var canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        var ctx = canvas.getContext('2d');
        if (!ctx) { results.push({ name: '캔버스 사용', ok: false, detail: '2D 컨텍스트를 만들 수 없습니다' }); resolve(); return; }
        var grd = ctx.createLinearGradient(0, 0, 800, 600);
        grd.addColorStop(0, '#1e2f41');
        grd.addColorStop(1, '#ed524f');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 800, 600);
        results.push({ name: '캔버스 사용', ok: true, detail: '' });

        canvas.toBlob(function (blob) {
          var ok = !!blob && blob.type === 'image/jpeg' && blob.size > 1000;
          results.push({ name: 'JPG 인코딩', ok: ok, detail: blob ? (blob.type + ' ' + Math.round(blob.size / 1024) + 'KB') : '결과 없음' });
          var pick = C.chooseStepQuality([{ q: 0.9, size: 300000 }, { q: 0.7, size: 150000 }], 200000);
          eq('품질 자동 선택', pick.quality, 0.7);
          resolve();
        }, 'image/jpeg', 0.8);
      } catch (e) {
        results.push({ name: '캔버스 사용', ok: false, detail: String(e) });
        resolve();
      }
    });
  }

  function render() {
    var pass = results.filter(function (r) { return r.ok; }).length;
    var fail = results.length - pass;
    var summary = document.getElementById('st-summary');
    var detail = document.getElementById('st-detail');
    var list = document.getElementById('st-list');
    summary.textContent = fail === 0 ? (pass + '개 모두 통과') : (fail + '개 실패');
    detail.textContent = fail === 0
      ? '이 브라우저에서 모든 도구가 정상 동작합니다.'
      : '실패한 항목을 확인해 문의로 알려 주세요.';
    list.innerHTML = '';
    results.forEach(function (r) {
      var k = document.createElement('div');
      k.className = 'k';
      k.textContent = (r.ok ? '✓ ' : '✗ ') + r.name + (r.detail ? ' — ' + r.detail : '');
      list.appendChild(k);
    });
  }

  document.getElementById('st-run').addEventListener('click', function () {
    results = [];
    document.getElementById('st-summary').textContent = '검사 중…';
    engineChecks();
    canvasCheck().then(render);
  });
})();
