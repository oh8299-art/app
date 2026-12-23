/**
 * 수학날개 숙제체크 서버 (구글 Apps Script)
 * 1) 이 파일 전체를 복사해서 Apps Script 의 Code.gs 에 붙여 넣으세요.
 * 2) 처음 한 번은 아래 OWNER_CODE 의 "0000" 을 원장님 코드 4자리로 바꾸세요.
 *    (한 번 배포해 두면 기억돼서, 다음에 새로 붙여 넣을 때는 0000 그대로 둬도 됩니다)
 */

// 원장님 코드 — 따옴표 안의 0000 을 원장님 코드로 바꾸세요
var OWNER_CODE = "0000";

/* ===== 수학날개 서버 핵심 로직 (구글 Apps Script / 테스트 서버 공용) ===== */
var COLS = ["students", "records", "classes", "notices", "tests", "materials", "teachers", "s_fees", "s_wrong", "books", "s_prog", "s_msg"];
var OWNER_ONLY = { teachers: 1, consults: 1 }; // consults: 학부모 상담(원장님만)
/* 새 기능은 이름만 정하면 따로 서버를 고치지 않아도 저장돼요. 's_' 로 시작하는 곳은 학생 앱에도 보여요. */
function validCol_(c) { return /^[a-z][a-z0-9_]{1,30}$/.test(String(c || "")); }
function allCols_(store) { var set = {}; COLS.forEach(function (c) { set[c] = 1; }); (store.listCols ? store.listCols() : []).forEach(function (c) { if (validCol_(c)) set[c] = 1; }); return Object.keys(set); }
var MAX_FAILS = 40, LOCK_SECONDS = 600;

function kstNow_() { return new Date(Date.now() + 9 * 3600e3); }
function kstDay_(n) { return new Date(Date.now() + 9 * 3600e3 + (n || 0) * 864e5).toISOString().slice(0, 10); }
function normCode_(c) { return String(c == null ? "" : c).replace(/\D/g, ""); }
function newId_() { var s = "", a = "abcdefghijklmnopqrstuvwxyz0123456789"; for (var i = 0; i < 20; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return s; }

/* who is this code? -> {role, id, name} or null */
function identify_(store, code) {
  code = normCode_(code);
  if (code.length !== 4) return null;
  var oc = normCode_(store.ownerCode());
  if (oc.length === 4 && code === oc) return { role: "owner", id: "owner", name: "원장님" };
  var t = store.getAll("teachers");
  for (var k in t) if (normCode_(t[k].code) === code) return { role: "teacher", id: k, name: t[k].name || "" };
  var s = store.getAll("students");
  for (var j in s) if (s[j].active !== false && normCode_(s[j].code) === code) return { role: "student", id: j, name: s[j].name || "" };
  return null;
}

function guard_(store, code) {
  if ((store.cacheGet("fails") || 0) >= MAX_FAILS) return { error: "locked", message: "코드를 너무 많이 틀렸어요. 10분 뒤에 다시 해 주세요." };
  var who = identify_(store, code);
  if (!who) {
    store.cachePut("fails", (store.cacheGet("fails") || 0) + 1, LOCK_SECONDS);
    store.sleep(700);
    return { error: "bad_code", message: "코드가 맞지 않아요." };
  }
  return { who: who };
}

function applyConsult_(store, d) {
  var t = function (v, n) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n); };
  if (t(d.hp, 50)) return { ok: true }; // 자동 등록(스팸) 막기
  var name = t(d.name, 20), phone = t(d.phone, 20).replace(/[^0-9\-]/g, ""), grade = t(d.grade, 10);
  if (!name || phone.replace(/\D/g, "").length < 9) return { error: "bad_input", message: "학생 이름과 보호자 연락처를 확인해 주세요." };
  if (!d.agree) return { error: "bad_input", message: "개인정보 수집·이용에 동의해 주세요." };
  var n = store.cacheGet("apply_n") || 0;
  if (n >= 30) return { error: "busy", message: "신청이 많아요. 잠시 뒤 다시 보내 주세요." };
  store.cachePut("apply_n", n + 1, 600);
  var lines = [];
  var add = function (label, v, max) { v = t(v, max || 300); if (v) lines.push(label + ": " + v); };
  add("학교", d.school, 40); add("지역", d.area, 40); add("희망 과정", d.course, 120); add("지금 학습", d.now, 120);
  add("교재·진도", d.book, 200); add("상담 희망 내용", d.wish, 600); add("알게 된 경로", d.from, 60); add("소개해 주신 분", d.ref, 40);
  add("상담 방법", d.how, 20); add("가능 요일", d.days, 40); add("가능 시간", d.time, 60); add("지점", d.branch, 20);
  var today = kstDay_(0);
  return store.withLock(function () {
    var id = newId_();
    store.put("consults", id, { name: name, grade: grade, phone: phone, date: today, status: "wait", memo: "🌐 온라인 신청\n" + lines.join("\n"), src: "web", createdAt: Date.now(), updatedAt: Date.now() });
    return { ok: true };
  });
}

function asList_(obj) { var out = []; for (var k in obj) { var d = obj[k]; var o = {}; for (var x in d) o[x] = d[x]; o.id = k; out.push(o); } return out; }

