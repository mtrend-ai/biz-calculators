/* =========================================================
   사장님 계산기 — 공통 유틸리티
   모든 계산은 브라우저에서만 처리되며 서버로 전송하지 않습니다.
   ========================================================= */
(function () {
  'use strict';

  var window_ = window;
  var B = (window_.BizCalc = window_.BizCalc || {});
  var NF = new Intl.NumberFormat('ko-KR');

  /* ---------- 숫자 포맷 ---------- */
  B.fmt = function (n) {
    if (n === null || n === undefined || !isFinite(n)) return '0';
    var v = Math.round(n);
    if (Object.is(v, -0)) v = 0;
    return NF.format(v);
  };
  B.won = function (n) {
    return B.fmt(n) + '원';
  };
  B.signedWon = function (n) {
    var v = Math.round(n);
    if (v > 0) return '+' + NF.format(v) + '원';
    if (v < 0) return '−' + NF.format(Math.abs(v)) + '원';
    return '0원';
  };
  B.pct = function (n, digits) {
    if (n === null || n === undefined || !isFinite(n)) n = 0;
    var d = digits === undefined ? 1 : digits;
    return Number(n).toFixed(d) + '%';
  };
  B.num = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  B.clamp = function (v, min, max) {
    return Math.min(Math.max(v, min), max);
  };
  B.floor10 = function (n) {
    return Math.floor(n / 10 + 1e-9) * 10;
  };
  B.roundUpTo = function (n, unit) {
    if (!isFinite(n) || unit <= 0) return n;
    return Math.ceil((n - 1e-9) / unit) * unit;
  };
  B.$ = function (sel, root) {
    return (root || document).querySelector(sel);
  };
  B.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  B.setHTML = function (el, html) {
    if (el) el.innerHTML = html;
  };
  B.setText = function (el, text) {
    if (el) el.textContent = text;
  };

  /* ---------- 라디오 ---------- */
  B.radioValue = function (name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : null;
  };
  B.setRadio = function (name, value) {
    var list = document.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < list.length; i++) {
      list[i].checked = list[i].value === String(value);
    }
  };

  /* ---------- 로컬 저장소 (실패해도 조용히 무시) ---------- */
  B.store = {
    get: function (key) {
      try {
        var raw = window_.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },
    set: function (key, value) {
      try {
        window_.localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        /* 시크릿 모드 등에서는 저장하지 않음 */
      }
    },
    remove: function (key) {
      try {
        window_.localStorage.removeItem(key);
      } catch (e) {
        /* ignore */
      }
    }
  };

  /* ---------- 숫자 입력칸: 천 단위 콤마 자동 포맷 ---------- */
  B.formatNumberInput = function (inp) {
    var allowDecimal = inp.dataset.num === 'decimal';
    var raw = inp.value;
    var caretAtEnd = false;
    try {
      caretAtEnd = inp.selectionStart === raw.length;
    } catch (e) {
      caretAtEnd = true;
    }
    var s = String(raw).replace(/[^\d.]/g, '');
    if (!allowDecimal) {
      s = s.replace(/\./g, '');
    } else {
      var parts = s.split('.');
      s = parts.shift() + (parts.length ? '.' + parts.join('').slice(0, 2) : '');
    }
    if (s === '' || s === '.') {
      inp.value = '';
      return;
    }
    var seg = s.split('.');
    var intPart = seg[0].replace(/^0+(?=\d)/, '');
    var out = intPart === '' ? '0' : parseInt(intPart, 10).toLocaleString('ko-KR');
    if (seg.length > 1) out += '.' + seg[1];
    inp.value = out;
    if (caretAtEnd) {
      try {
        inp.setSelectionRange(out.length, out.length);
      } catch (e) {
        /* ignore */
      }
    }
  };

  B.initNumberInputs = function (root) {
    B.$$('input[data-num]', root || document).forEach(function (inp) {
      inp.setAttribute('inputmode', inp.dataset.num === 'decimal' ? 'decimal' : 'numeric');
      inp.setAttribute('autocomplete', 'off');
      inp.setAttribute('spellcheck', 'false');
      inp.addEventListener('input', function () {
        B.formatNumberInput(inp);
      });
      inp.addEventListener('focus', function () {
        try {
          inp.select();
        } catch (e) {
          /* ignore */
        }
      });
    });
  };

  /* ---------- 토스트 ---------- */
  var toastTimer = null;
  B.toast = function (msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
    }, 2200);
  };

  /* ---------- 클립보드 복사 ---------- */
  B.copy = function (text, okMsg) {
    function done() {
      B.toast(okMsg || '복사되었습니다');
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        done();
      } catch (e) {
        B.toast('복사에 실패했습니다. 길게 눌러 직접 복사해 주세요.');
      }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  };

  /* ---------- 도넛 차트 (SVG) ---------- */
  B.renderDonut = function (svg, segments, opts) {
    if (!svg) return;
    opts = opts || {};
    var R = 74;
    var CX = 100;
    var CY = 100;
    var C = 2 * Math.PI * R;
    var SW = 26;
    var positive = [];
    var total = 0;
    segments.forEach(function (s) {
      if (s.value > 0) {
        positive.push(s);
        total += s.value;
      }
    });
    var html = '';
    html +=
      '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="#eef2f7" stroke-width="' + SW + '"></circle>';
    if (total > 0 && positive.length) {
      var gap = positive.length > 1 ? 1.8 : 0;
      var offset = 0;
      positive.forEach(function (s) {
        var share = s.value / total;
        var len = share * C;
        var draw = Math.max(len - gap, 0.6);
        if (share >= 0.999) {
          html +=
            '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="' + s.color + '" stroke-width="' + SW + '"></circle>';
        } else {
          html +=
            '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="' + s.color + '" stroke-width="' + SW +
            '" stroke-dasharray="' + draw.toFixed(2) + ' ' + (C - draw).toFixed(2) +
            '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + CX + ' ' + CY + ')"></circle>';
        }
        offset += len;
      });
    }
    var labelY = opts.sub ? 92 : 99;
    var mainY = opts.sub ? 119 : 125;
    html +=
      '<text x="100" y="' + labelY + '" text-anchor="middle" class="donut-label">' + (opts.label || '') + '</text>';
    html +=
      '<text x="100" y="' + mainY + '" text-anchor="middle" class="donut-main' + (opts.negative ? ' is-neg' : '') + '">' +
      (opts.main || '') + '</text>';
    if (opts.sub) {
      html += '<text x="100" y="138" text-anchor="middle" class="donut-sub">' + opts.sub + '</text>';
    }
    svg.innerHTML = html;
    if (opts.ariaLabel) svg.setAttribute('aria-label', opts.ariaLabel);
  };

  /* ---------- 입력 초기화 도우미: data-default 속성으로 기본값 복원 ---------- */
  B.resetToDefaults = function (root) {
    B.$$('[data-default]', root || document).forEach(function (el) {
      if (el.type === 'checkbox') {
        el.checked = el.dataset.default === 'true';
      } else if (el.type === 'radio') {
        el.checked = el.value === el.dataset.default;
      } else {
        el.value = el.dataset.default;
      }
    });
  };

  /* ---------- 결과 복사 버튼 공통 연결 ---------- */
  B.bindActionButtons = function (opts) {
    var copyBtn = document.getElementById('btnCopy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        B.copy(opts.getSummary(), '결과가 복사되었습니다');
      });
    }
    var printBtn = document.getElementById('btnPrint');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        window_.print();
      });
    }
    var resetBtn = document.getElementById('btnReset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        opts.reset();
      });
    }
  };
})();
