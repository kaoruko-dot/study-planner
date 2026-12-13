/* 공부 플래너 — 단일 앱 스크립트
   로컬 저장(localStorage) 우선, 로그인 시 Firestore(study_planners/{uid}) 실시간 동기화 */
(function () {
  'use strict';

  /* ================= util ================= */
  var WD = ['월', '화', '수', '목', '금', '토', '일'];
  var WD_FULL = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
  var COLORS = ['#e8534a', '#3b6fe0', '#12a594', '#7a54d6', '#2f9d55', '#d97706', '#0e8fb8', '#c2478f', '#64748b'];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function id(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }
  function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayISO() { return isoDate(new Date()); }
  function parseISO(s) {
    var p = String(s || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDays(iso, n) {
    var d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return isoDate(d);
  }
  function weekdayIdx(iso) { return (parseISO(iso).getDay() + 6) % 7; }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  function fmtDate(iso) {
    var d = parseISO(iso);
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. (' + WD[weekdayIdx(iso)] + ')';
  }
  function fmtDateShort(iso) {
    var d = parseISO(iso);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function fmtMin(m) {
    m = Math.round(num(m));
    if (m <= 0) return '0분';
    var h = Math.floor(m / 60), mm = m % 60;
    if (h && mm) return h + '시간 ' + mm + '분';
    if (h) return h + '시간';
    return mm + '분';
  }
  function fmtMinShort(m) {
    m = Math.round(num(m));
    var h = Math.floor(m / 60), mm = m % 60;
    if (h) return h + ':' + pad2(mm);
    return mm + '분';
  }
  function fmtUnits(u) {
    u = Math.round(num(u) * 10) / 10;
    return (Number.isInteger(u) ? String(u) : String(u));
  }
  function stableString(v) {
    try {
      if (Array.isArray(v)) return '[' + v.map(stableString).join(',') + ']';
      if (v && typeof v === 'object') {
        return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stableString(v[k]); }).join(',') + '}';
      }
      return JSON.stringify(v);
    } catch (e) { return ''; }
  }

  /* ---- icons (2D line) ---- */
  var I = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5 9.5 17.5 19.5 6.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    later: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h12"/><path d="M13 7l5 5-5 5"/><path d="M20 5v14"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5h6v2M6.5 7l1 12h9l1-12"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s4.5 4.2 4.5 8.2A4.5 4.5 0 0 1 12 15.7a4.5 4.5 0 0 1-4.5-4.5C7.5 7.2 12 3 12 3z"/><path d="M12 21c3.6 0 6.5-2.4 6.5-5.4 0-1.2-.4-2.3-1-3.3"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H12v16H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M20 6.5A2.5 2.5 0 0 0 17.5 4H12v16h5.5A2.5 2.5 0 0 1 20 22z"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l8.5 15h-17z"/><path d="M12 10v4"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-13.7-5.3L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 13.7 5.3L20 16"/><path d="M20 20v-4h-4"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 21c1.3-3.4 4-5 7.5-5s6.2 1.6 7.5 5"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2c0-.8.9-1.3 1.6-.9l8.2 6.8c.5.4.5 1.3 0 1.7l-8.2 6.8c-.7.5-1.6 0-1.6-.9z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.3" y="5" width="4.2" height="14" rx="1.4"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.3l1.1-1.6c.3-.4.7-.6 1.2-.6h3.8c.5 0 .9.2 1.2.6L16.2 6h1.3A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.4" r="3.4"/></svg>'
  };

  /* ================= state ================= */
  var LS_KEY = 'sp_data_v1';
  var S = loadState();
  var UI = {
    view: 'today', calMonth: null, calSel: null,
    wiz: null, authMode: 'login', authBusy: false,
    timer: null, toastSeq: 0
  };

  function blankState() { return { planners: [], activeId: null, settings: {} }; }

  function normalizeState(o) {
    var st = blankState();
    if (!o || typeof o !== 'object') return st;
    if (Array.isArray(o.planners)) {
      st.planners = o.planners.filter(function (p) { return p && p.id; }).map(normalizePlanner);
    }
    st.activeId = o.activeId && st.planners.some(function (p) { return p.id === o.activeId; }) ? o.activeId : (st.planners[0] ? st.planners[0].id : null);
    st.settings = (o.settings && typeof o.settings === 'object') ? o.settings : {};
    return st;
  }
  function normalizePlanner(p) {
    p = p || {};
    p.id = p.id || id('p');
    p.title = String(p.title || '내 공부 계획');
    p.examDate = String(p.examDate || addDays(todayISO(), 30));
    p.avail = Array.isArray(p.avail) && p.avail.length === 7 ? p.avail.map(function (v) { return Math.max(0, Math.round(num(v))); }) : [180, 180, 180, 180, 180, 240, 240];
    p.off = Array.isArray(p.off) ? p.off.filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }) : [];
    p.buffer = p.buffer && typeof p.buffer === 'object' ? { on: p.buffer.on !== false, days: clamp(Math.round(num(p.buffer.days) || 3), 0, 14) } : { on: true, days: 3 };
    p.subjects = Array.isArray(p.subjects) ? p.subjects.filter(function (s) { return s && s.name; }).map(function (s, i) {
      return {
        id: s.id || id('s'),
        name: String(s.name),
        color: s.color || COLORS[i % COLORS.length],
        prio: clamp(Math.round(num(s.prio) || 2), 1, 3),
        items: Array.isArray(s.items) ? s.items.filter(function (it) { return it && it.name; }).map(function (it) {
          return {
            id: it.id || id('i'),
            name: String(it.name),
            unit: String(it.unit || '회'),
            total: Math.max(0, num(it.total)),
            mpu: Math.max(1, Math.round(num(it.mpu) || 30)),
            done: clamp(num(it.done), 0, Math.max(0, num(it.total)))
          };
        }) : []
      };
    }) : [];
    p.routines = Array.isArray(p.routines) ? p.routines.filter(function (r) { return r && r.title; }).map(function (r) {
      return {
        id: r.id || id('r'), title: String(r.title), minutes: Math.max(0, Math.round(num(r.minutes) || 10)),
        days: Array.isArray(r.days) && r.days.length && r.days.length < 7 ? r.days.map(Number).filter(function (n) { return n >= 0 && n < 7; }) : null
      };
    }) : [];
    p.fixed = Array.isArray(p.fixed) ? p.fixed.filter(function (f) { return f && f.title; }).map(function (f) {
      return {
        id: f.id || id('f'), title: String(f.title),
        type: f.type === 'date' ? 'date' : 'weekly',
        weekday: f.type === 'weekly' ? clamp(Math.round(num(f.weekday)), 0, 6) : null,
        date: f.type === 'date' ? String(f.date || '') : '',
        minutes: Math.max(0, Math.round(num(f.minutes) || 30))
      };
    }) : [];
    p.createdAt = p.createdAt || new Date().toISOString();
    p.plan = p.plan && p.plan.days && typeof p.plan.days === 'object' ? p.plan : null;
    return p;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return blankState();
      return normalizeState(JSON.parse(raw));
    } catch (e) { return blankState(); }
  }
  var saveTimer = null;
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {}
    schedulePush();
    updateHeader();
  }
  function active() {
    if (!S.activeId) return null;
    return S.planners.filter(function (p) { return p.id === S.activeId; })[0] || null;
  }

  function toast(msg, ms) {
    var wrap = $('#toastWrap');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s';
      el.style.opacity = '0';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, ms || 2400);
  }

  /* ================= plan engine ================= */
  function weightOf(s) { return s && s.prio === 1 ? 1.25 : (s && s.prio === 3 ? 0.8 : 1); }

  function mkBlock(kind, title, minutes, extra) {
    var b = { id: id('b'), kind: kind, title: title, minutes: Math.max(0, Math.round(num(minutes))), done: false, actual: 0 };
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] !== undefined) b[k] = extra[k]; });
    return b;
  }

  function makeDay(pl, date) {
    var wd = weekdayIdx(date);
    var off = (pl.off || []).indexOf(date) >= 0;
    var cap = off ? 0 : Math.max(0, Math.round(num((pl.avail || [])[wd])));
    var day = { date: date, wd: wd, cap: cap, off: off, buffer: false, blocks: [], over: false };
    (pl.fixed || []).forEach(function (f) {
      if (f.type === 'weekly' && Number(f.weekday) === wd) {
        day.blocks.push(mkBlock('fixed', f.title, f.minutes, { ref: f.id }));
      } else if (f.type === 'date' && f.date === date) {
        day.blocks.push(mkBlock('fixed', f.title, f.minutes, { ref: f.id }));
      }
    });
    if (!off) {
      (pl.routines || []).forEach(function (r) {
        if (!r.days || r.days.indexOf(wd) >= 0) {
          day.blocks.push(mkBlock('routine', r.title, r.minutes, { ref: r.id }));
        }
      });
    }
    return day;
  }

  function dayUsed(day) {
    return day.blocks.reduce(function (a, b) { return a + num(b.minutes); }, 0);
  }
  function taskMin(day) {
    return (day ? day.blocks : []).reduce(function (a, b) { return a + (b.kind === 'task' ? num(b.minutes) : 0); }, 0);
  }

  function generatePlan(pl, startISO) {
    var exam = pl.examDate;
    var days = [];
    var cur = startISO, guard = 0;
    while (cur < exam && guard++ < 1500) {
      days.push(makeDay(pl, cur));
      cur = addDays(cur, 1);
    }
    var bd = pl.buffer && pl.buffer.on ? clamp(Math.round(num(pl.buffer.days)), 0, 14) : 0;
    bd = Math.min(bd, Math.max(0, days.length - 1));
    days.forEach(function (d, i) { d.buffer = bd > 0 && i >= days.length - bd; });

    days.forEach(function (d) { d.freeMin = Math.max(0, d.cap - dayUsed(d)); });

    var pool = [];
    (pl.subjects || []).forEach(function (s, si) {
      (s.items || []).forEach(function (it, ii) {
        var rem = Math.max(0, num(it.total) - num(it.done));
        var mpu = Math.max(1, num(it.mpu) || 30);
        if (rem > 0.001) pool.push({ sid: s.id, iid: it.id, left: rem, remUnits: rem, allocated: 0, mpu: mpu, si: si, ii: ii, title: it.name, unit: it.unit || '회' });
      });
    });
    var need = pool.reduce(function (a, p) { return a + p.left * p.mpu; }, 0);

    var workDays = days.filter(function (d) { return !d.buffer && d.freeMin > 0; });
    var free = workDays.reduce(function (a, d) { return a + d.freeMin; }, 0);

    var subjById = {};
    (pl.subjects || []).forEach(function (s) { subjById[s.id] = s; });

    function addTask(day, p, units) {
      var minutes = Math.round(units * p.mpu);
      if (minutes <= 0) return;
      day.blocks.push(mkBlock('task', p.title, minutes, {
        ref: p.iid, subjectId: p.sid, itemId: p.iid, units: Math.round(units * 100) / 100, unit: p.unit
      }));
      p.left = Math.round((p.left - units) * 1000) / 1000;
    }

    /* 고르게 채우기: 하루 목표 = 남은 분량 × (오늘 자유시간 / 남은 자유시간).
       목표에 닿을 때까지 '가장 뒤처진 항목'부터 1블록씩 채운다. */
    var remainingNeed = need, remainingFree = free, carry = 0;
    workDays.forEach(function (d) {
      if (remainingNeed <= 0.5) { remainingFree -= d.freeMin; carry = 0; return; }
      var dayTarget = remainingFree > 0 ? remainingNeed * d.freeMin / remainingFree : remainingNeed;
      // 남은 예산은 다음 날로 넘겨서 1단위도 못 채우고 버리는 시간을 없앤다
      var carryUse = Math.min(carry, 20);
      var budget = Math.max(0, Math.min(d.freeMin + carryUse, Math.round(dayTarget) + carry));
      var spent0 = 0;
      var g3 = 0;
      while (budget > 0.5 && g3++ < 200) {
        var pick = null, best = Infinity;
        pool.forEach(function (p) {
          if (p.left < 0.001 || p.mpu > budget + 0.001) return;
          var s0 = subjById[p.sid] || { prio: 2 };
          var score = p.allocated / Math.max(0.001, p.remUnits * weightOf(s0));
          if (score < best - 1e-9 || (Math.abs(score - best) < 1e-9 && pick && p.mpu > pick.mpu)) { best = score; pick = p; }
        });
        if (!pick) break;
        var maxU = Math.max(1, Math.floor(90 / pick.mpu));
        var u3 = Math.min(pick.left, maxU, Math.floor((budget + 0.001) / pick.mpu));
        if (u3 < 0.05) break;
        addTask(d, pick, u3);
        pick.allocated = Math.round((pick.allocated + u3) * 1000) / 1000;
        budget -= u3 * pick.mpu;
        spent0 += u3 * pick.mpu;
        remainingNeed -= u3 * pick.mpu;
      }
      carry = Math.max(0, Math.round(budget));
      remainingFree -= d.freeMin;
    });

    workDays.forEach(function (d) { if (taskMin(d) > d.freeMin + 30) d.over = true; });

    // 남은 분량: 마지막 날들에 몰아 넣고 초과 표시
    var leftMin = pool.reduce(function (a, p) { return a + p.left * p.mpu; }, 0);
    var overflow = Math.max(0, Math.round(need - free));
    if (leftMin > 0.5 && workDays.length) {
      var targets = workDays.slice(-Math.min(3, workDays.length));
      var ti = 0, safety = 0;
      while (leftMin > 0.5 && safety++ < 400) {
        var d2 = targets[ti % targets.length];
        var p2 = null;
        for (var i = 0; i < pool.length; i++) { if (pool[i].left > 0.001) { p2 = pool[i]; break; } }
        if (!p2) break;
        var u2 = Math.min(p2.left, Math.max(1, Math.floor(60 / p2.mpu)));
        addTask(d2, p2, u2);
        leftMin = pool.reduce(function (a, p) { return a + p.left * p.mpu; }, 0);
        ti++;
      }
      workDays.forEach(function (d) { if (dayUsed(d) > d.cap + 5) d.over = true; });
    }

    // D-3~ 총정리 버퍼
    days.forEach(function (d) {
      if (!d.buffer) return;
      var f = Math.max(0, d.cap - dayUsed(d));
      if (f <= 0) return;
      var subs = (pl.subjects || []).filter(function (s) { return (s.items || []).length; });
      if (!subs.length) {
        d.blocks.push(mkBlock('review', '총정리·복습', f, {}));
        return;
      }
      var wsum = 0;
      var wmap = subs.map(function (s) {
        var w = (s.items || []).reduce(function (a, it) { return a + num(it.total) * num(it.mpu) * weightOf(s); }, 0);
        wsum += w;
        return { s: s, w: w };
      });
      var given = 0;
      wmap.forEach(function (o, i) {
        var m = i === wmap.length - 1 ? f - given : Math.round(f * (wsum ? o.w / wsum : 1 / subs.length) / 5) * 5;
        m = Math.max(0, Math.min(m, f - given));
        given += m;
        if (m >= 10) {
          d.blocks.push(mkBlock('review', '총정리·복습', m, { subjectId: o.s.id, title: '총정리·복습 · ' + o.s.name }));
        }
      });
      if (given < f - 5) d.blocks.push(mkBlock('review', '총정리·복습', f - given, {}));
    });

    var map = {};
    days.forEach(function (d) { map[d.date] = d; });

    return {
      start: startISO, generatedAt: new Date().toISOString(),
      days: map, need: Math.round(need), free: Math.round(free),
      overflow: overflow, workDayCount: workDays.length,
      bufferDays: bd, lastDate: days.length ? days[days.length - 1].date : null
    };
  }

  function ensureDay(pl, iso) {
    if (!pl.plan) pl.plan = generatePlan(pl, iso);
    if (!pl.plan.days[iso]) pl.plan.days[iso] = makeDay(pl, iso);
    return pl.plan.days[iso];
  }

  function findItem(pl, subjectId, itemId) {
    var s = (pl.subjects || []).filter(function (x) { return x.id === subjectId; })[0];
    if (!s) return null;
    return (s.items || []).filter(function (it) { return it.id === itemId; })[0] || null;
  }

  function toggleBlock(pl, date, blockId) {
    var day = pl.plan && pl.plan.days[date];
    if (!day) return;
    var b = day.blocks.filter(function (x) { return x.id === blockId; })[0];
    if (!b) return;
    b.done = !b.done;
    if (b.kind === 'task' && b.itemId) {
      var it = findItem(pl, b.subjectId, b.itemId);
      if (it) {
        it.done = clamp(Math.round((num(it.done) + (b.done ? num(b.units) : -num(b.units))) * 100) / 100, 0, num(it.total));
      }
    }
    save();
    render();
  }

  function moveBlock(pl, date, blockId) {
    var day = pl.plan && pl.plan.days[date];
    if (!day) return;
    var idx = -1;
    day.blocks.forEach(function (x, i) { if (x.id === blockId) idx = i; });
    if (idx < 0) return;
    var next = addDays(date, 1);
    if (next >= pl.examDate) { toast('시험 전날이라 더 미룰 수 없어'); return; }
    var b = day.blocks.splice(idx, 1)[0];
    var nd = ensureDay(pl, next);
    b.moved = true;
    nd.blocks.push(b);
    save();
    render();
    var over = dayUsed(nd) - nd.cap;
    if (over > 5) toast(fmtDateShort(next) + ' 계획이 ' + fmtMin(over) + ' 넘었어. "다시 맞추기"로 균형을 잡을 수 있어.');
    else toast(fmtDateShort(next) + '로 미뤘어');
  }

  function replan(pl) {
    var t = todayISO();
    var fresh = generatePlan(pl, t);
    var old = (pl.plan && pl.plan.days) || {};
    var keep = {};
    Object.keys(old).forEach(function (k) { if (k < t) keep[k] = old[k]; });
    Object.keys(fresh.days).forEach(function (k) { keep[k] = fresh.days[k]; });
    pl.plan = fresh;
    pl.plan.days = keep;
    save();
    render();
  }

  /* ================= derived stats ================= */
  function plannedMinutes(pl) {
    return (pl.subjects || []).reduce(function (a, s) {
      return a + (s.items || []).reduce(function (b, it) { return b + num(it.total) * num(it.mpu); }, 0);
    }, 0);
  }
  function doneMinutes(pl) {
    return (pl.subjects || []).reduce(function (a, s) {
      return a + (s.items || []).reduce(function (b, it) { return b + num(it.done) * num(it.mpu); }, 0);
    }, 0);
  }
  function dayDone(day) {
    return (day ? day.blocks : []).reduce(function (a, b) { return a + (b.done ? num(b.minutes) : 0); }, 0);
  }
  function dayPlanned(day) {
    return (day ? day.blocks : []).reduce(function (a, b) { return a + num(b.minutes); }, 0);
  }
  function completedBlockMinutes(pl) {
    var m = 0;
    if (!pl.plan || !pl.plan.days) return 0;
    Object.keys(pl.plan.days).forEach(function (k) { m += dayDone(pl.plan.days[k]); });
    return m;
  }
  function plannedBlockMinutes(pl) {
    var m = 0;
    if (!pl.plan || !pl.plan.days) return 0;
    Object.keys(pl.plan.days).forEach(function (k) { m += dayPlanned(pl.plan.days[k]); });
    return m;
  }
  function streakOf(pl) {
    var t = todayISO(), n = 0, cursor = t;
    if (!pl.plan) return 0;
    if (dayDone(pl.plan.days[t]) <= 0) cursor = addDays(t, -1);
    for (var i = 0; i < 400; i++) {
      var d = pl.plan.days[cursor];
      if (!d || dayDone(d) <= 0) break;
      n++; cursor = addDays(cursor, -1);
    }
    return n;
  }
  function subjectStats(pl) {
    var list = (pl.subjects || []).map(function (s) {
      var total = (s.items || []).reduce(function (a, it) { return a + num(it.total) * num(it.mpu); }, 0);
      var done = (s.items || []).reduce(function (a, it) { return a + num(it.done) * num(it.mpu); }, 0);
      var remaining = Math.max(0, total - done);
      var cs = 0, eta = null;
      if (pl.plan) {
        var cur = todayISO(), guard = 0;
        while (cur < pl.examDate && guard++ < 800) {
          var d = pl.plan.days[cur];
          if (d) {
            d.blocks.forEach(function (b) {
              if (b.kind === 'task' && b.subjectId === s.id) cs += num(b.minutes);
            });
            if (!eta && cs >= remaining - 1 && remaining > 0) eta = cur;
          }
          cur = addDays(cur, 1);
        }
      }
      return { s: s, total: total, done: done, remaining: remaining, pct: total > 0 ? Math.round(done / total * 100) : 0, eta: eta };
    });
    return list;
  }

  /* ================= header / nav ================= */
  function updateHeader() {
    var pl = active();
    var badge = $('#ddBadge');
    var sub = $('#brandSub');
    if (!pl) {
      badge.hidden = true;
      if (sub) sub.textContent = 'D-Day까지 하루 공부 계획';
      return;
    }
    var dd = daysBetween(todayISO(), pl.examDate);
    badge.hidden = false;
    badge.textContent = dd > 0 ? 'D-' + dd : (dd === 0 ? 'D-DAY' : 'D+' + (-dd));
    badge.classList.toggle('hot', dd <= 7);
    if (sub) sub.textContent = pl.title + ' · ' + fmtDateShort(pl.examDate);
  }
  function setView(v) {
    var pl = active();
    if (!pl && v !== 'today') v = 'today';
    UI.view = v;
    $$('#tabs button, nav.bottomnav button').forEach(function (b) {
      var on = b.dataset.view === v;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var map = { today: 'viewToday', cal: 'viewCal', subj: 'viewSubj', stats: 'viewStats' };
    Object.keys(map).forEach(function (k) { $('#' + map[k]).hidden = (k !== v) || !pl; });
    $('#viewEmpty').hidden = !!pl;
    $$('#tabs button, nav.bottomnav button').forEach(function (b) {
      b.disabled = !pl && b.dataset.view !== 'today';
    });
    if (!pl) { renderEmpty(); return; }
    if (v === 'today') renderToday();
    else if (v === 'cal') renderCal();
    else if (v === 'subj') renderSubjects();
    else if (v === 'stats') renderStats();
  }
  function render() {
    updateHeader();
    var pl = active();
    if (!pl) { setView('today'); return; }
    if (UI.view === 'today') renderToday();
    else if (UI.view === 'cal') renderCal();
    else if (UI.view === 'subj') renderSubjects();
    else renderStats();
  }

  /* ================= empty ================= */
  function renderEmpty() {
    var el = $('#viewEmpty');
    el.innerHTML =
      '<div class="hero-empty">' +
        '<div class="art" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M8 7.5h7M8 11h5"/><path d="M15.5 16.5l1.6 1.6 3-3.4"/></svg></div>' +
        '<h1>D-Day까지, 하루 공부 계획을 자동으로</h1>' +
        '<p>시험 날짜와 공부할 양만 넣으면 매일 무엇을 얼마나 해야 하는지 알아서 나눠 드려요. 매일 루틴과 학원 숙제 같은 고정 일정도 빼고 계산해요.</p>' +
        '<div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="new-plan">플래너 제작</button>' +
        '<button class="btn" data-act="new-plan-ai" style="background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.45);color:#fff">' + I.camera + ' 사진·PDF로 채우기</button></div>' +
      '</div>' +
      '<div class="feat">' +
        '<div class="f"><div class="ic">' + I.target + '</div><div><b>디데이·가용 시간</b><span>시험 날짜와 요일별로 공부할 수 있는 시간을 넣어요.</span></div></div>' +
        '<div class="f"><div class="ic">' + I.book + '</div><div><b>과목별 분량</b><span>교재·인강·문제집을 단원과 소요 시간까지 세세하게.</span></div></div>' +
        '<div class="f"><div class="ic">' + I.calendar + '</div><div><b>매일 자동 배분</b><span>루틴과 고정 일정을 빼고 남은 시간에 맞춰 매일 나눠요.</span></div></div>' +
      '</div>' +
      '<div class="card" style="margin-top:14px">' +
        '<div class="sec-title"><h2>' + I.sync + ' 기기에 저장, 계정으로 이어서</h2></div>' +
        '<p class="sm muted" style="margin:0 0 12px;line-height:1.7">로그인하지 않아도 바로 쓸 수 있고, 아이디로 로그인하면 다른 기기와 실시간으로 이어져요. 용돈 통장에서 쓰던 아이디·비밀번호를 그대로 쓸 수 있어요.</p>' +
        '<button class="btn ghost sm" data-act="open-auth">계정 연결하기</button>' +
      '</div>';
  }

  /* ================= today ================= */
  function blockRow(pl, date, b) {
    var sub = b.subjectId ? (pl.subjects || []).filter(function (s) { return s.id === b.subjectId; })[0] : null;
    var tag = '';
    if (b.kind === 'routine') tag = '<span class="tag routine">매일 루틴</span>';
    else if (b.kind === 'fixed') tag = '<span class="tag fixed">고정 일정</span>';
    else if (b.kind === 'review') tag = '<span class="tag review">총정리</span>';
    var bits = [];
    if (sub) bits.push('<span class="subdot" style="background:' + esc(sub.color) + '"></span>' + esc(sub.name));
    if (b.kind === 'task' && b.units) bits.push(fmtUnits(b.units) + (b.unit || '') + ' · ' + fmtMin(b.minutes));
    else bits.push(fmtMin(b.minutes));
    if (b.moved) bits.push('<span class="tag move">미룸</span>');
    if (num(b.actual) > 0) bits.push('실제 ' + fmtMin(b.actual));
    return '<li class="task ' + (b.done ? 'done' : '') + '">' +
      '<button class="chk" type="button" data-act="toggle" data-date="' + date + '" data-id="' + b.id + '" aria-pressed="' + (b.done ? 'true' : 'false') + '" aria-label="' + esc(b.title) + ' 완료 표시">' + I.check + '</button>' +
      '<div class="body"><div class="ttl">' + esc(b.title) + ' ' + tag + '</div>' +
      '<div class="meta">' + bits.join(' <span aria-hidden="true">·</span> ') + '</div></div>' +
      '<div class="acts">' +
      '<button type="button" data-act="timer" data-date="' + date + '" data-id="' + b.id + '" aria-label="타이머로 공부 시간 재기" title="타이머">' + I.clock + '</button>' +
      ((b.kind === 'task' || b.kind === 'review') ? '<button type="button" data-act="later" data-date="' + date + '" data-id="' + b.id + '" aria-label="다음 날로 미루기" title="다음 날로">' + I.later + '</button>' : '') +
      '</div></li>';
  }

  function renderToday() {
    var pl = active();
    if (!pl) { renderEmpty(); return; }
    var t = todayISO();
    var day = pl.plan && pl.plan.days ? pl.plan.days[t] : null;
    var dd = daysBetween(t, pl.examDate);
    var totalMin = plannedMinutes(pl), doneMin = doneMinutes(pl);
    var pct = totalMin > 0 ? Math.round(doneMin / totalMin * 100) : 0;
    var remaining = Math.max(0, totalMin - doneMin);
    var leftDays = Math.max(1, dd);
    var avg = pl.plan && pl.plan.workDayCount ? remaining / pl.plan.workDayCount : remaining / leftDays;
    var dp = dayPlanned(day), ddone = dayDone(day);
    var dpct = dp > 0 ? Math.round(ddone / dp * 100) : 0;
    var C = 2 * Math.PI * 26;

    var hero =
      '<div class="dd-card">' +
        '<div class="erow"><div style="flex:1;min-width:0">' +
          '<div class="ename">' + esc(pl.title) + '</div>' +
          '<div class="edate">' + fmtDate(pl.examDate) + ' 시험</div>' +
          '<div class="num">' + (dd > 0 ? dd : (dd === 0 ? 'DAY' : 'D+' + (-dd))) + (dd > 0 ? '<small>일 남음</small>' : '') + '</div>' +
          '<div class="cap">' + (dd > 0 ? '오늘까지 하면 ' + (dd + 1) + '일 · 남은 공부 하루 평균 ' + fmtMin(avg) : '오늘이 시험일이야. 마지막 점검만!') + '</div>' +
        '</div></div>' +
        '<div class="prog">' +
          '<div class="bar"><i style="width:' + clamp(pct, 0, 100) + '%"></i></div>' +
          '<div class="pgrow"><span>전체 진도 ' + pct + '%</span><span>' + fmtMin(doneMin) + ' / ' + fmtMin(totalMin) + '</span></div>' +
        '</div>' +
        '<div class="stat3">' +
          '<div><b>' + fmtMin(remaining) + '</b><span>남은 공부</span></div>' +
          '<div><b>' + fmtMin(dp) + '</b><span>오늘 계획</span></div>' +
          '<div><b>' + (pl.plan ? fmtMin(pl.plan.free) : '-') + '</b><span>남은 기간 가용</span></div>' +
        '</div>' +
      '</div>';

    var todayCard;
    if (!day) {
      todayCard = '<div class="card today-card">' +
        '<div class="head"><h2>오늘 할 일</h2><span class="d">' + fmtDate(t) + '</span></div>' +
        '<div class="empty-note">오늘 날짜에 맞는 계획이 아직 없어.<br>남은 분량으로 오늘부터 다시 짜 줄게.</div>' +
        '<button class="btn primary block" data-act="replan">오늘부터 계획 다시 짜기</button></div>';
    } else {
      var rows = day.blocks.length ? day.blocks.map(function (b) { return blockRow(pl, t, b); }).join('') : '<li class="empty-day">오늘은 계획된 공부가 없어. 푹 쉬어!</li>';
      var undoneTasks = day.blocks.filter(function (b) { return !b.done; }).length;
      var hasTask = day.blocks.some(function (b) { return b.kind === 'task' || b.kind === 'review'; });
      todayCard = '<div class="card today-card">' +
        '<div class="head"><h2>오늘 할 일</h2><span class="d">' + fmtDate(t) + (day.off ? ' · 쉬는 날' : '') + '</span></div>' +
        '<div class="sumrow">' +
          '<div class="ring" aria-hidden="true"><svg width="62" height="62" viewBox="0 0 62 62">' +
            '<circle cx="31" cy="31" r="26" fill="none" stroke="#eceff7" stroke-width="7"></circle>' +
            '<circle cx="31" cy="31" r="26" fill="none" stroke="' + (dpct >= 100 ? '#0f9d58' : '#4f46e5') + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + (C * dpct / 100).toFixed(1) + ' ' + C.toFixed(1) + '"></circle>' +
          '</svg><div class="pct">' + dpct + '%</div></div>' +
          '<div class="meta"><b>' + fmtMin(ddone) + '</b> / ' + fmtMin(dp) + ' 완료<br><span class="tiny muted">오늘 쓸 수 있는 시간 ' + fmtMin(day.cap) + (dp > day.cap + 5 ? ' · 목표보다 ' + fmtMin(dp - day.cap) + ' 많아' : '') + '</span></div>' +
        '</div>' +
        '<ul class="tasklist">' + rows + '</ul>' +
        (!hasTask ? '<div class="tiny muted" style="padding:8px 2px 0;line-height:1.6">오늘은 새로 배정된 진도가 없어. 남는 시간은 복습·오답 정리에 쓰면 좋아.</div>' : '') +
        '<div class="dayfoot"><span class="t">남은 일 <b>' + undoneTasks + '개</b> · ' + fmtMin(Math.max(0, dp - ddone)) + '</span>' +
          '<span class="row" style="gap:6px">' +
            (undoneTasks ? '<button class="btn sm subtle" data-act="move-all">남은 일 내일로</button>' : '') +
            '<button class="btn sm ghost" data-act="replan">계획 다시 맞추기</button>' +
          '</span></div>' +
      '</div>';
    }

    var sst = subjectStats(pl).filter(function (x) { return x.total > 0; });
    var subjMini = sst.length ? '<ul class="mini-list">' + sst.slice(0, 5).map(function (x) {
      return '<li><i class="subdot" style="background:' + esc(x.s.color) + '"></i><span class="nm">' + esc(x.s.name) + '</span><span class="vl">' + x.pct + '% · ' + fmtMin(x.remaining) + '</span></li>';
    }).join('') + '</ul>' : '<div class="tiny muted">과목을 넣으면 진도가 보여.</div>';

    var tmDate = addDays(t, 1);
    var tm = pl.plan && pl.plan.days ? pl.plan.days[tmDate] : null;
    var tmLine = tm ? '<div class="tomorrow"><span>' + fmtDateShort(tmDate) + ' (' + WD[weekdayIdx(tmDate)] + ')</span><span><b>' + fmtMin(dayPlanned(tm)) + '</b> · ' + tm.blocks.filter(function (b) { return b.kind === 'task'; }).length + '개 공부</span></div>' : '';
    var streak = streakOf(pl);

    $('#viewToday').innerHTML =
      '<div class="today-grid">' +
        '<div style="display:grid;gap:14px;min-width:0">' + hero + todayCard + '</div>' +
        '<div style="display:grid;gap:12px;min-width:0">' +
          '<div class="card side-card"><h3>' + I.book + ' 과목별 진도</h3>' + subjMini +
            '<div class="hr"></div><button class="btn subtle sm block" data-act="go-subj">진도 자세히 보기</button></div>' +
          '<div class="card side-card"><h3>' + I.calendar + ' 내일 미리보기</h3>' + (tmLine || '<div class="tiny muted">내일 계획이 없어.</div>') +
            '<div class="hr"></div><button class="btn subtle sm block" data-act="go-cal">캘린더 열기</button></div>' +
          (streak > 1 ? '<div class="streak">' + I.flame + '<div><b>' + streak + '일 연속 공부 중</b><span>오늘도 이어가 보자!</span></div></div>' : '') +
        '</div>' +
      '</div>';
  }

  /* ================= calendar ================= */
  function renderCal() {
    var pl = active(); if (!pl) return;
    var t = todayISO();
    if (!UI.calMonth) UI.calMonth = t.slice(0, 7);
    if (!UI.calSel) UI.calSel = t;
    var y = Number(UI.calMonth.slice(0, 4)), m = Number(UI.calMonth.slice(5, 7));
    var first = y + '-' + pad2(m) + '-01';
    var daysInMonth = new Date(y, m, 0).getDate();
    var lead = weekdayIdx(first);
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push('<div class="day out" aria-hidden="true"></div>');
    var plan = pl.plan ? pl.plan.days : {};
    for (var d = 1; d <= daysInMonth; d++) {
      var iso = y + '-' + pad2(m) + '-' + pad2(d);
      var day = plan[iso];
      var planned = dayPlanned(day), done = dayDone(day);
      var cls = ['day'];
      var wd = weekdayIdx(iso);
      if (wd === 6) cls.push('sun');
      if (wd === 5) cls.push('sat');
      if (iso === t) cls.push('today');
      if (iso === UI.calSel) cls.push('sel');
      if (day && day.buffer) cls.push('buffer');
      if (day && day.off) cls.push('off');
      if (iso === pl.examDate) cls.push('exam');
      if (planned > 0 && done >= planned) cls.push('done');
      var pct = planned > 0 ? clamp(Math.round(done / planned * 100), 0, 100) : 0;
      var flag = iso === pl.examDate ? '<span class="flag" style="color:#fff">시험</span>' : (day && day.buffer ? '<span class="flag">D-' + daysBetween(iso, pl.examDate) + '</span>' : '');
      cells.push('<button type="button" class="' + cls.join(' ') + '" data-act="cal-day" data-date="' + iso + '" aria-label="' + fmtDate(iso) + (planned ? ', ' + fmtMin(planned) + ' 계획' : '') + '">' +
        flag + '<span class="dn">' + d + '</span>' +
        (planned ? '<span class="mins">' + fmtMinShort(planned) + '</span><span class="dbar"><i style="width:' + pct + '%"></i></span>' : '<span class="mins" style="opacity:.4">-</span>') +
        '</button>');
    }
    while (cells.length % 7 !== 0) cells.push('<div class="day out" aria-hidden="true"></div>');

    var sel = UI.calSel;
    var selDay = plan[sel];
    var selRows = selDay && selDay.blocks.length
      ? '<ul class="tasklist">' + selDay.blocks.map(function (b) { return blockRow(pl, sel, b); }).join('') + '</ul>'
      : '<div class="empty-day">' + (sel === pl.examDate ? '시험 당일이야. 컨디션 조절!' : '이 날은 계획된 공부가 없어.') + '</div>';

    $('#viewCal').innerHTML =
      '<div class="card cal-card">' +
        '<div class="cal-head">' +
          '<div class="mtitle">' + y + '년 ' + m + '월</div>' +
          '<div class="nav"><button type="button" data-act="cal-prev" aria-label="이전 달">' + I.left + '</button>' +
          '<button type="button" data-act="cal-today" aria-label="오늘" style="width:auto;padding:0 10px;font-size:12px;font-weight:800">오늘</button>' +
          '<button type="button" data-act="cal-next" aria-label="다음 달">' + I.right + '</button></div>' +
        '</div>' +
        '<div class="dow"><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span><span>일</span></div>' +
        '<div class="days">' + cells.join('') + '</div>' +
        '<div class="legend"><span><i style="background:#eef0ff;border:1px solid #d9dcff"></i>오늘</span><span><i style="background:#f2fbf8;border:1px solid #cdeee4"></i>총정리</span><span><i style="background:repeating-linear-gradient(135deg,#f7f8fc,#f7f8fc 3px,#e8ecf5 3px,#e8ecf5 6px)"></i>쉬는 날</span><span><i style="background:#3b34c4"></i>시험일</span></div>' +
      '</div>' +
      '<div class="card cal-detail" style="margin-top:14px">' +
        '<div class="dhead"><b>' + fmtDate(sel) + '</b><span class="tiny muted">' + (selDay ? fmtMin(dayDone(selDay)) + ' / ' + fmtMin(dayPlanned(selDay)) + ' 완료' : '계획 없음') + '</span></div>' +
        selRows +
        '<div class="dayfoot"><span class="t">쓸 수 있는 시간 <b>' + fmtMin(selDay ? selDay.cap : 0) + '</b></span>' +
        '<button class="btn sm subtle" data-act="replan">오늘부터 다시 맞추기</button></div>' +
      '</div>';
  }

  /* ================= subjects ================= */
  function renderSubjects() {
    var pl = active(); if (!pl) return;
    var list = subjectStats(pl);
    var cards = list.map(function (x) {
      var items = (x.s.items || []).map(function (it) {
        var total = num(it.total) * num(it.mpu), done = num(it.done) * num(it.mpu);
        var p = total > 0 ? clamp(Math.round(done / total * 100), 0, 100) : 0;
        return '<li><div class="ir"><span class="it">' + esc(it.name) + '</span>' +
          '<span class="iv">' + fmtUnits(it.done) + '/' + fmtUnits(it.total) + (it.unit || '회') + ' · ' + (total - done > 0 ? fmtMin(total - done) + ' 남음' : '완료') + '</span></div>' +
          '<div class="bar thin"><i style="width:' + p + '%;background:' + esc(x.s.color) + '"></i></div></li>';
      }).join('');
      return '<div class="card subj-card">' +
        '<div class="top"><i class="subdot" style="background:' + esc(x.s.color) + ';width:11px;height:11px;border-radius:4px"></i>' +
        '<span class="nm">' + esc(x.s.name) + '</span><span class="pc">' + x.pct + '%</span></div>' +
        '<div class="bar"><i style="width:' + x.pct + '%;background:linear-gradient(90deg,' + esc(x.s.color) + 'aa,' + esc(x.s.color) + ')"></i></div>' +
        '<div class="facts"><div>완료<b>' + fmtMin(x.done) + '</b></div><div>남은 양<b>' + fmtMin(x.remaining) + '</b></div>' +
        '<div>예상 완료<b>' + (x.remaining <= 0 ? '끝!' : (x.eta ? fmtDateShort(x.eta) : '기간 밖')) + '</b></div></div>' +
        '<ul class="items">' + (items || '<li class="tiny muted">세부 항목이 없어.</li>') + '</ul></div>';
    }).join('');

    var rest = Math.max(0, plannedMinutes(pl) - doneMinutes(pl));
    $('#viewSubj').innerHTML =
      '<div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:180px"><div class="sm" style="font-weight:800;letter-spacing:-.02em">전체 과목 진도</div>' +
        '<div class="tiny muted" style="margin-top:3px">완료 ' + fmtMin(doneMinutes(pl)) + ' · 남은 ' + fmtMin(rest) + '</div></div>' +
        '<button class="btn ghost sm" data-act="edit-plan">분량·과목 수정</button>' +
      '</div>' +
      (cards ? '<div class="subj-grid">' + cards + '</div>' : '<div class="card empty-note">과목이 아직 없어. "분량·과목 수정"에서 추가할 수 있어.</div>');
  }

  /* ================= stats ================= */
  function renderStats() {
    var pl = active(); if (!pl) return;
    var t = todayISO();
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var iso = addDays(t, -i);
      var d = pl.plan && pl.plan.days ? pl.plan.days[iso] : null;
      days.push({ iso: iso, planned: dayPlanned(d), done: dayDone(d) });
    }
    var maxV = Math.max.apply(null, days.map(function (x) { return Math.max(x.planned, x.done, 30); }));
    var bars = days.map(function (x) {
      var ph = Math.round(x.planned / maxV * 100), dh = Math.round(x.done / maxV * 100);
      return '<div class="col' + (x.iso === t ? ' today' : '') + '"><div class="pair">' +
        '<div class="pl" style="height:' + Math.max(2, ph) + '%" title="계획 ' + fmtMin(x.planned) + '"></div>' +
        '<div class="ac" style="height:' + Math.max(2, dh) + '%" title="완료 ' + fmtMin(x.done) + '"></div></div>' +
        '<span class="lb">' + WD[weekdayIdx(x.iso)] + '</span></div>';
    }).join('');
    var wkPlanned = days.reduce(function (a, x) { return a + x.planned; }, 0);
    var wkDone = days.reduce(function (a, x) { return a + x.done; }, 0);
    var wkPct = wkPlanned > 0 ? Math.round(wkDone / wkPlanned * 100) : 0;
    var totalDone = doneMinutes(pl), totalAll = plannedMinutes(pl);
    var blockDone = completedBlockMinutes(pl), blockPlan = plannedBlockMinutes(pl);
    var streak = streakOf(pl);

    var sst = subjectStats(pl).filter(function (x) { return x.total > 0; });
    var useDone = sst.some(function (x) { return x.done > 0; });
    var segs = sst.map(function (x) { return { name: x.s.name, color: x.s.color, v: useDone ? x.done : x.total }; });
    var sumV = segs.reduce(function (a, s) { return a + s.v; }, 0);
    var C = 2 * Math.PI * 54, off = 0;
    var arcs = segs.map(function (s) {
      var len = sumV > 0 ? C * s.v / sumV : 0;
      var el = '<circle cx="66" cy="66" r="54" fill="none" stroke="' + esc(s.color) + '" stroke-width="18" stroke-dasharray="' + len.toFixed(1) + ' ' + (C - len).toFixed(1) + '" stroke-dashoffset="' + (-off).toFixed(1) + '"></circle>';
      off += len;
      return el;
    }).join('');
    var dleg = segs.map(function (s) {
      return '<div class="r"><i style="background:' + esc(s.color) + '"></i><span class="nm">' + esc(s.name) + '</span><span class="vl">' + (sumV > 0 ? Math.round(s.v / sumV * 100) : 0) + '%</span></div>';
    }).join('');

    $('#viewStats').innerHTML =
      '<div class="stat-grid">' +
        '<div class="stat"><span>최근 7일 완료율</span><b>' + wkPct + '%</b><small>' + fmtMin(wkDone) + ' / ' + fmtMin(wkPlanned) + '</small></div>' +
        '<div class="stat"><span>연속 공부</span><b>' + streak + '일</b><small>' + (streak > 1 ? '잘 이어가고 있어' : '오늘부터 시작') + '</small></div>' +
        '<div class="stat"><span>누적 공부</span><b>' + fmtMin(blockDone) + '</b><small>계획 전체 ' + fmtMin(blockPlan) + '</small></div>' +
        '<div class="stat"><span>전체 진도</span><b>' + (totalAll > 0 ? Math.round(totalDone / totalAll * 100) : 0) + '%</b><small>D-' + Math.max(0, daysBetween(t, pl.examDate)) + '</small></div>' +
      '</div>' +
      '<div class="card" style="margin-bottom:14px">' +
        '<div class="sec-title"><h2>' + I.chart + ' 최근 7일 계획 · 완료</h2><span class="sub">분 단위</span></div>' +
        '<div class="chart-wrap"><div class="bars7">' + bars + '</div></div>' +
        '<div class="legend2"><span><i style="background:#e6e9f4"></i>계획</span><span><i style="background:#4f46e5"></i>완료</span></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="sec-title"><h2>' + I.book + ' 과목별 공부 비중</h2><span class="sub">' + (useDone ? '완료한 시간' : '계획된 시간') + '</span></div>' +
        (segs.length ? '<div class="donut-row"><div class="donut"><svg width="132" height="132" viewBox="0 0 132 132" style="transform:rotate(-90deg)">' +
          '<circle cx="66" cy="66" r="54" fill="none" stroke="#eef1f8" stroke-width="18"></circle>' + arcs + '</svg>' +
          '<div class="ctr"><b>' + fmtMin(sumV) + '</b><span>' + (useDone ? '완료' : '계획') + '</span></div></div>' +
          '<div class="dleg">' + dleg + '</div></div>' : '<div class="empty-note">과목을 넣으면 비중이 보여.</div>') +
      '</div>';
  }

  /* ================= wizard ================= */
  var WIZ_PRESETS = [
    { label: '평일 2시간 · 주말 4시간', v: [120, 120, 120, 120, 120, 240, 240] },
    { label: '평일 3시간 · 주말 6시간', v: [180, 180, 180, 180, 180, 360, 360] },
    { label: '매일 1시간', v: [60, 60, 60, 60, 60, 60, 60] }
  ];

  function newDraft() {
    return {
      id: null, createdAt: null,
      title: '', examDate: addDays(todayISO(), 60),
      avail: [180, 180, 180, 180, 180, 240, 240],
      off: [], buffer: { on: true, days: 3 },
      subjects: ['국어', '수학', '영어'].map(function (n, i) {
        return { id: id('s'), name: n, color: COLORS[i], prio: 2, items: [{ id: id('i'), name: '', unit: '강', total: '', mpu: '' }] };
      }),
      routines: [{ id: id('r'), title: '', minutes: 30, days: null }],
      fixed: []
    };
  }
  function draftFrom(pl) {
    return {
      id: pl.id, createdAt: pl.createdAt,
      title: pl.title, examDate: pl.examDate,
      avail: pl.avail.slice(), off: pl.off.slice(),
      buffer: { on: !!pl.buffer.on, days: pl.buffer.days },
      subjects: (pl.subjects || []).map(function (s) {
        return { id: s.id, name: s.name, color: s.color, prio: s.prio, items: s.items.map(function (it) { return { id: it.id, name: it.name, unit: it.unit, total: it.total, mpu: it.mpu, done: it.done }; }) };
      }),
      routines: (pl.routines || []).map(function (r) { return { id: r.id, title: r.title, minutes: r.minutes, days: r.days ? r.days.slice() : null }; }),
      fixed: (pl.fixed || []).map(function (f) { return { id: f.id, title: f.title, type: f.type, weekday: f.weekday, date: f.date, minutes: f.minutes }; })
    };
  }
  function startWizard(pl, aiFirst) {
    UI.wiz = { step: aiFirst ? 0 : 1, draft: pl ? draftFrom(pl) : newDraft(), edit: !!pl, aiSummary: null };
    if (aiFirst) aiResetWork();
    openWizard();
  }

  function openWizard() {
    var layer = $('#layer');
    layer.innerHTML = '<div class="overlay" data-overlay="1"><div class="sheet wide" role="dialog" aria-modal="true" aria-label="플래너 제작">' +
      '<div class="sh"><h2 id="wizHead">' + (UI.wiz.edit ? '플래너 수정' : '플래너 제작') + '</h2>' +
      '<button class="x" type="button" data-act="wiz-close" aria-label="닫기">' + I.close + '</button></div>' +
      '<div class="wiz-steps" id="wizSteps"></div>' +
      '<div class="sb" id="wizBody"></div>' +
      '<div class="sf"><button class="btn subtle" type="button" data-act="wiz-prev" id="wizPrev">이전</button>' +
      '<button class="btn primary" type="button" data-act="wiz-next" id="wizNext">다음</button></div></div></div>';
    renderWizStep();
  }

  function wizSetStep(n) {
    UI.wiz.step = n;
    renderWizStep();
    var body = $('#wizBody');
    if (body) body.scrollTop = 0;
  }

  function renderWizStep() {
    var w = UI.wiz; if (!w) return;
    var step = w.step;
    var dots = '';
    for (var i = 1; i <= 5; i++) dots += '<span class="s ' + (i === step ? 'on' : (step > i ? 'ok' : '')) + '"></span>';
    $('#wizSteps').innerHTML = dots;
    var prev = $('#wizPrev'), next = $('#wizNext');
    var body = $('#wizBody');

    if (step === 0) {
      prev.textContent = '다시 넣기';
      prev.dataset.act = 'ai-reset';
      prev.disabled = false;
      prev.style.visibility = (AI.result && !AI.busy) ? 'visible' : 'hidden';
      next.textContent = AI.busy ? '읽는 중…' : (AI.result ? '1단계부터 보기' : '분석해서 계획 채우기');
      next.dataset.act = AI.busy ? 'ai-noop' : (AI.result ? 'ai-goto' : 'ai-run');
      next.dataset.v = AI.result ? '1' : '';
      next.disabled = !!AI.busy;
      $('#wizHead').textContent = (w.edit ? '플래너 수정' : '플래너 제작') + ' · AI 자동 채우기';
      body.innerHTML = aiPanel();
      renderAiThumbs();
      return;
    }

    prev.textContent = '이전';
    prev.dataset.act = 'wiz-prev';
    prev.disabled = false;
    prev.style.visibility = step === 1 ? 'hidden' : 'visible';
    next.disabled = false;
    next.textContent = step === 5 ? (w.edit ? '수정 완료' : '플래너 만들기') : '다음';
    next.dataset.act = step === 5 ? 'wiz-create' : 'wiz-next';
    next.dataset.v = '';
    $('#wizHead').textContent = (w.edit ? '플래너 수정' : '플래너 제작') + ' · ' + step + '/5';
    if (step === 1) body.innerHTML = wizStep1();
    else if (step === 2) body.innerHTML = wizStep2();
    else if (step === 3) body.innerHTML = wizStep3();
    else if (step === 4) body.innerHTML = wizStep4();
    else body.innerHTML = wizStep5();
    var top = w.aiSummary ? aiAppliedBanner() : (step <= 4 ? aiCta() : '');
    body.innerHTML = top + body.innerHTML;
    if (step === 3) updateWizTotals();
  }

  function wizStep1() {
    var d = UI.wiz.draft;
    var chips = ['중간고사', '기말고사', '6월 모평', '9월 모평', '2028 수능'].map(function (x) {
      return '<button class="chip" type="button" data-act="wiz-title-chip" data-v="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('');
    var dd = d.examDate ? daysBetween(todayISO(), d.examDate) : 0;
    return '<div class="wiz-step-lbl">1단계 · 목표</div>' +
      '<h3 class="wiz-title">무엇을 위해 공부해?</h3>' +
      '<p class="wiz-desc">시험 이름과 날짜를 정하면 오늘부터 그날 전날까지 계획을 짜.</p>' +
      '<div class="field"><label for="wzTitle">시험 이름</label>' +
      '<input class="input" id="wzTitle" data-f="title" value="' + esc(d.title) + '" placeholder="예: 2학기 기말고사" autocomplete="off">' +
      '<div class="row wrap" style="margin-top:8px">' + chips + '</div></div>' +
      '<div class="field"><label for="wzExam">디데이 (시험 날짜)</label>' +
      '<input class="input" id="wzExam" type="date" data-f="examDate" min="' + addDays(todayISO(), 1) + '" value="' + esc(d.examDate) + '">' +
      '<div class="hint">' + (dd > 0 ? '오늘부터 <b>D-' + dd + '</b>, 계획은 시험 전날까지 ' + (dd - 1) + '일치를 짜.' : '오늘보다 뒤 날짜를 골라줘.') + '</div></div>';
  }

  function wizStep2() {
    var d = UI.wiz.draft;
    var rows = d.avail.map(function (v, i) {
      return '<div class="avail-row' + (v ? '' : ' zero') + '"><span class="dn' + (i >= 5 ? ' we' : '') + '">' + WD[i] + '</span>' +
        '<input type="range" min="0" max="720" step="10" value="' + v + '" data-f="avail" data-wd="' + i + '" aria-label="' + WD_FULL[i] + ' 공부 가능 시간">' +
        '<span class="vl" data-vl="' + i + '">' + fmtMin(v) + '</span></div>';
    }).join('');
    var offs = d.off.length ? d.off.slice().sort().map(function (x) {
      return '<button class="chip on" type="button" data-act="wiz-del-off" data-v="' + x + '">' + fmtDateShort(x) + ' ' + I.close + '</button>';
    }).join('') : '<span class="tiny muted">없음</span>';
    var weekly = d.avail.reduce(function (a, b) { return a + num(b); }, 0);
    return '<div class="wiz-step-lbl">2단계 · 공부 가능 시간</div>' +
      '<h3 class="wiz-title">하루에 몇 시간 공부할 수 있어?</h3>' +
      '<p class="wiz-desc">요일별로 실제로 앉아 있을 수 있는 시간을 넣어줘. 학원·학교 시간은 빼고.</p>' +
      '<div class="row wrap" style="margin-bottom:10px">' + WIZ_PRESETS.map(function (p, i) {
        return '<button class="chip" type="button" data-act="wiz-preset" data-i="' + i + '">' + esc(p.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="card" style="padding:4px 12px;margin-bottom:14px">' + rows +
      '<div class="wsum"><span>일주일 합계</span><span data-wk-total>' + fmtMin(weekly) + '</span></div></div>' +
      '<div class="field"><label>쉬는 날 (계획에서 빼기)</label>' +
      '<div class="row" style="gap:6px"><input class="input sm" type="date" id="wzOff" min="' + todayISO() + '" max="' + esc(d.examDate) + '" style="flex:1">' +
      '<button class="btn sm ghost" type="button" data-act="wiz-add-off">추가</button></div>' +
      '<div class="row wrap" style="margin-top:8px;gap:6px">' + offs + '</div>' +
      '<div class="hint">여행·시험 당일 오전처럼 공부할 수 없는 날을 넣어두면 그날은 비워 둬.</div></div>';
  }

  function wizStep3() {
    var d = UI.wiz.draft;
    var boxes = d.subjects.map(function (s) {
      var sw = COLORS.map(function (c) {
        return '<button type="button" class="' + (c === s.color ? 'on' : '') + '" style="background:' + c + '" data-act="wiz-color" data-sub="' + s.id + '" data-v="' + c + '" aria-label="색 ' + c + '"></button>';
      }).join('');
      var items = s.items.map(function (it) {
        return '<div class="item-row" data-item="' + it.id + '">' +
          '<input class="input in" data-f="itemName" placeholder="예: 수특 비문학" value="' + esc(it.name) + '" aria-label="항목 이름">' +
          '<input class="input iu" data-f="itemUnit" placeholder="단위" value="' + esc(it.unit) + '" aria-label="단위">' +
          '<input class="input ic" data-f="itemTotal" type="number" min="0" step="1" inputmode="numeric" placeholder="개수" value="' + esc(it.total) + '" aria-label="총 개수">' +
          '<input class="input im" data-f="itemMpu" type="number" min="1" step="5" inputmode="numeric" placeholder="분" value="' + esc(it.mpu) + '" aria-label="한 단위당 분">' +
          '<button class="del" type="button" data-act="wiz-del-item" data-sub="' + s.id + '" data-item="' + it.id + '" aria-label="항목 삭제">' + I.trash + '</button></div>';
      }).join('');
      return '<div class="subject-box" data-sub="' + s.id + '">' +
        '<div class="sb-top"><input class="input sm" data-f="subjName" value="' + esc(s.name) + '" placeholder="과목 이름" aria-label="과목 이름" style="flex:1;min-width:80px">' +
        '<div class="prio" role="group" aria-label="우선순위">' + [1, 2, 3].map(function (p) {
          return '<button type="button" class="' + (s.prio === p ? 'on' : '') + '" data-act="wiz-prio" data-sub="' + s.id + '" data-v="' + p + '">' + (p === 1 ? '높음' : p === 2 ? '보통' : '낮음') + '</button>';
        }).join('') + '</div>' +
        '<button class="sb-del" type="button" data-act="wiz-del-subject" data-sub="' + s.id + '" aria-label="과목 삭제">' + I.trash + '</button></div>' +
        '<div class="swatches" style="margin-bottom:8px">' + sw + '</div>' +
        '<div class="item-head"><span>공부 항목</span><span>단위</span><span>개수</span><span>1단위 분</span><span></span></div>' +
        items +
        '<button class="add-line" type="button" data-act="wiz-add-item" data-sub="' + s.id + '">+ 항목 추가</button>' +
        '<div class="subj-total"><span class="tiny">예상 시간</span><span class="tiny" data-st="' + s.id + '">0분</span></div></div>';
    }).join('');
    return '<div class="wiz-step-lbl">3단계 · 과목과 분량</div>' +
      '<h3 class="wiz-title">무엇을 얼마나 공부해?</h3>' +
      '<p class="wiz-desc">교재·인강 단위로 나눠 넣으면 매일 조금씩 나눠서 배정해. 단위는 강·페이지·지문·회 등 자유롭게.</p>' +
      boxes +
      '<button class="add-line" type="button" data-act="wiz-add-subject">+ 과목 추가</button>' +
      '<div class="hint" style="margin-top:10px">1단위 분은 그 항목 하나(1강, 10페이지 등)에 걸리는 평균 시간이야. 예: 인강 1강 50분 → 단위 <b>강</b>, 개수 <b>30</b>, 1단위 <b>50</b>분.</div>';
  }

  function wizStep4() {
    var d = UI.wiz.draft;
    var routines = d.routines.map(function (r) {
      var dayChips = WD.map(function (w, i) {
        var on = !r.days || r.days.indexOf(i) >= 0;
        return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-act="wiz-routine-day" data-r="' + r.id + '" data-v="' + i + '" style="min-width:34px;justify-content:center;padding:4px 7px">' + w + '</button>';
      }).join('');
      return '<div class="subject-box" style="background:#fcfcff" data-routine="' + r.id + '">' +
        '<div class="row" style="gap:6px"><input class="input sm" data-f="routineTitle" value="' + esc(r.title) + '" placeholder="예: 영단어 50개" style="flex:1" aria-label="루틴 이름">' +
        '<input class="input sm" data-f="routineMin" type="number" min="0" step="5" value="' + esc(r.minutes) + '" style="width:74px" aria-label="루틴 분">' +
        '<button class="sb-del" type="button" data-act="wiz-del-routine" data-r="' + r.id + '" aria-label="루틴 삭제">' + I.trash + '</button></div>' +
        '<div class="row wrap" style="gap:4px;margin-top:8px">' + dayChips + '</div>' +
        '<div class="tiny muted" style="margin-top:6px">' + (r.days ? '선택한 요일에만' : '매일') + ' · ' + fmtMin(num(r.minutes)) + '</div></div>';
    }).join('') || '<div class="tiny muted" style="margin-bottom:8px">아직 없어. 필요하면 추가해.</div>';

    var fixed = d.fixed.map(function (f) {
      var isDate = f.type === 'date';
      return '<div class="fx-row" data-fixed="' + f.id + '">' +
        '<input class="input fn" data-f="fixedTitle" value="' + esc(f.title) + '" placeholder="예: 학원 숙제" aria-label="일정 이름">' +
        (isDate
          ? '<input class="input fw" type="date" data-f="fixedDate" value="' + esc(f.date) + '" aria-label="날짜">'
          : '<select class="select fw" data-f="fixedWeekday" aria-label="요일">' + WD.map(function (w, i) { return '<option value="' + i + '"' + (Number(f.weekday) === i ? ' selected' : '') + '>' + w + '요일</option>'; }).join('') + '</select>') +
        '<input class="input fm" type="number" min="0" step="10" data-f="fixedMin" value="' + esc(f.minutes) + '" aria-label="분">' +
        '<button class="sb-del fd" type="button" data-act="wiz-del-fixed" data-fx="' + f.id + '" aria-label="일정 삭제">' + I.trash + '</button></div>';
    }).join('') || '<div class="tiny muted">없음</div>';

    return '<div class="wiz-step-lbl">4단계 · 루틴과 고정 일정</div>' +
      '<h3 class="wiz-title">매일 하는 일, 정해진 날 하는 일</h3>' +
      '<p class="wiz-desc">이 시간은 먼저 빼 두고, 남은 시간에 과목 공부를 나눠.</p>' +
      '<div class="field"><label>매일 반복 루틴</label>' + routines +
      '<button class="add-line" type="button" data-act="wiz-add-routine">+ 루틴 추가</button></div>' +
      '<div class="field"><label>요일 고정 일정 (매주)</label>' + fixed +
      '<div class="row" style="gap:6px;margin-top:4px"><button class="btn sm subtle" type="button" data-act="wiz-add-fixed" data-v="weekly">+ 매주 일정</button>' +
      '<button class="btn sm subtle" type="button" data-act="wiz-add-fixed" data-v="date">+ 특정 날짜 일정</button></div>' +
      '<div class="hint">수행평가 제출, 모의고사처럼 특정 날짜에 꼭 해야 하는 일은 "특정 날짜 일정"으로 넣어줘.</div></div>';
  }

  function wizStep5() {
    var d = UI.wiz.draft;
    var pl = draftToPlanner(d);
    var preview = generatePlan(pl, todayISO());
    var totalNeed = preview.need, free = preview.free, over = preview.overflow;
    var feasible = over <= 0 && totalNeed > 0;
    var days = Math.max(0, daysBetween(todayISO(), pl.examDate));
    var desc = 'D-' + days + ' · ' + fmtDate(pl.examDate) + ' 시험';
    var subjLines = (pl.subjects || []).map(function (s) {
      var t = s.items.reduce(function (a, it) { return a + num(it.total) * num(it.mpu); }, 0);
      return '<div class="r"><span>' + esc(s.name) + ' <span class="tiny muted">' + s.items.length + '개 항목</span></span><b>' + fmtMin(t) + '</b></div>';
    }).join('');
    return '<div class="wiz-step-lbl">5단계 · 확인</div>' +
      '<h3 class="wiz-title">이렇게 짜 줄게</h3>' +
      '<p class="wiz-desc">' + esc(pl.title) + ' · ' + desc + '</p>' +
      '<div class="summary">' +
        '<div class="r"><span>공부할 양</span><b>' + fmtMin(totalNeed) + '</b></div>' +
        '<div class="r"><span>쓸 수 있는 시간 (루틴·고정 일정 빼고)</span><b>' + fmtMin(free) + '</b></div>' +
        '<div class="r"><span>계획 짜는 날</span><b>' + preview.workDayCount + '일</b></div>' +
        '<div class="r total"><span>' + (feasible ? '남는 시간' : '부족한 시간') + '</span><b style="color:' + (feasible ? '#0b7d70' : '#c23c31') + '">' + fmtMin(Math.abs(free - totalNeed)) + '</b></div>' +
      '</div>' +
      (subjLines ? '<div class="summary"><div class="r" style="padding-bottom:6px"><b>과목별</b><span></span></div>' + subjLines + '</div>' : '') +
      '<div class="feas ' + (feasible ? 'ok' : 'warn') + '">' + (feasible ? I.check : I.alert) +
        '<div>' + (feasible
          ? '남은 기간에 무리 없이 끝낼 수 있어. 남는 시간은 여유·복습으로 둘게.'
          : '계획보다 공부할 양이 ' + fmtMin(over) + ' 많아. 하루 시간을 늘리거나 분량을 줄이면 더 편해. 지금 만들어도 마지막 날에 몰아서 배정돼.') + '</div></div>' +
      '<div class="switch" style="margin-top:12px"><div class="sw-txt"><b>시험 직전 총정리 기간</b><span>마지막 ' + (d.buffer.on ? d.buffer.days : 3) + '일은 새 진도 대신 복습으로 비워 둬.</span></div>' +
      '<button class="sw ' + (d.buffer.on ? 'on' : '') + '" type="button" data-act="wiz-buffer" aria-pressed="' + (d.buffer.on ? 'true' : 'false') + '" aria-label="총정리 기간"></button></div>' +
      (d.buffer.on ? '<div class="row" style="gap:6px;margin-top:4px">' + [2, 3, 5, 7].map(function (n) {
        return '<button class="chip ' + (Number(d.buffer.days) === n ? 'on' : '') + '" type="button" data-act="wiz-buffer-days" data-v="' + n + '">' + n + '일</button>';
      }).join('') + '</div>' : '');
  }

  function updateWizAvailLabels() {
    var d = UI.wiz.draft;
    d.avail.forEach(function (v, i) {
      var el = $('[data-vl="' + i + '"]');
      if (el) el.textContent = fmtMin(v);
      var row = el && el.parentNode;
      if (row) row.classList.toggle('zero', !v);
    });
    var tot = $('[data-wk-total]');
    if (tot) tot.textContent = fmtMin(d.avail.reduce(function (a, b) { return a + num(b); }, 0));
  }
  function updateWizTotals() {
    var d = UI.wiz.draft;
    d.subjects.forEach(function (s) {
      var el = $('[data-st="' + s.id + '"]');
      if (!el) return;
      var t = s.items.reduce(function (a, it) { return a + num(it.total) * num(it.mpu); }, 0);
      el.textContent = fmtMin(t);
    });
  }

  function draftSrc(subId, itemId) {
    var d = UI.wiz.draft;
    var s = d.subjects.filter(function (x) { return x.id === subId; })[0];
    if (!s) return {};
    if (!itemId) return { s: s };
    var it = s.items.filter(function (x) { return x.id === itemId; })[0];
    return { s: s, it: it };
  }

  function draftToPlanner(d) {
    var subjects = (d.subjects || []).map(function (s) {
      return {
        id: s.id, name: (s.name || '').trim(), color: s.color, prio: s.prio,
        items: (s.items || []).filter(function (it) { return (it.name || '').trim() && num(it.total) > 0; }).map(function (it) {
          return { id: it.id, name: it.name.trim(), unit: (it.unit || '회').trim() || '회', total: num(it.total), mpu: Math.max(1, Math.round(num(it.mpu) || 30)), done: num(it.done) };
        })
      };
    }).filter(function (s) { return s.name && s.items.length; });
    return normalizePlanner({
      id: d.id || undefined, createdAt: d.createdAt || undefined,
      title: (d.title || '').trim() || '내 공부 계획', examDate: d.examDate,
      avail: d.avail.slice(), off: d.off.slice(), buffer: { on: !!d.buffer.on, days: num(d.buffer.days) },
      subjects: subjects,
      routines: (d.routines || []).filter(function (r) { return (r.title || '').trim() && num(r.minutes) > 0; }),
      fixed: (d.fixed || []).filter(function (f) { return (f.title || '').trim() && num(f.minutes) > 0 && (f.type === 'weekly' || f.date); })
    });
  }

  function wizValidateAll() {
    var d = UI.wiz.draft;
    if (!(d.title || '').trim()) return '시험 이름을 넣어줘.';
    if (!d.examDate || daysBetween(todayISO(), d.examDate) < 1) return '디데이(시험 날짜)를 내일 이후로 골라줘.';
    if (d.avail.reduce(function (a, b) { return a + num(b); }, 0) < 30) return '공부할 수 있는 시간을 하루라도 30분 이상 넣어줘.';
    var ok = d.subjects.some(function (s) {
      return (s.name || '').trim() && s.items.some(function (it) { return (it.name || '').trim() && num(it.total) > 0; });
    });
    if (!ok) return '과목 하나에 공부 항목을 이름·개수까지 넣어줘.';
    var bad = d.subjects.some(function (s) {
      return s.items.some(function (it) { return (it.name || '').trim() && num(it.total) > 0 && num(it.mpu) <= 0; });
    });
    if (bad) return '1단위당 걸리는 시간(분)을 넣어줘.';
    return '';
  }

  function wizValidate() {
    var d = UI.wiz.draft, step = UI.wiz.step;
    if (step === 1) {
      if (!(d.title || '').trim()) return '시험 이름을 넣어줘.';
      if (!d.examDate) return '시험 날짜를 골라줘.';
      if (daysBetween(todayISO(), d.examDate) < 1) return '시험 날짜는 내일 이후로 골라줘.';
    }
    if (step === 2) {
      var sum = d.avail.reduce(function (a, b) { return a + num(b); }, 0);
      if (sum < 30) return '공부할 수 있는 시간을 하루라도 30분 이상 넣어줘.';
    }
    if (step === 3) {
      var ok = d.subjects.some(function (s) {
        return (s.name || '').trim() && s.items.some(function (it) { return (it.name || '').trim() && num(it.total) > 0; });
      });
      if (!ok) return '과목 하나에 공부 항목을 이름·개수까지 넣어줘.';
      var bad = d.subjects.some(function (s) {
        return s.items.some(function (it) { return (it.name || '').trim() && num(it.total) > 0 && num(it.mpu) <= 0; });
      });
      if (bad) return '1단위당 걸리는 시간(분)을 넣어줘.';
    }
    return '';
  }

  function finishWizard() {
    var vAll = wizValidateAll();
    if (vAll) { toast(vAll); return; }
    var pl = draftToPlanner(UI.wiz.draft);
    var t = todayISO();
    var existing = S.planners.filter(function (p) { return p.id === pl.id; })[0];
    pl.plan = generatePlan(pl, t);
    if (existing) {
      // 지난 날 기록은 남기고 오늘부터 다시 짠다
      Object.keys(existing.plan && existing.plan.days ? existing.plan.days : {}).forEach(function (k) {
        if (k < t) pl.plan.days[k] = existing.plan.days[k];
      });
      var i = S.planners.indexOf(existing);
      S.planners[i] = pl;
    } else {
      S.planners.push(pl);
    }
    S.activeId = pl.id;
    save();
    closeLayer();
    UI.view = 'today';
    setView('today');
    toast((existing ? '플래너를 고쳤어. 오늘부터 다시 짰어.' : '플래너를 만들었어! 오늘 할 일부터 시작해 보자.'), 3000);
  }

  /* ================= planner switch sheet ================= */
  function openPlannerSheet() {
    var list = S.planners.map(function (p) {
      var dd = daysBetween(todayISO(), p.examDate);
      return '<button type="button" data-act="switch-plan" data-id="' + p.id + '" style="width:100%;text-align:left;border:1px solid ' + (p.id === S.activeId ? '#c7c3fb' : 'var(--line)') + ';background:' + (p.id === S.activeId ? '#f6f5ff' : '#fff') + ';border-radius:12px;padding:11px 12px;margin-bottom:8px;cursor:pointer;display:flex;align-items:center;gap:10px">' +
        '<span style="flex:1;min-width:0"><b style="display:block;font-size:13.5px;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.title) + '</b>' +
        '<span class="tiny muted">' + fmtDateShort(p.examDate) + ' · D-' + Math.max(0, dd) + ' · ' + (p.subjects || []).length + '과목</span></span>' +
        '<span class="chip' + (p.id === S.activeId ? ' on' : '') + '">' + (p.id === S.activeId ? '사용 중' : '열기') + '</span></button>';
    }).join('');
    openSheet('플래너 선택',
      (list || '<div class="empty-note">아직 플래너가 없어.</div>') +
      '<button class="btn primary block" type="button" data-act="new-plan" style="margin-top:6px">+ 새 플래너 제작</button>' +
      (S.planners.length ? '<div class="auth-note">시험별로 여러 개를 만들어 두고 바꿔 쓸 수 있어. 지금 플래너는 "과목" 화면에서 수정할 수 있어.</div>' : ''));
  }

  /* ================= layer / sheets ================= */
  function openSheet(title, bodyHtml, footHtml, opts) {
    opts = opts || {};
    var layer = $('#layer');
    layer.innerHTML = '<div class="overlay" data-overlay="1"><div class="sheet' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="sh"><h2>' + esc(title) + '</h2><button class="x" type="button" data-act="close-layer" aria-label="닫기">' + I.close + '</button></div>' +
      '<div class="sb">' + bodyHtml + '</div>' +
      (footHtml ? '<div class="sf">' + footHtml + '</div>' : '') + '</div></div>';
    var first = layer.querySelector('input, button');
    if (first && !opts.noFocus) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
  function closeLayer() { $('#layer').innerHTML = ''; UI.wiz = null; aiResetWork(); }

  function helpSheet() {
    openSheet('공부 플래너 사용법',
      '<ul class="tips">' +
      '<li><span class="n">1</span><div><b>플래너 제작</b>을 눌러 시험 이름·날짜, 요일별 공부 가능 시간을 넣어.</div></li>' +
      '<li><span class="n">2</span><div>과목마다 교재·인강을 <b>단위(강·페이지)·개수·1단위 분</b>으로 넣으면 총 공부량이 계산돼.</div></li>' +
      '<li><span class="n">3</span><div>매일 루틴(영단어 등)과 요일 고정 일정(학원 숙제 등)을 넣으면 그 시간을 빼고 남은 시간에 자동으로 나눠.</div></li>' +
      '<li><span class="n">4</span><div>오늘 화면에서 <b>체크</b>하며 공부하고, 시계 버튼으로 실제 공부 시간을 잴 수 있어. 못 한 일은 <b>다음 날로</b> 미룰 수 있어.</div></li>' +
      '<li><span class="n">5</span><div>로그인하면 기기 간에 자동으로 이어져. 용돈 통장 아이디(<b>@아이디</b>)를 그대로 써도 돼.</div></li>' +
      '</ul>' +
      '<div class="feas ok" style="margin-top:14px">' + I.check + '<div>계획은 참고용이야. 하루가 밀리면 "계획 다시 맞추기"로 남은 분량을 새로 나누면 돼.</div></div>' +
      '<div class="auth-note" style="margin-top:12px">공부 기록은 기본으로 이 기기에만 저장되고, 로그인하면 본인 계정으로만 동기화돼.</div>');
  }

  /* ================= timer ================= */
  function findBlock(date, bid) {
    var pl = active();
    var day = pl && pl.plan && pl.plan.days[date];
    if (!day) return null;
    return day.blocks.filter(function (b) { return b.id === bid; })[0] || null;
  }
  function openTimer(date, bid) {
    var b = findBlock(date, bid);
    if (!b) return;
    UI.timer = { date: date, id: bid, sec: 0, target: 0, running: false, iv: null };
    openSheet('공부 타이머',
      '<div class="timer-big"><div class="t" id="tmClock">00:00</div><div class="n" id="tmName">' + esc(b.title) + '</div></div>' +
      '<div class="tm-presets">' + [25, 50, 90].map(function (m) { return '<button class="chip" type="button" data-act="tm-preset" data-v="' + m + '">' + m + '분</button>'; }).join('') +
      '<button class="chip" type="button" data-act="tm-preset" data-v="0">자유</button></div>' +
      '<div class="timer-acts"><button class="btn primary" type="button" data-act="tm-toggle" id="tmBtn">' + I.play + ' 시작</button>' +
      '<button class="btn subtle" type="button" data-act="tm-finish">완료</button></div>' +
      '<div class="auth-note" style="text-align:center">시작을 누르고 공부한 뒤 완료를 누르면 실제 시간이 기록되고 체크돼.</div>');
    tickTimer();
  }
  function tickTimer() {
    var tm = UI.timer; if (!tm) return;
    var el = $('#tmClock');
    if (!el) return;
    var s = tm.sec;
    var txt = tm.target ? fmtClock(Math.max(0, tm.target * 60 - s)) : fmtClock(s);
    el.textContent = txt;
    if (tm.target && s >= tm.target * 60) {
      stopTimer();
      toast('타이머 끝! 수고했어 🎉');
    }
  }
  function fmtClock(sec) { return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60); }
  function startTimer() {
    var tm = UI.timer; if (!tm || tm.running) return;
    tm.running = true;
    tm.iv = setInterval(function () { tm.sec++; tickTimer(); }, 1000);
    var btn = $('#tmBtn');
    if (btn) btn.innerHTML = I.pause + ' 일시정지';
  }
  function stopTimer() {
    var tm = UI.timer; if (!tm) return;
    tm.running = false;
    if (tm.iv) { clearInterval(tm.iv); tm.iv = null; }
    var btn = $('#tmBtn');
    if (btn) btn.innerHTML = I.play + ' 이어서';
  }
  function finishTimer() {
    var tm = UI.timer; if (!tm) return;
    stopTimer();
    var pl = active();
    var b = findBlock(tm.date, tm.id);
    if (pl && b) {
      var mins = Math.max(1, Math.round(tm.sec / 60));
      b.actual = num(b.actual) + mins;
      if (!b.done) b.done = true;
      if (b.kind === 'task' && b.itemId) {
        var it = findItem(pl, b.subjectId, b.itemId);
        if (it) it.done = clamp(Math.round((num(it.done) + num(b.units)) * 100) / 100, 0, num(it.total));
      }
      save();
      toast(fmtMin(mins) + ' 기록했어. 완료!');
    }
    UI.timer = null;
    closeLayer();
    render();
  }

  /* ================= auth + sync ================= */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDBDWeDGqlFmGuOkOkpeRsq7orHPSMKeaE',
    authDomain: 'allowance-planner.firebaseapp.com',
    projectId: 'allowance-planner',
    storageBucket: 'allowance-planner.firebasestorage.app',
    messagingSenderId: '366450620967',
    appId: '1:366450620967:web:176aa3f39e0227af626c02'
  };
  var ID_DOMAIN = 'allowance.app';
  var sync = {
    available: false, auth: null, db: null, user: null, docRef: null, unsub: null,
    applying: false, pushTimer: null, pushSeq: 0, lastSyncAt: null,
    state: 'off', message: '', username: '', busy: false, ready: false
  };
  var FB = { loading: null, failed: false };

  function syncEmail(raw) {
    var v = String(raw == null ? '' : raw).trim();
    if (!v) return '';
    if (v.indexOf('@') >= 0) return v.toLowerCase();
    return v.toLowerCase() + '@' + ID_DOMAIN;
  }
  function syncLocalOf(email) {
    var e = String(email || '').toLowerCase(), tail = '@' + ID_DOMAIN;
    if (e.length > tail.length && e.slice(-tail.length) === tail) return e.slice(0, -tail.length);
    return e.indexOf('@') >= 0 ? e.split('@')[0] : e;
  }
  function syncName() {
    return sync.username ? '@' + sync.username : (sync.user ? sync.user.email : '');
  }

  function loadFirebase() {
    if (window.firebase && window.firebase.auth && window.firebase.firestore) return Promise.resolve(true);
    if (FB.loading) return FB.loading;
    FB.loading = new Promise(function (resolve) {
      var urls = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
      var i = 0;
      (function next() {
        if (i >= urls.length) { resolve(true); return; }
        var s = document.createElement('script');
        s.src = 'https://www.gstatic.com/firebasejs/10.14.1/' + urls[i++];
        s.async = false;
        s.onload = next;
        s.onerror = function () { resolve(false); };
        document.head.appendChild(s);
      })();
    });
    return FB.loading;
  }

  function initSync() {
    loadFirebase().then(function (ok) {
      if (!ok) { sync.available = false; FB.failed = true; paintSync(); return; }
      try {
        if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
        sync.auth = firebase.auth();
        sync.db = firebase.firestore();
        try { sync.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL); } catch (e) {}
        sync.available = true;
        sync.auth.onAuthStateChanged(function (u) { handleAuth(u); });
      } catch (e) {
        sync.available = false; FB.failed = true;
      }
      paintSync();
    });
  }

  function handleAuth(user) {
    sync.user = user || null;
    if (!user) {
      if (sync.unsub) { try { sync.unsub(); } catch (e) {} sync.unsub = null; }
      sync.docRef = null; sync.username = ''; sync.state = 'off'; sync.message = ''; sync.lastSyncAt = null;
      paintSync(); renderAuthSoon();
      return;
    }
    sync.username = syncLocalOf(user.email);
    sync.state = 'syncing'; sync.message = '';
    paintSync(); renderAuthSoon();
    if (!sync.db) { sync.state = 'error'; sync.message = '동기화 저장소를 열 수 없어'; paintSync(); return; }
    sync.docRef = sync.db.collection('study_planners').doc(user.uid);
    sync.docRef.get().then(function (snap) {
      if (snap && snap.exists && snap.data() && snap.data().data) {
        applyRemote(snap.data());
        if (sync.user) toast(syncName() + ' 계정으로 동기화했어');
      } else {
        return pushNow();
      }
    }).catch(function (err) {
      sync.state = 'error';
      sync.message = syncErrText(err);
      paintSync(); renderAuthSoon();
    }).then(function () {
      subscribe();
    });
  }

  function subscribe() {
    if (!sync.docRef) return;
    if (sync.unsub) { try { sync.unsub(); } catch (e) {} }
    sync.unsub = sync.docRef.onSnapshot(function (snap) {
      if (!snap || !snap.exists) return;
      if (snap.metadata && snap.metadata.hasPendingWrites) return;
      if (sync.applying) return;
      var data = snap.data() || {};
      if (!data.data) return;
      if (stableString(data.data) === stableString({ planners: S.planners, activeId: S.activeId })) {
        sync.state = 'ok'; sync.message = ''; sync.lastSyncAt = new Date();
        paintSync(); return;
      }
      applyRemote(data);
      toast('다른 기기에서 바뀐 내용을 불러왔어');
    }, function (err) {
      sync.state = 'error';
      sync.message = syncErrText(err);
      paintSync(); renderAuthSoon();
    });
  }

  function applyRemote(data) {
    sync.applying = true;
    try {
      var d = data && data.data ? data.data : null;
      if (d && Array.isArray(d.planners)) {
        S = normalizeState({ planners: d.planners, activeId: d.activeId, settings: S.settings });
        localStorage.setItem(LS_KEY, JSON.stringify(S));
        sync.lastSyncAt = new Date();
        sync.state = 'ok'; sync.message = '';
        render();
      }
    } catch (e) {
      sync.state = 'error'; sync.message = '불러온 내용을 적용하지 못했어';
    }
    sync.applying = false;
    paintSync();
  }

  function buildPayload() {
    return {
      app: 'study-planner', schema: 1,
      username: sync.username || '',
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      data: { planners: S.planners, activeId: S.activeId }
    };
  }
  function schedulePush() {
    if (!sync.user || !sync.docRef || sync.applying) return;
    clearTimeout(sync.pushTimer);
    sync.pushTimer = setTimeout(pushNow, 900);
  }
  function pushNow() {
    if (!sync.user || !sync.docRef) return Promise.resolve(false);
    clearTimeout(sync.pushTimer);
    var seq = ++sync.pushSeq;
    sync.state = 'syncing'; paintSync();
    var payload;
    try { payload = buildPayload(); } catch (e) { sync.state = 'error'; sync.message = '저장할 내용을 만들지 못했어'; paintSync(); return Promise.resolve(false); }
    return sync.docRef.set(payload).then(function () {
      if (seq === sync.pushSeq) {
        sync.state = 'ok'; sync.message = ''; sync.lastSyncAt = new Date(); paintSync();
      }
      return true;
    }).catch(function (err) {
      if (seq === sync.pushSeq) {
        sync.state = 'error'; sync.message = syncErrText(err); paintSync(); renderAuthSoon();
      }
      return false;
    });
  }

  function syncErrText(err) {
    var code = String((err && (err.code || err.message)) || '');
    if (code.indexOf('permission-denied') >= 0) return '저장 권한이 없어. Firestore 규칙에 study_planners 컬렉션을 허용하면 동기화돼.';
    if (code.indexOf('unavailable') >= 0) return '지금 오프라인이야. 연결되면 다시 저장할게.';
    if (code.indexOf('unauthenticated') >= 0) return '로그인이 풀렸어. 다시 로그인해줘.';
    if (code.indexOf('resource-exhausted') >= 0) return '동기화 요청이 너무 많아. 잠시 뒤에 다시 해줘.';
    return '동기화하지 못했어. 잠시 뒤에 다시 해줘.';
  }
  function authErrText(err) {
    var code = String((err && err.code) || '');
    if (code === 'auth/email-already-in-use') return '이미 쓰고 있는 아이디야. 로그인으로 바꿔서 들어와줘.';
    if (code === 'auth/invalid-email') return '아이디에 쓸 수 없는 글자가 있어. 영문·숫자로 해줘.';
    if (code === 'auth/weak-password') return '비밀번호는 6자 이상으로 해줘.';
    if (code === 'auth/missing-password') return '비밀번호를 넣어줘.';
    if (code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials') return '아이디 또는 비밀번호가 맞지 않아.';
    if (code === 'auth/too-many-requests') return '시도가 너무 많았어. 잠깐 뒤에 다시 해줘.';
    if (code === 'auth/network-request-failed') return '인터넷 연결을 확인해줘.';
    if (code === 'auth/operation-not-allowed') return '지금은 아이디 로그인을 쓸 수 없어.';
    if (code === 'auth/user-disabled') return '이 계정은 잠겨 있어.';
    return '잠깐 문제가 생겼어. 다시 해줘.';
  }

  function paintSync() {
    var pill = $('#syncPill'), lbl = $('#syncLabel');
    if (!pill || !lbl) return;
    var st = !sync.user ? 'off' : sync.state;
    pill.dataset.state = st;
    var text;
    if (!sync.available) text = '기기에만 저장';
    else if (!sync.user) text = '동기화 · 로그인';
    else if (sync.state === 'error') text = syncName() + ' · 오류';
    else if (sync.state === 'syncing') text = syncName() + ' · 저장 중';
    else text = syncName() + ' · 동기화됨';
    lbl.textContent = text;
    var lblS = $('#syncLabelS');
    if (lblS) lblS.textContent = !sync.available ? '기기 저장' : (!sync.user ? '로그인' : (sync.username ? '@' + sync.username : '계정'));
    var al = !sync.user ? '계정 · 동기화 (로그인 전)' : syncName() + ' 계정, ' + (sync.state === 'error' ? '동기화 오류: ' + sync.message : '동기화됨') + '. 계정 열기';
    pill.setAttribute('aria-label', al);
    pill.title = al;
  }
  function renderAuthSoon() {
    if ($('#authSheetBody')) renderAuth();
  }

  function openAuth() {
    openSheet('계정 · 동기화', '<div id="authSheetBody"></div>');
    renderAuth();
  }
  function renderAuth() {
    var body = $('#authSheetBody');
    if (!body) return;
    var logged = !!sync.user;
    var head = !sync.available
      ? '<div class="auth-err">로그인 기능을 불러오지 못했어. 인터넷 연결을 확인한 뒤 다시 열어줘. 지금도 공부 기록은 이 기기에 저장돼.</div>'
      : '';
    if (logged) {
      var st = sync.state === 'error' ? '<span style="color:#c23c31">' + esc(sync.message) + '</span>' : (sync.state === 'syncing' ? '저장 중…' : '동기화됨' + (sync.lastSyncAt ? ' · ' + pad2(sync.lastSyncAt.getHours()) + ':' + pad2(sync.lastSyncAt.getMinutes()) : ''));
      body.innerHTML = '<div class="userbox"><div class="av">' + esc((sync.username || '?').slice(0, 1).toUpperCase()) + '</div>' +
        '<div style="min-width:0"><b>' + esc(syncName()) + '</b><span>study_planners · ' + (S.planners.length) + '개 플래너</span></div></div>' +
        '<div class="syncrow"><span>상태</span><b>' + st + '</b></div>' +
        '<div class="syncrow"><span>기기 저장</span><b>켜짐 (로그인 전에도 저장)</b></div>' +
        '<div class="row" style="gap:8px;margin-top:14px"><button class="btn ghost" style="flex:1" data-act="auth-sync">지금 동기화</button>' +
        '<button class="btn danger" style="flex:0 0 auto" data-act="auth-signout">로그아웃</button></div>' +
        '<div class="auth-note">로그아웃해도 이 기기의 기록은 그대로 남아. 같은 아이디로 다시 로그인하면 이어져.</div>';
      return;
    }
    body.innerHTML = head +
      '<div class="authtabs" role="tablist"><button type="button" data-act="auth-tab" data-v="login" class="' + (UI.authMode === 'login' ? 'on' : '') + '" role="tab" aria-selected="' + (UI.authMode === 'login') + '">로그인</button>' +
      '<button type="button" data-act="auth-tab" data-v="signup" class="' + (UI.authMode === 'signup' ? 'on' : '') + '" role="tab" aria-selected="' + (UI.authMode === 'signup') + '">새로 만들기</button></div>' +
      '<div id="authErr"></div>' +
      '<div class="field"><label for="authId">아이디</label><input class="input" id="authId" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="예: sion87">' +
      '<div class="hint">용돈 통장에서 쓰던 <b>@아이디</b>를 그대로 넣어도 돼. (@' + ID_DOMAIN + ')</div></div>' +
      '<div class="field"><label for="authPw">비밀번호</label><input class="input" id="authPw" type="password" autocomplete="' + (UI.authMode === 'signup' ? 'new-password' : 'current-password') + '" placeholder="6자 이상">' +
      '<div class="hint">' + (UI.authMode === 'signup' ? '6자 이상. 이 앱에만 쓰는 비밀번호를 권장해.' : '비밀번호를 잊었으면 이 앱에서는 찾아 줄 수 없어.') + '</div></div>' +
      '<button class="btn primary block" type="button" data-act="auth-submit"' + (sync.busy ? ' disabled' : '') + '>' + (sync.busy ? '잠시만…' : (UI.authMode === 'signup' ? '계정 만들고 동기화' : '로그인')) + '</button>' +
      '<div class="auth-note">로그인하지 않아도 플래너는 이 기기에 저장돼. 로그인하면 다른 기기와 실시간으로 이어지고, 공부 기록은 본인 계정에만 저장돼.</div>';
  }

  function doAuth() {
    if (!sync.available) { toast('로그인 기능을 불러오지 못했어'); return; }
    var idEl = $('#authId'), pwEl = $('#authPw'), errEl = $('#authErr');
    var rawId = idEl ? idEl.value.trim() : '', pw = pwEl ? pwEl.value : '';
    if (!rawId) { if (errEl) errEl.innerHTML = '<div class="auth-err">아이디를 넣어줘.</div>'; return; }
    if (!pw || pw.length < 6) { if (errEl) errEl.innerHTML = '<div class="auth-err">비밀번호는 6자 이상으로 넣어줘.</div>'; return; }
    var email = syncEmail(rawId);
    sync.busy = true; renderAuth();
    var p = UI.authMode === 'signup'
      ? sync.auth.createUserWithEmailAndPassword(email, pw)
      : sync.auth.signInWithEmailAndPassword(email, pw);
    p.then(function () {
      sync.busy = false;
      if (UI.authMode === 'signup') toast('계정을 만들었어. 이제 자동으로 저장돼.');
      renderAuth();
    }).catch(function (err) {
      sync.busy = false;
      var box = $('#authErr');
      if (!box) { renderAuth(); box = $('#authErr'); }
      var msg = authErrText(err);
      if (msg.indexOf('이미 쓰고 있는') >= 0) UI.authMode = 'login';
      if (box) box.innerHTML = '<div class="auth-err">' + esc(msg) + '</div>';
      else { renderAuth(); var b2 = $('#authErr'); if (b2) b2.innerHTML = '<div class="auth-err">' + esc(msg) + '</div>'; }
    });
  }

  /* ================= AI 자동 채우기 (사진 · PDF · 텍스트) =================
     Gemini API(?key=)로 열품타 캡처·플래너 사진/PDF·메모를 읽어 마법사 1~5단계를 채운다.
     키가 없으면 텍스트만 로컬 패턴 파서로 채운다. */
  var AI_LS_KEY = 'study_planner_gemini_key';
  var AI_LS_MODEL = 'study_planner_gemini_model';
  var AI_API = 'https://generativelanguage.googleapis.com/v1beta';
  var AI_PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var AI_STATIC_MODELS = ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash'];
  var AI_MAX_FILES = 10;
  var AI_MAX_SIDE = 1400;
  var AI_KEY_URL = 'https://aistudio.google.com/apikey';

  var AI = {
    key: '', model: '', modelIsPicked: false,
    models: [], modelsKey: '',
    files: [], text: '', result: null, busy: false, phase: '',
    error: '', keyMsg: { kind: '', text: '' }, keyVisible: false
  };
  try { AI.key = localStorage.getItem(AI_LS_KEY) || ''; } catch (e) {}
  try { AI.model = localStorage.getItem(AI_LS_MODEL) || ''; } catch (e) {}
  if (/^gemini-(1|2)[.\-]/.test(AI.model)) AI.model = '';

  function aiSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---- 모델 목록: 구글이 모델을 자주 바꿔서 키로 실제 목록을 받아 최신 Flash를 고른다 ---- */
  function aiUsableModel(name, methods) {
    if (!/^gemini-/.test(name)) return false;
    if (methods && methods.length && methods.indexOf('generateContent') < 0) return false;
    return !/embedding|aqa|tts|image|imagen|veo|live|audio|computer-use|robotics|learnlm|transcribe|translate|guard/.test(name);
  }
  function aiModelRank(name) {
    var m = /^gemini-(\d+)(?:[.\-](\d+))?/.exec(name);
    var major = m ? +m[1] : 0, minor = m ? +(m[2] || 0) : 0;
    var isFlash = /flash/.test(name) && !/flash-lite/.test(name);
    var isPro = /pro/.test(name);
    var base = isFlash ? 100000 : (isPro ? 50000 : 1000);
    var lite = /flash-lite/.test(name) ? -40 : 0;
    var preview = /preview|experimental|\bexp\b/.test(name) ? -5 : 0;
    var legacy = /^gemini-(1|2)[.\-]/.test(name) ? -30000 : 0;
    return base + major * 1000 + minor * 100 + lite + preview + legacy;
  }
  function aiSortModels(list) {
    return list.slice().sort(function (a, b) { return aiModelRank(b) - aiModelRank(a) || (a < b ? -1 : 1); });
  }
  function aiSetModel(name, picked) {
    name = String(name || '').replace(/^models\//, '').trim();
    if (!name) return;
    AI.model = name;
    if (picked) AI.modelIsPicked = true;
    try { localStorage.setItem(AI_LS_MODEL, name); } catch (e) {}
  }
  function aiFetchModels(key) {
    key = String(key || '').trim();
    return fetch(AI_API + '/models?pageSize=1000&key=' + encodeURIComponent(key), { method: 'GET' }).then(function (res) {
      return res.text().then(function (txt) {
        if (!res.ok) throw aiHttpError(res.status, txt);
        var data = null;
        try { data = JSON.parse(txt); } catch (e) { throw new Error('모델 목록을 이해하지 못했어 (HTTP ' + res.status + ').'); }
        var avail = [];
        ((data && data.models) || []).forEach(function (m) {
          var n = String((m && m.name) || '').replace(/^models\//, '');
          if (aiUsableModel(n, m && m.supportedGenerationMethods) && avail.indexOf(n) < 0) avail.push(n);
        });
        if (!avail.length) {
          var empty = new Error('이 키로 쓸 수 있는 Gemini 모델을 찾지 못했어.');
          empty.status = res.status;
          throw empty;
        }
        avail = aiSortModels(avail);
        AI.models = avail;
        AI.modelsKey = key;
        if (!AI.modelIsPicked || avail.indexOf(AI.model) < 0) aiSetModel(avail[0], false);
        return avail;
      });
    });
  }
  function aiEnsureModels() {
    if (!(AI.key || '').trim()) return Promise.resolve(null);
    if (AI.modelsKey === AI.key && AI.models.length) return Promise.resolve(AI.models);
    return aiFetchModels(AI.key);
  }
  function aiModelCandidates() {
    var out = [];
    function push(n) {
      n = String(n || '').replace(/^models\//, '').trim();
      if (n && out.indexOf(n) < 0) out.push(n);
    }
    push(AI.model);
    if (AI.modelsKey === AI.key && AI.models.length) {
      AI.models.forEach(function (n) { if (/flash/.test(n) && !/flash-lite/.test(n)) push(n); });
      AI.models.slice(0, 3).forEach(push);
    } else {
      AI_STATIC_MODELS.forEach(push);
    }
    return out.slice(0, 4);
  }

  /* ---- 오류 문구 ---- */
  function aiHttpError(status, body) {
    var detail = '';
    try { var j = JSON.parse(body); detail = (j && j.error && j.error.message) || ''; } catch (e) {
      detail = String(body || '').replace(/<[^>]*>/g, ' ').slice(0, 180).trim();
    }
    if (/API key not valid|API_KEY_INVALID|API key expired|API key not found/i.test(detail)) {
      return new Error('키가 유효하지 않아 (HTTP ' + status + '). 복사가 잘 됐는지 확인해줘.');
    }
    var head;
    if (status === 400) head = '요청이 거부됐어 (HTTP 400)';
    else if (status === 401) head = '키가 유효하지 않아 (HTTP 401)';
    else if (status === 403) head = '이 키로는 쓸 수 없어 (HTTP 403) · 키 제한이나 API 사용 설정을 확인해줘';
    else if (status === 404) head = '모델을 찾을 수 없어 (HTTP 404)';
    else if (status === 429) head = '무료 사용량을 다 썼어 (HTTP 429) · 잠시 뒤 다시 해봐';
    else if (status >= 500) head = '구글 서버가 잠시 불안정해 (HTTP ' + status + ')';
    else if (status) head = '요청에 실패했어 (HTTP ' + status + ')';
    else head = '요청에 실패했어';
    var err = new Error(head + (detail ? ' — ' + detail.slice(0, 140) : ''));
    err.status = status;
    return err;
  }

  /* ---- 응답 스키마 ---- */
  var AI_SCHEMA = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      examDate: { type: 'STRING' },
      avail: { type: 'ARRAY', items: { type: 'INTEGER' } },
      subjects: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            priority: { type: 'INTEGER' },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  unit: { type: 'STRING' },
                  total: { type: 'NUMBER' },
                  minutesPerUnit: { type: 'INTEGER' }
                },
                required: ['name', 'total', 'minutesPerUnit']
              }
            }
          },
          required: ['name', 'items']
        }
      },
      routines: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { title: { type: 'STRING' }, minutes: { type: 'INTEGER' }, days: { type: 'ARRAY', items: { type: 'INTEGER' } } },
          required: ['title', 'minutes']
        }
      },
      fixedEvents: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { title: { type: 'STRING' }, type: { type: 'STRING' }, weekday: { type: 'INTEGER' }, date: { type: 'STRING' }, minutes: { type: 'INTEGER' } },
          required: ['title', 'minutes']
        }
      },
      studyStats: {
        type: 'OBJECT',
        properties: {
          weekdayAverageMinutes: { type: 'INTEGER' },
          weekendAverageMinutes: { type: 'INTEGER' },
          subjectShares: {
            type: 'ARRAY',
            items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, minutes: { type: 'INTEGER' }, share: { type: 'NUMBER' } } }
          }
        }
      },
      assumptions: { type: 'ARRAY', items: { type: 'STRING' } },
      sources: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { kind: { type: 'STRING' }, label: { type: 'STRING' }, notes: { type: 'ARRAY', items: { type: 'STRING' } } },
          required: ['label']
        }
      }
    },
    required: ['subjects']
  };

  function aiPrompt() {
    var today = todayISO();
    var labels = AI.files.map(function (f, i) { return (i + 1) + ') ' + f.label; }).join('\n');
    return [
      '너는 한국 고등학생의 공부 플래너를 대신 채워 주는 도우미다.',
      '오늘은 ' + fmtDate(today) + '이다.',
      '아래 사진·PDF와 메모를 읽고 공부 플래너(시험 이름·디데이·요일별 공부 가능 시간·과목별 분량·매일 루틴·고정 일정)를 채울 정보를 뽑아라.',
      '',
      '읽을 자료:',
      labels || '(첨부 없음)',
      AI.text.trim() ? '\n사용자가 적은 메모:\n"""\n' + AI.text.trim() + '\n"""' : '',
      '',
      '규칙:',
      '1) 열품타 같은 공부 시간 앱 화면이면 요일별·평일/주말 평균 공부 시간과 과목별 비중을 읽어 avail(월~일, 분)과 studyStats에 반영한다. 잔디·히트맵이면 색이 진한 칸을 공부한 시간으로 본다.',
      '2) 기존 플래너 사진/PDF(모트모트, 굿노트, 종이 플래너)면 시험 이름과 날짜, 과목별 교재·단원, 단위(강·쪽·지문·회·문제), 개수, 1단위 소요 시간을 뽑는다.',
      '3) 이미지에 적힌 글자는 그대로 살리고, 읽을 수 없거나 비어 있는 값만 추정한다. 추정한 값은 assumptions에 "무엇을 어떻게 추정했는지" 한 줄씩 적는다.',
      '4) avail은 정수 7개(월요일부터, 분 단위)다. 하루 공부 시간이 자료에 없으면 0으로 두지 말고 평일 180분·주말 240분 근처에서 추정하고 assumptions에 적는다.',
      '5) examDate는 YYYY-MM-DD. 연도가 없으면 오늘 이후 가장 가까운 그 날짜로 정한다. 시험 날짜를 전혀 알 수 없으면 빈 문자열로 두고 assumptions에 적는다.',
      '6) subjects[].items[].minutesPerUnit은 1단위에 걸리는 분(정수). 자료에 없으면 단위별 평균(강 50, 쪽 10, 지문 15, 회 20, 문제 5, 단원 40)으로 추정하고 assumptions에 적는다.',
      '7) routines는 "매일 영단어 30분"처럼 날마다 반복하는 일, fixedEvents는 "매주 수요일 학원", "12월 20일 수행평가"처럼 정해진 날 하는 일이다.',
      '8) sources에는 자료마다 무엇을 읽었는지 2~4줄로 적는다. 읽지 못한 자료는 그렇다고 적는다.',
      '9) 확실하지 않은 것을 지어내지 말고, 모르는 항목은 비워 두고 assumptions에 남긴다.',
      '10) 과목 이름은 짧게(국어, 수학, 영어, 한국사, 물리학…). 같은 과목의 교재·단원은 items로 묶는다.'
    ].filter(Boolean).join('\n');
  }

  function aiParts() {
    var parts = [];
    AI.files.forEach(function (f) {
      var b64 = String(f.dataUrl || '').split(',')[1] || '';
      if (b64) parts.push({ inline_data: { mime_type: f.mime || 'image/jpeg', data: b64 } });
    });
    parts.push({ text: aiPrompt() });
    return parts;
  }

  function aiPost(m, parts, gc) {
    return fetch(AI_API + '/models/' + encodeURIComponent(m) + ':generateContent?key=' + encodeURIComponent((AI.key || '').trim()), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: gc })
    }).then(function (res) {
      return res.text().then(function (text) { return { ok: res.ok, status: res.status, text: text }; });
    });
  }

  function aiReadCandidate(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('구글 응답을 이해하지 못했어 (HTTP 200).'); }
    var cand = (data.candidates || [])[0];
    var out = ((cand && cand.content && cand.content.parts) || [])
      .filter(function (p) { return p && !p.thought; })
      .map(function (p) { return p.text || ''; }).join('').trim();
    if (!out) {
      var why = cand && cand.finishReason;
      if (why === 'SAFETY' || why === 'PROHIBITED_CONTENT') throw new Error('사진이 안전 필터에 걸렸어. 다른 사진으로 해봐.');
      if (why === 'MAX_TOKENS') throw new Error('자료가 너무 많아 응답이 잘렸어. 사진을 줄여서 다시 해봐.');
      var blocked = (data.promptFeedback && data.promptFeedback.blockReason) || '';
      throw new Error('모델이 빈 응답을 보냈어' + (blocked ? ' (' + blocked + ')' : '') + '. 다시 시도해봐.');
    }
    out = out.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    var obj = null;
    try { obj = JSON.parse(out); } catch (e) {
      var a = out.indexOf('{'), b = out.lastIndexOf('}');
      if (a >= 0 && b > a) { try { obj = JSON.parse(out.slice(a, b + 1)); } catch (e2) { obj = null; } }
    }
    if (!obj || typeof obj !== 'object') throw new Error('읽은 내용을 정리하지 못했어. 다시 시도해봐.');
    return obj;
  }

  async function aiCallGemini(parts) {
    try { await aiEnsureModels(); } catch (e) { /* 목록을 못 받아도 정적 후보로 시도한다 */ }
    var cands = aiModelCandidates();
    var lastErr = null;
    for (var ci = 0; ci < cands.length; ci++) {
      var m = cands[ci];
      var stage = 0, retried = false;
      while (true) {
        var gc;
        if (stage === 0) gc = { temperature: 0.1, maxOutputTokens: 8192, responseMimeType: 'application/json', responseSchema: AI_SCHEMA };
        else if (stage === 1) gc = { temperature: 0.1, maxOutputTokens: 8192, responseMimeType: 'application/json' };
        else gc = { temperature: 0.1, maxOutputTokens: 8192 };
        var r;
        try {
          r = await aiPost(m, parts, gc);
        } catch (netErr) {
          if (!retried) { retried = true; await aiSleep(900); continue; }
          throw new Error('네트워크에 연결하지 못했어. 인터넷을 확인해줘.');
        }
        if (r.ok) {
          var out = aiReadCandidate(r.text);
          aiSetModel(m, AI.modelIsPicked);
          return out;
        }
        var err = aiHttpError(r.status, r.text);
        if (r.status === 401 || r.status === 403 || /API key not valid|API_KEY_INVALID|API key expired/i.test(r.text)) throw err;
        if (r.status === 400 && stage < 2) { stage++; continue; }
        if (r.status === 429 || r.status >= 500) {
          lastErr = err;
          if (!retried) { retried = true; await aiSleep(1200); continue; }
          break;
        }
        if (r.status === 404 || r.status === 400) { lastErr = err; break; }
        throw err;
      }
    }
    throw lastErr || new Error('요청에 실패했어. 잠시 뒤 다시 해봐.');
  }

  /* ---- 파일(사진·PDF) 읽기 ---- */
  function aiReadFile(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('사진을 읽지 못했어')); };
      fr.readAsDataURL(file);
    });
  }
  function aiThumbFromCanvas(c) {
    var s = Math.min(1, 200 / Math.max(c.width, c.height));
    var t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(c.width * s));
    t.height = Math.max(1, Math.round(c.height * s));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.7);
  }
  function aiShrink(dataUrl) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        var scale = Math.min(1, AI_MAX_SIDE / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve({ dataUrl: c.toDataURL('image/jpeg', 0.85), thumb: aiThumbFromCanvas(c) });
      };
      img.onerror = function () { resolve({ dataUrl: dataUrl, thumb: '' }); };
      img.src = dataUrl;
    });
  }
  function aiAddImage(file) {
    return aiReadFile(file).then(aiShrink).then(function (out) {
      if (AI.files.length >= AI_MAX_FILES) return;
      AI.files.push({
        id: id('aif'), kind: 'img', name: file.name || '사진',
        label: (file.name || '사진').slice(0, 24), mime: 'image/jpeg',
        dataUrl: out.dataUrl, thumb: out.thumb || out.dataUrl
      });
      renderAiThumbs();
    });
  }
  function aiAddPdf(file) {
    if (!window.pdfjsLib) return Promise.reject(new Error('PDF 기능을 불러오지 못했어. 인터넷을 확인하고 새로고침해줘.'));
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = AI_PDF_WORKER; } catch (e) {}
    return file.arrayBuffer().then(function (buf) {
      return window.pdfjsLib.getDocument({ data: buf }).promise;
    }).then(async function (pdf) {
      var room = AI_MAX_FILES - AI.files.length;
      var count = Math.min(pdf.numPages, Math.max(0, room));
      for (var p = 1; p <= count; p++) {
        var page = await pdf.getPage(p);
        var base = page.getViewport({ scale: 1 });
        var scale = Math.min(2.2, AI_MAX_SIDE / Math.max(base.width, base.height));
        var vp = page.getViewport({ scale: scale });
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(vp.width));
        c.height = Math.max(1, Math.round(vp.height));
        var ctx = c.getContext('2d', { alpha: false });
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        AI.files.push({
          id: id('aif'), kind: 'pdf', name: file.name || 'PDF', page: p,
          label: ((file.name || 'PDF').replace(/\.pdf$/i, '')).slice(0, 18) + ' ' + p + '쪽',
          mime: 'image/jpeg', dataUrl: c.toDataURL('image/jpeg', 0.85), thumb: aiThumbFromCanvas(c)
        });
        renderAiThumbs();
      }
      if (pdf.numPages > count) AI.error = '한 번에 ' + AI_MAX_FILES + '장까지라 ' + (file.name || 'PDF') + ' ' + count + '쪽까지만 넣었어.';
    });
  }
  function aiAddFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return Promise.resolve();
    AI.error = '';
    var skipped = 0;
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (AI.files.length >= AI_MAX_FILES) { skipped++; return; }
        var isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
        var isImg = /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name || '');
        if (isPdf) return aiAddPdf(f).catch(function (e) { AI.error = (f.name || 'PDF') + ': ' + (e.message || 'PDF를 읽지 못했어'); });
        if (isImg) return aiAddImage(f).catch(function (e) { AI.error = (f.name || '사진') + ': ' + (e.message || '사진을 읽지 못했어'); });
        AI.error = (f.name || '파일') + '은(는) 넣을 수 없어. 사진이나 PDF만 돼.';
      });
    });
    return chain.then(function () {
      if (skipped) AI.error = '한 번에 ' + AI_MAX_FILES + '장까지 넣을 수 있어. ' + skipped + '개는 빼뒀어.';
      renderAiThumbs();
      var err = $('#aiErr');
      if (err) err.innerHTML = AI.error ? '<div class="ai-status err">' + esc(AI.error) + '</div>' : '';
      var next = $('#wizNext');
      if (next && UI.wiz && UI.wiz.step === 0) renderWizStep();
    });
  }

  /* ---- 화면 조각 ---- */
  function aiCta() {
    return '<button class="ai-cta" type="button" data-act="ai-open" aria-label="사진·PDF·텍스트로 자동 채우기">' +
      '<span class="ic" aria-hidden="true">' + I.camera + '</span>' +
      '<span class="tx"><b>사진·PDF·텍스트로 자동 채우기</b>' +
      '<small>열품타 캡처, 플래너 사진·PDF, 계획 메모를 AI가 읽어 1~5단계를 채워줘</small></span>' +
      '<span class="go" aria-hidden="true">' + I.right + '</span></button>';
  }
  function aiAppliedBanner() {
    var res = UI.wiz && UI.wiz.aiSummary;
    if (!res) return '';
    var n = (res.assumptions || []).length;
    return '<button class="ai-cta applied" type="button" data-act="ai-open" aria-label="AI가 읽은 내용 다시 보기">' +
      '<span class="ic" aria-hidden="true">' + I.spark + '</span>' +
      '<span class="tx"><b>' + (res.engine === 'local' ? '텍스트에서 채웠어' : '사진·PDF에서 채웠어') + '</b>' +
      '<small>' + esc(res.title || '내 공부 계획') + ' · 추정 ' + n + '개 · 다시 보기</small></span>' +
      '<span class="go" aria-hidden="true">' + I.right + '</span></button>';
  }
  function aiErrHtml() {
    return AI.error ? '<div class="ai-status err" id="aiErr">' + esc(AI.error) + '</div>' : '<div id="aiErr"></div>';
  }
  function aiFormHtml() {
    var masked = AI.keyVisible ? 'text' : 'password';
    return aiErrHtml() +
      '<div class="field"><label>1. 사진 · PDF 넣기</label>' +
      '<label class="ai-drop" for="aiFile">' +
      '<input class="sr" type="file" id="aiFile" accept="image/*,application/pdf" multiple data-ai-file>' +
      I.camera +
      '<b>사진 고르기 / PDF 올리기</b>' +
      '<span>열품타 일간·주간·월간 캡처, 모트모트·굿노트·종이 플래너, PDF 파일</span></label>' +
      '<div class="tiny muted" id="aiFileMeta" style="margin-top:6px">' + (AI.files.length ? AI.files.length + '장 넣음 · 최대 ' + AI_MAX_FILES + '장' : '아직 없어. 여러 장 한 번에 넣을 수 있어.') + '</div>' +
      '<div class="ai-thumbs" id="aiThumbs"></div></div>' +
      '<div class="field"><label for="aiText">2. 계획을 글로 적기 (사진 없이도 돼)</label>' +
      '<textarea class="input ai-text" id="aiText" rows="4" placeholder="예: 기말고사 12월 20일, 평일 4시간 주말 8시간, 수1 20강 남음(1강 50분), 매일 영단어 30분, 매주 수요일 학원 숙제 1시간">' + esc(AI.text) + '</textarea>' +
      '<div class="hint">과목·분량(강/쪽/지문/회), 하루 공부 시간, 매일 루틴, 정해진 날 일정을 편하게 적어줘.</div></div>' +
      '<div class="field"><label for="aiKey">3. Gemini API 키 <span class="tiny muted">(사진·PDF에 필요 · 글로만 채우면 없어도 돼)</span></label>' +
      '<div class="ai-keyrow">' +
      '<input class="input" id="aiKey" type="' + masked + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza... 로 시작하는 키" value="' + esc(AI.key) + '">' +
      '<button class="btn sm subtle" type="button" data-act="ai-key-eye">' + (AI.keyVisible ? '가리기' : '보기') + '</button>' +
      '<button class="btn sm subtle" type="button" data-act="ai-key-test">키 테스트</button></div>' +
      '<div class="hint">무료 키 발급: <a href="' + AI_KEY_URL + '" target="_blank" rel="noopener">aistudio.google.com/apikey</a> · 키는 이 기기에만 저장되고 서버로 보내지 않아.</div>' +
      '<div class="ai-status ' + (AI.keyMsg.kind || '') + '" id="aiKeyStatus">' + esc(AI.keyMsg.text || '') + '</div></div>' +
      '<button class="add-line" type="button" data-act="ai-skip" style="margin-top:2px">직접 하나씩 입력할게 (1단계로)</button>';
  }
  function aiResultHtml(res) {
    var d = UI.wiz.draft;
    function avg(list) { return list.length ? Math.round(list.reduce(function (a, b) { return a + num(b); }, 0) / list.length) : 0; }
    var h = aiErrHtml();
    h += '<div class="feas ok" style="margin-top:0;margin-bottom:12px">' + I.check +
      '<div>' + (res.engine === 'local'
        ? 'AI 키 없이 <b>텍스트 패턴</b>으로 채웠어. 사진·PDF까지 읽으려면 위 키를 넣어줘.'
        : '<b>' + esc(AI.files.length ? '사진·PDF ' + AI.files.length + '장' : '메모') + '</b>을 읽어서 채웠어. 아래 값은 모두 1~5단계에서 고칠 수 있어.') +
      '</div></div>';

    var srcs = (res.sources || []).slice();
    if (!srcs.length && AI.files.length) srcs = [{ kind: 'file', label: '사진·PDF ' + AI.files.length + '장', notes: [] }];
    if (srcs.length) {
      h += '<div class="field" style="margin-bottom:12px"><label>읽은 내용</label>';
      srcs.forEach(function (s) {
        h += '<div class="ai-src"><div class="sh2">' + (s.kind === 'text' ? '메모' : '자료') + ' · ' + esc(s.label || '') + '</div>';
        if (s.notes && s.notes.length) h += '<ul>' + s.notes.slice(0, 6).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
        h += '</div>';
      });
      h += '</div>';
    }

    var st = res.stats || {};
    var shares = st.subjectShares || [];
    if (st.weekdayAverageMinutes || st.weekendAverageMinutes || shares.length) {
      h += '<div class="card" style="padding:12px;margin-bottom:12px">' +
        '<div class="sec-title" style="margin-bottom:6px"><h2>' + I.chart + ' 공부 시간 · 과목 비중</h2><span class="sub">읽은 값</span></div>';
      if (st.weekdayAverageMinutes || st.weekendAverageMinutes) {
        h += '<div class="kv" style="margin-bottom:4px"><span>평일 평균</span><b>' + fmtMin(st.weekdayAverageMinutes || 0) + '</b></div>' +
          '<div class="kv"><span>주말 평균</span><b>' + fmtMin(st.weekendAverageMinutes || 0) + '</b></div>';
      }
      if (shares.length) {
        var vals = shares.map(function (x) { return num(x.share) ? (num(x.share) <= 1 ? num(x.share) * 100 : num(x.share)) : num(x.minutes); });
        var maxV = Math.max.apply(null, vals.concat([1]));
        h += '<div class="ai-bars">' + shares.map(function (x, i) {
          return '<div class="r"><span class="nm">' + esc(x.name) + '</span><span class="bb"><i style="width:' + clamp(vals[i] / maxV * 100, 3, 100) + '%"></i></span>' +
            '<span class="vl">' + (x.minutes ? fmtMinShort(x.minutes) : Math.round(vals[i]) + '%') + '</span></div>';
        }).join('') + '</div>';
      }
      h += '</div>';
    }

    h += '<div class="summary">' +
      '<div class="r"><span>시험 이름</span><b>' + esc(d.title || '—') + '</b></div>' +
      '<div class="r"><span>디데이</span><b>' + esc(d.examDate || '—') + ' (D-' + Math.max(0, daysBetween(todayISO(), d.examDate)) + ')</b></div>' +
      '<div class="r"><span>평일 / 주말 하루</span><b>' + fmtMin(avg(d.avail.slice(0, 5))) + ' / ' + fmtMin(avg(d.avail.slice(5, 7))) + '</b></div>' +
      '<div class="r"><span>과목</span><b>' + d.subjects.length + '과목 · ' + d.subjects.reduce(function (a, s) { return a + s.items.length; }, 0) + '개 항목</b></div>' +
      '<div class="r"><span>매일 루틴</span><b>' + (d.routines.length ? d.routines.length + '개' : '없음') + '</b></div>' +
      '<div class="r"><span>고정 일정</span><b>' + (d.fixed.length ? d.fixed.length + '개' : '없음') + '</b></div>' +
      '</div>';

    if (d.subjects.length) {
      h += '<div class="summary"><div class="r" style="padding-bottom:4px"><b>과목별로 채운 분량</b><span></span></div>' +
        d.subjects.map(function (s) {
          var t = s.items.reduce(function (a, it) { return a + num(it.total) * num(it.mpu); }, 0);
          return '<div class="r"><span>' + esc(s.name) + ' <span class="tiny muted">' +
            s.items.map(function (it) { return esc(it.name) + ' ' + it.total + it.unit + '×' + it.mpu + '분'; }).join(', ') +
            '</span></span><b>' + fmtMin(t) + '</b></div>';
        }).join('') + '</div>';
    }
    if (d.routines.length) {
      h += '<div class="summary"><div class="r" style="padding-bottom:4px"><b>매일 루틴</b><span></span></div>' +
        d.routines.map(function (r) {
          return '<div class="r"><span>' + esc(r.title) + (r.days ? ' · ' + r.days.map(function (i) { return WD[i]; }).join('') : ' · 매일') + '</span><b>' + fmtMin(r.minutes) + '</b></div>';
        }).join('') + '</div>';
    }
    if (d.fixed.length) {
      h += '<div class="summary"><div class="r" style="padding-bottom:4px"><b>고정 일정</b><span></span></div>' +
        d.fixed.map(function (f) {
          return '<div class="r"><span>' + esc(f.title) + ' · ' + (f.type === 'date' ? fmtDateShort(f.date) : WD[num(f.weekday)] + '요일') + '</span><b>' + fmtMin(f.minutes) + '</b></div>';
        }).join('') + '</div>';
    }
    if ((res.assumptions || []).length) {
      h += '<div class="ai-assume"><b>추정한 값 ' + res.assumptions.length + '개</b><ul>' +
        res.assumptions.slice(0, 8).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
    }
    h += '<button class="btn primary block" type="button" data-act="ai-goto" data-v="5" style="margin-top:12px">바로 확인(5단계)으로</button>' +
      '<div class="hint" style="text-align:center">1단계부터 하나씩 확인해도 돼. 아래 “1단계부터 보기”를 눌러.</div>';
    return h;
  }
  function aiPanel() {
    if (AI.busy) {
      return '<div class="wiz-step-lbl">AI 자동 채우기</div>' +
        '<h3 class="wiz-title">읽는 중…</h3>' +
        '<p class="wiz-desc">' + (AI.files.length ? '사진·PDF ' + AI.files.length + '장' : '메모') + '을 읽고 있어. 잠시만 기다려줘.</p>' +
        '<div class="ai-busy"><span class="ai-spin" aria-hidden="true"></span><div>' + esc(AI.phase || '읽고 있어…') + '</div></div>';
    }
    if (AI.result) {
      return '<div class="wiz-step-lbl">AI 자동 채우기</div>' +
        '<h3 class="wiz-title">이렇게 읽었어</h3>' +
        '<p class="wiz-desc">읽은 내용과 추정한 값을 나눠서 보여줄게. 아래에서 1단계부터 확인하거나 바로 5단계로 가면 돼.</p>' +
        aiResultHtml(AI.result);
    }
    return '<div class="wiz-step-lbl">AI 자동 채우기</div>' +
      '<h3 class="wiz-title">사진·PDF·텍스트를 읽어 채울게</h3>' +
      '<p class="wiz-desc">열품타 공부시간 캡처, 기존 플래너 사진·PDF, 계획 메모를 넣어줘. 읽은 내용과 추정한 값을 나눠서 보여줄게.</p>' +
      aiFormHtml();
  }
  function renderAiThumbs() {
    var wrap = $('#aiThumbs');
    if (wrap) {
      wrap.innerHTML = AI.files.map(function (f) {
        return '<div class="ai-thumb"><img src="' + (f.thumb || f.dataUrl) + '" alt="' + esc(f.label) + '">' +
          '<button class="del" type="button" data-act="ai-del-file" data-id="' + f.id + '" aria-label="' + esc(f.label) + ' 빼기">×</button>' +
          '<span class="tg">' + esc(f.label) + '</span></div>';
      }).join('');
    }
    var meta = $('#aiFileMeta');
    if (meta) meta.textContent = AI.files.length ? AI.files.length + '장 넣음 · 최대 ' + AI_MAX_FILES + '장' : '아직 없어. 여러 장 한 번에 넣을 수 있어.';
  }
  function renderAiKeyStatus() {
    var el = $('#aiKeyStatus');
    if (!el) return;
    el.className = 'ai-status ' + (AI.keyMsg.kind || '');
    el.textContent = AI.keyMsg.text || '';
  }

  /* ---- 키 확인 ---- */
  async function aiTestKey() {
    var key = (AI.key || '').trim();
    if (!key) { AI.keyMsg = { kind: 'err', text: '키를 먼저 넣어줘.' }; renderAiKeyStatus(); return; }
    AI.keyMsg = { kind: '', text: '키를 확인하는 중…' };
    renderAiKeyStatus();
    try {
      var avail = await aiFetchModels(key);
      try { localStorage.setItem(AI_LS_KEY, key); } catch (e) {}
      AI.keyMsg = { kind: 'ok', text: '키가 정상이야. 쓸 수 있는 모델 ' + avail.length + '개 중 ' + AI.model + ' 모델을 쓸게.' };
      toast('Gemini 연결됐어 · ' + AI.model);
    } catch (err) {
      AI.keyMsg = { kind: 'err', text: (err && err.message) || '키를 확인하지 못했어.' };
    }
    renderAiKeyStatus();
  }

  /* ---- 결과 → 마법사 상태 ---- */
  var AI_UNIT_DEFAULT_MPU = { '강': 50, '쪽': 10, '지문': 15, '회': 20, '문제': 5, '문항': 5, '단원': 40, '개': 20, '권': 60, '세트': 30, '모의고사': 60 };
  function aiNormUnit(u) {
    var s = String(u || '').trim();
    if (!s) return '회';
    if (/페이지|page|p$/i.test(s)) return '쪽';
    if (/문항/.test(s)) return '문제';
    if (/세트/.test(s)) return '회';
    return s.slice(0, 2);
  }
  function aiNormalize(raw, engine) {
    raw = raw || {};
    var out = {
      engine: engine, title: '', examDate: '', avail: null, subjects: [], routines: [], fixed: [],
      stats: null, assumptions: [], sources: []
    };
    out.assumptions = (Array.isArray(raw.assumptions) ? raw.assumptions : []).map(function (a) { return String(a || '').trim().slice(0, 160); }).filter(Boolean);
    out.sources = (Array.isArray(raw.sources) ? raw.sources : []).map(function (s) {
      return {
        kind: String((s && s.kind) || 'file'),
        label: String((s && s.label) || '').slice(0, 40),
        notes: (Array.isArray(s && s.notes) ? s.notes : []).map(function (n) { return String(n || '').slice(0, 120); }).filter(Boolean)
      };
    }).filter(function (s) { return s.label; });

    out.title = String(raw.title || '').trim().slice(0, 40);
    var ed = String(raw.examDate || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(ed) && daysBetween(todayISO(), ed) >= 1) out.examDate = ed;
    else if (ed) out.assumptions.push('시험 날짜(' + ed + ')를 오늘 이후로 읽지 못해 기본 날짜를 그대로 뒀어.');

    var av = Array.isArray(raw.avail) ? raw.avail.map(function (v) { return clamp(Math.round(num(v)), 0, 720); }) : [];
    if (av.length === 7 && av.reduce(function (a, b) { return a + b; }, 0) >= 30) out.avail = av;
    else if (av.length) out.assumptions.push('요일별 공부 시간을 충분히 읽지 못해 기본값(평일 3시간·주말 4시간)을 그대로 뒀어.');

    (Array.isArray(raw.subjects) ? raw.subjects : []).forEach(function (s) {
      var name = String((s && s.name) || '').trim().slice(0, 16);
      if (!name) return;
      var items = (Array.isArray(s && s.items) ? s.items : []).map(function (it) {
        var iname = String((it && it.name) || '').trim().slice(0, 40) || name;
        var unit = aiNormUnit(it && it.unit);
        var total = Math.round(num(it && it.total));
        var mpu = Math.round(num(it && it.minutesPerUnit));
        if (total <= 0) return null;
        if (mpu <= 0) {
          mpu = AI_UNIT_DEFAULT_MPU[unit] || 30;
          out.assumptions.push('‘' + iname + '’ 1' + unit + '에 걸리는 시간을 ' + mpu + '분으로 추정했어.');
        }
        return { name: iname, unit: unit, total: total, mpu: clamp(mpu, 1, 600) };
      }).filter(Boolean);
      if (!items.length) return;
      out.subjects.push({ name: name, prio: clamp(Math.round(num(s.priority) || 2), 1, 3), items: items });
    });
    if (out.subjects.length > 8) out.subjects = out.subjects.slice(0, 8);

    (Array.isArray(raw.routines) ? raw.routines : []).forEach(function (r) {
      var title = String((r && r.title) || '').trim().slice(0, 24);
      var mins = Math.round(num(r && r.minutes));
      if (!title || mins <= 0) return;
      var days = Array.isArray(r && r.days) ? r.days.map(Number).filter(function (n) { return n >= 0 && n < 7; }) : null;
      if (days && (!days.length || days.length === 7)) days = null;
      out.routines.push({ title: title, minutes: clamp(mins, 5, 600), days: days });
    });
    if (out.routines.length > 8) out.routines = out.routines.slice(0, 8);

    (Array.isArray(raw.fixedEvents) ? raw.fixedEvents : []).forEach(function (f) {
      var title = String((f && f.title) || '').trim().slice(0, 24);
      var mins = Math.round(num(f && f.minutes)) || 60;
      if (!title) return;
      var type = String((f && f.type) || '').toLowerCase() === 'date' ? 'date' : 'weekly';
      var date = String((f && f.date) || '').trim();
      if (type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      out.fixed.push({
        title: title, type: type,
        weekday: clamp(Math.round(num(f && f.weekday)), 0, 6),
        date: type === 'date' ? date : '', minutes: clamp(mins, 5, 600)
      });
    });
    if (out.fixed.length > 8) out.fixed = out.fixed.slice(0, 8);

    var st = raw.studyStats || {};
    var shares = (Array.isArray(st.subjectShares) ? st.subjectShares : []).map(function (x) {
      return { name: String((x && x.name) || '').trim().slice(0, 16), minutes: Math.round(num(x && x.minutes)), share: num(x && x.share) };
    }).filter(function (x) { return x.name; }).slice(0, 8);
    if (num(st.weekdayAverageMinutes) || num(st.weekendAverageMinutes) || shares.length) {
      out.stats = {
        weekdayAverageMinutes: clamp(Math.round(num(st.weekdayAverageMinutes)), 0, 1440),
        weekendAverageMinutes: clamp(Math.round(num(st.weekendAverageMinutes)), 0, 1440),
        subjectShares: shares
      };
    }
    return out;
  }

  function aiApplyResult(res) {
    var d = UI.wiz && UI.wiz.draft;
    if (!d || !res) return;
    if (res.title) d.title = res.title;
    if (res.examDate) d.examDate = res.examDate;
    if (res.avail) d.avail = res.avail.slice();
    if (res.subjects.length) {
      // 같은 이름의 기존 과목·항목이 있으면 id와 진도(done)를 살린다 (수정할 때 기록 보존)
      var oldSubs = {};
      (d.subjects || []).forEach(function (s) {
        var key = String(s.name || '').replace(/\s+/g, '').toLowerCase();
        if (!key) return;
        var items = {};
        (s.items || []).forEach(function (it) { items[String(it.name || '').replace(/\s+/g, '').toLowerCase()] = it; });
        oldSubs[key] = { s: s, items: items };
      });
      d.subjects = res.subjects.map(function (s, i) {
        var old = oldSubs[String(s.name).replace(/\s+/g, '').toLowerCase()];
        return {
          id: old ? old.s.id : id('s'), name: s.name,
          color: old ? old.s.color : COLORS[i % COLORS.length], prio: s.prio || 2,
          items: s.items.map(function (it) {
            var pi = old ? old.items[String(it.name).replace(/\s+/g, '').toLowerCase()] : null;
            return { id: pi ? pi.id : id('i'), name: it.name, unit: it.unit, total: it.total, mpu: it.mpu, done: pi ? num(pi.done) : 0 };
          })
        };
      });
    }
    if (res.routines.length) {
      d.routines = res.routines.map(function (r) { return { id: id('r'), title: r.title, minutes: r.minutes, days: r.days ? r.days.slice() : null }; });
    }
    if (res.fixed.length) {
      d.fixed = res.fixed.map(function (f) { return { id: id('f'), title: f.title, type: f.type, weekday: f.weekday, date: f.date, minutes: f.minutes }; });
    }
    UI.wiz.aiSummary = res;
  }

  /* ---- 텍스트 로컬 파서: 키 없이도 메모만으로 채운다 ---- */
  function aiLocalSubjectOf(name) {
    var n = String(name || '');
    if (/국어|비문학|문학|독서|화작|언매|고전|문법/.test(n)) return '국어';
    if (/수학|수1|수2|수상|수하|미적|확통|기하|공통수학|수Ⅰ|수Ⅱ/.test(n)) return '수학';
    if (/영어|영단어|단어|듣기|독해|구문|어휘/.test(n)) return '영어';
    if (/한국사/.test(n)) return '한국사';
    if (/물리|화학|생물|생명|지구과학|통합과학|과학/.test(n)) return '과학';
    if (/사회|사탐|윤리|세계사|지리|경제|정치|법/.test(n)) return '사회';
    if (/일본어|중국어|한문|제2외국어/.test(n)) return '제2외국어';
    return '';
  }
  function aiParseTextLocally(text) {
    var src = String(text || '');
    var res = {
      engine: 'local', title: '', examDate: '', avail: null, subjects: [], routines: [], fixed: [],
      stats: null, assumptions: [], sources: [{ kind: 'text', label: '적어준 메모', notes: [] }]
    };
    var notes = res.sources[0].notes;
    var m;

    var mTitle = /(중간고사|기말고사|[69]월\s*모평|모의고사|수능|학평|전국연합|내신)/.exec(src);
    if (mTitle) res.title = mTitle[1].replace(/\s+/g, ' ');

    var y = Number(todayISO().slice(0, 4));
    if ((m = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(src))) res.examDate = m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
    else if ((m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(src))) {
      var cand = y + '-' + pad2(+m[1]) + '-' + pad2(+m[2]);
      if (daysBetween(todayISO(), cand) < 1) cand = (y + 1) + '-' + pad2(+m[1]) + '-' + pad2(+m[2]);
      res.examDate = cand;
    } else if ((m = /D\s*-\s*(\d{1,3})/.exec(src))) res.examDate = addDays(todayISO(), +m[1]);
    if (res.examDate && daysBetween(todayISO(), res.examDate) >= 1) {
      if (!mTitle) res.title = '공부 계획';
    } else res.examDate = '';

    var avail = [null, null, null, null, null, null, null];
    function setDays(list, mins) { list.forEach(function (i) { avail[i] = mins; }); }
    var weekdays = [0, 1, 2, 3, 4], weekend = [5, 6];
    var reW = /(평일|주중)\s*(?:에는|은|는)?\s*(?:하루|매일)?\s*(\d+(?:\.\d+)?)\s*시간(?:\s*(\d{1,2})\s*분)?/g;
    while ((m = reW.exec(src))) {
      var wm = Math.round(parseFloat(m[2]) * 60 + (m[3] ? +m[3] : 0));
      setDays(weekdays, wm);
      notes.push('평일 하루 ' + fmtMin(wm) + '으로 읽었어.');
    }
    var reE = /(주말)\s*(?:에는|은|는)?\s*(?:하루|매일)?\s*(\d+(?:\.\d+)?)\s*시간(?:\s*(\d{1,2})\s*분)?/g;
    while ((m = reE.exec(src))) {
      var em = Math.round(parseFloat(m[2]) * 60 + (m[3] ? +m[3] : 0));
      setDays(weekend, em);
      notes.push('주말 하루 ' + fmtMin(em) + '으로 읽었어.');
    }
    var reD = /매일\s*(?:하루)?\s*(\d+(?:\.\d+)?)\s*시간(?:\s*(\d{1,2})\s*분)?/g;
    while ((m = reD.exec(src))) {
      var dm = Math.round(parseFloat(m[1]) * 60 + (m[2] ? +m[2] : 0));
      setDays([0, 1, 2, 3, 4, 5, 6], dm);
      notes.push('매일 ' + fmtMin(dm) + '으로 읽었어.');
    }
    var reWD = /(월|화|수|목|금|토|일)\s*요일?\s*(?:은|는)?\s*(\d+(?:\.\d+)?)\s*시간/g;
    while ((m = reWD.exec(src))) {
      var di = ['월', '화', '수', '목', '금', '토', '일'].indexOf(m[1]);
      if (di >= 0) { avail[di] = Math.round(parseFloat(m[2]) * 60); notes.push(WD[di] + '요일 ' + fmtMin(avail[di]) + '으로 읽었어.'); }
    }
    var known = avail.filter(function (v) { return v != null; });
    if (known.length) {
      var mean = Math.round(known.reduce(function (a, b) { return a + b; }, 0) / known.length);
      avail = avail.map(function (v) { return v == null ? mean : v; });
      if (known.length < 7) res.assumptions.push('시간을 안 적은 요일은 적어준 요일 평균(' + fmtMin(mean) + ')으로 채웠어.');
      res.avail = avail;
    }

    /* 항목·루틴 */
    var segments = src.split(/[\n,、;·]+|\s+그리고\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var subjMap = {};
    segments.forEach(function (seg) {
      var clean = seg.replace(/^[-•*\s]+/, '').trim();
      if (!clean) return;
      var minsM = /(\d{1,3})\s*분/.exec(clean);
      var countM = /(\d+(?:\.\d+)?)\s*(강|쪽|페이지|지문|회|문제|문항|단원|개|권|세트)/.exec(clean);
      var isDaily = /매일|날마다|매일매일/.test(clean);
      if (isDaily && minsM && !countM) {
        var rt = clean.replace(/매일|날마다|매일매일|하루도/g, ' ').replace(/\d{1,3}\s*분(?:씩|정도|동안)?/g, ' ')
          .replace(/(은|는|이|가|을|를|도|만|정도|하기|해야|해|씩)/g, ' ').replace(/\s+/g, ' ').trim();
        if (rt) {
          res.routines.push({ title: rt.slice(0, 20), minutes: clamp(+minsM[1], 5, 300), days: null });
          notes.push('매일 ' + rt + ' ' + minsM[1] + '분을 루틴으로 넣었어.');
          return;
        }
      }
      if (!countM) return;
      var total = Math.round(parseFloat(countM[1]));
      var unit = aiNormUnit(countM[2]);
      var mpu = 0;
      var mpuM = /(?:1|한)\s*(?:강|쪽|지문|회|문제|문항|단원|개|권|세트)?\s*(?:당|에|씩)?\s*(\d{1,3})\s*분/.exec(clean);
      if (mpuM) mpu = +mpuM[1];
      else if (minsM && minsM.index > countM.index) mpu = +minsM[1];
      var nameRaw = clean.slice(0, countM.index)
        .replace(/(은|는|이|가|을|를|의|도|만|부터|까지|정도|분량|남음|남았|남아|완료|해야|하기|있음|있어)\s*$/g, '')
        .replace(/[()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
      nameRaw = nameRaw.replace(/(은|는|이|가|을|를|의|도|만|정도|분량|남음|남았|남아|완료|해야|하기|있음|있어)/g, ' ').replace(/\s+/g, ' ').trim();
      if (!nameRaw) return;
      var subjName = aiLocalSubjectOf(nameRaw) || nameRaw.split(/\s+/)[0];
      var itemName = nameRaw;
      if (!itemName) itemName = subjName;
      var est = false;
      if (mpu <= 0) { mpu = AI_UNIT_DEFAULT_MPU[unit] || 30; est = true; }
      if (!subjMap[subjName]) subjMap[subjName] = { name: subjName, prio: 2, items: [] };
      subjMap[subjName].items.push({ name: itemName.slice(0, 40), unit: unit, total: total, mpu: clamp(mpu, 1, 600) });
      notes.push(seg.trim() + ' → ' + subjName + ' · ' + itemName + ' ' + total + unit + ' × ' + mpu + '분');
      if (est) res.assumptions.push('‘' + itemName + '’ 1' + unit + '에 걸리는 시간을 ' + mpu + '분으로 추정했어.');
    });
    res.subjects = Object.keys(subjMap).map(function (k) { return subjMap[k]; });

    /* 매주·특정 날짜 일정 */
    var reFix = /매주\s*(월|화|수|목|금|토|일)\s*요일?\s*([^,\n]+?)(?:\s*(\d{1,3})\s*분)?(?=$|,|\n)/g;
    while ((m = reFix.exec(src))) {
      var idx = ['월', '화', '수', '목', '금', '토', '일'].indexOf(m[1]);
      var t = String(m[2] || '').replace(/(은|는|이|가|을|를|에|에서|정도)/g, ' ').replace(/\s+/g, ' ').trim();
      if (idx >= 0 && t) res.fixed.push({ title: t.slice(0, 20), type: 'weekly', weekday: idx, date: '', minutes: m[3] ? clamp(+m[3], 5, 600) : 60 });
    }

    if (!res.title) res.title = '내 공부 계획';
    if (!res.subjects.length) res.assumptions.push('과목·분량은 메모에서 찾지 못했어. “수1 20강 남음(1강 50분)”처럼 단위와 개수를 적어주면 읽을 수 있어.');
    res.assumptions.push('키 없이 글자 패턴으로만 읽었어. 사진·PDF도 읽히려면 Gemini API 키를 넣어줘.');
    return res;
  }

  /* ---- 분석 실행 ---- */
  async function aiRunImport() {
    if (AI.busy) return;
    AI.error = '';
    AI.result = null;
    if (UI.wiz) UI.wiz.aiSummary = null;
    var text = String(AI.text || '').trim();
    if (!AI.files.length && !text) {
      AI.error = '사진·PDF를 넣거나 계획을 글로 적어줘.';
      renderWizStep();
      return;
    }
    var key = (AI.key || '').trim();
    if (!key) {
      if (AI.files.length) {
        AI.error = '사진·PDF를 읽으려면 Gemini API 키가 필요해. 무료 키를 넣거나, 글로만 적으면 키 없이도 채울 수 있어.';
        renderWizStep();
        return;
      }
      AI.result = aiParseTextLocally(text);
      aiApplyResult(AI.result);
      renderWizStep();
      toast('적어준 글로 1~5단계를 채웠어. 확인해봐.');
      return;
    }
    AI.busy = true;
    AI.phase = AI.files.length ? '사진·PDF ' + AI.files.length + '장을 읽고 있어…' : '적어준 내용을 정리하고 있어…';
    renderWizStep();
    try {
      var raw = await aiCallGemini(aiParts());
      var res = aiNormalize(raw, 'ai');
      if (!res.subjects.length && !res.routines.length) {
        throw new Error('자료에서 공부할 과목·분량을 찾지 못했어. 사진이 흐리면 밝게 다시 찍거나, “수1 20강 남음(1강 50분)”처럼 글로 적어줘.');
      }
      AI.result = res;
      aiApplyResult(res);
      AI.busy = false;
      AI.phase = '';
      renderWizStep();
      toast('읽은 내용으로 1~5단계를 채웠어.');
    } catch (err) {
      AI.busy = false;
      AI.phase = '';
      AI.error = (err && err.message) || '분석하지 못했어. 잠시 뒤 다시 해봐.';
      renderWizStep();
    }
  }

  function aiResetWork() {
    AI.files = [];
    AI.text = '';
    AI.result = null;
    AI.busy = false;
    AI.phase = '';
    AI.error = '';
    AI.keyMsg = { kind: '', text: '' };
    AI.keyVisible = false;
    if (UI.wiz) UI.wiz.aiSummary = null;
  }

  /* ================= events ================= */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act], [data-view]');
    if (!t) {
      if (e.target.classList && e.target.classList.contains('overlay')) closeLayer();
      return;
    }
    var view = t.dataset.view;
    if (view) { setView(view); return; }
    var act = t.dataset.act;
    var pl = active();
    switch (act) {
      case 'new-plan': startWizard(null); break;
      case 'new-plan-ai': startWizard(null, true); break;
      case 'ai-open':
        if (!UI.wiz) break;
        UI.wiz.step = 0; renderWizStep(); break;
      case 'ai-skip':
        if (!AI.result) aiResetWork();
        wizSetStep(1); break;
      case 'ai-run': aiRunImport(); break;
      case 'ai-reset':
        AI.result = null; AI.error = '';
        if (UI.wiz) UI.wiz.aiSummary = null;
        renderWizStep(); break;
      case 'ai-goto': wizSetStep(num(t.dataset.v) || 1); break;
      case 'ai-noop': break;
      case 'ai-key-eye':
        AI.keyVisible = !AI.keyVisible;
        var kIn = $('#aiKey');
        if (kIn) { kIn.type = AI.keyVisible ? 'text' : 'password'; t.textContent = AI.keyVisible ? '가리기' : '보기'; }
        break;
      case 'ai-key-test': aiTestKey(); break;
      case 'ai-del-file':
        AI.files = AI.files.filter(function (f) { return f.id !== t.dataset.id; });
        renderAiThumbs(); break;
      case 'edit-plan': if (pl) startWizard(pl); break;
      case 'open-planners': openPlannerSheet(); break;
      case 'switch-plan':
        S.activeId = t.dataset.id; UI.calMonth = null; UI.calSel = null; save(); closeLayer(); setView('today'); break;
      case 'open-auth': openAuth(); break;
      case 'help': helpSheet(); break;
      case 'close-layer': closeLayer(); break;
      case 'toggle': if (pl) toggleBlock(pl, t.dataset.date, t.dataset.id); break;
      case 'later': if (pl) moveBlock(pl, t.dataset.date, t.dataset.id); break;
      case 'move-all':
        if (pl) {
          var day = pl.plan && pl.plan.days[todayISO()];
          if (!day) break;
          var ids = day.blocks.filter(function (b) { return !b.done && (b.kind === 'task' || b.kind === 'review'); }).map(function (b) { return b.id; });
          if (!ids.length) { toast('미룰 일이 없어'); break; }
          ids.forEach(function (bid) { moveBlock(pl, todayISO(), bid); });
        }
        break;
      case 'replan': if (pl) { replan(pl); toast('남은 분량으로 다시 짰어'); } break;
      case 'go-subj': setView('subj'); break;
      case 'go-cal': setView('cal'); break;
      case 'go-today': setView('today'); break;
      case 'cal-prev': shiftMonth(-1); break;
      case 'cal-next': shiftMonth(1); break;
      case 'cal-today': UI.calMonth = todayISO().slice(0, 7); UI.calSel = todayISO(); renderCal(); break;
      case 'cal-day': UI.calSel = t.dataset.date; renderCal(); break;
      case 'timer': openTimer(t.dataset.date, t.dataset.id); break;
      case 'tm-preset':
        if (UI.timer) { UI.timer.target = num(t.dataset.v); UI.timer.sec = 0; tickTimer(); }
        break;
      case 'tm-toggle':
        if (UI.timer) { if (UI.timer.running) stopTimer(); else startTimer(); }
        break;
      case 'tm-finish': finishTimer(); break;
      case 'auth-tab': UI.authMode = t.dataset.v; renderAuth(); break;
      case 'auth-submit': doAuth(); break;
      case 'auth-sync': if (sync.user) pushNow().then(function (ok) { toast(ok ? '동기화했어' : (sync.message || '동기화하지 못했어')); }); break;
      case 'auth-signout':
        if (sync.auth) sync.auth.signOut().then(function () { toast('로그아웃했어. 기록은 이 기기에 남아 있어.'); });
        break;
      /* wizard */
      case 'wiz-close': closeLayer(); break;
      case 'wiz-prev': if (UI.wiz && UI.wiz.step > 1) wizSetStep(UI.wiz.step - 1); break;
      case 'wiz-next':
        if (!UI.wiz) break;
        var err = wizValidate();
        if (err) { toast(err); break; }
        if (UI.wiz.step < 5) wizSetStep(UI.wiz.step + 1);
        break;
      case 'wiz-create': finishWizard(); break;
      case 'wiz-title-chip':
        UI.wiz.draft.title = t.dataset.v;
        var ti = $('#wzTitle'); if (ti) ti.value = t.dataset.v;
        break;
      case 'wiz-preset':
        UI.wiz.draft.avail = WIZ_PRESETS[num(t.dataset.i)].v.slice();
        renderWizStep(); break;
      case 'wiz-add-off':
        var offEl = $('#wzOff');
        if (offEl && offEl.value) {
          if (UI.wiz.draft.off.indexOf(offEl.value) < 0) UI.wiz.draft.off.push(offEl.value);
          renderWizStep();
        }
        break;
      case 'wiz-del-off':
        UI.wiz.draft.off = UI.wiz.draft.off.filter(function (x) { return x !== t.dataset.v; });
        renderWizStep(); break;
      case 'wiz-add-subject':
        UI.wiz.draft.subjects.push({ id: id('s'), name: '', color: COLORS[UI.wiz.draft.subjects.length % COLORS.length], prio: 2, items: [{ id: id('i'), name: '', unit: '강', total: '', mpu: '' }] });
        renderWizStep(); break;
      case 'wiz-del-subject':
        UI.wiz.draft.subjects = UI.wiz.draft.subjects.filter(function (s) { return s.id !== t.dataset.sub; });
        renderWizStep(); break;
      case 'wiz-color':
        var cs = draftSrc(t.dataset.sub).s; if (cs) cs.color = t.dataset.v;
        renderWizStep(); break;
      case 'wiz-prio':
        var ps = draftSrc(t.dataset.sub).s; if (ps) ps.prio = num(t.dataset.v);
        renderWizStep(); break;
      case 'wiz-add-item':
        var as = draftSrc(t.dataset.sub).s; if (as) as.items.push({ id: id('i'), name: '', unit: '강', total: '', mpu: '' });
        renderWizStep(); break;
      case 'wiz-del-item':
        var ds = draftSrc(t.dataset.sub).s;
        if (ds) ds.items = ds.items.filter(function (it) { return it.id !== t.dataset.item; });
        renderWizStep(); break;
      case 'wiz-add-routine':
        UI.wiz.draft.routines.push({ id: id('r'), title: '', minutes: 30, days: null });
        renderWizStep(); break;
      case 'wiz-del-routine':
        UI.wiz.draft.routines = UI.wiz.draft.routines.filter(function (r) { return r.id !== t.dataset.r; });
        renderWizStep(); break;
      case 'wiz-routine-day':
        var rr = UI.wiz.draft.routines.filter(function (r) { return r.id === t.dataset.r; })[0];
        if (rr) {
          var idx = num(t.dataset.v);
          if (!rr.days) rr.days = [0, 1, 2, 3, 4, 5, 6];
          if (rr.days.indexOf(idx) >= 0) rr.days = rr.days.filter(function (x) { return x !== idx; });
          else rr.days.push(idx);
          if (rr.days.length === 7) rr.days = null;
          if (!rr.days.length) rr.days = [idx];
        }
        renderWizStep(); break;
      case 'wiz-add-fixed':
        UI.wiz.draft.fixed.push({ id: id('f'), title: '', type: t.dataset.v === 'date' ? 'date' : 'weekly', weekday: 5, date: '', minutes: 60 });
        renderWizStep(); break;
      case 'wiz-del-fixed':
        UI.wiz.draft.fixed = UI.wiz.draft.fixed.filter(function (f) { return f.id !== t.dataset.fx; });
        renderWizStep(); break;
      case 'wiz-buffer':
        UI.wiz.draft.buffer.on = !UI.wiz.draft.buffer.on;
        renderWizStep(); break;
      case 'wiz-buffer-days':
        UI.wiz.draft.buffer.days = num(t.dataset.v);
        renderWizStep(); break;
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'aiText') { AI.text = t.value; return; }
    if (t.id === 'aiKey') { AI.key = t.value; AI.keyMsg = { kind: '', text: '' }; return; }
    var f = t.dataset && t.dataset.f;
    if (!f || !UI.wiz) return;
    var d = UI.wiz.draft;
    var subEl = t.closest('[data-sub]');
    var itemEl = t.closest('[data-item]');
    var routineEl = t.closest('[data-routine]');
    var fixedEl = t.closest('[data-fixed]');
    if (f === 'title') d.title = t.value;
    else if (f === 'examDate') { d.examDate = t.value; }
    else if (f === 'avail') {
      d.avail[num(t.dataset.wd)] = Math.round(num(t.value));
      updateWizAvailLabels();
    } else if (f === 'subjName' && subEl) {
      var s = draftSrc(subEl.dataset.sub).s; if (s) s.name = t.value;
    } else if (f.indexOf('item') === 0 && subEl && itemEl) {
      var it = draftSrc(subEl.dataset.sub, itemEl.dataset.item).it;
      if (it) {
        if (f === 'itemName') it.name = t.value;
        else if (f === 'itemUnit') it.unit = t.value;
        else if (f === 'itemTotal') it.total = t.value;
        else if (f === 'itemMpu') it.mpu = t.value;
        updateWizTotals();
      }
    } else if (f === 'routineTitle' && routineEl) {
      var r = d.routines.filter(function (x) { return x.id === routineEl.dataset.routine; })[0];
      if (r) r.title = t.value;
    } else if (f === 'routineMin' && routineEl) {
      var r2 = d.routines.filter(function (x) { return x.id === routineEl.dataset.routine; })[0];
      if (r2) r2.minutes = t.value;
    } else if (f === 'fixedTitle' && fixedEl) {
      var fx = d.fixed.filter(function (x) { return x.id === fixedEl.dataset.fixed; })[0];
      if (fx) fx.title = t.value;
    } else if (f === 'fixedMin' && fixedEl) {
      var fx2 = d.fixed.filter(function (x) { return x.id === fixedEl.dataset.fixed; })[0];
      if (fx2) fx2.minutes = t.value;
    } else if (f === 'fixedDate' && fixedEl) {
      var fx3 = d.fixed.filter(function (x) { return x.id === fixedEl.dataset.fixed; })[0];
      if (fx3) fx3.date = t.value;
    } else if (f === 'fixedWeekday' && fixedEl) {
      var fx4 = d.fixed.filter(function (x) { return x.id === fixedEl.dataset.fixed; })[0];
      if (fx4) fx4.weekday = num(t.value);
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset && 'aiFile' in t.dataset) { aiAddFiles(t.files); t.value = ''; return; }
    if (t.id === 'aiKey') { try { localStorage.setItem(AI_LS_KEY, String(AI.key || '').trim()); } catch (e2) {} return; }
    if (t.dataset && t.dataset.f === 'fixedWeekday') {
      var fixedEl = t.closest('[data-fixed]');
      if (fixedEl && UI.wiz) {
        var fx = UI.wiz.draft.fixed.filter(function (x) { return x.id === fixedEl.dataset.fixed; })[0];
        if (fx) fx.weekday = num(t.value);
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $('#layer').innerHTML) closeLayer();
    if (e.key === 'Enter' && UI.authMode && $('#authPw') === document.activeElement) { e.preventDefault(); doAuth(); }
  });

  function shiftMonth(n) {
    var pl = active(); if (!pl) return;
    var y = Number(UI.calMonth.slice(0, 4)), m = Number(UI.calMonth.slice(5, 7));
    m += n;
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    UI.calMonth = y + '-' + pad2(m);
    renderCal();
  }

  window.addEventListener('online', function () { if (sync.user) pushNow(); });

  /* ================= boot ================= */
  function boot() {
    $('#newPlanBtn').addEventListener('click', function () { openPlannerSheet(); });
    $('#syncPill').addEventListener('click', openAuth);
    $('#helpBtn').addEventListener('click', helpSheet);
    $('#brandHome').addEventListener('click', function (e) { e.preventDefault(); setView('today'); });
    updateHeader();
    setView(S.planners.length ? 'today' : 'today');
    if (!S.planners.length) {
      $('#viewToday').hidden = true; $('#viewEmpty').hidden = false;
      renderEmpty();
    }
    initSync();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    // 날짜가 바뀌면 오늘 화면 갱신
    var lastDay = todayISO();
    setInterval(function () {
      var now = todayISO();
      if (now !== lastDay) { lastDay = now; UI.calMonth = null; UI.calSel = now; render(); }
    }, 60000);
  }

  // test hooks
  window.__sp = {
    get state() { return S; }, set state(v) { S = normalizeState(v); },
    generatePlan: generatePlan, todayISO: todayISO, addDays: addDays,
    normalizePlanner: normalizePlanner, draftToPlanner: draftToPlanner,
    newDraft: newDraft, render: render, save: save, sync: sync, UI: UI,
    setView: setView, openWizard: openWizard, startWizard: startWizard,
    openAuth: openAuth, toggleBlock: toggleBlock, dayDone: dayDone, dayPlanned: dayPlanned,
    ai: AI, aiParseTextLocally: aiParseTextLocally, aiNormalize: aiNormalize,
    aiApplyResult: aiApplyResult, aiFetchModels: aiFetchModels, aiResetWork: aiResetWork
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();


})();