function handle(store, req) {
  var op = req.op;
  if (op === "top") { var pl = studentPayload_(store, "__none__"); return { ok: true, month: pl.month, week: pl.week, updated: pl.updated, top: pl.top, topWeek: pl.topWeek }; }
  if (op === "apply") return applyConsult_(store, req.data || {}); // 학부모 온라인 상담 신청(코드 없이)
  var g = guard_(store, req.code);
  if (g.error) return g;
  var who = g.who;

  if (op === "login") return { ok: true, role: who.role, id: who.id, name: who.name };

  if (op === "student") {
    if (who.role !== "student") return { error: "not_student", message: "학생 코드가 아니에요." };
    return { ok: true, data: studentPayload_(store, who.id) };
  }
  if (op === "file") {
    var fid = String(req.id || "");
    if (who.role === "student" && !studentOwnsFile_(store, who.id, fid)) return { error: "forbidden", message: "볼 수 없는 파일이에요." };
    var f = store.getFile(fid);
    if (!f) return { error: "not_found", message: "파일을 찾을 수 없어요." };
    return { ok: true, type: f.type, b64: f.b64 };
  }

  if (op === "s_upload") {
    if (who.role !== "student") return { error: "forbidden", message: "학생 코드로 올려 주세요." };
    var sb = String(req.b64 || "");
    if (!sb) return { error: "empty", message: "사진이 비어 있어요." };
    if (sb.length > 5 * 1024 * 1024) return { error: "too_big", message: "사진이 너무 커요." };
    var sname = (who.name || "학생") + "_숙제_" + kstDay_(0) + ".jpg";
    return { ok: true, id: store.saveFile(sname, "image/jpeg", sb, "sid:" + who.id) };
  }
  /* ---- 정답 파일 글씨 읽기 (선생님) ---- */
  if (op === "ocr") {
    if (who.role !== "owner" && who.role !== "teacher") return { error: "forbidden", message: "선생님만 쓸 수 있어요." };
    var ob = String(req.b64 || ""); if (!ob) return { error: "empty", message: "파일이 비어 있어요." };
    if (ob.length > 11 * 1024 * 1024) return { error: "too_big", message: "파일이 너무 커서 글씨를 읽지 못해요." };
    if (!store.ocr) return { error: "no_ocr", message: "글씨 읽기를 쓸 수 없어요." };
    try { return { ok: true, text: String(store.ocr(ob, String(req.type || "image/jpeg")) || "").slice(0, 20000) }; }
    catch (err) { var em = String(err && err.message || err);
      if (em.indexOf("NO_DRIVE") >= 0) return { error: "need_drive", message: "Apps Script에 'Drive API' 서비스를 추가해 주세요." };
      return { error: "ocr_fail", message: "글씨를 읽지 못했어요: " + em.slice(0, 120) }; }
  }

  /* ---- 선생님께 메모 (학생이 쓰기) ---- */
  if (op === "msg_send") {
    if (who.role !== "student") return { error: "forbidden", message: "학생 코드로 써 주세요." };
    var mt = String(req.text || "").trim();
    if (!mt) return { error: "empty", message: "내용을 써 주세요." };
    if (mt.length > 1000) return { error: "too_long", message: "1000자까지 쓸 수 있어요." };
    return store.withLock(function () {
      var mine = asList_(store.getAll("s_msg")).filter(function (m) { return m.sid === who.id && m.from === "student" && m.date === kstDay_(0); });
      if (mine.length >= 30) return { error: "too_many", message: "오늘은 메모를 너무 많이 보냈어요. 내일 다시 써 주세요." };
      var md = { sid: who.id, date: kstDay_(0), at: Date.now(), createdAt: Date.now(), from: "student", text: mt, read: false, updatedAt: Date.now() };
      var mid = newId_(); store.put("s_msg", mid, md);
      return { ok: true, item: { id: mid, date: md.date, at: md.at, createdAt: md.createdAt, from: "student", text: mt, read: false } };
    });
  }

  /* ---- 오답 노트 (학생은 풀기만, 넣기는 선생님) ---- */
  if (op === "wrong_try") {
    if (who.role !== "student") return { error: "forbidden", message: "학생 코드로 풀어 주세요." };
    var given = req.ans; if (typeof given !== "object" || given === null) given = { 0: given };
    return store.withLock(function () {
      var all = store.getAll("s_wrong"), id = String(req.id || ""), d = all[id];
      if (!d || d.sid !== who.id) return { error: "not_found", message: "오답을 찾을 수 없어요." };
      if (d.self) { // 정답 그림을 보고 스스로 채점하는 오답
        var tday = kstDay_(0);
        if (req.peek) { d.tries = (d.tries || 0) + 1; d.lastTry = tday; d.peekAt = tday; d.updatedAt = Date.now(); store.put("s_wrong", id, d);
          return { ok: true, sol: wrongFiles_(d.sol), solText: String(d.solText || ""), item: (function () { var o = wrongOut_(d); o.id = id; return o; })() }; }
        if (d.peekAt !== tday) return { error: "peek_first", message: "먼저 '정답 보기'를 눌러 정답을 확인해 주세요." };
        var sOk = !!req.selfOk, sWas = !!d.cleared, sb2 = wrongSubs_(d, 1)[0], sSame = false;
        if (sOk) { if (!sb2.done) { if (sb2.d === tday) sSame = true; else { sb2.c = (sb2.c || 0) + 1; sb2.d = tday; if (sb2.c >= WRONG_CLEAR_N) { sb2.done = true; sb2.at = tday; } } } }
        else sb2.m = (sb2.m || 0) + 1;
        d.sub = [sb2]; d.clears = sb2.c || 0; d.lastAns = sOk ? "스스로 ⭕" : "스스로 ❌";
        if (sb2.done && !d.cleared) { d.cleared = true; d.clearedAt = tday; }
        d.updatedAt = Date.now(); store.put("s_wrong", id, d);
        var so = wrongOut_(d); so.id = id;
        return { ok: true, results: [{ i: 0, l: "", mine: sOk ? "맞았어요" : "틀렸어요", ok: sOk, answer: "", done: !!sb2.done, c: sb2.c || 0, same: sSame }], correct: sOk, nowCleared: !sWas && !!d.cleared, sol: [], solText: "", item: so };
      }
      var parts = parseAns_(d.answer), subs = wrongSubs_(d, parts.length), today = kstDay_(0), was = !!d.cleared, res = [], any = false;
      for (var i = 0; i < parts.length; i++) {
        if (!(i in given) && !(String(i) in given)) continue;
        var v = String(given[i] == null ? "" : given[i]).trim(); if (!v) continue;
        any = true; var ok = ansMatch_(v, parts[i].a), sb = subs[i], same = false;
        if (ok) { if (!sb.done) { if (sb.d === today) same = true; // 같은 날은 한 번만 셈 (다른 날 2번 맞혀야 클리어)
            else { sb.c = (sb.c || 0) + 1; sb.d = today; if (sb.c >= WRONG_CLEAR_N) { sb.done = true; sb.at = today; } } } }
        else { sb.m = (sb.m || 0) + 1; }
        res.push({ i: i, l: parts[i].l, mine: v, ok: ok, answer: parts[i].a, done: !!sb.done, c: sb.c || 0, same: same });
      }
      if (!any) return { error: "empty", message: "답을 먼저 써 주세요." };
      d.sub = subs; d.tries = (d.tries || 0) + 1; d.lastTry = today;
      d.lastAns = res.map(function (r) { return (parts.length > 1 ? r.l + ")" : "") + r.mine; }).join(" ").slice(0, 80);
      d.clears = Math.min.apply(null, subs.map(function (x) { return x.c || 0; }));
      if (subs.every(function (x) { return x.done; }) && !d.cleared) { d.cleared = true; d.clearedAt = today; }
      d.updatedAt = Date.now(); store.put("s_wrong", id, d);
      var o = wrongOut_(d); o.id = id;
      return { ok: true, results: res, correct: res.every(function (r) { return r.ok; }), nowCleared: !was && !!d.cleared, sol: wrongFiles_(d.sol), solText: String(d.solText || ""), item: o };
    });
  }

  if (op === "submit") {
    if (who.role !== "student") return { error: "forbidden", message: "학생 코드로 올려 주세요." };
    var kind = req.kind === "fix" ? "fix" : "hw";
    var ids = (req.ids || []).map(String).filter(function (x) { return x; }).slice(0, 12);
    if (!ids.length) return { error: "empty", message: "사진을 한 장 이상 골라 주세요." };
    for (var q = 0; q < ids.length; q++) if (store.fileDesc(ids[q]) !== "sid:" + who.id) return { error: "forbidden", message: "사진을 다시 올려 주세요." };
    var date = String(req.date || kstDay_(0));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "bad_date", message: "날짜가 잘못됐어요." };
    return store.withLock(function () {
      var rid = date + "_" + who.id, rec = store.getAll("records")[rid];
      if (kind === "hw" && (date < kstDay_(-3) || date > kstDay_(0))) return { error: "bad_date", message: "최근 3일 숙제만 올릴 수 있어요." };
      if (kind === "fix" && !(rec && (rec.status === "fix" || rec.status === "fixed"))) return { error: "no_fix", message: "오답 정리할 숙제가 없어요." };
      rec = rec || { date: date, sid: who.id, status: "none", memo: "", stamps: {} };
      rec.stamps = rec.stamps || {}; rec.subs = rec.subs || [];
      var now = Date.now();
      rec.subs.push({ at: now, kind: kind, files: ids, note: String(req.note || "").slice(0, 300) });
      if (kind === "hw" && (rec.status === "none" || !rec.status)) { rec.status = "sub"; rec.stamps.sub = now; }
      if (kind === "fix" && rec.status === "fix") { rec.status = "fixed"; rec.stamps.fixed = now; }
      rec.updatedAt = now;
      store.put("records", rid, rec);
      return { ok: true, status: rec.status, date: date };
    });
  }

  if (who.role === "student") return { error: "forbidden", message: "선생님 코드로 들어와 주세요." };

  if (op === "load") {
    var from = kstDay_(-70);
    var out = { ok: true, me: { role: who.role, id: who.id, name: who.name } };
    out.students = asList_(store.getAll("students"));
    out.records = asList_(store.getAll("records")).filter(function (r) { return r.date && r.date >= from; });
    out.classes = asList_(store.getAll("classes"));
    out.notices = asList_(store.getAll("notices")).filter(function (n) { return n.date && n.date >= from; });
    out.tests = asList_(store.getAll("tests"));
    out.materials = asList_(store.getAll("materials"));
    out.teachers = asList_(store.getAll("teachers")).map(function (t) { var o = { id: t.id, name: t.name, order: t.order }; if (who.role === "owner") o.code = t.code; return o; });
    out.data = {};
    allCols_(store).forEach(function (c) { if (c === "qbank") return; if (c === "consults" && who.role !== "owner") return; out.data[c] = out[c] || asList_(store.getAll(c)); });
    return out;
  }

  /* ===== 문제창고 · 시험지 ===== */
  if (op === "bank_put") {
    if (who.role !== "owner") return { error: "forbidden", message: "원장님만 문제창고를 올릴 수 있어요." };
    var tag = String(req.tag || ""), unit = Number(req.unit) || 0;
    if (!/^[A-Za-z0-9]{2,12}$/.test(tag) || !unit) return { error: "bad_bank", message: "문제창고 파일이 아니에요." };
    var bb64 = String(req.b64 || "");
    if (!bb64 || bb64.length > 30 * 1024 * 1024) return { error: "too_big", message: "파일이 너무 커요." };
    var bkey = tag + "-u" + unit, metas = (req.items || []).map(function (x) { return { id: String(x.id), p: x.p, s: String(x.s || ""), l: String(x.l || ""), at: String(x.at || "").slice(0, 120) }; });
    var bfid = store.saveFile("문제창고_" + bkey + ".json", "application/json", bb64, "bank");
    return store.withLock(function () {
      var old = store.getAll("qbank")[bkey]; if (old && old.fid && old.fid !== bfid && store.trashFile) store.trashFile(old.fid);
      var row = { tag: tag, book: String(req.book || ""), unit: unit, uname: String(req.uname || ""), fid: bfid, n: metas.length, items: metas, by: who.id };
      row.updatedAt = Date.now(); store.put("qbank", bkey, row);
      return { ok: true, id: bkey, n: metas.length };
    });
  }
  if (op === "bank_list") {
    if (who.role === "student") return { error: "forbidden", message: "선생님 코드로 들어와 주세요." };
    return { ok: true, banks: asList_(store.getAll("qbank")).map(function (b) { return { id: b.id, tag: b.tag, book: b.book, unit: b.unit, uname: b.uname, n: b.n, items: b.items }; }) };
  }
  if (op === "bank_imgs") {
    if (who.role === "student") return { error: "forbidden", message: "선생님 코드로 들어와 주세요." };
    var bk = store.getAll("qbank")[String(req.key || "")];
    if (!bk) return { error: "not_found", message: "문제창고를 찾을 수 없어요. 다시 올려 주세요." };
    var pack = bankPack_(store, bk.fid); if (!pack) return { error: "not_found", message: "문제창고 파일을 열 수 없어요." };
    var want = {}; (req.ids || []).forEach(function (i) { want[String(i)] = 1; });
    var imgs = {}; pack.items.forEach(function (x) { if (want[x.id]) imgs[x.id] = { q: req.noQ ? "" : x.q, a: req.noA ? "" : x.a }; });
    return { ok: true, imgs: imgs };
  }
  if (op === "exam_grade") {
    if (who.role === "student") return { error: "forbidden", message: "선생님 코드로 들어와 주세요." };
    var ex = store.getAll("exams")[String(req.exam || "")], gsid = String(req.sid || "");
    if (!ex) return { error: "not_found", message: "시험지를 찾을 수 없어요." };
    if (!store.getAll("students")[gsid]) return { error: "not_found", message: "학생을 찾을 수 없어요." };
    var wl = (req.wrong || []).filter(function (w) { var n = Number(w.n); return n >= 1 && n <= (ex.items || []).length; });
    var packs = {}, made = [], gday = kstDay_(0);
    var banks = store.getAll("qbank");
    var news = wl.map(function (w) {
      var it = ex.items[Number(w.n) - 1], key = it.k;
      if (!packs[key]) { var b = banks[key]; packs[key] = b ? (bankPack_(store, b.fid) || { items: [] }) : { items: [] }; }
      var px = null; packs[key].items.forEach(function (x) { if (x.id === it.id) px = x; });
      var qf = px && px.q ? store.saveFile("오답_" + it.id + ".jpg", "image/jpeg", px.q, "sid:" + gsid) : "";
      var af = px && px.a ? store.saveFile("정답_" + it.id + ".jpg", "image/jpeg", px.a, "sol:" + gsid) : "";
      return { sid: gsid, date: gday, title: (ex.book || "") + " · " + it.p + "쪽 " + (it.s || "") + " " + it.l, answer: "", self: true,
        q: qf ? [{ id: qf, t: "image/jpeg" }] : [], sol: af ? [{ id: af, t: "image/jpeg" }] : [], memo: "", text: "", solText: "",
        mark: w.mark === "tri" ? "tri" : "x", cause: String(w.cause || "").slice(0, 20), stuck: String(w.stuck || "").slice(0, 200),
        src: { exam: ex.code, n: Number(w.n), pid: it.id }, by: who.id };
    });
    return store.withLock(function () {
      var now = Date.now();
      news.forEach(function (d) { d.updatedAt = now; var nid3 = newId_(); store.put("s_wrong", nid3, d); made.push(nid3); });
      var rid2 = String(req.exam) + "_" + gsid;
      store.put("exam_res", rid2, { exam: String(req.exam), code: ex.code, sid: gsid, date: gday, total: (ex.items || []).length,
        wrong: wl.map(function (w) { return Number(w.n); }), marks: wl.map(function (w) { return w.mark === "tri" ? "tri" : "x"; }),
        causes: wl.map(function (w) { return String(w.cause || ""); }), wrongIds: made, by: who.id, updatedAt: now });
      return { ok: true, made: made.length, ids: made };
    });
  }

  if (op === "addMany") {
    var mcol = String(req.col || ""), items = req.items || [];
    if (!validCol_(mcol)) return { error: "bad_col", message: "알 수 없는 저장 위치예요." };
    if ((OWNER_ONLY[mcol] && who.role !== "owner") || mcol === "students" || mcol === "teachers") return { error: "forbidden", message: "여기에는 한꺼번에 저장할 수 없어요." };
    if (!items.length || items.length > 80) return { error: "bad_items", message: "한 번에 80개까지 저장할 수 있어요." };
    return store.withLock(function () {
      var ids = [], datas = [], now = Date.now();
      for (var q = 0; q < items.length; q++) { var d = items[q] && typeof items[q] === "object" ? items[q] : {}; d.updatedAt = now;
        var nid2 = newId_(); store.put(mcol, nid2, d); ids.push(nid2); datas.push(d); }
      return { ok: true, ids: ids, datas: datas };
    });
  }

  if (op === "set" || op === "update" || op === "delete" || op === "add") {
    var col = String(req.col || "");
    if (!validCol_(col)) return { error: "bad_col", message: "알 수 없는 저장 위치예요." };
    if (OWNER_ONLY[col] && who.role !== "owner") return { error: "forbidden", message: "원장님만 바꿀 수 있어요." };
    return store.withLock(function () {
      var id = op === "add" ? newId_() : String(req.id || "");
      if (!/^[A-Za-z0-9_\-.:~@+]{1,200}$/.test(id)) return { error: "bad_id", message: "잘못된 항목이에요." };
      if (op === "delete") { store.del(col, id); return { ok: true, id: id }; }
      var data = req.data && typeof req.data === "object" ? req.data : {};
      if (op === "update") { var cur = store.getAll(col)[id] || {}; for (var k in data) cur[k] = data[k]; data = cur; }
      if (op === "set" && col === "records") { var old = store.getAll(col)[id]; if (old && old.subs && !data.subs) data.subs = old.subs; }
      if (col === "teachers" || col === "students") { // 코드 중복 방지
        var c = normCode_(data.code);
        if (c) {
          if (c === normCode_(store.ownerCode())) return { error: "dup_code", message: "이미 쓰는 코드예요." };
          var pools = [store.getAll("teachers"), store.getAll("students")];
          for (var p = 0; p < 2; p++) for (var x in pools[p]) {
            if ((p === 0 ? col === "teachers" : col === "students") && x === id) continue;
            if (p === 1 && pools[p][x].active === false) continue;
            if (normCode_(pools[p][x].code) === c) return { error: "dup_code", message: "이미 쓰는 코드예요." };
          }
        }
      }
      data.updatedAt = Date.now();
      store.put(col, id, data);
      return { ok: true, id: id, data: data };
    });
  }

  if (op === "upload") {
    var type = req.type === "application/pdf" ? "application/pdf" : "image/jpeg";
    var b64 = String(req.b64 || "");
    if (!b64) return { error: "empty", message: "파일이 비어 있어요." };
    if (b64.length > 14 * 1024 * 1024) return { error: "too_big", message: "파일이 너무 커요 (10MB까지)." };
    var nid = store.saveFile(String(req.name || "file").slice(0, 120), type, b64);
    return { ok: true, id: nid };
  }

  if (op === "import") {
    if (who.role !== "owner") return { error: "forbidden", message: "원장님만 할 수 있어요." };
    var dataIn = req.data || {}, n = 0;
    return store.withLock(function () {
      for (var cc in dataIn) { if (!validCol_(cc)) continue;
        var rows = dataIn[cc]; for (var rid in rows) { store.put(cc, rid, rows[rid]); n++; } }
      store.flush && store.flush();
      return { ok: true, count: n };
    });
  }
  return { error: "bad_op", message: "알 수 없는 요청이에요." };
}

