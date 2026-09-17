/* 부동산 보고서 웹앱 · 화면 동작
   자료는 supabase-loader.js 가 Supabase 에서 받아 APP_DATA 에 넣어 준다. */
(function () {
  "use strict";
  var CFG = window.APP_CONFIG, ORIG = window.APP_DATA, META = window.APP_META;
  var KEY = CFG.storage_key;
  var GAL = ["논문", "뉴스", "법령", "지표"];
  var rows = [];   // 화면이 쓰는 자료 (원본 + 내가 추가한 줄)
  var added = [];  // 내가 추가한 줄만
  var sortKey = "수집일", sortDir = -1;
  var todayFilter = "채택";   // 오늘 보고서에서 지금 보고 있는 상태 (카드를 눌러 바꾼다)
  var 기간 = {};              // 갈래마다 따로 두는 검색기간 {논문:{부터,까지}, ...}

  /* ---------- 공통 ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined && txt !== null) e.textContent = String(txt);
    return e;
  }
  function esc(s) { return String(s === undefined || s === null ? "" : s); }
  function days(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
  function num(n) { return Number(n || 0).toLocaleString("ko-KR"); }

  function isStale(r) {
    var lim = CFG.criteria.stale_days[r.갈래];
    if (!lim || !r.게재일) return false;
    return days(r.게재일, r.수집일) > lim;
  }
  function isTop(r) { return 탑저널of(r); }

  function load() {
    added = [];
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) added = JSON.parse(raw) || [];
    } catch (e) { added = []; }
    rows = ORIG.concat(added);
  }
  function save() {
    var info = $("#saveinfo");
    try {
      localStorage.setItem(KEY, JSON.stringify(added));
      if (info) info.textContent = "브라우저에 저장됨 · 내가 추가한 " + added.length + "줄";
    } catch (e) {
      if (info) info.textContent = "저장 안 됨 (브라우저 설정 확인)";
    }
  }

  /* ---------- 계산 ---------- */
  function onDate(d) { return rows.filter(function (r) { return r.수집일 === d; }); }
  function byStatus(list, s) { return list.filter(function (r) { return 상태of(r) === s; }); }
  function countBy(list, key) {
    var m = {};
    list.forEach(function (r) {
      var k = (key === "상태" ? 상태of(r) : r[key]) || "(빈칸)";
      m[k] = (m[k] || 0) + 1;
    });
    return m;
  }
  function dates() {
    var s = {};
    rows.forEach(function (r) { s[r.수집일] = 1; });
    return Object.keys(s).sort();
  }

  /* ---------- 갈래별 검색기간 ----------
     게재일(논문 게재일 · 기사 게재일 · 재결일 · 선고일)을 기준으로 거른다. */
  // 논문 · 재결 · 판례는 같은 기간을 쓴다 (부장님 지시). 뉴스 · 법령은 따로 둔다.
  var 한묶음 = ["논문"];

  function 오늘() {
    var d = new Date();
    return d.toISOString().slice(0, 10);
  }
  function 며칠전(n) {
    var d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }
  function 자료기간(gal) {
    // 그 갈래 자료가 실제로 언제부터 언제까지인지
    var ds = rows.filter(function (r) { return r.갈래 === gal && r.게재일; })
                 .map(function (r) { return r.게재일; })
                 .sort();
    return ds.length ? { 부터: ds[0], 까지: ds[ds.length - 1] } : null;
  }
  function 기본기간(gal) {
    // 현재일 기준 한 주. 뉴스도 같은 규칙이다(CLAUDE.md · 뉴스 유효기간 7일)
    return { 부터: 며칠전(6), 까지: 오늘(), 기본: true };
  }
  function 기간불러오기() {
    try { 기간 = JSON.parse(localStorage.getItem(KEY + "-period") || "{}"); }
    catch (e) { 기간 = {}; }
  }
  function 기본기간깔기() {
    // 처음 열 때 「현재일 기준 한 주」로 둔다.
    // 재결 · 판례는 논문과 같은 기간을 쓴다(부장님 지시). 그래서 논문 기간을 그대로 받는다.
    var 주 = 기본기간();
    GAL.forEach(function (gal) {
      if (기간[gal]) return;
      if (한묶음.indexOf(gal) >= 0) { 기간[gal] = 주; return; }
      기간[gal] = 주;
    });
    기간저장();
  }
  function 기간저장() {
    try { localStorage.setItem(KEY + "-period", JSON.stringify(기간)); } catch (e) {}
  }
  function 기간맞나(r) {
    var p = 기간[r.갈래];
    if (!p) return true;
    var d = r.게재일 || "";
    if (p.부터 && (!d || d < p.부터)) return false;
    if (p.까지 && (!d || d > p.까지)) return false;
    return true;
  }
  function 기간쓰기(gal, 값) {
    if (한묶음.indexOf(gal) >= 0) {
      한묶음.forEach(function (g) {
        if (값) 기간[g] = 값; else delete 기간[g];
      });
    } else {
      if (값) 기간[gal] = 값; else delete 기간[gal];
    }
    기간저장();
    renderToday();
  }

  function 기간바(gal) {
    var p = 기간[gal] || {};
    var 실제 = 자료기간(gal);
    var wrap = el("span", "periodbar");
    // summary 안에 있으므로 누를 때 접히지 않게 막는다
    ["click", "keydown"].forEach(function (ev) {
      wrap.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    wrap.appendChild(el("span", "plabel",
      "검색기간"));
    var f = document.createElement("input");
    f.type = "date";
    f.value = p.부터 || (실제 ? 실제.부터 : "");
    f.setAttribute("aria-label", gal + " 시작일");
    var t = document.createElement("input");
    t.type = "date";
    t.value = p.까지 || (실제 ? 실제.까지 : "");
    t.setAttribute("aria-label", gal + " 종료일");
    wrap.appendChild(f);
    wrap.appendChild(el("span", "tilde", "~"));
    wrap.appendChild(t);

    var 검색 = el("button", "btn small", "검색");
    검색.type = "button";
    검색.addEventListener("click", function () {
      if (!f.value && !t.value) 기간쓰기(gal, null);
      else 기간쓰기(gal, { 부터: f.value || "", 까지: t.value || "" });
    });
    wrap.appendChild(검색);

    var 한주 = el("button", "btn small ghost", "최근 1주");
    한주.type = "button";
    한주.title = "오늘부터 거꾸로 7일";
    한주.addEventListener("click", function () { 기간쓰기(gal, 기본기간(gal)); });
    wrap.appendChild(한주);

    var 지움 = el("button", "btn small ghost", "전체");
    지움.type = "button";
    지움.title = "기간을 지우고 자료 전체를 봅니다";
    지움.addEventListener("click", function () { 기간쓰기(gal, null); });
    wrap.appendChild(지움);

    if (실제) {
      wrap.appendChild(el("span", "prange",
        "자료 있는 기간 " + 실제.부터 + " ~ " + 실제.까지));
    }
    return wrap;
  }

  /* ---------- 뉴스 검색조건 (주제 체크 + 수기 입력) ----------
     체크한 주제에 딸린 낱말이 제목 · 한글제목 · 주요내용 중 하나에라도 있으면 남긴다. */
  var 뉴스주제 = [
    ["재개발",     ["재개발", "정비사업", "조합원", "redevelopment"]],
    ["재건축",     ["재건축", "리모델링", "안전진단", "reconstruction", "rebuilding"]],
    ["부동산 개발", ["개발사업", "택지", "지구지정", "분양", "시행사", "착공",
                    "development", "land development"]],
    ["부동산 금융", ["대출", "금리", "프로젝트파이낸싱", "PF", "리츠", "담보", "전세자금",
                    "mortgage", "loan", "interest rate", "reit", "financ"]],
    ["부동산 세제", ["세제", "세금", "종부세", "종합부동산세", "양도세", "취득세", "보유세",
                    "재산세", "tax", "taxation"]],
    ["부동산 정책", ["정책", "규제", "대책", "공급대책", "완화", "국토부", "정부",
                    "policy", "regulation"]],
    ["부동산 이슈", ["전세", "집값", "매매", "거래량", "공실", "청약", "미분양", "시장",
                    "housing market", "price", "vacancy"]]
  ];
  var 뉴스조건 = { 주제: [], 글: "" };

  function 뉴스조건불러오기() {
    try {
      var g = JSON.parse(localStorage.getItem(KEY + "-newsfilter") || "null");
      if (g && g.주제) 뉴스조건 = g;
    } catch (e) {}
  }
  function 뉴스조건저장() {
    try { localStorage.setItem(KEY + "-newsfilter", JSON.stringify(뉴스조건)); } catch (e) {}
  }
  function 걸린조건(r) {
    // 이 기사가 어떤 주제 · 어떤 말에 걸렸는지 목록으로 돌려준다
    var 본문 = ((r.제목 || "") + " " + (r.제목한글 || "") + " " +
                (r.핵심내용 || "") + " " + (r.핵심내용한글 || "")).toLowerCase();
    var 걸림 = [];
    (뉴스조건.주제 || []).forEach(function (이름) {
      뉴스주제.forEach(function (쌍) {
        if (쌍[0] !== 이름) return;
        var 맞은말 = 쌍[1].filter(function (w) { return 본문.indexOf(w.toLowerCase()) >= 0; });
        if (맞은말.length) 걸림.push({ 주제: 쌍[0], 말: 맞은말.slice(0, 2) });
      });
    });
    var 글 = (뉴스조건.글 || "").trim().toLowerCase();
    if (글) {
      var 맞은 = 글.split(/[,\s]+/).filter(Boolean)
                   .filter(function (w) { return 본문.indexOf(w) >= 0; });
      if (맞은.length) 걸림.push({ 주제: "수기 입력", 말: 맞은.slice(0, 3) });
    }
    return 걸림;
  }

  function 뉴스조건맞나(r) {
    var 고른것 = 뉴스조건.주제 || [];
    var 글 = (뉴스조건.글 || "").trim().toLowerCase();
    if (!고른것.length && !글) return true;
    var 본문 = ((r.제목 || "") + " " + (r.제목한글 || "") + " " +
                (r.핵심내용 || "") + " " + (r.핵심내용한글 || "")).toLowerCase();
    var 맞나 = false;
    고른것.forEach(function (이름) {
      뉴스주제.forEach(function (쌍) {
        if (쌍[0] === 이름 && 쌍[1].some(function (w) { return 본문.indexOf(w.toLowerCase()) >= 0; })) {
          맞나 = true;
        }
      });
    });
    if (!맞나 && 글) {
      // 수기 입력은 쉼표나 빈칸으로 여러 개를 넣을 수 있다
      맞나 = 글.split(/[,\s]+/).filter(Boolean)
               .some(function (w) { return 본문.indexOf(w) >= 0; });
    }
    return 맞나;
  }
  function 뉴스조건박스(전체수, 남은수) {
    var box = el("div", "newsfilter");
    var head = el("div", "nf-head");
    head.appendChild(el("span", "nf-title", "검색조건"));
    head.appendChild(el("span", "desc",
      "체크한 주제나 적어 넣은 말이 제목 · 주요내용에 들어 있는 기사만 봅니다"));
    box.appendChild(head);

    var 줄 = el("div", "nf-chips");
    var 고름 = (뉴스조건.주제 || []).slice();
    뉴스주제.forEach(function (쌍) {
      var lab = el("label", "nf-chip" + (고름.indexOf(쌍[0]) >= 0 ? " on" : ""));
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = 고름.indexOf(쌍[0]) >= 0;
      cb.addEventListener("change", function () {
        var i = 고름.indexOf(쌍[0]);
        if (cb.checked && i < 0) 고름.push(쌍[0]);
        if (!cb.checked && i >= 0) 고름.splice(i, 1);
        lab.className = "nf-chip" + (cb.checked ? " on" : "");
      });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(" " + 쌍[0]));
      줄.appendChild(lab);
    });
    box.appendChild(줄);

    var 밑 = el("div", "nf-row");
    var 글칸 = document.createElement("input");
    글칸.type = "text";
    글칸.placeholder = "수기 입력 · 예: 김포, 공시지가 (쉼표나 빈칸으로 여러 개)";
    글칸.value = 뉴스조건.글 || "";
    글칸.setAttribute("aria-label", "뉴스 수기 검색어");
    글칸.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); 적용(); }
    });
    밑.appendChild(글칸);

    function 적용() {
      뉴스조건 = { 주제: 고름.slice(), 글: 글칸.value };
      뉴스조건저장();
      renderToday();
    }
    var 검색 = el("button", "btn small", "검색");
    검색.type = "button";
    검색.addEventListener("click", 적용);
    밑.appendChild(검색);

    var 비움 = el("button", "btn small ghost", "조건 지우기");
    비움.type = "button";
    비움.addEventListener("click", function () {
      뉴스조건 = { 주제: [], 글: "" };
      뉴스조건저장();
      renderToday();
    });
    밑.appendChild(비움);

    var 상태 = el("span", "nf-count");
    상태.textContent = (뉴스조건.주제.length || 뉴스조건.글)
      ? ("조건에 맞는 " + 남은수 + "건 / 기간 안 " + 전체수 + "건")
      : ("조건 없음 · " + 전체수 + "건 전부");
    밑.appendChild(상태);
    box.appendChild(밑);
    return box;
  }

  /* ---------- 내가 정한 판정 (채택 · 제외 · 탑저널) ----------
     원본 CSV 는 고치지 않는다. 여기서 누른 것만 브라우저에 따로 저장한다. */
  var 판정 = {};
  function 판정불러오기() {
    try { 판정 = JSON.parse(localStorage.getItem(KEY + "-judge") || "{}"); }
    catch (e) { 판정 = {}; }
  }
  function 판정저장() {
    try { localStorage.setItem(KEY + "-judge", JSON.stringify(판정)); } catch (e) {}
  }
  function 상태of(r) {
    var j = 판정[r.기록ID];
    return (j && j.상태) || r.상태;
  }
  function 탑저널of(r) {
    var j = 판정[r.기록ID];
    if (j && typeof j.탑저널 === "boolean") return j.탑저널;
    return r.저널등급 === "탑저널";
  }
  function 판정쓰기(r, key, val) {
    var j = 판정[r.기록ID] || {};
    j[key] = val;
    판정[r.기록ID] = j;
    판정저장();
  }

  function 상태드롭다운(r) {
    var sel = document.createElement("select");
    sel.className = "judge";
    ["채택", "보류", "제외"].forEach(function (v) {
      var o = document.createElement("option");
      o.value = v;
      o.textContent = v;
      sel.appendChild(o);
    });
    sel.value = 상태of(r);
    sel.setAttribute("aria-label", "채택 여부");
    sel.dataset.v = sel.value;
    sel.addEventListener("change", function () {
      판정쓰기(r, "상태", sel.value);
      renderAll();
    });
    return sel;
  }
  function 탑저널체크(r) {
    var w = el("label", "topchk");
    var cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = 탑저널of(r);
    cb.setAttribute("aria-label", "해외 탑저널");
    cb.addEventListener("change", function () {
      판정쓰기(r, "탑저널", cb.checked);
      renderAll();
    });
    w.appendChild(cb);
    w.appendChild(document.createTextNode(" 탑저널"));
    return w;
  }

  /* ---------- 갈래별 표 ----------
     논문 · 뉴스   국내외 구분 · 제목 · 방법론 · 주요내용 · 저널(언론사) · 링크 · 채택여부
     재결 · 판례   제목 · 주요내용 · 링크 · 채택여부 */
  var 표설계 = {
    논문: { cls: "paper-table",
           열: ["국내외 구분", "논문명", "방법론", "주요내용", "저널", "링크주소", "채택여부"] },
    뉴스: { cls: "paper-table",
           열: ["국내외 구분", "기사명", "검색조건", "언론사", "링크주소", "채택여부"] },
    법령: { cls: "simple-table", 열: ["제목", "링크주소", "채택여부"] },
    지표: { cls: "simple-table",
           열: ["지표", "최신값", "전기 대비", "기준시점", "주기", "출처", "링크주소", "채택여부"] }
  };

  function 제목칸(r, 논문인가) {
    var td = el("td", "c-name");
    td.appendChild(el("div", "t", r.제목));
    if (r.제목한글) td.appendChild(el("div", "ko", r.제목한글));
    var 배지 = el("div", "badges");
    if (논문인가 && 탑저널of(r)) 배지.appendChild(el("span", "badge b-top", "탑저널"));
    if (r.전원합의체 === "Y") 배지.appendChild(el("span", "badge b-전합", "전원합의체"));
    if (isStale(r)) 배지.appendChild(el("span", "badge b-지남", "지남"));
    if (배지.childNodes.length) td.appendChild(배지);
    var m = ["게재 " + (r.게재일 || "—")];
    if (r.사건번호) m.push(r.사건번호);
    td.appendChild(el("div", "meta", m.join(" · ")));
    return td;
  }
  function 내용칸(r) {
    var td = el("td", "c-core");
    td.appendChild(el("div", null, r.핵심내용 || "—"));
    if (r.핵심내용한글) td.appendChild(el("div", "ko", r.핵심내용한글));
    if (r.주요결론) td.appendChild(el("div", "meta", "결론 · " + r.주요결론));
    td.appendChild(el("div", "rel", "→ " + r.업무관련성));
    return td;
  }
  function 링크칸(r) {
    var td = el("td", "c-link");
    if (r.원문링크) {
      var a = el("a", null, r.원문링크.length > 60 ? r.원문링크.slice(0, 57) + "…" : r.원문링크);
      a.href = r.원문링크;
      a.target = "_blank";
      a.rel = "noopener";
      a.title = r.원문링크;
      td.appendChild(a);
    } else {
      td.appendChild(el("span", "badge b-제외", "링크 없음"));
    }
    return td;
  }
  function 조건칸(r) {
    var td = el("td", "c-cond");
    var 걸림 = 걸린조건(r);

    // 체크한 주제에 걸린 것이 있으면 그 주제 이름만 적는다 (예: 재개발)
    if (걸림.length) {
      var w = el("div", "condhit");
      걸림.forEach(function (x) {
        w.appendChild(el("span", "badge b-top", x.주제));
      });
      td.appendChild(w);
      return td;
    }

    // 아무 주제도 체크하지 않았거나 걸린 것이 없으면,
    // 이 기사를 어떤 주제로 모아 왔는지라도 적는다
    if (r.검색주제) {
      var w0 = el("div", "condhit");
      w0.appendChild(el("span", "badge b-지남", r.검색주제));
      td.appendChild(w0);
    } else {
      // 체크는 안 했지만 어느 주제에 해당하는지는 제목 · 내용으로 알아낼 수 있다
      var 본문 = ((r.제목 || "") + " " + (r.제목한글 || "") + " " +
                  (r.핵심내용 || "") + " " + (r.핵심내용한글 || "")).toLowerCase();
      var 해당 = [];
      뉴스주제.forEach(function (쌍) {
        if (쌍[1].some(function (w) { return 본문.indexOf(w.toLowerCase()) >= 0; })) {
          해당.push(쌍[0]);
        }
      });
      if (해당.length) {
        var w1 = el("div", "condhit");
        해당.slice(0, 4).forEach(function (이름) {
          w1.appendChild(el("span", "badge b-지남", 이름));
        });
        td.appendChild(w1);
      } else {
        td.appendChild(el("span", "meta", "해당 없음"));
      }
    }
    return td;
  }

  function 판정칸(r, 논문인가) {
    var td = el("td", "c-judge");
    td.appendChild(상태드롭다운(r));
    if (논문인가) td.appendChild(탑저널체크(r));
    return td;
  }

  function galTable(gal, list) {
    var spec = 표설계[gal];
    var box = el("div", "tablebox");
    var tb = el("table", spec.cls);
    var head = el("thead");
    var hr = el("tr");
    spec.열.forEach(function (h) { hr.appendChild(el("th", null, h)); });
    head.appendChild(hr);
    tb.appendChild(head);

    var body = el("tbody");
    if (!list.length) {
      var tr0 = el("tr");
      var td0 = el("td");
      var p0 = 기간[gal], 실제0 = 자료기간(gal);
      if (p0 && 실제0 && (실제0.까지 < p0.부터 || 실제0.부터 > p0.까지)) {
        td0.appendChild(el("div", null,
          "검색기간(" + (p0.부터 || "처음") + " ~ " + (p0.까지 || "끝") + ") 안에 " + gal +
          " 자료가 없습니다."));
        td0.appendChild(el("div", "meta",
          "가진 " + gal + " 자료는 " + 실제0.부터 + " ~ " + 실제0.까지 + " 입니다. " +
          "위 검색기간의 「전체」를 누르면 다 보입니다."));
      } else {
        td0.appendChild(el("div", null,
          "이 날 " + todayFilter + " 상태인 " + gal + " 자료가 없습니다. " +
          "위의 숫자 카드나 「볼 날짜」를 바꿔 보십시오."));
      }
      td0.setAttribute("colspan", String(spec.열.length));
      td0.style.color = "var(--dim)";
      tr0.appendChild(td0);
      body.appendChild(tr0);
    }
    var 넓은 = (gal === "논문" || gal === "뉴스");
    list.forEach(function (r) {
      var tr = el("tr");
      if (gal === "지표") {
        // 지표는 글이 아니라 숫자다. 값과 변화를 크게 본다
        var td1 = el("td", "c-name");
        td1.appendChild(el("div", "t", r.제목));
        td1.appendChild(el("div", "meta", r.업무관련성 || ""));
        tr.appendChild(td1);

        var td2 = el("td", "c-val");
        td2.appendChild(el("span", "bignum", r.지표값 || "—"));
        if (r.지표단위) td2.appendChild(el("span", "unit", " " + r.지표단위));
        tr.appendChild(td2);

        var 변 = r.지표변화 || "";
        var td3 = el("td", "c-diff " + (변.indexOf("+") === 0 ? "up" : 변.indexOf("-") === 0 ? "down" : ""));
        td3.textContent = 변 || "—";
        tr.appendChild(td3);

        tr.appendChild(el("td", "c-when", r.게재일 || "—"));
        tr.appendChild(el("td", "c-cycle", r.주기 || "—"));
        tr.appendChild(el("td", "c-journal", r.출처 || "—"));
        tr.appendChild(링크칸(r));
        tr.appendChild(판정칸(r, false));
        body.appendChild(tr);
        return;
      }
      if (넓은) {
        tr.appendChild(el("td", "c-dom", r.국내해외));
        tr.appendChild(제목칸(r, gal === "논문"));
        if (gal === "논문") tr.appendChild(el("td", "c-method", r.방법론 || "—"));
        if (gal === "뉴스") {
          tr.appendChild(조건칸(r));       // 뉴스는 주요내용 대신 검색조건을 넓게 본다
        } else {
          tr.appendChild(내용칸(r));
        }
        tr.appendChild(el("td", "c-journal", r.출처));
      } else {
        // 재결 · 판례 · 법령은 제목 · 링크 · 채택여부만 본다
        tr.appendChild(제목칸(r, false));
      }
      tr.appendChild(링크칸(r));
      tr.appendChild(판정칸(r, gal === "논문"));
      body.appendChild(tr);
    });
    tb.appendChild(body);
    box.appendChild(tb);
    return box;
  }

  /* ---------- 자료 내려받기 (기간 고르는 팝업) ----------
     지표 카드에 쓰인 값을 그대로 CSV 로 내려준다. 화면에 보이는 숫자와 같은 값이다. */

  function csv글(열들, 줄들) {
    function 칸(v) {
      var s2 = String(v === undefined || v === null ? "" : v);
      return /[",\n]/.test(s2) ? '"' + s2.replace(/"/g, '""') + '"' : s2;
    }
    var 글 = [열들.join(",")];
    줄들.forEach(function (r) { 글.push(r.map(칸).join(",")); });
    return "﻿" + 글.join("\n");
  }

  function 내려주기(파일명, 글) {
    var blob = new Blob([글], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = 파일명;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function 시계열범위(목록) {
    var 다 = [];
    목록.forEach(function (r) {
      시계열(r).forEach(function (x) { 다.push(String(x[0])); });
      if (r.게재일) 다.push(r.게재일);
    });
    다.sort();
    return 다.length ? { 부터: 다[0], 까지: 다[다.length - 1] } : { 부터: "", 까지: "" };
  }

  function 지표CSV(목록, 부터, 까지) {
    // 시계열이 있으면 시점별로 다 내려주고, 없으면 최신값 한 줄만 내려준다
    var 열 = ["지표", "지역", "시점", "값", "단위", "주기", "출처", "전년대비", "원문링크"];
    var 줄 = [];
    목록.forEach(function (r) {
      var ts = 시계열(r);
      if (ts.length) {
        ts.forEach(function (x) {
          var t = String(x[0]);
          if (부터 && t < 부터) return;
          if (까지 && t > 까지) return;
          줄.push([r.제목, r.검색어 || "전국", t, x[1], r.지표단위, r.주기, r.출처, "", r.원문링크]);
        });
      } else {
        var t2 = r.게재일 || "";
        if (부터 && t2 < 부터) return;
        if (까지 && t2 > 까지) return;
        줄.push([r.검색주제 || r.제목, r.검색어 || "전국", t2, r.지표값,
                 r.지표단위, r.주기, r.출처, r.전년대비 || "", r.원문링크]);
      }
    });
    줄.sort(function (a, b) {
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
    });
    return { 열: 열, 줄: 줄 };
  }

  function 팝업열기(이름, 목록, 파일앞) {
    var 범위 = 시계열범위(목록);
    var 덮개 = el("div", "modalback");
    var 창 = el("div", "modal");
    창.setAttribute("role", "dialog");
    창.setAttribute("aria-label", 이름 + " 내려받기");

    창.appendChild(el("h3", null, 이름 + " 내려받기"));
    창.appendChild(el("p", "desc",
      "화면에 쓰인 값을 그대로 CSV 로 내려줍니다. 기간은 자료의 기준시점으로 자릅니다."));

    var 줄1 = el("div", "modal-row");
    줄1.appendChild(el("label", "mlab", "시작"));
    var f = document.createElement("input");
    f.type = "date"; f.value = 범위.부터;
    줄1.appendChild(f);
    줄1.appendChild(el("span", "tilde", "~"));
    줄1.appendChild(el("label", "mlab", "종료"));
    var t = document.createElement("input");
    t.type = "date"; t.value = 범위.까지;
    줄1.appendChild(t);
    창.appendChild(줄1);

    창.appendChild(el("p", "desc",
      "이 자료가 있는 기간 " + (범위.부터 || "—") + " ~ " + (범위.까지 || "—")));

    var 셈 = el("p", "desc modal-count");
    창.appendChild(셈);
    function 세기() {
      var r = 지표CSV(목록, f.value, t.value);
      셈.textContent = "내려받을 줄 " + r.줄.length + "개 · 열 " + r.열.length + "개";
      return r;
    }
    f.addEventListener("change", 세기);
    t.addEventListener("change", 세기);

    var 줄2 = el("div", "modal-btns");
    var 전체 = el("button", "btn small ghost", "전체 기간");
    전체.type = "button";
    전체.addEventListener("click", function () {
      f.value = 범위.부터; t.value = 범위.까지; 세기();
    });
    줄2.appendChild(전체);
    줄2.appendChild(el("span", "spacer"));

    var 닫기 = el("button", "btn small ghost", "닫기");
    닫기.type = "button";
    닫기.addEventListener("click", function () { 덮개.remove(); });
    줄2.appendChild(닫기);

    var 받기 = el("button", "btn primary small", "CSV 내려받기");
    받기.type = "button";
    받기.addEventListener("click", function () {
      var r = 세기();
      if (!r.줄.length) { alert("그 기간에 자료가 없습니다."); return; }
      var 오늘문자 = META.date_max.replace(/-/g, "");
      내려주기(파일앞 + "_" + (f.value || "처음") + "_" + (t.value || "끝") + "_" + 오늘문자 + ".csv",
              csv글(r.열, r.줄));
      덮개.remove();
    });
    줄2.appendChild(받기);
    창.appendChild(줄2);

    덮개.appendChild(창);
    덮개.addEventListener("click", function (e) { if (e.target === 덮개) 덮개.remove(); });
    document.addEventListener("keydown", function esc(e) {
      if (e.key === "Escape") { 덮개.remove(); document.removeEventListener("keydown", esc); }
    });
    document.body.appendChild(덮개);
    세기();
    f.focus();
  }

  function 내려받기단추(이름, 목록, 파일앞) {
    var b = el("button", "btn small", "⭳ 다운로드");
    b.type = "button";
    b.title =이름 + " 를 CSV 로 내려받습니다";
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      팝업열기(이름, 목록, 파일앞);
    });
    return b;
  }

  /* ---------- 01 오늘 보고서 ----------
     화면 구성 (부장님이 주신 한국은행 화면 모양)
       윗줄   대표지표 카드 5개  +  오른쪽에 추이 차트
       아랫줄 왼쪽 논문 · 가운데 뉴스 · 오른쪽 일일지표          */

  function 지표들(묶음) {
    return rows.filter(function (r) {
      return r.갈래 === "지표" && (!묶음 || r.지표묶음 === 묶음);
    });
  }
  function 시계열(r) {
    try { return JSON.parse(r.지표시계열 || "[]"); } catch (e) { return []; }
  }

  var 고른지표 = { 대표: null, 부동산: null };   // 묶음마다 차트에 그릴 지표

  function 지표카드(r, 키) {
    var 묶 = 키 || r.지표묶음 || "대표";
    var c = el("div", "ecocard clickable" + (고른지표[묶] === r.제목 ? " on" : ""));
    c.tabIndex = 0;
    c.setAttribute("role", "button");
    var pick = function () { 고른지표[묶] = r.제목; renderToday(); };
    c.addEventListener("click", pick);
    c.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
    });

    var 머리 = el("div", "eco-top");
    머리.appendChild(el("span", "eco-name", r.제목));
    머리.appendChild(el("span", "eco-when", r.게재일));
    c.appendChild(머리);
    c.appendChild(el("div", "eco-sub",
      r.주기 === "분기" ? "전기대비"
        : (r.지표변화 === "전기 대비" || r.지표변화 === "전월대비") ? "전월대비" : "최근값"));

    var 값줄 = el("div", "eco-val" + (String(r.지표값).indexOf("-") === 0 ? " minus" : ""));
    값줄.appendChild(el("span", "n", r.지표값));
    값줄.appendChild(el("span", "u",
      " " + (r.지표단위 === "백만달러" ? "백만$" : (r.지표단위 || ""))));
    c.appendChild(값줄);

    if (r.전년대비) {
      var y = el("div", "eco-yoy");
      y.appendChild(el("span", "lab", r.주기 === "분기" ? "전년동기대비 " : "전년동월대비 "));
      y.appendChild(el("span", "v", r.전년대비));
      c.appendChild(y);
    } else if (r.지표변화 && r.지표변화 !== "전월대비" && r.지표변화 !== "전기 대비") {
      var y2 = el("div", "eco-yoy");
      y2.appendChild(el("span", "lab", "직전 대비 "));
      y2.appendChild(el("span", "v" + (String(r.지표변화).indexOf("-") === 0 ? " down" : ""),
                        r.지표변화));
      c.appendChild(y2);
    }
    return c;
  }

  function 지표줄(묶음, 제목) {
    // 묶음은 하나일 수도, 여러 개일 수도 있다 (예: 대표 + 일일을 한 줄에)
    var 묶음들 = (typeof 묶음 === "string") ? [묶음] : 묶음;
    var 키 = 묶음들[0];
    var 목록 = [];
    묶음들.forEach(function (m) { 목록 = 목록.concat(지표들(m)); });
    if (!목록.length) return null;
    if (!고른지표[키] || !목록.some(function (r) { return r.제목 === 고른지표[키]; })) {
      고른지표[키] = 목록[0].제목;
    }
    var 겉 = el("div", "ecoblock");
    var 머리 = el("div", "ecohead");
    머리.appendChild(el("div", "ecotitle", 제목));
    머리.appendChild(el("span", "spacer"));
    머리.appendChild(내려받기단추(제목, 목록, 묶음들.join("-") + "지표"));
    겉.appendChild(머리);
    var 줄 = el("div", "ecorow");
    var 카드들 = el("div", "ecocards");
    목록.forEach(function (r) { 카드들.appendChild(지표카드(r, 키)); });
    줄.appendChild(카드들);
    줄.appendChild(지표차트(목록.filter(function (r) { return r.제목 === 고른지표[키]; })[0]));
    겉.appendChild(줄);
    return 겉;
  }

  function 지표차트(r) {
    var box = el("div", "panel chartpanel");
    box.appendChild(el("h3", null, r ? r.제목 : "추이"));
    if (!r) {
      box.appendChild(el("p", "desc", "지표가 없습니다."));
      return box;
    }
    var 값 = 시계열(r);
    box.appendChild(el("p", "desc",
      r.출처 + " · " + r.주기 + " · 최근 " + 값.length + "개 시점 · 위 카드를 누르면 바뀝니다"));
    if (값.length < 2) {
      box.appendChild(el("p", "desc", "그릴 값이 모자랍니다."));
      return box;
    }
    var 칸 = el("div");
    lineChart(칸, 값.map(function (x) { return String(x[0]); }),
      [{ name: r.제목 + (r.지표단위 ? " (" + r.지표단위 + ")" : ""),
         v: 값.map(function (x) { return x[1]; }) }], ["#7c5cff"]);
    box.appendChild(칸);
    return box;
  }

  /* 지역별(시도) 판 · 상위 2 · 하위 2 · 시도 막대 */
  var 고른지역지표 = null;

  function 지역판() {
    var 전부 = 지표들("지역");
    if (!전부.length) return null;
    var 지표이름들 = [];
    전부.forEach(function (r) {
      if (지표이름들.indexOf(r.검색주제) < 0) 지표이름들.push(r.검색주제);
    });
    if (!고른지역지표 || 지표이름들.indexOf(고른지역지표) < 0) 고른지역지표 = 지표이름들[0];

    var 목록 = 전부.filter(function (r) { return r.검색주제 === 고른지역지표; })
                   .map(function (r) { return { 지역: r.검색어, 값: parseFloat(r.지표값), 때: r.게재일 }; })
                   .sort(function (a, b) { return b.값 - a.값; });

    var box = el("div", "panel");
    var head = el("div", "gal-head");
    head.appendChild(el("h3", null, "지역별 " + 고른지역지표));
    head.appendChild(el("span", "gcount",
      (목록[0] ? 목록[0].때 : "") + " · 시도 " + 목록.length + "곳 · 단위 %"));
    head.appendChild(el("span", "spacer"));
    head.appendChild(내려받기단추("지역별 지표", 전부, "지역별지표"));
    지표이름들.forEach(function (이름) {
      var b = el("button", "btn small" + (이름 === 고른지역지표 ? "" : " ghost"),
                 이름.replace(" (아파트)", ""));
      b.type = "button";
      b.addEventListener("click", function () { 고른지역지표 = 이름; renderToday(); });
      head.appendChild(b);
    });
    box.appendChild(head);

    // 상위 2 · 하위 2
    var 요약 = el("div", "regionsum");
    function 칸(제목, 것들, cls) {
      var c = el("div", "regionbox " + cls);
      c.appendChild(el("div", "rb-title", 제목));
      것들.forEach(function (x) {
        var l = el("div", "rb-line");
        l.appendChild(el("span", "rb-n", x.지역));
        l.appendChild(el("span", "rb-v", x.값.toFixed(2)));
        c.appendChild(l);
      });
      return c;
    }
    var 전국 = 지표들("부동산").filter(function (r) { return r.제목 === 고른지역지표; })[0];
    var 전국칸 = el("div", "regionbox");
    전국칸.appendChild(el("div", "rb-title", "전국"));
    var 전국줄 = el("div", "rb-line");
    전국줄.appendChild(el("span", "rb-n", "전국"));
    전국줄.appendChild(el("span", "rb-v", 전국 ? 전국.지표값 : "—"));
    전국칸.appendChild(전국줄);
    요약.appendChild(전국칸);
    요약.appendChild(칸("상위 2개 지역", 목록.slice(0, 2), "up"));
    요약.appendChild(칸("하위 2개 지역", 목록.slice(-2), "down"));
    box.appendChild(요약);

    // 시도별 막대 (0을 가운데 두고 좌우로)
    var 최대 = Math.max.apply(null, 목록.map(function (x) { return Math.abs(x.값); })) || 1;
    var 막대 = el("div", "regionbars");
    목록.forEach(function (x) {
      var row = el("div", "rbar");
      row.appendChild(el("span", "rbar-n", x.지역));
      var 통 = el("span", "rbar-track");
      var 심 = el("i", x.값 < 0 ? "neg" : "pos");
      심.style.width = (Math.abs(x.값) / 최대 * 50).toFixed(1) + "%";
      심.style[x.값 < 0 ? "right" : "left"] = "50%";
      통.appendChild(심);
      row.appendChild(통);
      row.appendChild(el("span", "rbar-v", x.값.toFixed(2)));
      막대.appendChild(row);
    });
    box.appendChild(막대);
    return box;
  }

  function 일일지표판() {
    var box = el("div", "panel");
    box.appendChild(el("h3", null, "일일지표"));
    box.appendChild(el("p", "desc", "한국은행 ECOS · 금리와 환율"));
    var 목록 = 지표들("일일");
    if (!목록.length) {
      box.appendChild(el("p", "desc", "받아 온 일일지표가 없습니다."));
      return box;
    }
    ["금리", "환율"].forEach(function (묶) {
      var 것 = 목록.filter(function (r) {
        var 환 = r.제목.indexOf("환율") >= 0;
        return 묶 === "환율" ? 환 : !환;
      });
      if (!것.length) return;
      box.appendChild(el("div", "dailyhead", "<" + 묶 + ">"));
      것.forEach(function (r) {
        var line = el("div", "dailyrow");
        line.appendChild(el("span", "dn", r.제목));
        line.appendChild(el("span", "dv", r.지표값));
        var 변 = r.지표변화 || "";
        var 칩 = el("span", "dd " + (변.indexOf("+") === 0 ? "up" : 변.indexOf("-") === 0 ? "down" : ""));
        칩.textContent = 변 || "—";
        line.appendChild(칩);
        line.appendChild(el("span", "dt", (r.게재일 || "").slice(5) + " 마감"));
        box.appendChild(line);
      });
    });
    return box;
  }

  function 갈래판(gal, shown, tgt) {
    // 논문 · 뉴스 · 법령을 각각 한 판으로 만든다
    var 갈래전체 = shown.filter(function (r) { return r.갈래 === gal; });
    var list = 갈래전체.filter(기간맞나);
    var 기간안 = list.length;
    if (gal === "뉴스") list = list.filter(뉴스조건맞나);

    var box = el("div", "panel galpanel");
    var head = el("div", "gal-head");
    head.appendChild(el("h3", null, gal));
    var t = tgt[gal];
    head.appendChild(el("span", "gcount",
      list.length + "건" + (t ? " / 목표 " + t + "건" : "")));
    if (t && todayFilter === "채택" && list.length < t) {
      head.appendChild(el("span", "badge b-보류", "목표 " + (t - list.length) + "건 모자람"));
    }
    head.appendChild(el("span", "spacer"));
    head.appendChild(기간바(gal));
    box.appendChild(head);

    if (gal === "뉴스") box.appendChild(뉴스조건박스(기간안, list.length));

    if (gal === "논문" && CFG.criteria.top_journal_first) {
      list = list.slice().sort(function (a, b) { return (isTop(b) ? 1 : 0) - (isTop(a) ? 1 : 0); });
    }
    box.appendChild(galTable(gal, list));
    return box;
  }

  function renderToday() {
    var d = $("#dsel").value;
    var todays = onDate(d);
    var ok = byStatus(todays, "채택");
    var hold = byStatus(todays, "보류");
    var out = byStatus(todays, "제외");
    var tgt = CFG.criteria.daily_target;

    var missing = [];
    GAL.forEach(function (g2) {
      if (tgt[g2] === null || tgt[g2] === undefined) return;
      var n = ok.filter(function (r) { return r.갈래 === g2; }).length;
      if (n < tgt[g2]) missing.push(g2 + " " + (tgt[g2] - n) + "건");
    });

    var box = $("#today-conclusion");
    box.innerHTML = "";
    box.appendChild(el("div", "big",
      d + " 보고서에 들어갈 " + ok.length + "건 · 훑은 " + todays.length + "건 · 보류 " + hold.length + "건"));
    box.appendChild(el("div", "note",
      missing.length
        ? "목표에 모자란 것 — " + missing.join(" · ") + "   (법령 · 지표는 갱신된 것만 싣습니다)"
        : "갈래별 목표를 모두 채웠습니다."));

    /* 윗줄 · 대표지표 카드 + 추이 차트 */
    var 위 = $("#today-kpis");
    위.innerHTML = "";
    위.className = "";
    var 경제 = 지표줄(["대표", "일일"], "경제지표 · 한국은행 ECOS");
    if (경제) 위.appendChild(경제);
    var 부동산 = 지표줄("부동산", "부동산지표 · 한국부동산원 R-ONE");
    if (부동산) 위.appendChild(부동산);
    var 지역 = 지역판();
    if (지역) 위.appendChild(지역);

    /* 상태 카드 (채택 · 보류 · 제외) */
    var k = el("div", "grid kpis statusrow");
    var topN = ok.filter(isTop).length;
    var noLink = ok.filter(function (r) { return !r.원문링크; }).length;
    [
      ["훑은 건수", todays.length, "", "이 날 수집한 전체 · 눌러서 보기", "전체"],
      ["채택", ok.length, ok.length >= 20 ? "ok" : "warn", "보고서에 들어감 · 눌러서 보기", "채택"],
      ["보류", hold.length, hold.length ? "warn" : "", "판단을 미룸 · 눌러서 보기", "보류"],
      ["제외", out.length, "", "안 씀 · 눌러서 보기", "제외"],
      ["탑저널 논문", topN, topN ? "ok" : "", "맨 앞에 배치", null],
      ["원문링크 빠짐", noLink, noLink ? "bad" : "ok", "넷 중 하나라도 빠지면 못 씀", null]
    ].forEach(function (a) {
      var c = el("div", "kpi " + (a[2] || ""));
      if (a[4]) {
        c.classList.add("clickable");
        if (a[4] === todayFilter) c.classList.add("on");
        c.tabIndex = 0;
        c.setAttribute("role", "button");
        var pick = function () { todayFilter = a[4]; renderToday(); };
        c.addEventListener("click", pick);
        c.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
        });
      }
      c.appendChild(el("div", "label", a[0]));
      c.appendChild(el("div", "value", num(a[1])));
      c.appendChild(el("div", "foot", a[3]));
      k.appendChild(c);
    });
    위.appendChild(k);

    /* 아랫줄 · 논문 | 뉴스 | 일일지표 */
    var shown = todayFilter === "전체" ? todays : byStatus(todays, todayFilter);
    var g = $("#today-groups");
    g.innerHTML = "";
    var bar = el("div", "filterbar");
    bar.appendChild(el("span", "chip", "지금 보는 것 · " + todayFilter + " " + shown.length + "건"));
    bar.appendChild(el("span", "desc", "위의 숫자 카드를 누르면 채택 · 보류 · 제외 · 전체로 바뀝니다."));
    g.appendChild(bar);

    var 아래 = el("div", "bottomrow");
    아래.appendChild(갈래판("논문", shown, tgt));
    아래.appendChild(갈래판("뉴스", shown, tgt));
    g.appendChild(아래);

    g.appendChild(갈래판("법령", shown, tgt));
  }

  /* ---------- 02 흐름 ---------- */
  function svgEl(t, at) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", t);
    for (var k in at) e.setAttribute(k, at[k]);
    return e;
  }
  function lineChart(node, labels, series, colors) {
    node.innerHTML = "";
    var W = 900, H = 240, P = { l: 52, r: 12, t: 12, b: 28 };

    // 값의 위아래 범위를 잡는다.
    // 금리처럼 3~4 사이에서 조금씩 움직이는 값은 0부터 그리면 일직선으로 보인다.
    // 그래서 값이 모두 양수이고 움직임이 작으면 값 주변만 확대해서 그린다.
    var lo = Infinity, hi = -Infinity;
    series.forEach(function (s) {
      s.v.forEach(function (n) {
        if (n < lo) lo = n;
        if (n > hi) hi = n;
      });
    });
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    var 확대 = false;
    if (lo > 0 && hi > 0 && (hi - lo) < hi * 0.5) {
      var 폭 = (hi - lo) || (hi * 0.02) || 1;
      lo = lo - 폭 * 0.2;
      hi = hi + 폭 * 0.2;
      확대 = true;
    } else {
      if (lo > 0) lo = 0;
      if (hi < 0) hi = 0;
      var 여유 = (hi - lo) * 0.08;
      lo -= 여유;
      hi += 여유;
    }
    if (hi === lo) { hi = lo + 1; }

    function 눈금글(v) {
      var 폭2 = hi - lo;
      var 자리 = 폭2 >= 100 ? 0 : 폭2 >= 10 ? 1 : 폭2 >= 1 ? 2 : 3;
      return v.toFixed(자리);
    }

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
    for (var i = 0; i <= 4; i++) {
      var y = P.t + (H - P.t - P.b) * i / 4;
      svg.appendChild(svgEl("line", { x1: P.l, y1: y, x2: W - P.r, y2: y, stroke: "#26304f" }));
      var tx = svgEl("text", { x: 6, y: y + 4, fill: "#8e9ab8", "font-size": 10 });
      tx.textContent = 눈금글(lo + (hi - lo) * (1 - i / 4));
      svg.appendChild(tx);
    }
    // 0 선이 범위 안에 있으면 따로 그어 준다
    if (lo < 0 && hi > 0) {
      var y0 = P.t + (H - P.t - P.b) * (1 - (0 - lo) / (hi - lo));
      svg.appendChild(svgEl("line", { x1: P.l, y1: y0, x2: W - P.r, y2: y0,
                                      stroke: "#4b5878", "stroke-dasharray": "4 4" }));
    }
    var n = labels.length;
    function px(i) { return P.l + (W - P.l - P.r) * (n <= 1 ? 0.5 : i / (n - 1)); }
    function py(v) { return P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo)); }
    series.forEach(function (s, si) {
      var d = s.v.map(function (v, i) { return (i ? "L" : "M") + px(i).toFixed(1) + " " + py(v).toFixed(1); }).join(" ");
      svg.appendChild(svgEl("path", { d: d, fill: "none", stroke: colors[si], "stroke-width": 2 }));
    });
    var step = Math.max(1, Math.ceil(n / 8));
    labels.forEach(function (l, i) {
      if (i % step) return;
      var tx2 = svgEl("text", { x: px(i), y: H - 8, fill: "#8e9ab8", "font-size": 10, "text-anchor": "middle" });
      tx2.textContent = l.slice(5);
      svg.appendChild(tx2);
    });
    node.appendChild(svg);
    var lg = el("div", "legend");
    series.forEach(function (s, si) {
      var w = el("span");
      var ic = el("i");
      ic.style.background = colors[si];
      w.appendChild(ic);
      w.appendChild(document.createTextNode(s.name));
      lg.appendChild(w);
    });
    if (확대) {
      lg.appendChild(el("span", null,
        "※ 세로축을 " + 눈금글(lo) + " ~ " + 눈금글(hi) + " 로 확대했습니다 (0부터가 아닙니다)"));
    }
    node.appendChild(lg);
  }
  function donut(node, m, colors) {
    node.innerHTML = "";
    var ks = Object.keys(m);
    var total = ks.reduce(function (a, k) { return a + m[k]; }, 0);
    if (!total) { node.appendChild(el("div", "desc", "자료가 없습니다.")); return; }
    var svg = svgEl("svg", { viewBox: "0 0 220 220", role: "img" });
    var cx = 110, cy = 110, r = 80, w = 26, acc = 0;
    ks.forEach(function (k, i) {
      var frac = m[k] / total;
      var c = 2 * Math.PI * r;
      var ci = svgEl("circle", {
        cx: cx, cy: cy, r: r, fill: "none",
        stroke: colors[i % colors.length], "stroke-width": w,
        "stroke-dasharray": (c * frac - 2).toFixed(2) + " " + (c * (1 - frac) + 2).toFixed(2),
        "stroke-dashoffset": (-c * acc).toFixed(2),
        transform: "rotate(-90 " + cx + " " + cy + ")"
      });
      svg.appendChild(ci);
      acc += frac;
    });
    var t1 = svgEl("text", { x: cx, y: cy - 2, fill: "#e8ecf8", "font-size": 26, "font-weight": 700, "text-anchor": "middle" });
    t1.textContent = total;
    svg.appendChild(t1);
    var t2 = svgEl("text", { x: cx, y: cy + 18, fill: "#8e9ab8", "font-size": 11, "text-anchor": "middle" });
    t2.textContent = "건";
    svg.appendChild(t2);
    node.appendChild(svg);
    var lg = el("div", "legend");
    ks.forEach(function (k, i) {
      var w2 = el("span");
      var ic = el("i");
      ic.style.background = colors[i % colors.length];
      w2.appendChild(ic);
      w2.appendChild(document.createTextNode(k + " " + m[k] + "건 (" + (m[k] / total * 100).toFixed(1) + "%)"));
      lg.appendChild(w2);
    });
    node.appendChild(lg);
  }
  function barRows(node, m, total, unit) {
    node.innerHTML = "";
    var ks = Object.keys(m).sort(function (a, b) { return m[b] - m[a]; });
    if (!ks.length) { node.appendChild(el("div", "desc", "해당하는 자료가 없습니다.")); return; }
    var max = m[ks[0]] || 1;
    ks.forEach(function (k) {
      var r = el("div", "rowline");
      r.appendChild(el("div", "nm", k));
      var b = el("div", "bar");
      var i = el("i");
      i.style.width = (m[k] / max * 100).toFixed(1) + "%";
      b.appendChild(i);
      r.appendChild(b);
      var pct = total ? " (" + (m[k] / total * 100).toFixed(1) + "%)" : "";
      r.appendChild(el("div", "vl", num(m[k]) + (unit || "건") + pct));
      node.appendChild(r);
    });
  }

  function renderTrend() {
    var ds = dates();
    var adopt = ds.map(function (d) { return byStatus(onDate(d), "채택").length; });
    var all = ds.map(function (d) { return onDate(d).length; });
    lineChart($("#chart-daily"), ds,
      [{ name: "훑은 건수", v: all }, { name: "채택", v: adopt }], ["#38bdf8", "#22c55e"]);

    var ok = byStatus(rows, "채택");
    donut($("#chart-status"), countBy(rows, "상태"), ["#22c55e", "#f59e0b", "#ef4444"]);
    barRows($("#bar-gal"), countBy(ok, "갈래"), ok.length);
    barRows($("#bar-source"), countBy(ok, "출처"), ok.length);
    barRows($("#bar-dom"), countBy(ok, "국내해외"), ok.length);

    var k = $("#trend-kpis");
    k.innerHTML = "";
    var rate = rows.length ? (ok.length / rows.length * 100) : 0;
    [
      ["전체 훑은 건수", num(rows.length), "", META.date_min + " ~ " + META.date_max],
      ["전체 채택", num(ok.length), "ok", "채택률 " + rate.toFixed(1) + "%"],
      ["하루 평균 훑음", (rows.length / ds.length).toFixed(1) + "건", "", ds.length + "일(평일) 기준"],
      ["하루 평균 채택", (ok.length / ds.length).toFixed(1) + "건", "", "목표 23건"]
    ].forEach(function (a) {
      var c = el("div", "kpi " + (a[2] || ""));
      c.appendChild(el("div", "label", a[0]));
      c.appendChild(el("div", "value", a[1]));
      c.appendChild(el("div", "foot", a[3]));
      k.appendChild(c);
    });
  }

  /* ---------- 03 전체 기록 ---------- */
  var COLS = ["수집일", "갈래", "제목", "게재일", "출처", "국내해외", "저널등급",
              "사건번호", "상태", "제외사유", "보류일수", "전원합의체"];
  function filtered() {
    var q = $("#q").value.trim().toLowerCase();
    var fg = $("#fgal").value, fs = $("#fstat").value;
    return rows.filter(function (r) {
      if (fg && r.갈래 !== fg) return false;
      if (fs && 상태of(r) !== fs) return false;
      if (!q) return true;
      var hit = COLS.some(function (c) { return String(r[c] || "").toLowerCase().indexOf(q) >= 0; });
      return hit || String(r.핵심내용 || "").toLowerCase().indexOf(q) >= 0;
    });
  }
  function renderTable() {
    var list = filtered().slice().sort(function (a, b) {
      var x = String(a[sortKey] || ""), y = String(b[sortKey] || "");
      return x < y ? -sortDir : x > y ? sortDir : 0;
    });
    $("#cnt").textContent = num(list.length) + "줄 / 전체 " + num(rows.length) + "줄";
    var tb = $("#tbody");
    tb.innerHTML = "";
    list.slice(0, 400).forEach(function (r) {
      var tr = el("tr");
      COLS.forEach(function (c) {
        var td = el("td");
        if (c === "상태") {
          var st = 상태of(r);
          td.appendChild(el("span", "badge b-" + st, st));
          if (st !== r.상태) td.appendChild(el("span", "meta", "내가 바꿈"));
        }
        else if (c === "보류일수") { td.className = "num"; td.textContent = r.보류일수 ? r.보류일수 : ""; }
        else td.textContent = esc(r[c]);
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    $("#tnote").textContent = list.length > 400
      ? "앞 400줄만 보여 줍니다 (" + num(list.length) + "줄 중). 검색이나 거르기로 좁혀 보세요."
      : "";
  }

  /* ---------- 04 챙길 것 ---------- */
  function renderTodo() {
    var hold = byStatus(rows, "보류").slice().sort(function (a, b) { return b.보류일수 - a.보류일수; });
    var h = $("#hold-list");
    h.innerHTML = "";
    h.appendChild(el("div", "desc",
      "보류 " + hold.length + "건 · 며칠까지 들고 갈지는 정해진 바 없음 (CLAUDE.md 4번)"));
    hold.slice(0, 40).forEach(function (r) {
      var it = el("div", "item");
      var t = el("div", "t", r.제목);
      t.appendChild(document.createTextNode(" "));
      t.appendChild(el("span", "badge b-보류", r.보류일수 + "일째"));
      it.appendChild(t);
      it.appendChild(el("div", "meta", r.갈래 + " · " + r.출처 + " · 수집 " + r.수집일));
      h.appendChild(it);
    });
    if (hold.length > 40) h.appendChild(el("div", "desc", "오래된 것 40건만 보여 줍니다."));

    var adopted = byStatus(rows, "채택");
    var dupN = (function () {
      var m = {}, n = 0;
      adopted.forEach(function (r) {
        var k = r.수집일 + "|" + r.제목;
        m[k] = (m[k] || 0) + 1;
      });
      for (var k in m) if (m[k] > 1) n += m[k] - 1;
      return n;
    })();
    var checks = [
      ["원문링크가 빠진 채택 건", adopted.filter(function (r) { return !r.원문링크; }).length,
        "잘된 결과 넷 중 하나. 하나라도 빠지면 그 보고서는 못 씁니다"],
      ["핵심내용이 빈 채택 건", adopted.filter(function (r) { return !r.핵심내용; }).length,
        "요지 없이 제목만 있는 줄"],
      ["방법론이 빠진 채택 논문", adopted.filter(function (r) { return r.갈래 === "논문" && !r.방법론; }).length,
        "논문은 방법론 한 줄이 있어야 합니다"],
      ["유효 기간이 지난 채택 건", adopted.filter(isStale).length,
        "뉴스 7일 · 논문 3년 · 판례 3년 기준 (자료 마지막 날 기준)"],
      ["같은 날 제목이 같은 중복 의심", dupN, "같은 날 같은 제목이 두 번 들어간 것"],
      ["전원합의체 판결 · 깊이 볼 것", rows.filter(function (r) { return r.전원합의체 === "Y"; }).length,
        "평소보다 깊이 본다 (4교시 예외 규칙)"],
      ["발송 전 사람 확인 · 멈출 자리 7번", "—",
        "내부 문건 · 미확정 금액 · 소유자 정보가 섞이지 않았는지 눈으로 봅니다"]
    ];
    var c = $("#check-list");
    c.innerHTML = "";
    var doneMap = {};
    try { doneMap = JSON.parse(localStorage.getItem(KEY + "-check") || "{}"); } catch (e) { doneMap = {}; }
    function left() {
      return checks.filter(function (_, j) { return !doneMap[j]; }).length;
    }
    checks.forEach(function (a, i) {
      var d = el("div", "todo" + (doneMap[i] ? " done" : ""));
      var cb = el("input");
      cb.type = "checkbox";
      cb.checked = !!doneMap[i];
      cb.setAttribute("aria-label", a[0]);
      cb.addEventListener("change", function () {
        doneMap[i] = cb.checked;
        d.className = "todo" + (cb.checked ? " done" : "");
        try { localStorage.setItem(KEY + "-check", JSON.stringify(doneMap)); } catch (e) {}
        $("#todo-left").textContent = "남은 " + left() + "개";
      });
      d.appendChild(cb);
      var tx = el("div", "tx");
      var h1 = el("div", null, a[0] + " · " + a[1] + (typeof a[1] === "number" ? "건" : ""));
      h1.style.fontWeight = "600";
      tx.appendChild(h1);
      tx.appendChild(el("div", "meta", a[2]));
      d.appendChild(tx);
      c.appendChild(d);
    });
    $("#todo-left").textContent = "남은 " + left() + "개";
  }

  /* ---------- 05 발견 ---------- */
  function renderInsight() {
    var box = $("#findings");
    box.innerHTML = "";
    var ok = byStatus(rows, "채택");
    var ds = dates();
    var f = [];

    f.push(["채택률은 " + (ok.length / rows.length * 100).toFixed(1) + "%",
      META.date_min + " ~ " + META.date_max + " 사이 훑은 " + num(rows.length) + "건 중 " +
      num(ok.length) + "건을 채택했습니다. 대략 " + (rows.length / (ok.length || 1)).toFixed(1) + "건에 1건꼴입니다."]);

    var miss = [];
    GAL.forEach(function (g) {
      var t = CFG.criteria.daily_target[g];
      if (!t) return;
      var bad = ds.filter(function (d) {
        return byStatus(onDate(d), "채택").filter(function (r) { return r.갈래 === g; }).length < t;
      }).length;
      miss.push([g, bad]);
    });
    miss.sort(function (a, b) { return b[1] - a[1]; });
    if (miss.length) {
      f.push(["목표를 가장 자주 못 채운 갈래는 " + miss[0][0],
        ds.length + "일 중 " + miss[0][1] + "일이 목표(" + CFG.criteria.daily_target[miss[0][0]] +
        "건)에 못 미쳤습니다. " + miss.map(function (m) { return m[0] + " " + m[1] + "일"; }).join(" · ")]);
    }

    var top = ok.filter(isTop);
    f.push(["탑저널 논문은 채택 " + num(ok.length) + "건 중 " + top.length + "건",
      top.length
        ? "전체 채택의 " + (top.length / ok.length * 100).toFixed(1) + "% 입니다. 이 " + top.length +
          "건은 규칙에 따라 늘 맨 앞에 배치됩니다."
        : "이 기간에는 없습니다."]);

    var dom = countBy(ok, "국내해외");
    f.push(["채택 자료의 국내 · 해외 비중",
      "국내 " + num(dom["국내"] || 0) + "건 · 해외 " + num(dom["해외"] || 0) + "건. 해외 비중은 " +
      (((dom["해외"] || 0) / (ok.length || 1)) * 100).toFixed(1) + "% 입니다."]);

    var outs = byStatus(rows, "제외");
    var why = countBy(outs, "제외사유");
    var wk = Object.keys(why).sort(function (a, b) { return why[b] - why[a]; });
    f.push(["제외 사유 1위는 " + (wk[0] || "없음"),
      wk.length
        ? wk.slice(0, 3).map(function (k) { return k + " " + why[k] + "건"; }).join(" · ") +
          " 입니다. 제외 " + num(outs.length) + "건 기준."
        : "제외한 자료가 없습니다."]);

    var hold = byStatus(rows, "보류");
    var longest = hold.slice().sort(function (a, b) { return b.보류일수 - a.보류일수; })[0];
    f.push(["보류가 " + hold.length + "건 쌓여 있습니다",
      hold.length
        ? "가장 오래된 것은 " + longest.보류일수 + "일째입니다 (" + longest.갈래 + " · " + longest.수집일 +
          "). 보류를 며칠까지 들고 갈지는 아직 정해진 바 없습니다."
        : "쌓인 보류가 없습니다."]);

    f.forEach(function (a) {
      var d = el("div", "finding");
      d.appendChild(el("div", "h", a[0]));
      d.appendChild(el("div", "b", a[1]));
      box.appendChild(d);
    });
  }

  /* ---------- 기록하기 ---------- */
  var FORM_FIELDS = ["수집일", "갈래", "제목", "게재일", "출처", "국내해외", "저널등급",
                     "사건번호", "원문링크", "핵심내용", "방법론", "주요결론",
                     "업무관련성", "상태", "제외사유", "전원합의체"];
  function addRow() {
    var r = {};
    FORM_FIELDS.forEach(function (k) {
      var n = document.querySelector('[data-f="' + k + '"]');
      r[k] = n ? n.value.trim() : "";
    });
    if (!r.제목) { alert("제목을 적어 주세요."); return; }
    if (!r.수집일) r.수집일 = META.date_max;
    r.기록ID = "M" + String(added.length + 1).padStart(5, "0");
    r.보류일수 = r.상태 === "보류" ? Math.max(0, days(r.수집일, META.date_max)) : 0;
    added.push(r);
    rows = ORIG.concat(added);
    save();
    document.querySelectorAll("[data-f]").forEach(function (n) {
      if (n.tagName !== "SELECT" && n.dataset.f !== "수집일") n.value = "";
    });
    renderAll();
  }
  function resetAdded() {
    if (!confirm("내가 추가한 " + added.length + "줄과 내가 누른 채택 · 제외 판정을 모두 지우고 원본으로 되돌립니다. 계속할까요?")) return;
    added = [];
    판정 = {};
    try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + "-judge"); } catch (e) {}
    rows = ORIG.slice();
    save();
    renderAll();
  }
  function downloadCsv() {
    var cols = Object.keys(ORIG[0]);
    var lines = [cols.join(",")];
    rows.forEach(function (r) {
      lines.push(cols.map(function (c) {
        var raw = c === "상태" ? 상태of(r)
                : c === "저널등급" ? (탑저널of(r) ? "탑저널" : r.저널등급)
                : r[c];
        var v = String(raw === undefined || raw === null ? "" : raw);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(","));
    });
    var blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "부동산보고서-내보내기.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  function uploadCsv(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var txt = String(fr.result).replace(/^﻿/, "");
      var ls = txt.split(/\r?\n/).filter(function (l) { return l.trim(); });
      if (ls.length < 2) { alert("줄이 없습니다."); return; }
      var cols = ls[0].split(",");
      var got = [];
      ls.slice(1).forEach(function (l) {
        var v = l.split(","), o = {};
        cols.forEach(function (c, i) { o[c.trim()] = (v[i] || "").trim(); });
        if (o.제목) {
          o.기록ID = o.기록ID || ("U" + got.length);
          o.보류일수 = Number(o.보류일수 || 0);
          got.push(o);
        }
      });
      added = added.concat(got);
      rows = ORIG.concat(added);
      save();
      renderAll();
      alert(got.length + "줄을 더했습니다.");
    };
    fr.readAsText(file, "utf-8");
  }

  /* ---------- 탭 ---------- */
  function showTab(id) {
    document.querySelectorAll(".tab").forEach(function (t) {
      t.setAttribute("aria-selected", String(t.dataset.tab === id));
    });
    document.querySelectorAll(".page").forEach(function (p) {
      p.classList.toggle("hide", p.dataset.page !== id);
    });
  }

  function renderAll() {
    renderToday();
    renderTrend();
    renderTable();
    renderTodo();
    renderInsight();
  }

  /* ---------- 시작 ---------- */
  function init() {
    판정불러오기();
    기간불러오기();
    뉴스조건불러오기();
    load();
    기본기간깔기();
    var sel = $("#dsel");
    dates().slice().reverse().forEach(function (d) {
      var o = el("option", null, d);
      o.value = d;
      sel.appendChild(o);
    });
    sel.value = META.date_max;
    sel.addEventListener("change", renderToday);

    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () { showTab(t.dataset.tab); });
      t.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showTab(t.dataset.tab); }
      });
    });
    $("#q").addEventListener("input", renderTable);
    $("#fgal").addEventListener("change", renderTable);
    $("#fstat").addEventListener("change", renderTable);
    document.querySelectorAll("#thead th").forEach(function (th) {
      th.addEventListener("click", function () {
        var k = th.dataset.k;
        if (sortKey === k) sortDir = -sortDir;
        else { sortKey = k; sortDir = 1; }
        renderTable();
      });
    });
    $("#btn-add").addEventListener("click", addRow);
    $("#btn-reset").addEventListener("click", resetAdded);
    $("#btn-dl").addEventListener("click", downloadCsv);
    $("#file").addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) uploadCsv(e.target.files[0]);
    });
    var dfield = document.querySelector('[data-f="수집일"]');
    if (dfield) dfield.value = META.date_max;

    // 채택한 것이 하나도 없는 날이면 「전체」로 열어 준다.
    // (실제 수집 자료는 전부 보류로 들어오므로 채택 화면이 비어 보인다)
    if (!byStatus(onDate(META.date_max), "채택").length) todayFilter = "전체";

    save();
    showTab(CFG.menu_items[0].id);
    renderAll();
  }
  /* 로더가 자료를 받은 뒤에 이 파일을 띄우므로, 이미 화면이 준비된
     상태일 수 있다. 그럴 때는 바로 init 을 부른다. */
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
