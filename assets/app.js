/* 诊断学 · 习题训练  —  vanilla JS, works from file:// */
(function () {
  "use strict";

  var BANK = window.DSBANK || [];
  var META = window.DSMETA || { chapters: [], total: 0 };
  var byId = Object.create(null);
  BANK.forEach(function (q) { byId[q.id] = q; });

  var STORAGE_KEY = "dsx_state_v1";
  var S = loadState();
  var view = "practice";
  var activeCh = 0;          /* 0 = all chapters */
  var sess = null;           /* current session */
  var timerHandle = null;
  var lastSearch = "";
  var storageOK = true;

  /* ---------------- state ---------------- */
  function defaultState() {
    return { v: 1, ans: {}, wrong: {}, fav: {}, sessions: [], sess: null, seen: {}, qfix: {}, flag: {} };
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var o = JSON.parse(raw);
      if (!o || o.v !== 1) return defaultState();
      o.ans = o.ans || {}; o.wrong = o.wrong || {}; o.fav = o.fav || {};
      o.sessions = o.sessions || []; o.seen = o.seen || {};
      o.qfix = o.qfix || {}; o.flag = o.flag || {};
      return o;
    } catch (e) { storageOK = false; return defaultState(); }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); }
    catch (e) { storageOK = false; }
  }
  /* 主观题输入很密，逐字写 localStorage 会卡，攒 400ms 再存 */
  var saveTimer = null;
  function saveSoon() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = null; save(); }, 400);
  }

  /* ---------------- utils ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 1800);
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + pad(sec % 60);
  }
  function typeName(t) {
    return { single: "单项选择", match: "配伍选择", multi: "多项选择", term: "名词解释", essay: "问答题",
      practice: "练习", exam: "自测", recite: "背题" }[t] || t;
  }
  function chName(n) {
    var c = META.chapters.filter(function (x) { return x.n === n; })[0];
    return c ? c.title : ("第" + n + "章");
  }
  /* 题号：c + 两位章号 + q + 三位题号，如 c10q057 */
  function idOf(ch, no) { return "c" + pad(ch) + "q" + ("00" + no).slice(-3); }
  /* 把用户输入的题号解析成 {ch,no}；不是题号就返回 null */
  function parseIdQuery(s) {
    var t = (s || "").trim();
    if (!t || /\s/.test(t)) return null;  // 带空格一律当关键词
    var m = t.match(/^c\s*(\d{1,2})\s*q\s*(\d{1,4})$/i) ||
      t.match(/^c(\d{1,2})[-_](\d{1,4})$/i) ||
      t.match(/^(\d{1,2})[-_:：.](\d{1,4})$/);
    if (!m) return null;
    return { ch: parseInt(m[1], 10), no: parseInt(m[2], 10) };
  }
  function isChoice(q) { return q.type === "single" || q.type === "match" || q.type === "multi"; }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------------- question selection ---------------- */
  function currentTypes() {
    var on = [];
    document.querySelectorAll("#type-list input:checked").forEach(function (i) { on.push(i.value); });
    if (!on.length) on = ["single", "match", "multi", "term", "essay"];
    return on;
  }
  function currentScope() {
    var r = document.querySelector('input[name="scope"]:checked');
    return r ? r.value : "all";
  }
  function buildList(opts) {
    opts = opts || {};
    var chs = opts.chapters || (activeCh ? [activeCh] : META.chapters.map(function (c) { return c.n; }));
    var types = opts.types || currentTypes();
    var scope = opts.scope || currentScope();
    var out = BANK.filter(function (q) {
      if (chs.indexOf(q.ch) < 0) return false;
      if (types.indexOf(q.type) < 0) return false;
      if (scope === "wrong" && !S.wrong[q.id]) return false;
      if (scope === "fav" && !S.fav[q.id]) return false;
      if (scope === "undone" && S.ans[q.id]) return false;
      return true;
    });
    if (opts.shuffle) shuffle(out);
    var ids = out.map(function (q) { return q.id; });
    if (opts.limit && opts.limit < ids.length) ids = ids.slice(0, opts.limit);
    return ids;
  }

  /* ---------------- session ---------------- */
  function newSession(ids, mode, extra) {
    sess = Object.assign({
      ids: ids, i: 0, mode: mode, picked: {}, revealed: {}, text: {},
      startTs: Date.now(), limit: 0, submitted: false, correct: 0
    }, extra || {});
    if (!sess.text) sess.text = {};
    S.sess = sess; save();
  }
  function resumeSaved() {
    if (S.sess && S.sess.ids && S.sess.ids.length && !S.sess.submitted) {
      sess = S.sess;
      return true;
    }
    return false;
  }
  function curQ() { return sess ? byId[sess.ids[sess.i]] : null; }
  function record(q, ok) {
    var prev = S.ans[q.id];
    S.ans[q.id] = { r: ok ? 1 : 0, t: Date.now() };
    var wrote = sess && sess.text && sess.text[q.id];
    if (wrote) S.ans[q.id].text = wrote;
    S.seen[q.id] = (S.seen[q.id] || 0) + 1;
    if (ok) { delete S.wrong[q.id]; }
    else { S.wrong[q.id] = 1; }
    save();
  }
  function bumpSession(ok) {
    if (!sess) return;
    sess.correct = (sess.correct || 0) + (ok ? 1 : 0);
    sess.answered = (sess.answered || 0) + 1;
    S.sess = sess; save();
  }

  /* ---------------- sidebar ---------------- */
  function renderSidebar() {
    var list = $("#chapter-list");
    var html = '<div class="ch-item' + (activeCh === 0 ? " active" : "") + '" data-ch="0">' +
      '<span class="nm">全部章节</span><span class="ct">' + BANK.length + "</span></div>";
    META.chapters.forEach(function (c) {
      html += '<div class="ch-item' + (activeCh === c.n ? " active" : "") + '" data-ch="' + c.n + '">' +
        '<span class="nm" title="' + esc(c.title) + '">' + esc(c.title) + "</span>" +
        '<span class="ct">' + c.count + "</span></div>";
    });
    list.innerHTML = html;
    list.querySelectorAll(".ch-item").forEach(function (n) {
      n.addEventListener("click", function () {
        activeCh = parseInt(n.getAttribute("data-ch"), 10);
        if (window.innerWidth <= 860) $("#sidebar").classList.remove("open");
        renderSidebar(); render();
      });
    });
  }

  /* ---------------- router ---------------- */
  function setView(v) {
    view = v;
    document.querySelectorAll(".tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-view") === v);
    });
    render();
  }
  function render() {
    var c = $("#content");
    if (view === "practice") c.innerHTML = renderPractice();
    else if (view === "exam") c.innerHTML = renderExam();
    else if (view === "recite") c.innerHTML = renderRecite();
    else if (view === "wrong") c.innerHTML = renderWrong();
    else if (view === "fav") c.innerHTML = renderFav();
    else if (view === "stats") c.innerHTML = renderStats();
    else if (view === "search") c.innerHTML = renderSearch();
    bindView();
  }

  /* ---------------- setup panes ---------------- */
  function setupPanel(kind) {
    var cands = buildList({}).length;
    var hasSave = S.sess && !S.sess.submitted && S.sess.ids && S.sess.ids.length;
    var title = kind === "practice" ? "练习" : (kind === "exam" ? "自测" : "背题");
    var desc = kind === "practice" ? "选好章节与题型后开始；答完立即判分并给出解析。"
      : kind === "exam" ? "组一套卷子，交卷后统一判分；可设定时限。"
        : "直接看题、看答案与解析，适合第一轮通读。";
    var html = '<div class="card"><h2>' + title + "</h2><p class=\"sub\">" + desc + "</p>";
    html += '<div class="btn-row">';
    html += '<span class="tag">当前范围 ' + cands + " 题</span>";
    if (kind === "exam") {
      html += '<span class="field">题量 <input type="number" id="exam-count" value="' + Math.min(50, cands) + '" min="5" max="' + Math.max(5, cands) + '" style="width:80px"></span>';
      html += '<span class="field">时限 <input type="number" id="exam-min" value="40" min="0" max="300" style="width:70px"> 分钟</span>';
    } else {
      html += '<span class="field">题量 <select id="set-count"><option value="0">不限</option><option value="10">10</option><option value="20" selected>20</option><option value="30">30</option><option value="50">50</option><option value="80">80</option></select></span>';
    }
    html += '<label class="field"><input type="checkbox" id="set-shuffle"' + (kind === "recite" ? "" : " checked") + "> 随机顺序</label>";
    html += "</div><div class=\"btn-row\" style=\"margin-top:12px\">";
    html += '<button class="btn primary" id="btn-start">' + (kind === "exam" ? "开始自测" : "开始" + title) + "</button>";
    if (hasSave) html += '<button class="btn" id="btn-resume">继续上次（第 ' + (S.sess.i + 1) + "/" + S.sess.ids.length + " 题）</button>";
    if (kind === "practice" && sessionStorage.getItem("dsx_last") === null) { /* noop */ }
    html += "</div></div>";
    return html;
  }

  function bindSetup(kind) {
    var start = $("#btn-start");
    if (start) start.addEventListener("click", function () {
      var ids;
      if (kind === "exam") {
        var n = parseInt(($("#exam-count") || {}).value, 10) || 50;
        var min = parseInt(($("#exam-min") || {}).value, 10) || 0;
        ids = buildList({ shuffle: true, limit: n });
        if (!ids.length) { toast("当前范围没有题目"); return; }
        newSession(ids, "exam", { limit: min * 60 });
        startTimer();
      } else {
        var sel = parseInt(($("#set-count") || {}).value, 10) || 0;
        ids = buildList({ shuffle: $("#set-shuffle").checked, limit: sel });
        if (!ids.length) { toast("当前范围没有题目"); return; }
        newSession(ids, kind === "recite" ? "recite" : "practice", {});
      }
      render();
    });
    var res = $("#btn-resume");
    if (res) res.addEventListener("click", function () {
      if (resumeSaved()) { if (sess.mode === "exam" && sess.limit) startTimer(); render(); }
    });
  }

  /* ---------------- practice / recite ---------------- */
  function renderPractice() {
    if (!sess || sess.submitted) { sess = null; S.sess = null; save(); return setupPanel("practice"); }
    return renderRunner();
  }
  function renderRecite() {
    if (!sess || sess.mode !== "recite" || sess.submitted) { sess = null; S.sess = null; save(); return setupPanel("recite"); }
    return renderRunner();
  }

  function renderRunner() {
    var q = curQ();
    if (!q) return '<div class="card"><div class="empty">没有题目</div></div>';
    var i = sess.i, total = sess.ids.length;
    var picked = sess.picked[q.id];
    var isExam = sess.mode === "exam" && !sess.review;
    var revealed = !!sess.revealed[q.id] || sess.mode === "recite" || (sess.mode === "exam" && sess.submitted) || !!sess.review;
    var ansSet = (q.ans || "").split("");
    var html = "";

    /* progress card */
    html += '<div class="card" style="padding:12px 18px">';
    html += '<div class="qhead" style="margin:0">';
    html += '<span class="tag">' + esc(chName(q.ch)) + '</span><span class="tag">' + typeName(q.type) + "</span>";
    if (q.fixed) html += '<span class="tag warn">已校正</span>';
    if (S.flag && S.flag[q.id]) html += '<span class="tag warn">已标记</span>';
    html += '<span>第 ' + (i + 1) + " / " + total + " 题</span>";
    html += '<span class="qid" title="题目编号，便于对照书本（单击可选中）">' + esc(q.id) + "</span>";
    html += '<span style="margin-left:auto">' + (S.fav[q.id] ? '<span class="stars">★ 已收藏</span>' : "") + "</span>";
    if (isExam) {
      html += '<span class="timer" id="timer">' + (sess.limit ? fmtTime(sess.limit - (Date.now() - sess.startTs) / 1000) : fmtTime((Date.now() - sess.startTs) / 1000)) + "</span>";
    }
    html += "</div>";
    html += '<div class="pbar"><i style="width:' + ((i + 1) / total * 100) + '%"></i></div>';
    html += "</div>";

    /* question card */
    html += '<div class="card" id="qcard">';
    if (q.groupStem) {
      html += '<div class="groupbox"><div class="grouptitle">共用题干 / 共用选项</div>' + esc(q.groupStem) + "</div>";
    }
    html += '<div class="qstem">' + (q.type === "match" ? "" : "") + esc(q.stem) + "</div>";

    if (isChoice(q)) {
      html += '<div class="opts" id="opts">';
      q.opts.forEach(function (o) {
        var cls = "opt";
        var mark = "";
        if (revealed) {
          if (ansSet.indexOf(o.k) >= 0) { cls += " right"; mark = '<span class="mark">正确</span>'; }
          else if (picked && picked.indexOf(o.k) >= 0) { cls += " wrong"; mark = '<span class="mark">错选</span>'; }
          else cls += " dim";
        } else if (picked && picked.indexOf(o.k) >= 0) cls += " sel";
        html += '<div class="' + cls + '" data-k="' + o.k + '"><span class="k">' + o.k + "</span>" +
          '<span class="t">' + esc(o.t) + mark + "</span></div>";
      });
      html += "</div>";
      if (q.type === "multi") {
        html += '<div class="btn-row" style="margin-top:12px">';
        html += '<button class="btn primary" id="btn-submit-ans"' + (revealed ? " disabled" : "") + ">确认答案</button>";
        html += '<span class="sub" style="margin:0">多选题：可点选多个选项</span></div>';
      }
    } else {
      /* 主观题：给一个可写的作答区，输入随会话保存，交卷后与参考答案对照 */
      var draft = (sess.text && sess.text[q.id]) || "";
      var locked = sess.mode === "exam" && (sess.submitted || sess.review);
      if (sess.mode !== "recite") {
        html += '<div class="ansbox">';
        html += '<div class="ansbox-hd"><span>你的答案</span><span class="sub">' +
          (locked ? "已交卷，以下为你的作答" : "写要点即可，交卷后对照参考答案") + "</span></div>";
        html += '<textarea id="q-text" rows="' + (q.type === "essay" ? 6 : 3) + '" placeholder="在这里写下你的答案…"' +
          (locked ? " readonly" : "") + ">" + esc(draft) + "</textarea>";
        html += '<div class="ansbox-ft" id="q-count">' + draft.length + " 字</div></div>";
      }
      html += '<div class="btn-row"><button class="btn primary" id="btn-show-text"' + (revealed ? ' style="display:none"' : "") + ">显示参考答案</button></div>";
      html += '<div id="text-answer"' + (revealed ? "" : ' style="display:none"') + '><div class="explain"><h4>参考答案</h4><p class="book-exp" style="white-space:pre-wrap">' + esc(q.answerText || "") + "</p></div></div>";
      if (revealed) {
        html += '<div class="btn-row" style="margin-top:10px"><span class="sub" style="margin:0">自评：</span>' +
          '<button class="btn" data-self="1">记住了</button><button class="btn" data-self="0">没记住</button></div>';
      }
    }

    if (revealed && isChoice(q)) {
      var okNow = picked && picked.split("").sort().join("") === ansSet.slice().sort().join("");
      html += '<div class="answer-line">正确答案：<b>' + esc(q.ans) + "</b>" +
        (picked ? (okNow ? ' <span class="tag ok">回答正确</span>' : ' <span class="tag bad">回答错误</span>') : "") + "</div>";
    }

    if (revealed) html += explainBlock(q);

    html += '<div class="qfoot"><div class="left">';
    html += '<button class="btn" id="btn-prev"' + (i === 0 ? " disabled" : "") + ">上一题</button>";
    html += '<button class="btn" id="btn-fav">' + (S.fav[q.id] ? "取消收藏" : "收藏") + "</button>";
    if (!revealed && isChoice(q)) html += '<button class="btn" id="btn-reveal">看答案</button>';
    html += '<button class="btn" id="btn-fix" title="修改题干、选项、答案或解析">✎ 纠错</button>';
    html += '<button class="btn ghost" id="btn-flag" title="先记下来，之后在统计页集中校正">' + (S.flag && S.flag[q.id] ? "取消标记" : "标记有误") + "</button>";
    html += "</div><div class=\"right\">";
    if (isExam) {
      if (i === total - 1) html += '<button class="btn primary" id="btn-finish">交卷</button>';
      else html += '<button class="btn primary" id="btn-next">下一题</button>';
      html += '<button class="btn ghost" id="btn-finish2">提前交卷</button>';
    } else {
      if (i === total - 1) html += '<button class="btn primary" id="btn-done">完成本轮</button>';
      else html += '<button class="btn primary" id="btn-next">下一题</button>';
    }
    html += "</div></div>";
    html += "</div>";
    return html;
  }

  function explainBlock(q) {
    var h = '<div class="explain">';
    if (q.aiExplain) {
      h += "<h4>解析</h4><p>" + esc(q.aiExplain) + "</p>";
    }
    if (q.bookExplain) {
      h += "<h4>书上题解</h4><p class=\"book-exp\">" + esc(q.bookExplain) + "</p>";
    }
    var confident = q.ref && q.ref.sec && (q.ref.score == null || q.ref.score >= 40);
    var tb = (META.chapters.filter(function (c) { return c.n === q.ch; })[0] || {}).tb;
    if (confident || tb) {
      h += '<div class="ref">';
      if (tb) h += "<div>教材范围：<span class=\"rp\">" + esc(tb) + "</span></div>";
      if (confident) {
        h += "<div>教材原文（" + esc([q.ref.chap, q.ref.sec].filter(Boolean).join(" · ")) +
          (q.ref.pdf ? " · PDF 第 " + q.ref.pdf + " 页" : "") + "）";
        if (q.ref.text) {
          h += "<details><summary>展开原文</summary><div class=\"rtext\">" + esc(q.ref.text) + "</div></details>";
        }
        h += "</div>";
      } else {
        h += "<div style=\"color:var(--ink-3)\">未检索到直接对应的教材段落</div>";
      }
      h += "</div>";
    }
    h += "</div>";
    return h;
  }

  function bindRunner() {
    var q = curQ();
    if (!q) return;
    var revealed = !!sess.revealed[q.id] || sess.mode === "recite";

    document.querySelectorAll("#opts .opt").forEach(function (n) {
      n.addEventListener("click", function () {
        if (revealed) return;
        var k = n.getAttribute("data-k");
        if (q.type === "multi") {
          var cur = (sess.picked[q.id] || "").split("");
          var idx = cur.indexOf(k);
          if (idx >= 0) cur.splice(idx, 1); else cur.push(k);
          sess.picked[q.id] = cur.join("");
          S.sess = sess; save(); render();
          return;
        }
        sess.picked[q.id] = k;
        if (sess.mode === "practice") {
          submitAnswer(q, true);
        } else {
          S.sess = sess; save(); render();
        }
      });
    });
    var sub = $("#btn-submit-ans");
    if (sub) sub.addEventListener("click", function () {
      if (!sess.picked[q.id]) { toast("请先选择答案"); return; }
      if (sess.mode === "exam" && !sess.review) {
        S.sess = sess; save();
        if (sess.i < sess.ids.length - 1) nextQ(); else toast("已保存，可交卷");
        return;
      }
      submitAnswer(q, true);
    });
    var ta = $("#q-text");
    if (ta) {
      ta.addEventListener("input", function () {
        sess.text = sess.text || {};
        sess.text[q.id] = ta.value;
        S.sess = sess;
        var c = $("#q-count"); if (c) c.textContent = ta.value.length + " 字";
        var cell = document.querySelector('#exam-nav button[data-goto="' + sess.i + '"]');
        if (cell) cell.classList.toggle("done", !!ta.value.trim());
        saveSoon();
      });
      ta.addEventListener("blur", function () {
        sess.text = sess.text || {};
        sess.text[q.id] = ta.value;
        S.sess = sess; save();
      });
    }
    var show = $("#btn-show-text");
    if (show) show.addEventListener("click", function () {
      sess.revealed[q.id] = true; S.sess = sess; save(); render();
    });
    document.querySelectorAll("[data-self]").forEach(function (b) {
      b.addEventListener("click", function () {
        record(q, b.getAttribute("data-self") === "1");
        toast(b.getAttribute("data-self") === "1" ? "已记为记住" : "已记为没记住");
        nextQ(true);
      });
    });
    var prev = $("#btn-prev"); if (prev) prev.addEventListener("click", function () { prevQ(); });
    var next = $("#btn-next"); if (next) next.addEventListener("click", function () { nextQ(); });
    var doneBtn = $("#btn-done");
    if (doneBtn) doneBtn.addEventListener("click", function () {
      finishRound();
    });
    var fin = $("#btn-finish"), fin2 = $("#btn-finish2");
    if (fin) fin.addEventListener("click", function () { finishExam(); });
    if (fin2) fin2.addEventListener("click", function () { if (confirm("确定提前交卷？未作答的题按错误计。")) finishExam(); });
    var fav = $("#btn-fav");
    if (fav) fav.addEventListener("click", function () {
      if (S.fav[q.id]) { delete S.fav[q.id]; toast("已取消收藏"); }
      else { S.fav[q.id] = 1; toast("已收藏"); }
      save(); render();
    });
    var rev = $("#btn-reveal");
    if (rev) rev.addEventListener("click", function () {
      sess.revealed[q.id] = true; S.sess = sess; save(); render();
    });
    var fixBtn = $("#btn-fix");
    if (fixBtn) fixBtn.addEventListener("click", function () { openFix(q.id); });
    var flagBtn = $("#btn-flag");
    if (flagBtn) flagBtn.addEventListener("click", function () { toggleFlag(q.id); });
  }

  function submitAnswer(q, reveal) {
    var picked = (sess.picked[q.id] || "");
    var ok = picked.split("").sort().join("") === q.ans.split("").sort().join("");
    record(q, ok);
    bumpSession(ok);
    if (reveal) sess.revealed[q.id] = true;
    S.sess = sess; save();
    render();
  }

  function nextQ(silent) {
    if (!sess) return;
    if (sess.i < sess.ids.length - 1) { sess.i++; S.sess = sess; save(); render(); }
    else { finishRound(); }
  }
  function prevQ() {
    if (!sess) return;
    if (sess.i > 0) { sess.i--; S.sess = sess; save(); render(); }
  }
  function finishRound() {
    if (!sess) return;
    var total = sess.ids.length, ans = sess.answered || 0, ok = sess.correct || 0;
    S.sessions.push({ d: new Date().toISOString().slice(0, 10), n: total, a: ans, ok: ok, mode: sess.mode, ts: Date.now() });
    S.sess = null; sess = null; save();
    render();
    toast("本轮完成：作答 " + ans + "/" + total + "，正确 " + ok);
  }

  /* ---------------- exam ---------------- */
  function renderExam() {
    if (!sess || sess.mode !== "exam") { sess = null; S.sess = null; save(); return setupPanel("exam"); }
    if (sess.review) return renderRunner();
    if (sess.submitted) return renderExamResult();
    var q = curQ();
    if (!q) return '<div class="card"><div class="empty">没有题目</div></div>';
    var html = renderRunner();
    /* navigation grid */
    html += '<div class="card"><h4 style="font-size:13px;color:var(--ink-3);margin-bottom:8px">答题卡</h4><div class="exam-nav" id="exam-nav">';
    sess.ids.forEach(function (id, k) {
      var done = !!sess.picked[id] || !!(sess.text && (sess.text[id] || "").trim());
      html += '<button class="' + (done ? "done " : "") + (k === sess.i ? "cur" : "") + '" data-goto="' + k + '">' + (k + 1) + "</button>";
    });
    html += "</div></div>";
    return html;
  }
  function renderExamResult() {
    var total = sess.ids.length;
    var answered = 0, ok = 0, obj = 0, subs = [];
    sess.ids.forEach(function (id) {
      var q = byId[id], p = sess.picked[id] || "", t = ((sess.text || {})[id] || "").trim();
      if (isChoice(q)) {
        obj++;
        if (p) answered++;
        if (p.split("").sort().join("") === q.ans.split("").sort().join("")) ok++;
      } else {
        subs.push(id);
        if (t) answered++;
      }
    });
    var spent = Math.round((Date.now() - sess.startTs) / 1000);
    var subDoneCount = subs.filter(function (id) { return ((sess.text || {})[id] || "").trim(); }).length;
    var html = '<div class="card"><h2>交卷结果</h2><p class="sub">用时 ' + fmtTime(spent) + "，作答 " + answered + "/" + total + " 题" +
      (subs.length ? "（其中简答题 " + subDoneCount + " 题，需自行对照参考答案）" : "") + "</p>";
    html += '<div class="stat-grid">';
    html += '<div class="stat"><div class="n">' + ok + "</div><div class=\"l\">答对</div></div>";
    html += '<div class="stat"><div class="n">' + (obj - ok) + "</div><div class=\"l\">客观题答错 / 未答</div></div>";
    html += '<div class="stat"><div class="n">' + (obj ? Math.round(ok / obj * 100) + "%" : "—") + '</div><div class="l">正确率（客观题）</div></div>';
    html += "</div>";
    html += '<div class="btn-row" style="margin-top:14px"><button class="btn primary" id="btn-review">逐题回顾</button><button class="btn" id="btn-back">返回</button></div></div>';

    var wrongs = sess.ids.filter(function (id) {
      var q = byId[id]; if (!isChoice(q)) return false;
      var p = sess.picked[id] || "";
      return p.split("").sort().join("") !== q.ans.split("").sort().join("");
    });
    if (obj > 0) {
      html += '<div class="card"><h4 style="font-size:14px;margin-bottom:8px">错题（' + wrongs.length + "）</h4>";
      if (!wrongs.length) html += '<div class="empty">客观题全对，恭喜</div>';
      else {
        html += '<div class="list">';
        wrongs.forEach(function (id) {
          var q = byId[id];
          html += '<div class="row" data-open="' + id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
            '<div class="t1">' + esc(q.stem) + "</div>" +
            '<div class="t2">你的答案 ' + esc(sess.picked[id] || "未答") + " ｜ 正确 " + esc(q.ans) + " ｜ " + esc(chName(q.ch)) + "</div></div></div>";
        });
        html += "</div>";
      }
      html += "</div>";
    }

    if (subs.length) {
      html += '<div class="card"><h4 style="font-size:14px;margin-bottom:6px">简答题对照（' + subDoneCount + "/" + subs.length + " 已作答）</h4>";
      html += '<p class="sub" style="margin-bottom:10px">客观题自动判分；名词解释与问答题请自行对照参考答案，不计入正确率。点标题展开。</p>';
      subs.forEach(function (id) {
        var q = byId[id], t = ((sess.text || {})[id] || "").trim();
        html += '<details class="subj"><summary><span class="sj-ch">' + q.ch + "-" + q.no + "</span>" +
          '<span class="sj-t">' + esc(q.stem) + "</span>" +
          (t ? '<span class="tag ok">已答</span>' : '<span class="tag">未答</span>') + "</summary>";
        html += '<div class="subj-body">';
        html += '<div class="sj-lab">你的答案</div><div class="sj-mine">' + (t ? esc(t) : '<span class="sj-empty">（没有填写）</span>') + "</div>";
        html += '<div class="sj-lab">参考答案</div><div class="book-exp" style="white-space:pre-wrap">' + esc(q.answerText || "") + "</div>";
        html += "</div></details>";
      });
      html += "</div>";
    }

    return html;
  }
  function bindExam() {
    if (sess && sess.review) { bindRunner(); return; }
    if (sess && sess.submitted) {
      var rev = $("#btn-review");
      if (rev) rev.addEventListener("click", function () {
        sess.submitted = false; sess.i = 0; sess.review = true; save(); render();
      });
      var back = $("#btn-back");
      if (back) back.addEventListener("click", function () { sess = null; S.sess = null; save(); render(); });
      document.querySelectorAll("[data-open]").forEach(function (n) {
        n.addEventListener("click", function () { openSingle(n.getAttribute("data-open")); });
      });
      return;
    }
    bindRunner();
    var nav = $("#exam-nav");
    if (nav) nav.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        sess.i = parseInt(b.getAttribute("data-goto"), 10); S.sess = sess; save(); render();
      });
    });
  }
  function finishExam() {
    if (!sess) return;
    sess.submitted = true; stopTimer();
    sess.ids.forEach(function (id) {
      var q = byId[id], p = sess.picked[id] || "";
      if (!q || !p) return;
      record(q, p.split("").sort().join("") === q.ans.split("").sort().join(""));
    });
    S.sess = sess; save(); render();
  }
  function startTimer() {
    stopTimer();
    if (!sess || !sess.limit) return;
    timerHandle = setInterval(function () {
      if (!sess || sess.mode !== "exam" || sess.submitted) { stopTimer(); return; }
      var left = sess.limit - (Date.now() - sess.startTs) / 1000;
      var t = $("#timer");
      if (t) {
        t.textContent = fmtTime(left);
        t.classList.toggle("low", left < 300);
      }
      if (left <= 0) { toast("时间到，自动交卷"); finishExam(); }
    }, 500);
  }
  function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }

  /* ---------------- wrong / fav lists ---------------- */
  function renderWrong() {
    var ids = Object.keys(S.wrong);
    var html = '<div class="card"><h2>错题本</h2><p class="sub">共 ' + ids.length + " 题。答对后自动移出，也可以手动移除。</p>";
    if (!ids.length) { html += '<div class="empty">还没有错题</div>'; }
    else {
      html += '<div class="btn-row" style="margin-bottom:12px"><button class="btn primary" id="btn-redo">重做全部错题</button><button class="btn" id="btn-clear-wrong">清空错题本</button></div>';
      html += '<div class="list">';
      ids.forEach(function (id) {
        var q = byId[id]; if (!q) return;
        html += '<div class="row" data-open="' + id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
          '<div class="t1">' + esc(q.stem) + "</div>" +
          '<div class="t2">' + esc(chName(q.ch)) + " ｜ " + typeName(q.type) + " ｜ 正确 " + esc(q.ans || "见答案") + "</div></div></div>";
      });
      html += "</div>";
    }
    html += "</div>";
    return html;
  }
  function renderFav() {
    var ids = Object.keys(S.fav);
    var html = '<div class="card"><h2>收藏</h2><p class="sub">共 ' + ids.length + " 题</p>";
    if (!ids.length) html += '<div class="empty">还没有收藏，做题时点「收藏」即可</div>';
    else {
      html += '<div class="btn-row" style="margin-bottom:12px"><button class="btn primary" id="btn-recite-fav">背题模式打开</button></div><div class="list">';
      ids.forEach(function (id) {
        var q = byId[id]; if (!q) return;
        html += '<div class="row" data-open="' + id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
          '<div class="t1">' + esc(q.stem) + "</div>" +
          '<div class="t2">' + esc(chName(q.ch)) + " ｜ " + typeName(q.type) + "</div></div></div>";
      });
      html += "</div>";
    }
    html += "</div>";
    return html;
  }
  function bindLists() {
    document.querySelectorAll("[data-open]").forEach(function (n) {
      n.addEventListener("click", function () { openSingle(n.getAttribute("data-open")); });
    });
    var redo = $("#btn-redo");
    if (redo) redo.addEventListener("click", function () {
      var ids = Object.keys(S.wrong).filter(function (id) { return byId[id]; });
      if (!ids.length) return;
      newSession(shuffle(ids), "practice", {});
      setView("practice");
    });
    var clr = $("#btn-clear-wrong");
    if (clr) clr.addEventListener("click", function () {
      if (confirm("确定清空错题本？（不影响做题统计）")) { S.wrong = {}; save(); render(); }
    });
    var rf = $("#btn-recite-fav");
    if (rf) rf.addEventListener("click", function () {
      var ids = Object.keys(S.fav).filter(function (id) { return byId[id]; });
      if (!ids.length) return;
      newSession(ids, "recite", {});
      setView("recite");
    });
  }

  function openSingle(id) {
    var q = byId[id];
    if (!q) return;
    var keep = (sess && sess.text && sess.text[id]) || (S.sess && S.sess.text && S.sess.text[id]) || "";
    newSession([id], "practice", {});
    if (keep) sess.text[id] = keep;
    sess.revealed[id] = true;
    S.sess = sess; save();
    setView("practice");
  }

  /* ---------------- 题目校正（qfix） ---------------- */
  function FIXES() { return S.qfix || (S.qfix = {}); }
  function correctedIds() { return Object.keys(FIXES()).filter(function (id) { return byId[id]; }); }
  function flaggedIds() { return Object.keys(S.flag || {}).filter(function (id) { return byId[id]; }); }

  function applyFix(q, f) {
    if (!q.__orig) {
      q.__orig = {
        stem: q.stem, groupStem: q.groupStem, ans: q.ans,
        opts: JSON.parse(JSON.stringify(q.opts || [])),
        answerText: q.answerText, aiExplain: q.aiExplain, bookExplain: q.bookExplain
      };
    }
    if (f.stem != null) q.stem = f.stem;
    if (f.groupStem != null) q.groupStem = f.groupStem;
    if (f.ans != null) q.ans = f.ans;
    if (f.answerText != null) q.answerText = f.answerText;
    if (f.aiExplain != null) q.aiExplain = f.aiExplain;
    if (f.bookExplain != null) q.bookExplain = f.bookExplain;
    if (f.opts && f.opts.length) q.opts = JSON.parse(JSON.stringify(f.opts));
    q.fixed = true;
  }
  function revertOne(id) {
    var q = byId[id];
    if (q && q.__orig) {
      ["stem", "groupStem", "ans", "answerText", "aiExplain", "bookExplain"].forEach(function (k) {
        if (q.__orig[k] !== undefined) q[k] = q.__orig[k]; else delete q[k];
      });
      q.opts = JSON.parse(JSON.stringify(q.__orig.opts || []));
      delete q.__orig; delete q.fixed;
    }
  }
  function applyAllFixes() {
    BANK.forEach(revertOne);
    var F = FIXES();
    Object.keys(F).forEach(function (id) { var q = byId[id]; if (q) applyFix(q, F[id]); });
    SEARCH_INDEX = null;
  }
  function closeModal() {
    $("#modal").hidden = true;
    $("#modal-box").classList.remove("wide");
  }
  function val(sel) { var n = $(sel); return n ? n.value : ""; }

  function openFix(id) {
    var q = byId[id]; if (!q) return;
    var choice = isChoice(q), f = FIXES()[id] || {};
    var h = "<h3>题目校正</h3>";
    h += '<p class="sub" style="margin-bottom:12px">' + esc(chName(q.ch)) + " ｜ " + typeName(q.type) +
      " ｜ " + q.ch + "-" + q.no + ' <code>' + q.id + "</code>" + (f.t ? ' ｜ <span class="tag ok">已校正</span>' : "") + "</p>";
    h += '<div class="fx">';
    h += '<label>题干<textarea id="fx-stem" rows="2">' + esc(q.stem) + "</textarea></label>";
    if (q.groupStem != null) h += '<label>共用题干<textarea id="fx-gstem" rows="2">' + esc(q.groupStem) + "</textarea></label>";
    if (choice) {
      h += '<div class="fx-label">选项<span class="sub">只改文字，字母顺序不变</span></div><div class="fx-opts">';
      (q.opts || []).forEach(function (o) {
        h += '<div class="fx-opt"><b>' + esc(o.k) + '</b><input data-k="' + esc(o.k) + '" value="' + esc(o.t) + '"></div>';
      });
      h += "</div>";
      h += '<label>正确答案（字母；多选写成 ABE）<input id="fx-ans" value="' + esc(q.ans || "") + '" maxlength="6"></label>';
    } else {
      h += '<label>参考答案<textarea id="fx-answerText" rows="5">' + esc(q.answerText || "") + "</textarea></label>";
    }
    h += '<label>解析<textarea id="fx-ai" rows="4">' + esc(q.aiExplain || "") + "</textarea></label>";
    h += '<label>书上题解<textarea id="fx-book" rows="3">' + esc(q.bookExplain || "") + "</textarea></label>";
    h += '<label>修改依据 / 备注（可选）<input id="fx-note" value="' + esc(f.note || "") + '"></label>';
    h += '<p class="fx-tip">改动只保存在本机浏览器，立即对练习、自测、背题、错题本、检索生效。换设备时连同进度一起导出/导入即可。</p>';
    h += '<div class="btn-row"><button class="btn primary" id="fx-save">保存校正</button>' +
      (f.t ? '<button class="btn" id="fx-restore">恢复原题</button>' : "") +
      '<button class="btn ghost" id="fx-cancel">取消</button></div>';
    h += "</div>";
    var box = $("#modal-box");
    box.innerHTML = h;
    box.classList.add("wide");
    $("#modal").hidden = false;
    $("#fx-save").addEventListener("click", function () { doSaveFix(id); });
    var rs = $("#fx-restore"); if (rs) rs.addEventListener("click", function () { restoreFix(id); });
    $("#fx-cancel").addEventListener("click", closeModal);
    setTimeout(function () { var s = $("#fx-stem"); if (s) s.focus(); }, 30);
  }

  function doSaveFix(id) {
    var q = byId[id]; if (!q) return;
    var stem = val("#fx-stem").trim();
    if (!stem) { toast("题干不能为空"); return; }
    var f = { t: Date.now() };
    f.stem = stem;
    if ($("#fx-gstem")) f.groupStem = val("#fx-gstem").trim();
    if (isChoice(q)) {
      var opts = [], empty = false;
      document.querySelectorAll("#modal-box .fx-opt").forEach(function (row) {
        var k = row.querySelector("b").textContent;
        var t = row.querySelector("input").value.trim();
        if (!t) empty = true;
        opts.push({ k: k, t: t });
      });
      if (empty) { toast("选项文字不能为空"); return; }
      var ans = val("#fx-ans").toUpperCase().replace(/[^A-E]/g, "");
      ans = ans.split("").filter(function (c, i, a) { return a.indexOf(c) === i; }).sort().join("");
      var keys = opts.map(function (o) { return o.k; });
      if (!ans) { toast("请填写正确答案"); return; }
      if (ans.split("").some(function (c) { return keys.indexOf(c) < 0; })) { toast("答案字母超出选项范围"); return; }
      if (q.type === "single" && ans.length !== 1) { toast("单选题只能有 1 个答案"); return; }
      if (q.type === "multi" && ans.length < 2) { toast("多选题至少 2 个答案"); return; }
      f.opts = opts; f.ans = ans;
    } else {
      f.answerText = val("#fx-answerText");
    }
    f.aiExplain = val("#fx-ai");
    f.bookExplain = val("#fx-book");
    var note = val("#fx-note").trim();
    if (note) f.note = note;
    FIXES()[id] = f;
    applyFix(q, f);
    if (S.flag) delete S.flag[id];
    save(); SEARCH_INDEX = null; closeModal(); render(); toast("已保存校正");
  }

  function restoreFix(id) {
    var q = byId[id]; if (!q) return;
    var name = q.stem.slice(0, 18) + (q.stem.length > 18 ? "…" : "");
    if (!confirm("恢复「" + name + "」的原题文字？只影响这一题。")) return;
    delete FIXES()[id];
    revertOne(id);
    save(); SEARCH_INDEX = null; closeModal(); render(); toast("已恢复原题");
  }

  function toggleFlag(id) {
    S.flag = S.flag || {};
    if (S.flag[id]) { delete S.flag[id]; toast("已取消标记"); }
    else { S.flag[id] = Date.now(); toast("已标记为「疑似有误」，可在统计页集中校正"); }
    save(); render();
  }

  function exportFixes() {
    var F = FIXES(), ids = Object.keys(F);
    if (!ids.length) { toast("还没有校正记录"); return; }
    var out = {
      app: "diagnostics-quiz", type: "corrections", bankBuiltAt: META.builtAt || "",
      exportedAt: new Date().toISOString(), count: ids.length, fixes: F
    };
    var blob = new Blob([JSON.stringify(out, null, 1)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "诊断学校正_" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast("已导出 " + ids.length + " 条校正");
  }

  function bindStats() {
    document.querySelectorAll("[data-fix]").forEach(function (n) {
      n.addEventListener("click", function (e) {
        if (e.target.closest("[data-restore]") || e.target.closest("[data-unflag]")) return;
        openFix(n.getAttribute("data-fix"));
      });
    });
    document.querySelectorAll("[data-restore]").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); restoreFix(b.getAttribute("data-restore")); });
    });
    document.querySelectorAll("[data-unflag]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation(); delete S.flag[b.getAttribute("data-unflag")]; save(); render();
      });
    });
    var ex = $("#btn-export-fix"); if (ex) ex.addEventListener("click", exportFixes);
    var cl = $("#btn-clear-fix");
    if (cl) cl.addEventListener("click", function () {
      if (!confirm("清空全部校正？\n\n这些题会回到题库原本的文字，你在这里的改动会被删除（不可撤销）。\n做题记录、错题本、收藏、标记有误都不受影响。\n建议先「导出校正补丁」留一份。")) return;
      S.qfix = {}; save(); applyAllFixes(); render(); toast("已清空校正");
    });
  }

  /* ---------------- stats ---------------- */
  function renderStats() {
    var answered = Object.keys(S.ans).length;
    var ok = Object.keys(S.ans).filter(function (k) { return S.ans[k].r === 1; }).length;
    var html = '<div class="card"><h2>学习统计</h2><p class="sub">数据保存在本机浏览器，可随时导出备份。</p>';
    html += '<div class="stat-grid">';
    html += '<div class="stat"><div class="n">' + answered + "</div><div class=\"l\">已做题数 / 共 " + BANK.length + "</div></div>";
    html += '<div class="stat"><div class="n">' + (answered ? Math.round(ok / answered * 100) : 0) + "%</div><div class=\"l\">总正确率</div></div>";
    html += '<div class="stat"><div class="n">' + Object.keys(S.wrong).length + "</div><div class=\"l\">当前错题</div></div>";
    html += '<div class="stat"><div class="n">' + Object.keys(S.fav).length + "</div><div class=\"l\">收藏</div></div>";
    html += '<div class="stat"><div class="n">' + S.sessions.length + "</div><div class=\"l\">练习轮次</div></div>";
    html += "</div></div>";

    html += '<div class="card"><h3 style="font-size:14px;margin-bottom:10px">各章掌握度</h3>';
    META.chapters.forEach(function (c) {
      var qs = BANK.filter(function (q) { return q.ch === c.n; });
      var done = 0, good = 0;
      qs.forEach(function (q) { var a = S.ans[q.id]; if (a) { done++; if (a.r) good++; } });
      var pct = qs.length ? Math.round(done / qs.length * 100) : 0;
      var acc = done ? Math.round(good / done * 100) : 0;
      html += '<div class="chprog"><div><div style="font-size:13px">' + esc(c.title) + "</div>" +
        '<div class="bar" style="margin-top:5px"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="num">' + done + "/" + qs.length + "<br>正确 " + acc + "%</div></div>";
    });
    html += "</div>";

    var cIds = correctedIds(), fIds = flaggedIds();
    html += '<div class="card"><h3 style="font-size:14px;margin-bottom:6px">题目校正</h3>';
    html += '<p class="sub">题库由习题集扫描识别而来，个别文字会有错（如「成糖水池」应为「成簇水疱」）。做题时点题目下方的「✎ 纠错」即可修改题干、选项、答案与解析；改动立刻生效，保存在本机浏览器。</p>';
    html += '<div class="btn-row" style="margin:12px 0 4px">';
    html += '<button class="btn" id="btn-export-fix">导出校正补丁（' + cIds.length + "）</button>";
    if (cIds.length) html += '<button class="btn ghost" id="btn-clear-fix">清空全部校正</button>';
    html += "</div>";

    if (fIds.length) {
      html += '<div class="fx-sub">已标记待校正（' + fIds.length + "）</div><div class=\"list\">";
      fIds.forEach(function (id) {
        var q = byId[id];
        html += '<div class="row" data-fix="' + id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
          '<div class="t1">' + esc(q.stem) + "</div>" +
          '<div class="t2">' + esc(chName(q.ch)) + " ｜ " + typeName(q.type) + " ｜ 待校正</div></div>" +
          '<button class="btn sm" data-unflag="' + id + '">取消标记</button></div>';
      });
      html += "</div>";
    }
    if (cIds.length) {
      html += '<div class="fx-sub">已校正（' + cIds.length + "）</div><div class=\"list\">";
      cIds.forEach(function (id) {
        var q = byId[id], f = FIXES()[id] || {};
        var diff = [];
        if (f.opts) diff.push("选项");
        if (f.stem) diff.push("题干");
        if (f.ans) diff.push("答案 " + f.ans);
        if (f.aiExplain) diff.push("解析");
        if (f.answerText) diff.push("参考答案");
        html += '<div class="row" data-fix="' + id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
          '<div class="t1">' + esc(q.stem) + "</div>" +
          '<div class="t2">' + esc(chName(q.ch)) + " ｜ 改了" + esc(diff.join("、")) +
          (f.note ? " ｜ " + esc(f.note) : "") + "</div></div>" +
          '<button class="btn sm" data-restore="' + id + '">恢复原题</button></div>';
      });
      html += "</div>";
    }
    if (!cIds.length && !fIds.length) html += '<div class="empty">还没有校正记录</div>';
    html += "</div>";

    if (S.sessions.length) {
      html += '<div class="card"><h3 style="font-size:14px;margin-bottom:10px">最近练习</h3><div class="list">';
      S.sessions.slice(-8).reverse().forEach(function (s) {
        html += '<div class="row" style="cursor:default"><div class="idx">' + esc(s.d || "") + "</div><div class=\"body\">" +
          '<div class="t2">' + typeName(s.mode || "practice") + " ｜ " + (s.n || 0) + " 题 ｜ 作答 " + (s.a || 0) + " ｜ 正确 " + (s.ok || 0) + "</div></div></div>";
      });
      html += "</div></div>";
    }
    return html;
  }

  /* ---------------- search ---------------- */
  var SEARCH_INDEX = null;
  function buildSearchIndex() {
    if (SEARCH_INDEX) return SEARCH_INDEX;
    SEARCH_INDEX = BANK.map(function (q) {
      var txt = [q.stem, (q.opts || []).map(function (o) { return o.k + " " + o.t; }).join(" "),
        q.answerText || "", q.bookExplain || "", q.aiExplain || "",
        (q.ref ? [q.ref.part, q.ref.chap, q.ref.sec].filter(Boolean).join(" ") : ""),
        chName(q.ch), typeName(q.type), q.ans || ""].join(" ").toLowerCase();
      return { id: q.id, t: txt };
    });
    return SEARCH_INDEX;
  }
  function highlight(text, kw) {
    if (!kw) return esc(text);
    var i = text.toLowerCase().indexOf(kw.toLowerCase());
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + kw.length)) + "</mark>" + esc(text.slice(i + kw.length));
  }
  function renderSearch() {
    var html = '<div class="card"><h2>检索</h2><p class="sub">可检索题干、选项、答案、解析与教材章节；支持多个关键词（空格分隔，需全部命中）。想直达某道题，直接输入题号，如 <b style="white-space:nowrap">c10q057</b> 或 <b style="white-space:nowrap">10-57</b>。</p>';
    html += '<div class="btn-row"><input id="q-input" type="search" placeholder="例如：湿啰音 / 二尖瓣狭窄 / 题号 c10q057" value="' + esc(lastSearch) + '" style="flex:1;min-width:220px;padding:10px 14px;border:1px solid var(--line);border-radius:10px;font-size:14px">';
    html += '<button class="btn primary" id="btn-search">搜索</button></div>';
    html += '<div class="chips" id="search-chips">';
    html += '<span class="chip' + (searchCh === 0 ? " on" : "") + '" data-sch="0">全部章节</span>';
    META.chapters.forEach(function (c) { html += '<span class="chip' + (searchCh === c.n ? " on" : "") + '" data-sch="' + c.n + '">' + esc(c.title.replace(/^第\d+章\s*/, "")) + "</span>"; });
    html += "</div>";
    html += '<div id="search-results">' + searchResultsHTML() + "</div></div>";
    return html;
  }
  /* 按题号命中时，直接把这道题整页摊开：题干、选项、答案、解析 */
  function idCardHTML(q) {
    var h = '<div class="card" style="margin-top:14px">';
    h += '<div class="qhead" style="margin:0 0 10px">';
    h += '<span class="tag ok">题号命中</span><span class="tag">' + esc(chName(q.ch)) + "</span><span class=\"tag\">" + typeName(q.type) + "</span>";
    if (q.fixed) h += '<span class="tag warn">已校正</span>';
    h += '<span class="qid">' + esc(q.id) + "</span>";
    h += '<span style="margin-left:auto" class="sub">第 ' + q.ch + " 章第 " + q.no + " 题</span>";
    h += "</div>";
    if (q.groupStem) h += '<div class="groupbox"><div class="grouptitle">共用题干 / 共用选项</div>' + esc(q.groupStem) + "</div>";
    h += '<div class="qstem">' + esc(q.stem) + "</div>";
    if (isChoice(q) && q.opts && q.opts.length) {
      var ansSet = (q.ans || "").split("");
      h += '<div class="opts">';
      q.opts.forEach(function (o) {
        var right = ansSet.indexOf(o.k) >= 0;
        h += '<div class="opt' + (right ? " right" : " dim") + '"><span class="k">' + o.k + "</span>" +
          '<span class="t">' + esc(o.t) + (right ? '<span class="mark">正确</span>' : "") + "</span></div>";
      });
      h += "</div>";
    }
    h += '<div class="explain">';
    if (isChoice(q)) h += "<h4>答案</h4><p><b>" + esc(q.ans || "") + "</b></p>";
    if (q.answerText) h += '<h4>参考答案</h4><p class="book-exp" style="white-space:pre-wrap">' + esc(q.answerText) + "</p>";
    if (q.aiExplain) h += "<h4>解析</h4><p>" + esc(q.aiExplain) + "</p>";
    if (q.bookExplain) h += '<h4>书上题解</h4><p class="book-exp">' + esc(q.bookExplain) + "</p>";
    h += "</div>";
    h += '<div class="btn-row" style="margin-top:14px">';
    h += '<button class="btn primary" data-open="' + q.id + '">打开这道题（可作答）</button>';
    h += '<button class="btn" data-fix="' + q.id + '">✎ 纠错</button>';
    h += "</div></div>";
    return h;
  }
  var searchCh = 0;
  function searchResultsHTML() {
    var pid = parseIdQuery(lastSearch);
    if (pid) {
      var hit = byId[idOf(pid.ch, pid.no)];
      if (!hit) {
        var c = META.chapters.filter(function (x) { return x.n === pid.ch; })[0];
        var hint = c ? ("第 " + pid.ch + " 章共 " + c.count + " 题，题号应在 1–" + c.count + " 之间。")
          : "全书共 " + META.chapters.length + " 章（c01–c" + pad(META.chapters.length) + "）。";
        return '<div class="empty">没有找到题号 <b>' + esc((lastSearch || "").trim()) + "</b><br>" +
          '<span class="sub">' + hint + "可写成 c10q057 或 10-57</span></div>";
      }
      return idCardHTML(hit);
    }
    var kws = (lastSearch || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!kws.length) return '<div class="empty">输入关键词或题号开始检索</div>';
    var idx = buildSearchIndex();
    var hits = [];
    for (var i = 0; i < idx.length; i++) {
      var q = byId[idx[i].id];
      if (searchCh && q.ch !== searchCh) continue;
      var okAll = true;
      for (var j = 0; j < kws.length; j++) { if (idx[i].t.indexOf(kws[j]) < 0) { okAll = false; break; } }
      if (okAll) hits.push(q);
      if (hits.length >= 300) break;
    }
    if (!hits.length) return '<div class="empty">没有找到匹配的题目</div>';
    var h = '<p class="sub" style="margin:12px 0 8px">命中 ' + hits.length + (hits.length >= 300 ? "+" : "") + " 题（最多显示 300 条）</p><div class=\"list\">";
    hits.forEach(function (q) {
      h += '<div class="row" data-open="' + q.id + '"><div class="idx">' + q.ch + "-" + q.no + "</div><div class=\"body\">" +
        '<div class="t1">' + highlight(q.stem, kws[0]) + "</div>" +
        '<div class="t2">' + esc(chName(q.ch)) + " ｜ " + typeName(q.type) + " ｜ 答案 " + esc(q.ans || "见参考答案") + "</div></div></div>";
    });
    h += "</div>";
    return h;
  }
  function bindSearch() {
    var inp = $("#q-input");
    var bindResults = function () {
      document.querySelectorAll("#search-results [data-open]").forEach(function (n) {
        n.addEventListener("click", function () { openSingle(n.getAttribute("data-open")); });
      });
      document.querySelectorAll("#search-results [data-fix]").forEach(function (n) {
        n.addEventListener("click", function () { openFix(n.getAttribute("data-fix")); });
      });
    };
    var go = function () {
      lastSearch = inp.value;
      $("#search-results").innerHTML = searchResultsHTML();
      bindResults();
    };
    if (go) { $("#btn-search").addEventListener("click", go); }
    if (inp) inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    document.querySelectorAll("#search-chips .chip").forEach(function (c) {
      c.addEventListener("click", function () {
        searchCh = parseInt(c.getAttribute("data-sch"), 10);
        document.querySelectorAll("#search-chips .chip").forEach(function (x) { x.classList.remove("on"); });
        c.classList.add("on");
        if (go) go(); else $("#search-results").innerHTML = searchResultsHTML();
      });
    });
    bindResults();
  }

  /* ---------------- bind per view ---------------- */
  function bindView() {
    stopTimer();
    if (view === "practice") {
      if (sess && !sess.submitted) { bindRunner(); if (sess.mode === "exam" && sess.limit) startTimer(); }
      else bindSetup("practice");
    } else if (view === "recite") {
      if (sess && sess.mode === "recite" && !sess.submitted) bindRunner();
      else bindSetup("recite");
    } else if (view === "exam") {
      if (!sess) { bindSetup("exam"); }
      else {
        bindExam();
        if (sess.mode === "exam" && !sess.submitted && !sess.review) startTimer();
      }
    } else if (view === "wrong" || view === "fav") bindLists();
    else if (view === "stats") bindStats();
    else if (view === "search") bindSearch();
  }

  /* ---------------- keyboard ---------------- */
  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    if (view === "search") return;
    if (!sess || sess.submitted) return;
    var q = curQ(); if (!q) return;
    if (/^[1-9]$/.test(e.key) && isChoice(q)) {
      var k = String.fromCharCode(64 + parseInt(e.key, 10));
      if (!q.opts.some(function (o) { return o.k === k; })) return;
      e.preventDefault();
      var node = document.querySelector('#opts .opt[data-k="' + k + '"]');
      if (node) node.click();
    } else if (e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault(); nextQ();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault(); prevQ();
    } else if (e.key.toLowerCase() === "f") {
      if (S.fav[q.id]) delete S.fav[q.id]; else S.fav[q.id] = 1; save(); render();
    } else if (e.key.toLowerCase() === "s" && !sess.revealed[q.id]) {
      sess.revealed[q.id] = true; S.sess = sess; save(); render();
    } else if (e.key.toLowerCase() === "e") {
      e.preventDefault(); openFix(q.id);
    }
  });

  /* ---------------- top bar actions ---------------- */
  function bindTop() {
    document.querySelectorAll(".tab").forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-view");
        if (v === "practice" || v === "recite" || v === "exam") {
          if (sess && sess.mode !== "exam" && sess.mode !== v) { sess = null; S.sess = null; save(); }
        }
        setView(v);
      });
    });
    $("#btn-help").addEventListener("click", function () {
      $("#modal-box").innerHTML = "<h3>使用说明</h3>" +
        "<p><b>练习</b>：按章节/题型做题，选完即判分并显示解析。<b>自测</b>：组卷限时，交卷统一判分。<b>背题</b>：直接看答案与解析。</p>" +
        "<p><b>快捷键</b>：<kbd>1</kbd>–<kbd>9</kbd> 选项、<kbd>Enter</kbd> 下一题、<kbd>←</kbd> 上一题、<kbd>F</kbd> 收藏、<kbd>S</kbd> 看答案。</p>" +
        "<p><b>纠错</b>：题目下方「✎ 纠错」可改题干、选项、答案、解析，保存后立即全局生效（练习/自测/错题本/检索）。改错了可「恢复原题」；拿不准的先「标记有误」，到「统计」页集中处理（也可按 <kbd>E</kbd> 打开纠错）。</p>" +
        "<p><b>数据</b>：做题记录、错题本、收藏、校正都保存在本机浏览器；换设备前请用右上角 ⇩ 导出、⇧ 导入。</p>" +
        "<p><b>题目来源</b>：《医学诊断学（复旦版）习题集》OCR 整理；教材依据取自《诊断学》第 10 版（万学红、卢雪峰），标注页码为 PDF 页码。</p>" +
        "<p><b>版本</b>：" + esc(META.ver || "v1.0") + " ｜ 题库 " + esc(META.builtAt || "") + " ｜ 共 " + BANK.length + " 题 ｜ 已配解析 " + (META.withAi || 0) + " 题</p>" +
        (storageOK ? "" : "<p style='color:#c23b3b'>注意：当前浏览器禁止本地存储，进度可能无法保存。</p>");
      $("#modal").hidden = false;
    });
    $("#modal").addEventListener("click", function (e) { if (e.target === $("#modal")) closeModal(); });
    var fb = $("#btn-filter");
    if (fb) fb.addEventListener("click", function () { $("#sidebar").classList.toggle("open"); });
    $("#btn-export").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "诊断学进度_" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    $("#btn-import").addEventListener("click", function () { $("#file-import").click(); });
    $("#file-import").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var o = JSON.parse(r.result);
          if (!o || typeof o !== "object" || !o.ans) throw new Error("bad");
          S = o; S.v = 1;
          S.qfix = S.qfix || {}; S.flag = S.flag || {};
          applyAllFixes(); save(); toast("导入成功"); render();
        } catch (err) { toast("导入失败：文件格式不对"); }
      };
      r.readAsText(f);
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    if (!BANK.length) {
      $("#content").innerHTML = '<div class="card"><div class="empty">题库未加载：请确认 data/bank.js 存在。</div></div>';
      return;
    }
    applyAllFixes();
    renderSidebar();
    bindTop();
    document.querySelectorAll("#type-list input, input[name=scope]").forEach(function (i) {
      i.addEventListener("change", function () {
        if (sess && !sess.submitted) return;
        render();
      });
    });
    var m = /#q=([A-Za-z0-9_]+)/.exec(location.hash || "");
    if (m && byId[m[1]]) openSingle(m[1]);
    else setView("practice");
    if (!storageOK) toast("提示：本地存储不可用，进度可能无法保存");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