function bankPack_(store, fid) { var txt = store.readText ? store.readText(fid) : null; if (!txt) return null; try { return JSON.parse(txt); } catch (e) { return null; } }

var WRONG_CLEAR_N = 2; // 다른 날 2번 맞히면 클리어(오답 목록에서 사라짐) — 같은 날 여러 번 맞혀도 1번으로 셈
function wrongFiles_(x) { return (x || []).map(function (f) { return typeof f === "string" ? { id: f, t: "image/jpeg" } : { id: f.id, t: f.type || f.t || "image/jpeg", n: f.name || f.n || "" }; }); }
function wrongQ_(d) { var q = wrongFiles_(d.q); if (!q.length && d.photo) q = [{ id: d.photo, t: "image/jpeg" }]; return q; }
function parseAns_(txt) { // "1) 36\n2) 12" 또는 "36" → [{l:"1", a:"36"}, ...]
  var lines = String(txt || "").split(/\n+/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
  if (lines.length === 1 && !/^\(?\d{1,3}\s*[.)번:]/.test(lines[0])) return [{ l: "", a: lines[0] }];
  return lines.map(function (x, k) { var m = x.match(/^\(?(\d{1,3})\s*[.)번:]\s*(.+)$/); return m ? { l: m[1], a: m[2].trim() } : { l: String(k + 1), a: x }; });
}
function wrongSubs_(d, n) { var s = (d.sub || []).slice(0, n); while (s.length < n) s.push({ c: 0, done: false });
  if (n === 1 && !(d.sub && d.sub.length) && d.clears) { s[0].c = d.clears; s[0].done = !!d.cleared; } return s; }
function wrongOut_(d) { var parts = parseAns_(d.answer), subs = wrongSubs_(d, parts.length);
  return { id: d.id, date: d.date, title: d.title || "", memo: d.memo || "", text: String(d.text || ""), q: wrongQ_(d), hasSol: !!((d.sol && d.sol.length) || String(d.solText || "").trim()),
  subs: parts.map(function (p, i) { return { l: p.l, c: subs[i].c || 0, done: !!subs[i].done, d: subs[i].d || "" }; }),
  clears: d.clears || 0, need: WRONG_CLEAR_N, cleared: !!d.cleared, clearedAt: d.clearedAt || "", tries: d.tries || 0, cause: d.cause || "", mark: d.mark || "", self: !!d.self }; }
function normAns_(x) { return String(x == null ? "" : x).replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
  .replace(/\s+/g, "").replace(/[.,]$/,"").replace(/(번|개|cm|mm|m|km|kg|g|L|mL|원|명|장|쪽|살|시간|분|초|도|°)$/i, "").toLowerCase(); }
function numOf_(t) { t = String(t).replace(/,/g, ""); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; } // 분수는 그대로 비교(약분 안 한 답은 틀림)
function ansMatch_(got, ans) { var g = normAns_(got); if (!g) return false;
  return String(ans).split(/\s*\|\s*|\s*\/\/\s*/).some(function (a) { var n = normAns_(a); if (!n) return false; if (n === g) return true;
    var x = numOf_(n), y = numOf_(g); return !isNaN(x) && !isNaN(y) && Math.abs(x - y) < 1e-9; }); }
function gradeKey_(g) { // "4학년", "1학년 (2학년 수업)" → 수업 듣는 학년, "중2" → 중2
  g = String(g || ""); var m = g.match(/\(\s*(중|고)?\s*(\d)\s*학년\s*수업\s*\)/) || g.match(/(중|고)\s*(\d)/) || g.match(/()(\d)\s*학년/);
  return m ? (m[1] || "") + m[2] + (m[1] ? "" : "학년") : g.trim(); }
function studentOwnsFile_(store, sid, fid) {
  if (store.fileDesc && store.fileDesc(fid) === "sid:" + sid) return true;
  var w = store.getAll("s_wrong"); for (var c in w) { var x = w[c]; if (x.sid !== sid) continue;
    if (wrongQ_(x).some(function (f) { return f.id === fid; })) return true;
    if ((x.tries || 0) > 0 && wrongFiles_(x.sol).some(function (f) { return f.id === fid; })) return true; } // 풀이는 답을 한 번 쓴 뒤에만
  var t = store.getAll("tests"), m = store.getAll("materials");
  for (var a in t) if (t[a].sid === sid && (t[a].photos || []).indexOf(fid) >= 0) return true;
  for (var b in m) if (m[b].sid === sid) { var fs = m[b].files || []; for (var i = 0; i < fs.length; i++) if (fs[i] && fs[i].id === fid) return true; }
  return false;
}

function board_(students, records, inPeriod) {
  var pts = {}, done = {};
  records.forEach(function (r) { if (!r.date || !inPeriod(r.date)) return;
    var p = r.status === "done" ? 3 : (r.status === "sub" || r.status === "fix" || r.status === "fixed") ? 1 : 0;
    pts[r.sid] = (pts[r.sid] || 0) + p; if (r.status === "done") done[r.sid] = (done[r.sid] || 0) + 1; });
  var rows = students.map(function (s) { return { s: s, points: pts[s.id] || 0, done: done[s.id] || 0 }; })
    .sort(function (a, b) { return b.points - a.points || b.done - a.done || String(a.s.name).localeCompare(String(b.s.name), "ko"); });
  var rank = 0, prev = null; rows.forEach(function (r, i) { if (r.points !== prev) { rank = i + 1; prev = r.points; } r.rank = r.points > 0 ? rank : null; });
  var top = rows.filter(function (r) { return r.rank && r.rank <= 10; }).slice(0, 12).map(function (r) { return { rank: r.rank, name: r.s.name, grade: r.s.grade || "", points: r.points, done: r.done }; });
  var by = {}; rows.forEach(function (r) { by[r.s.id] = r; });
  return { top: top, by: by };
}

function studentPayload_(store, sid) {
  var today = kstDay_(0), month = today.slice(0, 7);
  var dow = kstNow_().getUTCDay(), week = kstDay_(-((dow + 6) % 7)), from = kstDay_(-35);
  var students = asList_(store.getAll("students")).filter(function (s) { return s.active !== false; });
  var records = asList_(store.getAll("records")).filter(function (r) { return r.date && r.date <= today && r.date >= kstDay_(-40); });
  var classes = store.getAll("classes");
  var M = board_(students, records, function (d) { return d.slice(0, 7) === month; });
  var W = board_(students, records, function (d) { return d >= week; });
  var s = store.getAll("students")[sid] || {}; s.id = sid;
  var m = M.by[sid] || { points: 0, done: 0, rank: null }, w = W.by[sid] || { points: 0, rank: null };
  var byDate = function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0); };
  var className = function (id) { return classes[id] ? classes[id].name || "" : ""; };
  var notices = asList_(store.getAll("notices")).filter(function (n) { return n.date && n.date >= kstDay_(-14) && n.date <= kstDay_(7) && (n.text || n.lesson) && (n.classId === "all" || (s.classId && n.classId === s.classId)); })
    .sort(byDate).slice(0, 10).map(function (n) { return { date: n.date, text: n.text, lesson: n.lesson || "", cls: n.classId === "all" ? "전체" : className(n.classId) }; });
  var allStu = store.getAll("students"), allTests = asList_(store.getAll("tests"));
  var myG = gradeKey_(s.grade), groups = {};
  allTests.forEach(function (x) { var st = allStu[x.sid]; if (!st || !x.date || x.score === "" || x.score == null || isNaN(Number(x.score))) return;
    var k = String(x.title || "") + "|" + x.date + "|" + gradeKey_(st.grade); (groups[k] = groups[k] || []).push(x); });
  var statOf = function (t) { // 같은 날·같은 시험·같은 학년 결과 (1등과 나만 이름, 나머지는 ㅇㅇㅇ)
    var g = groups[String(t.title || "") + "|" + t.date + "|" + myG]; if (!g || g.length < 2 || !myG) return null;
    var pc = function (x) { var tt = Number(x.total) || 0; return tt > 0 ? Number(x.score) / tt * 100 : Number(x.score); };
    var arr = g.slice().sort(function (a, b) { return pc(b) - pc(a); }), top = pc(arr[0]), sum = 0, rank = null, list = [];
    for (var i = 0; i < arr.length; i++) { var x = arr[i], r = 1; for (var j = 0; j < i; j++) if (pc(arr[j]) > pc(x)) r++;
      var me = x.sid === sid, first = pc(x) === top; if (me && rank === null) rank = r; sum += pc(x);
      if (i < 80 || me) list.push({ nm: (me || first) ? ((allStu[x.sid] || {}).name || "") : "ㅇㅇㅇ", sc: Number(x.score), tot: Number(x.total) || 0, r: r, me: me, top: first }); }
    var tot0 = Number(arr[0].total) || 0, same = arr.every(function (x) { return (Number(x.total) || 0) === tot0; });
    var avgP = sum / arr.length;
    return { g: myG, n: arr.length, rank: rank, avg: same && tot0 ? Math.round(avgP * tot0 / 100 * 10) / 10 : Math.round(avgP * 10) / 10, max: same ? Number(arr[0].score) : Math.round(top * 10) / 10, tot: same ? tot0 : 100, list: list };
  };
  var tests = allTests.filter(function (t) { return t.sid === sid && t.date; }).sort(byDate).slice(0, 300)
    .map(function (t) { return { date: t.date, title: t.title || "", score: t.score == null ? "" : t.score, total: Number(t.total) || 0, memo: t.memo || "", stat: statOf(t),
      photos: (t.photos || []).filter(function (x) { return typeof x === "string"; }).map(function (x) { return { id: x, t: "image/jpeg" }; }) }; });
  var mats = asList_(store.getAll("materials")).filter(function (x) { return x.sid === sid && x.date; }).sort(byDate).slice(0, 600)
    .map(function (x) { return { date: x.date, title: x.title || "", memo: x.memo || "",
      files: (x.files || []).filter(function (f) { return f && f.id; }).map(function (f) { return { id: f.id, t: f.type === "application/pdf" ? "application/pdf" : "image/jpeg", n: f.name || "" }; }) }; });
  var homework = records.filter(function (r) { return r.sid === sid && r.date >= from && ((r.status && r.status !== "skip") || r.att); })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (r) { return { date: r.date, status: r.status, memo: r.memo || "", att: Number(r.att) || 0, prog: r.prog || "",
      subs: (r.subs || []).map(function (x) { return { at: x.at, kind: x.kind, files: x.files || [], note: x.note || "" }; }) }; });
  var extra = {};
  // 교재 진도 (목차 + 내 체크)
  var bookAll = store.getAll("books"), books = asList_(store.getAll("s_prog")).filter(function (g) { return g.sid === sid && g.bookId && bookAll[g.bookId]; })
    .map(function (g) { var b = bookAll[g.bookId]; return { id: g.bookId, name: b.name || "", toc: (b.toc || []).map(function (t) { return { id: t.id, u: t.u || "", n: t.n || "", p: t.p || "" }; }), marks: g.marks || {}, order: b.order || 0 }; })
    .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  allCols_(store).forEach(function (c) { if (c.indexOf("s_") !== 0 || c === "s_wrong" || c === "s_prog") return;
    extra[c] = asList_(store.getAll(c)).filter(function (d) { return d.sid === sid; }).sort(byDate).slice(0, 100)
      .map(function (d) { var o = {}; for (var k in d) if (k !== "by" && k !== "sid") o[k] = d[k]; return o; }); });
  var wrong = asList_(store.getAll("s_wrong")).filter(function (d) { return d.sid === sid && (wrongQ_(d).length || String(d.text || "").trim()) && (String(d.answer || "").trim() || d.self); }).sort(byDate).slice(0, 800).map(wrongOut_);
  // 달력용 지난 기록 (약 7달)
  var hFrom = kstDay_(-210);
  var history = {
    homework: asList_(store.getAll("records")).filter(function (r) { return r.sid === sid && r.date && r.date >= hFrom && r.date <= today && ((r.status && r.status !== "skip") || r.att || r.memo || r.prog); })
      .map(function (r) { return { date: r.date, status: r.status === "skip" || r.status === "none" && !r.stamps ? "" : r.status, memo: r.memo || "", att: Number(r.att) || 0, prog: r.prog || "" }; }),
    notices: asList_(store.getAll("notices")).filter(function (n) { return n.date && n.date >= hFrom && n.date <= kstDay_(7) && (n.text || n.lesson) && (n.classId === "all" || (s.classId && n.classId === s.classId)); })
      .map(function (n) { return { date: n.date, text: n.text || "", lesson: n.lesson || "", cls: n.classId === "all" ? "전체" : className(n.classId) }; })
  };
  var t = kstNow_().toISOString();
  return { month: month, week: week, updated: t.slice(0, 10) + " " + t.slice(11, 16), top: M.top, topWeek: W.top,
    me: { name: s.name || "", grade: s.grade || "", className: className(s.classId), points: m.points, done: m.done, rank: m.rank,
      weekPoints: w.points, weekRank: w.rank, notices: notices, homework: homework, tests: tests, materials: mats, wrong: wrong, history: history, books: books, extra: extra, fees: extra.s_fees || [] } };
}

