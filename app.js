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
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.3" y="5" width="4.2" height="14" rx="1.4"/></svg>'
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
        '<button class="btn primary" data-act="new-plan">플래너 제작</button>' +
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
  function startWizard(pl) {
    UI.wiz = { step: 1, draft: pl ? draftFrom(pl) : newDraft(), edit: !!pl };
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
    for (var i = 1; i <= 5; i++) dots += '<span class="s ' + (i === step ? 'on' : (i < step ? 'ok' : '')) + '"></span>';
    $('#wizSteps').innerHTML = dots;
    var prev = $('#wizPrev'), next = $('#wizNext');
    prev.style.visibility = step === 1 ? 'hidden' : 'visible';
    next.textContent = step === 5 ? (w.edit ? '수정 완료' : '플래너 만들기') : '다음';
    next.dataset.act = step === 5 ? 'wiz-create' : 'wiz-next';
    $('#wizHead').textContent = (w.edit ? '플래너 수정' : '플래너 제작') + ' · ' + step + '/5';
    var body = $('#wizBody');
    if (step === 1) body.innerHTML = wizStep1();
    else if (step === 2) body.innerHTML = wizStep2();
    else if (step === 3) body.innerHTML = wizStep3();
    else if (step === 4) body.innerHTML = wizStep4();
    else body.innerHTML = wizStep5();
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
    if (wizValidate()) { toast(wizValidate()); return; }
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
  function closeLayer() { $('#layer').innerHTML = ''; UI.wiz = null; }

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
    openAuth: openAuth, toggleBlock: toggleBlock, dayDone: dayDone, dayPlanned: dayPlanned
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();


})();