/* ===== 구글 시트·드라이브 연결 부분 ===== */
var VIEW_COLS = {
  students: [["name", "이름"], ["grade", "학년"], ["classId", "반ID"], ["code", "코드"], ["active", "사용"]],
  records: [["date", "날짜"], ["sid", "학생ID"], ["status", "상태"], ["memo", "피드백"], ["att", "수업태도(별)"], ["prog", "진도"]],
  classes: [["name", "반 이름"], ["teacherId", "담당"]],
  notices: [["date", "날짜"], ["classId", "반ID"], ["text", "공지"], ["lesson", "학습내용"]],
  tests: [["date", "날짜"], ["sid", "학생ID"], ["title", "시험"], ["score", "점수"], ["total", "만점"], ["memo", "코멘트"]],
  materials: [["date", "날짜"], ["sid", "학생ID"], ["title", "자료"], ["memo", "설명"]],
  teachers: [["name", "이름"], ["code", "코드"]],
  s_wrong: [["date", "날짜"], ["sid", "학생ID"], ["title", "문제"], ["answer", "정답"], ["clears", "맞힌 횟수"], ["cleared", "클리어"], ["clearedAt", "클리어 날"], ["mark", "결과"], ["cause", "원인"], ["stuck", "막힌 지점"]],
  qbank: [["book", "교재"], ["unit", "단원"], ["uname", "단원 이름"], ["n", "문제 수"]],
  exams: [["date", "날짜"], ["code", "시험지 코드"], ["title", "제목"], ["book", "교재"], ["n", "문제 수"]],
  exam_res: [["date", "날짜"], ["code", "시험지 코드"], ["sid", "학생ID"], ["total", "문제 수"], ["wrong", "틀린 번호"], ["causes", "원인"]],
  books: [["name", "교재"], ["n", "목차 수"]],
  s_prog: [["bookId", "교재ID"], ["sid", "학생ID"], ["done", "마친 목차"]],
  s_msg: [["date", "날짜"], ["sid", "학생ID"], ["from", "보낸 사람"], ["text", "내용"], ["read", "읽음"]],
  s_fees: [["date", "안내일"], ["sid", "학생ID"], ["title", "항목"], ["amount", "금액"], ["paid", "완납"], ["paidAt", "완납일"], ["memo", "메모"]]
};
var SHEET_NAMES = { students: "학생", records: "숙제기록", classes: "반", notices: "숙제공지", tests: "테스트", materials: "자료", teachers: "선생님", s_fees: "교재비", s_wrong: "오답노트", qbank: "문제창고", exams: "시험지", exam_res: "시험결과", books: "교재목차", s_prog: "교재진도", s_msg: "학생메모" };
function viewCols_(col) { return VIEW_COLS[col] || [["date", "날짜"], ["sid", "학생ID"], ["title", "제목"], ["memo", "메모"]]; }
function hasStudentName_(col) { return col === "records" || col === "tests" || col === "materials" || col === "exam_res" || col.indexOf("s_") === 0; }
var STATUS_KO = { none: "미제출", sub: "제출(피드백 대기)", fix: "오답 정리 중", fixed: "확인 대기", done: "완료", skip: "숙제 없음" };

function makeStore_() {
  var ss = sheetFile_();
  var memo = {}, rowsOf = {}, headChecked = {};
  function sheet(col) {
    var name = SHEET_NAMES[col] || col;
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      var head = ["id", "수정시각", "data(지우지 마세요)"].concat(viewCols_(col).map(function (c) { return c[1]; }));
      if (hasStudentName_(col)) head.push("학생 이름");
      sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
      sh.setFrozenRows(1); sh.setColumnWidth(3, 60);
    } else if (!headChecked[col]) {
      headChecked[col] = true;
      var want = ["id", "수정시각", "data(지우지 마세요)"].concat(viewCols_(col).map(function (c) { return c[1]; }));
      if (hasStudentName_(col)) want.push("학생 이름");
      var have = sh.getRange(1, 1, 1, want.length).getValues()[0];
      if (have.join("|") !== want.join("|")) sh.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight("bold");
    }
    return sh;
  }
  function load(col) {
    if (memo[col]) return memo[col];
    var sh = sheet(col), n = sh.getLastRow(), out = {}, rows = {};
    if (n > 1) {
      var v = sh.getRange(2, 1, n - 1, 3).getValues();
      for (var i = 0; i < v.length; i++) { var id = String(v[i][0] || ""); if (!id) continue;
        try { out[id] = JSON.parse(v[i][2] || "{}"); rows[id] = i + 2; } catch (e) {} }
    }
    memo[col] = out; rowsOf[col] = rows; return out;
  }
  function rowValues(col, id, data) {
    var r = [id, new Date(), JSON.stringify(data)];
    viewCols_(col).forEach(function (c) { var x = data[c[0]]; if (col === "records" && c[0] === "status") x = STATUS_KO[x] || x; if (c[0] === "paid") x = x ? "완납" : "미납"; if (c[0] === "paidAt" && x) x = new Date(x); r.push(x == null ? "" : (typeof x === "object" ? JSON.stringify(x) : x)); });
    if (hasStudentName_(col)) { var st = load("students")[data.sid]; r.push(st ? st.name : ""); }
    return r;
  }
  var store = {
    ownerCode: function () {
      var p = PropertiesService.getScriptProperties(), c = String(OWNER_CODE || "").replace(/\D/g, "");
      if (c.length === 4 && c !== "0000") { if (p.getProperty("OWNER_CODE") !== c) p.setProperty("OWNER_CODE", c); return c; }
      return p.getProperty("OWNER_CODE") || "";
    },
    listCols: function () {
      var rev = {}; for (var k in SHEET_NAMES) rev[SHEET_NAMES[k]] = k;
      return ss.getSheets().map(function (sh) { var n = sh.getName(); return rev[n] || n; });
    },
    getAll: function (col) { return load(col); },
    put: function (col, id, data) {
      var all = load(col), sh = sheet(col), row = rowsOf[col][id], vals = rowValues(col, id, data);
      if (row) sh.getRange(row, 1, 1, vals.length).setValues([vals]);
      else { sh.appendRow(vals); rowsOf[col][id] = sh.getLastRow(); }
      all[id] = data;
    },
    del: function (col, id) {
      var all = load(col), row = rowsOf[col][id];
      if (row) { sheet(col).deleteRow(row); delete memo[col]; delete rowsOf[col]; } else delete all[id];
    },
    saveFile: function (name, type, b64, desc) {
      var blob = Utilities.newBlob(Utilities.base64Decode(b64), type, name);
      var f = folder_().createFile(blob); if (desc) f.setDescription(desc);
      return f.getId();
    },
    readText: function (id) {
      try { var f = DriveApp.getFileById(id); var ps = f.getParents(), fid = folder_().getId(), ok = false;
        while (ps.hasNext()) if (ps.next().getId() === fid) ok = true;
        return ok ? f.getBlob().getDataAsString("UTF-8") : null; } catch (e) { return null; }
    },
    trashFile: function (id) { try { var f = DriveApp.getFileById(id); if (f.getDescription() === "bank") f.setTrashed(true); } catch (e) {} },
    fileDesc: function (id) {
      try { var f = DriveApp.getFileById(id); var ps = f.getParents(), fid = folder_().getId(), ok = false;
        while (ps.hasNext()) if (ps.next().getId() === fid) ok = true;
        return ok ? (f.getDescription() || "") : null; } catch (e) { return null; }
    },
    getFile: function (id) {
      try { var f = DriveApp.getFileById(id); var ps = f.getParents(), fid = folder_().getId(), ok = false;
        while (ps.hasNext()) if (ps.next().getId() === fid) ok = true;
        if (!ok) return null;
        var b = f.getBlob(); return { type: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) };
      } catch (e) { return null; }
    },
    ocr: function (b64, type) {
      if (typeof Drive === "undefined") throw new Error("NO_DRIVE");
      var blob = Utilities.newBlob(Utilities.base64Decode(b64), type, "정답읽기");
      var id;
      try { id = Drive.Files.create({ name: "정답읽기_임시", mimeType: "application/vnd.google-apps.document" }, blob, { ocrLanguage: "ko" }).id; }
      catch (e3) { id = Drive.Files.insert({ title: "정답읽기_임시" }, blob, { ocr: true, ocrLanguage: "ko" }).id; }
      try { return DocumentApp.openById(id).getBody().getText(); }
      finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e4) {} }
    },
    cacheGet: function (k) { var v = CacheService.getScriptCache().get(k); return v ? Number(v) : 0; },
    cachePut: function (k, v, sec) { CacheService.getScriptCache().put(k, String(v), sec); },
    sleep: function (ms) { Utilities.sleep(ms); },
    withLock: function (fn) { var l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } }
  };
  return store;
}

function sheetFile_() {
  var ss = null; try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (ss) return ss;
  var p = PropertiesService.getScriptProperties(), id = p.getProperty("SHEET_ID");
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  ss = SpreadsheetApp.create("수학날개 숙제체크");
  p.setProperty("SHEET_ID", ss.getId()); return ss;
}

function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty("FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder("수학날개 앱 파일 (지우지 마세요)");
  p.setProperty("FOLDER_ID", f.getId()); return f;
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doPost(e) {
  try { var req = JSON.parse(e.postData.contents || "{}"); return json_(handle(makeStore_(), req)); }
  catch (err) { return json_({ error: "server", message: "서버 오류: " + err }); }
}
var SERVER_VER = "2026-11-29b (시험지)";
function doGet() { return json_({ ok: true, app: "수학날개", ver: SERVER_VER, time: new Date().toISOString() }); }

/* 정답 글씨 읽기 권한 받기: 'Drive API' 서비스를 추가한 뒤 이 함수를 한 번 실행하세요 */
function setupOcr() {
  if (typeof Drive === "undefined") { Logger.log("왼쪽 '서비스 +' 에서 Drive API 를 먼저 추가해 주세요."); return; }
  var d = DocumentApp.create("권한 확인용 (지워도 돼요)"); DriveApp.getFileById(d.getId()).setTrashed(true);
  Logger.log("준비 완료! 이제 배포 → 배포 관리 → ✏️ → 새 버전 → 배포 를 눌러 주세요.");
}

/* 처음 한 번 실행: 시트와 폴더를 만들고 권한을 받습니다 */
function setup() {
  var s = makeStore_();
  COLS.forEach(function (c) { s.getAll(c); });
  folder_();
  Logger.log("준비 완료! 이제 배포 → 새 배포 를 눌러 주세요.");
}
