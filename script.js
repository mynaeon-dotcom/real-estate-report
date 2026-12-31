/* 부동산 보고서 웹앱 · 화면 동작
   자료는 index.html 안의 APP_DATA(원본)에 들어 있다. 인터넷에서 아무것도 불러오지 않는다. */
(function () {
  "use strict";
  var CFG = window.APP_CONFIG, ORIG = window.APP_DATA, META = window.APP_META;
  var KEY = CFG.storage_key;
  // 법령은 2026-09-20 에 뺐다 (부장님 지시). 수집기도 더는 모으지 않는다.
  var GAL = ["논문", "뉴스", "지표"];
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
    // 법령은 화면에서 통째로 뺀다 (2026-09-20 · 부장님 지시). 원본 자료는 그대로 두고
    // 여기서만 거른다. 되살리려면 이 filter 한 줄을 지우고 GAL 에 "법령" 을 넣는다.
    rows = ORIG.concat(added).filter(function (r) { return r.갈래 !== "법령"; });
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
  // 예측 바탕줄(지수 시계열)은 모델이 읽는 자료이지 보고서에 싣는 항목이 아니다.
  // 그래서 건수·표·판정에서 모두 뺀다. 예측 판만 따로 읽어 쓴다.
  function 예측바탕인가(r) {
    return r.갈래 === "지표" && (r.지표묶음 === "예측" || r.지표묶음 === "예측구" || r.지표묶음 === "금리장기"
      || r.지표묶음 === "보조장기");
  }
  function onDate(d) {
    return rows.filter(function (r) { return r.수집일 === d && !예측바탕인가(r); });
  }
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
  /* 보고서에 실릴 것(논문 · 뉴스 · 재결 · 판례)이 실제로 수집된 날만.
     지표만 새로 받은 날을 「볼 날짜」기본값으로 잡으면 논문 · 뉴스가 0건이라
     검색이 고장 난 것처럼 보인다. 2026-09-20 에 실제로 그렇게 보였다. */
  function 보고서있는날들() {
    var s = {};
    rows.forEach(function (r) { if (r.갈래 !== "지표") s[r.수집일] = 1; });
    return Object.keys(s).sort();
  }
  function 기본볼날짜() {
    var d = 보고서있는날들();
    if (d.length) return d[d.length - 1];
    var a = dates();
    return a.length ? a[a.length - 1] : META.date_max;
  }

  /* ---------- 갈래별 검색기간 ----------
     게재일(논문 게재일 · 기사 게재일 · 재결일 · 선고일)을 기준으로 거른다. */
  // 논문 · 재결 · 판례는 같은 기간을 쓴다 (부장님 지시). 뉴스는 따로 둔다.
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
  function 날짜빼기(iso, n) {
    var p = String(iso).split("-");
    var d = new Date(Date.UTC(+p[0], (+p[1] || 1) - 1, +p[2] || 1));
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  }
  /* 기간을 셀 기준일. 브라우저의 오늘이 아니라 「자료의 마지막 날」이다
     (config.md · base_date: data_last_day). 자료를 어제 받아 두었는데 오늘 기준으로
     한 주를 자르면 그 갈래가 통째로 비어 「검색이 안 된다」로 보인다. */
  function 기준일(gal) {
    var 실제 = 자료기간(gal);
    var 오늘것 = 오늘();
    var 끝 = (실제 && 실제.까지) || META.date_max || 오늘것;
    return 끝 > 오늘것 ? 오늘것 : 끝;   // 앞날 게재일이 섞여 있으면 오늘에서 막는다
  }
  function 기본기간(gal) {
    // 갈래마다 유효기간이 다르다 — CLAUDE.md · 뉴스 7일 · 논문 3년.
    // 논문에까지 한 주를 씌우면 20건 중 5건만 남는다. 실제로 그렇게 보였다.
    var 일수 = (CFG.criteria.stale_days || {})[gal];
    if (!isFinite(일수) || 일수 <= 0) 일수 = 7;
    var 끝 = 기준일(gal);
    return { 부터: 날짜빼기(끝, 일수 - 1), 까지: 끝, 기본: true };
  }
  function 기간불러오기() {
    try { 기간 = JSON.parse(localStorage.getItem(KEY + "-period") || "{}"); }
    catch (e) { 기간 = {}; }
  }
  function 기본기간깔기() {
    // 갈래마다 제 유효기간으로 깐다 (뉴스 7일 · 논문 3년).
    // 손으로 정한 기간은 그대로 두고, 「기본」으로 깔려 있던 것만 다시 계산한다.
    // 그러지 않으면 예전에 저장된 옛 기본값(브라우저 오늘 기준 한 주)이 계속 남는다.
    ["논문", "뉴스"].forEach(function (gal) {
      if (기간[gal] && !기간[gal].기본) return;
      기간[gal] = 기본기간(gal);
    });
    delete 기간["지표"];   // 지표는 기간으로 거르지 않는다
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

    // 갈래마다 유효기간이 다르다. 버튼에도 그 갈래의 값을 적는다.
    var 일수 = (CFG.criteria.stale_days || {})[gal] || 7;
    var 기본글 = 일수 >= 365 ? ("최근 " + Math.round(일수 / 365) + "년")
               : 일수 >= 28 ? ("최근 " + Math.round(일수 / 30) + "달")
               : ("최근 " + Math.round(일수 / 7) + "주");
    var 한주 = el("button", "btn small ghost", 기본글);
    한주.type = "button";
    한주.title = "자료의 마지막 날부터 거꾸로 " + 일수 + "일 (" + gal + " 유효기간)";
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
  function 본문of(r) {
    return ((r.제목 || "") + " " + (r.제목한글 || "") + " " +
            (r.핵심내용 || "") + " " + (r.핵심내용한글 || "")).toLowerCase();
  }
  /* 이 기사가 그 주제(낱말 묶음)에 걸리는가 */
  function 주제걸림(r, 쌍) {
    var 본문 = 본문of(r);
    return 쌍[1].some(function (w) { return 본문.indexOf(w.toLowerCase()) >= 0; });
  }
  /* 수기로 적어 넣은 말에 걸리는가 (쉼표나 빈칸으로 여러 개) */
  function 수기걸림(r, 글) {
    var 본문 = 본문of(r);
    return String(글).toLowerCase().split(/[,\s]+/).filter(Boolean)
             .some(function (w) { return 본문.indexOf(w) >= 0; });
  }

  function 걸린조건(r) {
    // 이 기사가 어떤 주제 · 어떤 말에 걸렸는지 목록으로 돌려준다
    var 본문 = 본문of(r);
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
    var 글 = (뉴스조건.글 || "").trim();
    if (!고른것.length && !글) return true;
    var 맞나 = false;
    고른것.forEach(function (이름) {
      뉴스주제.forEach(function (쌍) {
        if (쌍[0] === 이름 && 주제걸림(r, 쌍)) 맞나 = true;
      });
    });
    if (!맞나 && 글) 맞나 = 수기걸림(r, 글);
    return 맞나;
  }
  /* ================= 뉴스 빅데이터 분석 =================
     뉴스 제목에서 지역과 낱말을 뽑아 많이 나온 차례로 15위까지 보여 준다.

     ▸ 세는 단위는 「기사 건수」다
       한 기사에 「서울」이 세 번 나와도 1건으로 센다. 그래야 제목이 긴 기사
       하나가 순위를 흔들지 않는다.

     ▸ 지역은 세 가지로 잡는다
       ① 시 · 도 17곳 — 「경기」가 「경기침체」에 걸리지 않도록, 뒤에 도 · 시 ·
          광역시 같은 말이 붙거나 한글이 아닌 것이 오는 자리만 센다.
       ② 시 · 군 · 구 — 이름을 적어 두고 찾는다 (자치구 단위).
       ③ 법정동 — 「○○동 · ○○읍」 꼴을 찾는다. 「부동 · 변동 · 재가동」처럼
          지역이 아닌 말은 따로 걸러 낸다.
       「면」은 넣지 않았다. 「없으면 · 살펴보면」이 모두 걸려 들어온다.

     ▸ 낱말은 형태소 분석기 없이 뽑는다
       브라우저에서 도는 화면이라 분석기를 쓸 수 없다. 대신 한글 덩어리에서
       조사(은 · 는 · 이 · 가 · 에서 …)를 떼어 내고, 뜻이 없는 말을 걸러 낸다.
       영어는 「real estate · housing market」처럼 둘이 한 뜻인 것을 먼저 묶는다.
       어림한 방법이라 완벽하지 않다. 순위를 참고로만 보시라.

     ▸ 바탕은 제목뿐이다
       지금 자료는 핵심내용 칸이 모두 비어 있다(2026-09-21 기준). 본문이 채워지면
       아래 뉴스글() 에서 제목과 함께 읽도록 한 줄만 고치면 된다. */

  var 시도이름 = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종",
                  "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
  var 시군구이름 = (
    "강남구 강동구 강북구 강서구 관악구 광진구 구로구 금천구 노원구 도봉구 동대문구 동작구 " +
    "마포구 서대문구 서초구 성동구 성북구 송파구 양천구 영등포구 용산구 은평구 종로구 중랑구 " +
    "해운대구 수영구 연제구 사하구 금정구 기장군 남동구 부평구 계양구 미추홀구 강화군 옹진군 " +
    "유성구 대덕구 달서구 달성군 광산구 울주군 " +
    "수원시 성남시 고양시 용인시 부천시 안산시 안양시 남양주시 화성시 평택시 의정부시 시흥시 " +
    "파주시 김포시 광명시 군포시 하남시 오산시 양주시 이천시 구리시 안성시 포천시 의왕시 " +
    "여주시 양평군 동두천시 과천시 가평군 연천군 " +
    "춘천시 원주시 강릉시 동해시 속초시 삼척시 태백시 홍천군 횡성군 영월군 평창군 정선군 철원군 " +
    "청주시 충주시 제천시 천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 " +
    "전주시 군산시 익산시 정읍시 남원시 김제시 목포시 여수시 순천시 나주시 광양시 " +
    "포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 " +
    "창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 서귀포시").split(/\s+/);

  var 동아님 = {};
  ("부동 변동 이동 자동 운동 공동 활동 행동 노동 감동 출동 연동 협동 파동 진동 작동 가동 " +
   "재가동 반동 태동 충동 아동 소동 유동 기동 고동 격동 선동 노동조 공동주")
    .split(/\s+/).forEach(function (w) { 동아님[w] = 1; });

  var 시도규칙 = 시도이름.map(function (이름) {
    return [이름, new RegExp(이름 + "(?:특별자치시|특별자치도|특별시|광역시|도|시|권)?(?![가-힣])")];
  });
  var 시군구규칙 = 시군구이름.map(function (이름) {
    return [이름, new RegExp(이름 + "(?![가-힣])")];
  });
  var 동규칙 = /[가-힣]{2,4}(?:동|읍)(?![가-힣])/g;

  var 영어묶음 = ["real estate", "housing market", "home prices", "house prices",
                  "interest rate", "property tax", "land use", "affordable housing",
                  "mortgage rate", "commercial property", "housing supply",
                  "rental market", "home sales", "property market"];
  var 조사들 = ["으로써", "에서는", "에서도", "이라는", "라는", "으로", "에서", "에게",
                "부터", "까지", "보다", "처럼", "마다", "이나", "와의", "과의", "의",
                "은", "는", "이", "가", "을", "를", "에", "도", "만", "과", "와", "로"];
  var 버릴말 = {};
  ("있다 없다 대한 위한 통해 관련 대해 이번 오늘 내일 지난 올해 작년 내년 최근 지금 현재 " +
   "그리고 하지만 그러나 때문 경우 가능 추진 확대 축소 증가 감소 계획 예정 발표 밝혀 전망 " +
   "기자 단독 속보 종합 사진 영상 인터뷰 칼럼 사설 오피니언 뉴스 기사 보도 취재 앵커 " +
   "한다 했다 된다 됐다 하는 되는 이라 라고 이며 라며 지난해 만에 위해 대비 관련해 없으면 " +
   "무슨 어떤 이런 저런 그런 이후 이전 동안 사이 정도 수준 규모 방안 방침 여부 등의 또는")
    .split(/\s+/).forEach(function (w) { 버릴말[w] = 1; });
  var 영어버릴말 = {};
  ("the and for with from that this has have are was were will can its new not you your " +
   "who what when where how why all out been more than into over about after before " +
   "say says said amid ahead but top get set may via per year years week month day days " +
   "one two three first second last next now here there their they them his her our " +
   "under above down off also just only very much many most some any each other " +
   "report reports news article read full story update updates latest live watch video")
    .split(/\s+/).forEach(function (w) { 영어버릴말[w] = 1; });

  /* 분석에 쓸 글. 제목 끝에 붙은 「 - 언론사」를 떼어 낸다.
     그러지 않으면 언론사 이름이 낱말 순위를 다 차지한다. */
  function 뉴스글(r) {
    var t = (r.제목 || "").trim();
    var 출처 = (r.출처 || "").trim();
    if (출처 && t.slice(-출처.length) === 출처) {
      t = t.slice(0, t.length - 출처.length).replace(/[\s\-–—·|]+$/, "");
    }
    // 본문이 채워지면 아래 두 칸도 함께 읽는다
    return [t, r.제목한글 || "", r.핵심내용 || "", r.핵심내용한글 || ""]
             .filter(Boolean).join(" ");
  }

  function 지역뽑기(글) {
    var 본 = {}, i, m;
    for (i = 0; i < 시군구규칙.length; i++) {
      if (시군구규칙[i][1].test(글)) 본[시군구규칙[i][0]] = 1;
    }
    for (i = 0; i < 시도규칙.length; i++) {
      if (시도규칙[i][1].test(글)) 본[시도규칙[i][0]] = 1;
    }
    동규칙.lastIndex = 0;
    while ((m = 동규칙.exec(글)) !== null) {
      if (!동아님[m[0]]) 본[m[0]] = 1;
    }
    return Object.keys(본);
  }

  function 단어뽑기(글) {
    var 낮 = 글.toLowerCase(), 본 = {}, i, m;
    for (i = 0; i < 영어묶음.length; i++) {
      if (낮.indexOf(영어묶음[i]) >= 0) {
        본[영어묶음[i]] = 1;
        낮 = 낮.split(영어묶음[i]).join(" ");
      }
    }
    var 한글 = /[가-힣]{2,}/g;
    while ((m = 한글.exec(글)) !== null) {
      var 말 = m[0];
      for (i = 0; i < 조사들.length; i++) {
        var j = 조사들[i];
        if (말.length - j.length >= 2 && 말.slice(-j.length) === j) {
          말 = 말.slice(0, 말.length - j.length);
          break;
        }
      }
      if (말.length >= 2 && !버릴말[말]) 본[말] = 1;
    }
    var 영 = /[a-z][a-z\-']{2,}/g;
    while ((m = 영.exec(낮)) !== null) {
      if (!영어버릴말[m[0]]) 본[m[0]] = 1;
    }
    return Object.keys(본);
  }

  /* ---------- 분석 대상 ----------
     분석판은 뉴스 표가 지금 보여 주는 바로 그 목록을 센다.
     볼 날짜 · 상태 · 검색기간 · 검색조건을 모두 거친 뒤의 것이다.
     (2026-09-21 에 고쳤다. 전에는 분석판이 제 기간으로 따로 세어서,
      검색조건을 걸어도 순위가 꿈쩍하지 않았다.) */
  var 뉴스분석 = { 무엇: "지역" };
  var 분석캐시 = {};
  var 기간일수 = { "주": 7, "월": 30, "분기": 90 };
  var 기간말 = { "주": "이번주", "월": "이번달", "분기": "이번분기" };

  function 뉴스보일목록() {
    var 것 = onDate(볼날짜).filter(function (r) { return r.갈래 === "뉴스"; });
    if (todayFilter !== "전체") 것 = byStatus(것, todayFilter);
    return 것.filter(기간맞나).filter(뉴스조건맞나);
  }

  /* 주 · 월 · 분기 단추는 뉴스 검색기간을 그만큼으로 맞춘다.
     따로 노는 기간을 하나 더 두면 화면에 기간이 둘이 되어 헷갈린다. */
  function 분석기간만들기(기) {
    var 끝 = 기준일("뉴스");
    return { 부터: 날짜빼기(끝, (기간일수[기] || 7) - 1), 까지: 끝 };
  }
  function 지금기간표() {
    var p = 기간["뉴스"];
    if (!p) return null;
    var 것 = ["주", "월", "분기"], i;
    for (i = 0; i < 것.length; i++) {
      var 후 = 분석기간만들기(것[i]);
      if (p.부터 === 후.부터 && p.까지 === 후.까지) return 것[i];
    }
    return null;
  }

  function 뉴스분석하기(목록) {
    // 거르는 조건이 그대로면 다시 세지 않는다 (1,200건 × 낱말 뽑기는 가볍지 않다)
    var 열쇠 = [볼날짜, todayFilter, JSON.stringify(기간["뉴스"] || {}),
                JSON.stringify(뉴스조건.주제 || []), 뉴스조건.글 || "",
                목록.length].join("|");
    if (분석캐시.열쇠 === 열쇠) return 분석캐시.값;
    var 지역수 = {}, 단어수 = {};
    목록.forEach(function (r) {
      var 글 = 뉴스글(r);
      지역뽑기(글).forEach(function (x) { 지역수[x] = (지역수[x] || 0) + 1; });
      단어뽑기(글).forEach(function (x) { 단어수[x] = (단어수[x] || 0) + 1; });
    });
    function 줄세우기(통) {
      return Object.keys(통).map(function (k) { return { 말: k, 수: 통[k] }; })
        .sort(function (a, b) {
          return b.수 - a.수 || (a.말 < b.말 ? -1 : a.말 > b.말 ? 1 : 0);
        });
    }
    분석캐시 = { 열쇠: 열쇠, 값: { 지역: 줄세우기(지역수), 단어: 줄세우기(단어수) } };
    return 분석캐시.값;
  }

  function 뉴스분석판() {
    var 목록 = 뉴스보일목록();
    var 것 = 뉴스분석하기(목록);
    var 표 = 지금기간표();
    var p = 기간["뉴스"] || {};
    var 실제 = 자료기간("뉴스");
    var box = el("div", "bigdata");

    var 머리 = el("div", "bd-head");
    머리.appendChild(el("div", "bd-title",
      (표 ? 기간말[표] : "지금 검색 결과에서") + " 가장 많이 언급된 " + 뉴스분석.무엇));
    머리.appendChild(el("span", "spacer"));
    var 고르개 = el("div", "bd-toggle");
    ["지역", "단어"].forEach(function (무엇) {
      var b = el("button", "bd-tab" + (뉴스분석.무엇 === 무엇 ? " on" : ""), 무엇);
      b.type = "button";
      b.addEventListener("click", function () { 뉴스분석.무엇 = 무엇; renderToday(); });
      고르개.appendChild(b);
    });
    머리.appendChild(고르개);
    box.appendChild(머리);

    var 줄2 = el("div", "bd-sub");
    ["주", "월", "분기"].forEach(function (기) {
      var b = el("button", "btn small" + (표 === 기 ? "" : " ghost"), 기 + "단위");
      b.type = "button";
      b.title = "뉴스 검색기간을 " + 기간일수[기] + "일로 맞춥니다";
      b.addEventListener("click", function () { 기간쓰기("뉴스", 분석기간만들기(기)); });
      줄2.appendChild(b);
    });
    줄2.appendChild(el("span", "desc",
      (p.부터 || "처음") + " ~ " + (p.까지 || "끝") + " · 기사 " + num(목록.length) + "건"));

    // 지금 무엇으로 걸러 놓았는지 한눈에 보이게 (분석이 이것을 따라간다는 표시)
    var 조건들 = (뉴스조건.주제 || []).slice();
    if ((뉴스조건.글 || "").trim()) 조건들.push("수기 “" + 뉴스조건.글.trim() + "”");
    if (todayFilter !== "전체") 조건들.push("상태 " + todayFilter);
    줄2.appendChild(el("span", "bd-cond",
      조건들.length ? ("검색조건 · " + 조건들.join(" + ")) : "검색조건 없음"));
    if (실제 && p.부터 && 실제.부터 > p.부터) {
      줄2.appendChild(el("span", "bd-warn",
        "※ 가진 뉴스가 " + 실제.부터 + " 부터라 이 기간을 다 채우지 못합니다"));
    }
    box.appendChild(줄2);

    var 순위 = 것[뉴스분석.무엇] || [];
    var 통 = el("div", "tablebox");
    var tb = el("table", "bd-table");
    var head = el("thead");
    var hr = el("tr");
    hr.appendChild(el("th", "bd-rank", ""));
    hr.appendChild(el("th", null, "용어"));
    hr.appendChild(el("th", "bd-n", "빈도수"));
    head.appendChild(hr);
    tb.appendChild(head);
    var body = el("tbody");
    for (var i = 0; i < 15; i++) {
      var tr = el("tr");
      tr.appendChild(el("td", "bd-rank", String(i + 1)));
      tr.appendChild(el("td", null, 순위[i] ? 순위[i].말 : ""));
      tr.appendChild(el("td", "bd-n", 순위[i] ? num(순위[i].수) : ""));
      body.appendChild(tr);
    }
    tb.appendChild(body);
    통.appendChild(tb);
    box.appendChild(통);

    if (!목록.length) {
      box.appendChild(el("p", "bd-warn",
        "※ 지금 조건에 맞는 뉴스가 없어 순위가 비어 있습니다. "
        + "볼 날짜 · 검색기간 · 검색조건을 넓혀 보십시오."));
    }
    box.appendChild(el("p", "desc",
      "아래 검색기간 · 검색조건을 바꾸면 이 순위도 함께 바뀝니다. "
      + "한 기사에 같은 말이 여러 번 나와도 1건으로 셉니다. 서로 다른 "
      + 뉴스분석.무엇 + " " + num(순위.length) + "개 가운데 15위까지입니다. "
      + (뉴스분석.무엇 === "지역"
          ? "시 · 도, 시 · 군 · 구, 그리고 「○○동 · ○○읍」 꼴을 찾습니다. 국내 기사에서만 잡힙니다."
          : "형태소 분석기 없이 조사를 떼어 내고 뜻 없는 말을 걸러 낸 어림값입니다.")
      + " 지금은 제목만 읽습니다 (핵심내용 칸이 비어 있습니다)."));
    return box;
  }
  /* ---------- 검색결과 ----------
     총 몇 건이 나왔는지와, 조건 하나하나가 기간 안에서 몇 건을 잡는지 보여 준다.
     괄호 안 숫자는 「그 조건만 걸었을 때」의 건수라, 체크하기 전에도 미리 알 수 있다. */
  function 뉴스결과판(기간안목록, 결과목록) {
    var box = el("div", "newsresult");
    var head = el("div", "nf-head");
    head.appendChild(el("span", "nf-title", "검색결과"));
    head.appendChild(el("span", "desc",
      "괄호 안은 그 조건 하나만 걸었을 때 검색기간 안에서 나오는 건수입니다"));
    box.appendChild(head);

    var 조건있나 = (뉴스조건.주제 || []).length || (뉴스조건.글 || "").trim();
    var 총 = el("div", "nr-total");
    총.appendChild(el("span", "nr-lab", "총"));
    총.appendChild(el("b", null, num(결과목록.length) + "건"));
    총.appendChild(el("span", "desc",
      조건있나 ? ("검색기간 안 " + num(기간안목록.length) + "건 가운데")
               : ("조건을 걸지 않아 검색기간 안 " + num(기간안목록.length) + "건 전부입니다")));
    box.appendChild(총);

    var 줄 = el("div", "nr-items");
    function 한칸(이름, 건수, 켜짐) {
      var s = el("span", "nr-item" + (켜짐 ? " on" : ""));
      s.appendChild(el("b", null, 이름));
      s.appendChild(document.createTextNode("(" + num(건수) + "건)"));
      줄.appendChild(s);
    }
    뉴스주제.forEach(function (쌍) {
      var n = 기간안목록.filter(function (r) { return 주제걸림(r, 쌍); }).length;
      한칸(쌍[0], n, (뉴스조건.주제 || []).indexOf(쌍[0]) >= 0);
    });
    var 글 = (뉴스조건.글 || "").trim();
    한칸("수기", 글 ? 기간안목록.filter(function (r) { return 수기걸림(r, 글); }).length : 0, !!글);
    box.appendChild(줄);
    return box;
  }

  function 뉴스조건박스(전체수, 남은수) {
    var box = el("div", "newsfilter");
    var head = el("div", "nf-head");
    head.appendChild(el("span", "nf-title", "검색조건"));
    head.appendChild(el("span", "desc",
      "체크한 주제나 적어 넣은 말이 제목 · 주요내용에 들어 있는 기사만 봅니다"));
    box.appendChild(head);

    /* ⛔ 체크한 것을 이 함수 안의 변수에만 담아 두면 안 된다.
       화면을 다시 그리는 일은 검색 말고도 많다 — 검색기간의 [검색] · [최근 N] ·
       [전체], 볼 날짜 바꾸기, 예측 판의 기간 · 지역 누르기가 모두 다시 그린다.
       그때마다 이 박스가 새로 만들어지므로, 아직 어디에도 새기지 않은 체크는
       통째로 사라진다. 그래서 「검색조건이 해제된다」로 보였다.
       ⇒ 체크하는 즉시 뉴스조건에 새기고 저장한다. 목록을 다시 거르는 것만
          [검색] 을 누를 때 한다. */
    var 줄 = el("div", "nf-chips");
    뉴스주제.forEach(function (쌍) {
      var 켜짐 = (뉴스조건.주제 || []).indexOf(쌍[0]) >= 0;
      var lab = el("label", "nf-chip" + (켜짐 ? " on" : ""));
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = 켜짐;
      cb.addEventListener("change", function () {
        var 목록 = (뉴스조건.주제 || []).slice();
        var i = 목록.indexOf(쌍[0]);
        if (cb.checked && i < 0) 목록.push(쌍[0]);
        if (!cb.checked && i >= 0) 목록.splice(i, 1);
        뉴스조건.주제 = 목록;
        뉴스조건저장();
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
    // 적어 넣던 글도 다시 그릴 때 사라지면 안 된다. 칠 때마다 초안으로 새겨 둔다.
    글칸.value = (뉴스조건.글초안 !== undefined ? 뉴스조건.글초안 : 뉴스조건.글) || "";
    글칸.setAttribute("aria-label", "뉴스 수기 검색어");
    글칸.addEventListener("input", function () {
      뉴스조건.글초안 = 글칸.value;
      뉴스조건저장();
    });
    // 칸에서 손을 떼면(다른 단추를 누르면) 그 말도 조건으로 굳힌다
    글칸.addEventListener("change", function () {
      뉴스조건.글 = 글칸.value;
      뉴스조건.글초안 = 글칸.value;
      뉴스조건저장();
    });
    글칸.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); 적용(); }
    });
    밑.appendChild(글칸);

    function 적용() {
      뉴스조건.글 = 글칸.value;
      뉴스조건.글초안 = 글칸.value;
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
      뉴스조건 = { 주제: [], 글: "", 글초안: "" };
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
          "「지금 보는 것」의 단추나 「볼 날짜」를 바꿔 보십시오."));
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
        td2.appendChild(el("span", "bignum", 지표값글(r.지표값)));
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
        // 재결 · 판례는 제목 · 링크 · 채택여부만 본다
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

  /* ================= 부동산 예측 엔진 · 그래디언트 부스팅 =================
     지수 시계열을 받아 앞으로 1년 · 2년 · 3년 · 5년을 내다본다.

     방법 — 그래디언트 부스팅 회귀나무(GBDT). 얕은 나무를 수백 그루 이어 붙이되,
     각 그루는 앞 그루들이 남긴 오차만 맞히도록 배운다. 표 형태 자료에서 가장
     꾸준히 이기는 방법이고, 예측 대회에서도 시계열을 이렇게 푼다.

     ▸ 한 지역만 보지 않는다 (global model)
       같은 분야(예: 아파트)의 시도 18곳을 한 표에 쌓아 모델 하나로 배운다.
       한 지역만 보면 200여 시점뿐이라 나무가 외울 것이 없다. 18곳을 합치면
       3천~4천 시점이 되고, "이런 모양이면 1년 뒤 이만큼 간다" 는 규칙을
       지역을 건너뛰며 배운다. 지역 고유의 성격은 「지역」 특성으로 따로 준다.

     ▸ 되풀이해 이어 붙이지 않는다 (direct multi-horizon)
       1개월 뒤를 맞혀 그 값을 다시 넣어 2개월 뒤를 맞히면 오차가 눈덩이로 커진다.
       그래서 「앞선기간 h」 자체를 특성으로 주고 log(지수[t+h]) - log(지수[t]) 를
       바로 맞힌다. h 는 1 · 3 · 6 · 12 · 24 · 36 · 60 · 120 개월처럼 몇 자리만
       배우고 사이는 곧게 이어 준다.

     ▸ 앞날을 지어내지 않는다
       설명변수로 쓰는 인구 구조(생산연령인구 비중 · 고령인구 비중)는 KOSIS
       장래인구추계라 2052년까지 공식 수치가 이미 있다. 즉 "h 개월 뒤 인구가
       얼마나 바뀌는지" 를 지금 알 수 있고, 이것을 그대로 특성으로 넣는다.
       고용률 · 순이동은 앞날 공식 수치가 없으므로 마지막 실측값을 이어 둔다.

     ▸ 주택 공급을 함께 본다 (2026-09-26 에 넣음)
       국토교통부 통계누리의 착공 · 준공 · 분양 호수를 특성 3개로 넣는다.
       분야마다 공급을 넣은 모델과 뺀 모델을 둘 다 감추고 맞혀 보아, 더 잘 맞힌 쪽을 쓴다.
       공급 통계는 한 달 늦게 나오므로 t 달에는 t-1 달까지의 공급만 쓴다.
       앞날 공급은 공식 수치가 없으므로 지어내지 않는다 — 지금까지의 흐름만 넣는다.
       (지금 쌓인 착공이 2~3년 뒤 준공이 된다는 것은 「착공 대비 준공」 특성이 담는다.)

     ▸ 기준선을 함께 두고 자료가 고르게 한다
       GBDT · 무변동("지금 값이 이어진다") · 표류 랜덤워크 셋을 두고, 감춰 둔
       뒤 기간에서 실제로 잘 맞힌 만큼 섞는다. 먼 앞에서는 어떤 기계학습도
       무변동을 이기기 어렵다. 그것을 숨기지 않고 자료가 정하게 한다.

     ▸ 성적은 화면에서 그때그때 잰다
       아래 「이 숫자는 어떻게 나왔나」에 적히는 배수 · 적중률은 미리 적어 둔
       값이 아니라, 지금 이 자료로 감추고 맞혀 본 결과를 그 자리에서 계산한 것이다.

     전부 로그로 계산한다. 지수는 비율로 움직이므로 로그가 맞다.
     ==================================================== */

  /* ---------- 작은 도구 ---------- */
  function mean(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function quantile(sorted, p) {
    if (!sorted.length) return 0;
    var i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function 표준편차(a) {
    if (a.length < 2) return 0;
    var m = mean(a), s = 0, i;
    for (i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1));
  }
  function 중앙값(a) {
    var s = a.filter(isFinite).slice().sort(function (x, y) { return x - y; });
    return s.length ? quantile(s, 0.5) : 0;
  }

  /* ================= 그래디언트 부스팅 (히스토그램 방식) =================
     특성값을 미리 구간(bin)으로 바꿔 두면, 나무를 칠 때마다 정렬할 필요가 없어
     브라우저에서도 순식간에 끝난다. LightGBM 이 쓰는 방식과 같은 생각이다. */

  /* 빈칸(NaN)은 0번 칸에 따로 두고, 값이 있는 것은 1~24번 칸에 나눈다.
     예전에는 빈칸을 「가장 작은 값」과 같은 칸에 넣었다. 그러면 자료가 늦게 시작하는
     특성(주택 공급은 2011년부터)에서 「2006~2010년」과 「공급이 가장 적은 달」이 한데
     묶여, 나무가 금융위기 무렵의 움직임을 공급 탓으로 배웠다 (2026-09-26 에 확인).
     0번 칸을 따로 두면 나무가 첫 가지에서 「빈칸이냐 아니냐」를 가를 수 있다.
     빈칸이 없는 특성은 칸 번호가 하나씩 밀릴 뿐이라 예측이 전과 똑같다. */
  var GB나눔 = 24;        // 값이 있는 것을 몇 구간으로 나눌지
  var GB칸 = GB나눔 + 1;  // 빈칸 칸 하나를 더한 전체 칸 수

  function 구간경계(열) {
    var s = [], i;
    for (i = 0; i < 열.length; i++) if (isFinite(열[i])) s.push(열[i]);
    s.sort(function (a, b) { return a - b; });
    var 경계 = [];
    for (i = 1; i < GB나눔; i++) {
      var v = quantile(s, i / GB나눔);
      if (!경계.length || v > 경계[경계.length - 1]) 경계.push(v);
    }
    return 경계;
  }
  function 어느칸(v, 경계) {
    if (!isFinite(v)) return 0;
    var lo = 0, hi = 경계.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (v <= 경계[mid]) hi = mid; else lo = mid + 1;
    }
    return lo + 1;
  }

  /* 잔차 g 를 가장 잘 가르는 자리를 찾아 얕은 나무 한 그루를 친다. */
  function 나무치기(구간, g, idx, 설정, 이득합) {
    var P = 구간.length;
    // 값이 한 칸에만 몰린 열은 어디서도 가를 수 없으니 훑지 않는다 (결과는 같고 빨라진다)
    var 쓸열 = 설정.쓸열 || null, 열수 = 쓸열 ? 쓸열.length : P;
    var 깊이 = 설정.깊이, 최소 = 설정.최소잎;

    function 만들기(시작, 끝, d) {
      var n = 끝 - 시작, i, j, b;
      var 합 = 0;
      for (i = 시작; i < 끝; i++) 합 += g[idx[i]];
      var 잎 = { 값: n ? 합 / n : 0 };
      if (d >= 깊이 || n < 2 * 최소) return 잎;

      var 최선 = null;
      // 이 마디의 줄 번호와 잔차를 한 번만 모아 둔다 (변수마다 다시 찾지 않도록 · 결과는 같다)
      var 줄들 = idx.subarray(시작, 끝), gl = new Float64Array(n);
      for (i = 0; i < n; i++) gl[i] = g[줄들[i]];
      var hs = new Float64Array(GB칸), hc = new Float64Array(GB칸);
      for (var jj = 0; jj < 열수; jj++) {
        j = 쓸열 ? 쓸열[jj] : jj;
        var col = 구간[j];
        hs.fill(0); hc.fill(0);
        for (i = 0; i < n; i++) {
          var bb = col[줄들[i]];
          hs[bb] += gl[i];
          hc[bb] += 1;
        }
        var 왼합 = 0, 왼수 = 0;
        for (b = 0; b < GB칸 - 1; b++) {
          왼합 += hs[b]; 왼수 += hc[b];
          var 오수 = n - 왼수;
          if (왼수 < 최소 || 오수 < 최소) continue;
          var 오합 = 합 - 왼합;
          var 이득 = 왼합 * 왼합 / 왼수 + 오합 * 오합 / 오수 - 합 * 합 / n;
          if (!최선 || 이득 > 최선.이득) 최선 = { j: j, b: b, 이득: 이득 };
        }
      }
      if (!최선 || !(최선.이득 > 1e-12)) return 잎;
      이득합[최선.j] += 최선.이득;

      var col2 = 구간[최선.j], 왼목록 = [], 오목록 = [];
      for (i = 시작; i < 끝; i++) {
        (col2[idx[i]] <= 최선.b ? 왼목록 : 오목록).push(idx[i]);
      }
      for (i = 0; i < 왼목록.length; i++) idx[시작 + i] = 왼목록[i];
      for (i = 0; i < 오목록.length; i++) idx[시작 + 왼목록.length + i] = 오목록[i];
      var 가른자리 = 시작 + 왼목록.length;
      return {
        j: 최선.j, b: 최선.b,
        왼: 만들기(시작, 가른자리, d + 1),
        오: 만들기(가른자리, 끝, d + 1)
      };
    }
    return 만들기(0, idx.length, 0);
  }

  function 나무값(t, 칸들) {
    while (t.왼) t = (칸들[t.j] <= t.b) ? t.왼 : t.오;
    return t.값;
  }
  /* 학습 중에는 줄 i 의 칸을 열에서 바로 읽는다. 나무는 깊이만큼의 열만 보므로,
     변수 전체를 줄마다 옮겨 담을 까닭이 없다 (결과는 나무값과 똑같다). */
  function 나무값줄(t, 구간, i) {
    while (t.왼) t = (구간[t.j][i] <= t.b) ? t.왼 : t.오;
    return t.값;
  }

  /* X: 열 단위 배열들 [[...], [...]] · y: 맞힐 값 */
  function GBDT학습(X, y, 설정) {
    설정 = 설정 || {};
    설정.깊이 = 설정.깊이 || 3;
    설정.최소잎 = 설정.최소잎 || 20;
    설정.나무 = 설정.나무 || 140;
    설정.lr = 설정.lr || 0.07;

    var P = X.length, N = y.length, i, j, t;
    if (!N || !P) return null;

    var 경계 = [], 구간 = [];
    for (j = 0; j < P; j++) {
      경계.push(구간경계(X[j]));
      var col = new Uint8Array(N);
      for (i = 0; i < N; i++) col[i] = 어느칸(X[j][i], 경계[j]);
      구간.push(col);
    }
    설정.쓸열 = [];
    for (j = 0; j < P; j++) {
      var 첫칸 = 구간[j][0], 여럿 = false;
      for (i = 1; i < N; i++) if (구간[j][i] !== 첫칸) { 여럿 = true; break; }
      if (여럿) 설정.쓸열.push(j);
    }

    var 시작값 = mean(y);
    var 지금 = new Float64Array(N);
    for (i = 0; i < N; i++) 지금[i] = 시작값;

    /* 배울 줄과 검증할 줄을 가른다. 검증 줄은 각 계열의 뒤쪽이라,
       「아직 못 본 시기」에서 더는 나아지지 않는 자리를 찾는 데 쓴다. */
    var 검증 = 설정.검증 || null;
    var 배움자리 = [], 검증자리 = [];
    for (i = 0; i < N; i++) {
      if (검증 && 검증[i]) 검증자리.push(i); else 배움자리.push(i);
    }
    if (배움자리.length < 100 || 검증자리.length < 50) {
      배움자리 = []; for (i = 0; i < N; i++) 배움자리.push(i);
      검증자리 = [];
    }

    var 나무들 = [], 이득합 = new Float64Array(P);
    var g = new Float64Array(N);
    var idx = new Int32Array(배움자리.length);
    var 최선오차 = Infinity, 최선그루수 = 설정.나무, 참은횟수 = 0;

    for (t = 0; t < 설정.나무; t++) {
      for (i = 0; i < 배움자리.length; i++) {
        var ri = 배움자리[i];
        g[ri] = y[ri] - 지금[ri];
        idx[i] = ri;
      }
      var 그루 = 나무치기(구간, g, idx, 설정, 이득합);
      나무들.push(그루);
      for (i = 0; i < N; i++) 지금[i] += 설정.lr * 나무값줄(그루, 구간, i);
      if (검증자리.length) {
        var s2 = 0;
        for (i = 0; i < 검증자리.length; i++) {
          var vi = 검증자리[i];
          s2 += (y[vi] - 지금[vi]) * (y[vi] - 지금[vi]);
        }
        s2 /= 검증자리.length;
        if (s2 < 최선오차 - 1e-12) { 최선오차 = s2; 최선그루수 = t + 1; 참은횟수 = 0; }
        else if (++참은횟수 >= 25) break;      // 더 얹어도 나아지지 않는다
      }
    }
    if (검증자리.length) 나무들 = 나무들.slice(0, 최선그루수);

    var 총이득 = 0;
    for (j = 0; j < P; j++) 총이득 += 이득합[j];
    var 중요도 = [];
    for (j = 0; j < P; j++) 중요도.push(총이득 ? 이득합[j] / 총이득 : 0);

    var 가운데 = [];
    for (j = 0; j < P; j++) 가운데.push(중앙값(X[j]));

    return 모델조립({
      시작값: 시작값, lr: 설정.lr, 나무들: 나무들, 경계: 경계,
      중요도: 중요도, 가운데: 가운데, 줄수: N
    });
  }

  /* 배운 모델(또는 미리 배워 둔 모델)에 예측 함수를 붙인다. */
  function 모델조립(d) {
    d.예측 = function (원시) {
      var 칸 = new Uint8Array(원시.length), k;
      for (k = 0; k < 원시.length; k++) 칸[k] = 어느칸(원시[k], d.경계[k]);
      var s = d.시작값;
      for (k = 0; k < d.나무들.length; k++) s += d.lr * 나무값(d.나무들[k], 칸);
      return s;
    };
    return d;
  }

  /* ================= 딥러닝 예측 (2026-12-31 · 홍박사님 요청) =================
     위쪽 「딥러닝 예측」 단추를 누르면 GBDT 자리에 이 모델이 들어간다.
     특성 · 맞힐 값 · 감추고 맞혀 보기 · 기준선과 섞기 · 80% 구간 · 기여 계산은 GBDT 와 똑같이 쓴다.
     그래서 화면 모양은 같고 표출되는 숫자만 딥러닝 모델의 것이다.
     설계 근거는 C:\my skill\.claude\skills\dl-house-forecast\SKILL.md (논문 8편 분석).
       · 지역을 한데 모아 모델 하나를 배운다 (전역 모델 · Montero-Manso & Hyndman 2021)
       · 앞선기간을 입력으로 넣고 그 기간 뒤를 바로 맞힌다 (직접 다단계 · Zeng 외 2022)
       · 앞선기간마다 선형층(능선회귀)을 먼저 맞추고, 은닉층 둘의 망이 그 나머지를 배운다
         (선형은 짧은 앞에서, 비선형은 먼 앞에서 강하다 · Milunovich 2020 · Zeng 외 2023)
       · 지역 · 앞선기간은 원핫으로, 계절은 sin · cos 로 넣는다 (번호를 크기로 읽지 않게)
       · 망이 뒤쪽 줄 오차를 줄이지 못하면 그 망은 끈다 (선형층만 남는다)
       · LSTM · 트랜스포머는 쓰지 않는다 (Milunovich 에서 LSTM 33위/47 · Zeng 외)
       · 입력 눈금은 배울 줄로만 잰다 (정보 누출 막기 · Hewamalage 외 2022)
       · 계열마다 뒤쪽 줄로 멈출 자리를 정하고, 씨앗 셋으로 배워 평균한다 (앙상블)
       · 빈칸은 0 으로 채우되 「빈칸이었다」는 표시를 따로 넣는다 (자료가 늦게 시작하는 변수)
     ⛔ 난수는 씨앗을 고정해 같은 자료면 언제나 같은 모델이 나온다. */
  var 예측방식 = "일반";   // "일반" = GBDT · "딥러닝" = 이 모델
  /* 2026-12-31 · 단독·토지·연립 시도 자료로 몇 가지를 감추고 맞혀 견준 뒤 고른 값 */
  var DL설정 = { 은닉1: 16, 은닉2: 8, 씨앗: [11, 23, 37, 41, 53], 묶음: 256, 최대회: 60, 참음: 8,
                 lr: 0.0003, 감쇠: 1e-3 };
  function 딥인가() { return 예측방식 === "딥러닝"; }
  function 모델이름() { return 딥인가() ? "딥러닝" : (예측방식 === "ADMA" ? "ADMA" : "GBDT"); }

  function 씨난수(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function 정규난수(rnd) {
    var u = 1 - rnd(), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* 원시 특성 한 줄 → 신경망 입력 (눈금 맞춘 값 + 범주 펼침 + 계절 sin·cos + 빈칸 표시)
     앞선기간 · 지역은 번호일 뿐 크기가 아니다. 나무는 번호로 갈라도 되지만 신경망은 번호를
     크기로 읽으므로 하나씩 펼친다(원핫). 계절 자리는 12월과 1월이 이웃이 되게 원 위에 놓는다. */
  function DL입력(원시, 전, out) {
    var k = 0, j, c, v, z;
    for (j = 0; j < 전.범주.length; j++) {
      var 범 = 전.범주[j], 값 = 원시[범.c];
      for (var q = 0; q < 범.값들.length; q++) out[k++] = 값 === 범.값들[q] ? 1 : 0;
    }
    if (전.계절) {
      var 각 = 2 * Math.PI * 원시[전.계절.c] / 전.계절.m;
      out[k++] = isFinite(각) ? Math.sin(각) : 0;
      out[k++] = isFinite(각) ? Math.cos(각) : 0;
    }
    for (j = 0; j < 전.쓸열.length; j++) {
      c = 전.쓸열[j]; v = 원시[c];
      if (isFinite(v)) {
        z = (v - 전.중심[c]) / 전.눈금[c];
        out[k++] = z > 5 ? 5 : (z < -5 ? -5 : z);
      } else out[k++] = 0;
    }
    for (j = 0; j < 전.빈칸열.length; j++) out[k++] = isFinite(원시[전.빈칸열[j]]) ? 0 : 1;
    return out;
  }

  /* 망 하나의 앞먹임. h1 · h2 는 미리 잡아 둔 칸 (다시 만들지 않으려고) */
  function DL앞(망, z, zo, D, h1, h2) {
    var H1 = 망.H1, H2 = 망.H2, i, a, b, s, zi, W1 = 망.W1, W2 = 망.W2;
    for (a = 0; a < H1; a++) h1[a] = 망.b1[a];
    s = 망.b3;
    for (i = 0; i < D; i++) {
      zi = z[zo + i];
      if (zi === 0) continue;
      s += 망.wl[i] * zi;
      var o = i * H1;
      for (a = 0; a < H1; a++) h1[a] += W1[o + a] * zi;
    }
    for (a = 0; a < H1; a++) if (h1[a] < 0) h1[a] = 0;
    for (b = 0; b < H2; b++) h2[b] = 망.b2[b];
    for (a = 0; a < H1; a++) {
      var ha = h1[a];
      if (ha === 0) continue;
      var o2 = a * H2;
      for (b = 0; b < H2; b++) h2[b] += W2[o2 + b] * ha;
    }
    for (b = 0; b < H2; b++) if (h2[b] > 0) s += 망.w3[b] * h2[b]; else h2[b] = 0;
    return s;
  }

  function DL새망(D, H1, H2, rnd) {
    var 망 = { H1: H1, H2: H2, W1: new Float64Array(D * H1), b1: new Float64Array(H1),
               W2: new Float64Array(H1 * H2), b2: new Float64Array(H2),
               w3: new Float64Array(H2), b3: 0, wl: new Float64Array(D) }, i;
    var s1 = Math.sqrt(2 / D), s2 = Math.sqrt(2 / H1), s3 = Math.sqrt(1 / H2) * 0.1;
    for (i = 0; i < 망.W1.length; i++) 망.W1[i] = 정규난수(rnd) * s1;
    for (i = 0; i < 망.W2.length; i++) 망.W2[i] = 정규난수(rnd) * s2;
    for (i = 0; i < H2; i++) 망.w3[i] = 정규난수(rnd) * s3;
    return 망;   // 선형 지름길 wl 은 0 에서 시작한다
  }
  var DL묶음키 = ["W1", "b1", "W2", "b2", "w3", "wl"];
  function DL복사(망) {
    var c = { H1: 망.H1, H2: 망.H2, b3: 망.b3 };
    DL묶음키.forEach(function (k) { c[k] = new Float64Array(망[k]); });
    return c;
  }

  /* 망 하나를 배운다 (AdamW · 작은 묶음 · 뒤쪽 줄로 멈출 자리 정하기) */
  function DL한망(Z, D, y, 배움, 검증, 씨앗, 설정) {
    var rnd = 씨난수(씨앗);
    var H1 = 설정.은닉1, H2 = 설정.은닉2;
    var 망 = DL새망(D, H1, H2, rnd);
    var g = {}, m1 = {}, m2 = {};
    DL묶음키.forEach(function (k) {
      g[k] = new Float64Array(망[k].length);
      m1[k] = new Float64Array(망[k].length);
      m2[k] = new Float64Array(망[k].length);
    });
    var gb3 = 0, mb3 = 0, vb3 = 0;
    var h1 = new Float64Array(H1), h2 = new Float64Array(H2), dh1 = new Float64Array(H1),
        dh2 = new Float64Array(H2);
    var 순서 = Int32Array.from(배움), 걸음 = 0, lr = 설정.lr;
    var b1_ = 0.9, b2_ = 0.999, eps = 1e-8;
    /* 출발점 = 「망이 아무것도 더하지 않음」(선형만). 망이 뒤쪽 줄 오차를 줄이지 못하면 끈다. */
    var 최선 = Infinity, 최선망 = null, 참은 = 0, 회 = 0, 최선회 = 0;
    if (검증.length) {
      최선 = 0;
      for (var q0 = 0; q0 < 검증.length; q0++) 최선 += y[검증[q0]] * y[검증[q0]];
      최선 /= 검증.length;
    }

    function 검증오차() {
      if (!검증.length) return NaN;
      var s = 0;
      for (var q = 0; q < 검증.length; q++) {
        var r = 검증[q], e = DL앞(망, Z, r * D, D, h1, h2) - y[r];
        s += e * e;
      }
      return s / 검증.length;
    }
    function 갱신(B) {
      걸음++;
      var c1 = 1 - Math.pow(b1_, 걸음), c2 = 1 - Math.pow(b2_, 걸음);
      DL묶음키.forEach(function (k) {
        if (k === "wl") return;          // 선형 몫은 아래 능선회귀가 맡는다 (망은 나머지만)
        var p = 망[k], gg = g[k], a1 = m1[k], a2 = m2[k], 감 = (k === "W1" || k === "W2") ? 설정.감쇠 : 0;
        for (var i = 0; i < p.length; i++) {
          var gi = gg[i] / B;
          a1[i] = b1_ * a1[i] + (1 - b1_) * gi;
          a2[i] = b2_ * a2[i] + (1 - b2_) * gi * gi;
          p[i] -= lr * ((a1[i] / c1) / (Math.sqrt(a2[i] / c2) + eps) + 감 * p[i]);
          gg[i] = 0;
        }
      });
      var gi3 = gb3 / B;
      mb3 = b1_ * mb3 + (1 - b1_) * gi3;
      vb3 = b2_ * vb3 + (1 - b2_) * gi3 * gi3;
      망.b3 -= lr * (mb3 / c1) / (Math.sqrt(vb3 / c2) + eps);
      gb3 = 0;
    }

    for (회 = 0; 회 < 설정.최대회; 회++) {
      for (var i = 순서.length - 1; i > 0; i--) {          // 줄 순서 섞기
        var j = Math.floor(rnd() * (i + 1)), t = 순서[i]; 순서[i] = 순서[j]; 순서[j] = t;
      }
      var B = 0;
      for (var q = 0; q < 순서.length; q++) {
        var r = 순서[q], zo = r * D;
        var 예 = DL앞(망, Z, zo, D, h1, h2);
        var d = 2 * (예 - y[r]);
        gb3 += d;
        var a, b, k2, o;
        for (b = 0; b < H2; b++) {
          dh2[b] = h2[b] > 0 ? d * 망.w3[b] : 0;
          g.w3[b] += d * h2[b];
          g.b2[b] += dh2[b];
        }
        for (a = 0; a < H1; a++) {
          if (h1[a] <= 0) { dh1[a] = 0; continue; }
          var s = 0; o = a * H2;
          for (b = 0; b < H2; b++) {
            s += 망.W2[o + b] * dh2[b];
            g.W2[o + b] += h1[a] * dh2[b];
          }
          dh1[a] = s;
          g.b1[a] += s;
        }
        for (k2 = 0; k2 < D; k2++) {
          var zi = Z[zo + k2];
          if (zi === 0) continue;
          o = k2 * H1;
          for (a = 0; a < H1; a++) if (dh1[a] !== 0) g.W1[o + a] += zi * dh1[a];
        }
        if (++B === 설정.묶음) { 갱신(B); B = 0; }
      }
      if (B) 갱신(B);
      var vo = 검증오차();
      if (!검증.length) { 최선망 = DL복사(망); 최선회 = 회 + 1; if (회 + 1 >= 25) break; continue; }
      if (vo < 최선 - 1e-9) { 최선 = vo; 최선망 = DL복사(망); 참은 = 0; 최선회 = 회 + 1; }
      else {
        참은++;
        if (참은 === 3) lr *= 0.5;                 // 나아지지 않으면 걸음을 줄인다
        if (참은 >= 설정.참음) break;
      }
    }
    if (최선망) 최선망.회 = 최선회;
    return 최선망 ? 최선망 : { 끔: true, 회: 0 };
  }

  /* 선형 몫 · w = [절편, 계수 D개] */
  function 선형값(w, Z, o, D) {
    var s = w[0];
    for (var j = 0; j < D; j++) s += w[j + 1] * Z[o + j];
    return s;
  }
  /* 능선회귀 (X'X + λI) w = X'y 를 숄레스키로 푼다. λ 는 뒤쪽 줄 오차가 가장 작은 것. */
  function 능선고르기(Z, D, y, 배, 검) {
    if (배.length < 30) return null;
    var P1 = D + 1, A = new Float64Array(P1 * P1), b = new Float64Array(P1), xr = new Float64Array(P1);
    var i, j, k, r;
    for (i = 0; i < 배.length; i++) {
      r = 배[i]; xr[0] = 1;
      for (j = 0; j < D; j++) xr[j + 1] = Z[r * D + j];
      for (j = 0; j < P1; j++) {
        if (xr[j] === 0) continue;
        b[j] += xr[j] * y[r];
        for (k = j; k < P1; k++) A[j * P1 + k] += xr[j] * xr[k];
      }
    }
    for (j = 0; j < P1; j++) for (k = 0; k < j; k++) A[j * P1 + k] = A[k * P1 + j];
    function 풀기(lam) {
      var L = new Float64Array(A), w = new Float64Array(b), p, q, s;
      for (p = 1; p < P1; p++) L[p * P1 + p] += lam;      // 절편에는 벌점 없음
      L[0] += 1e-9;
      for (p = 0; p < P1; p++) {
        for (q = 0; q <= p; q++) {
          s = L[p * P1 + q];
          for (var t = 0; t < q; t++) s -= L[p * P1 + t] * L[q * P1 + t];
          if (p === q) { if (s <= 0) return null; L[p * P1 + p] = Math.sqrt(s); }
          else L[p * P1 + q] = s / L[q * P1 + q];
        }
      }
      for (p = 0; p < P1; p++) {
        s = w[p];
        for (q = 0; q < p; q++) s -= L[p * P1 + q] * w[q];
        w[p] = s / L[p * P1 + p];
      }
      for (p = P1 - 1; p >= 0; p--) {
        s = w[p];
        for (q = p + 1; q < P1; q++) s -= L[q * P1 + p] * w[q];
        w[p] = s / L[p * P1 + p];
      }
      return w;
    }
    var 최선 = null, 최선오차 = Infinity, n = 배.length;
    [0.1, 1, 10, 100, 1000].forEach(function (c) {
      var w = 풀기(c * n / 100);
      if (!w) return;
      if (!검.length) { if (!최선 && c === 10) 최선 = w; return; }
      var e = 0;
      for (var q = 0; q < 검.length; q++) { var d = 선형값(w, Z, 검[q] * D, D) - y[검[q]]; e += d * d; }
      if (e < 최선오차) { 최선오차 = e; 최선 = w; }
    });
    return 최선;
  }

  /* X: 열 단위 배열들 · y: 맞힐 값 · 설정.검증: 각 계열 뒤쪽 줄 표시 (GBDT학습과 같은 모양) */
  function DL학습(X, y, 설정) {
    설정 = 설정 || {};
    var P = X.length, N = y.length, i, j;
    if (!N || !P) return null;
    var 검증표 = 설정.검증 || null, 배움 = [], 검증 = [];
    for (i = 0; i < N; i++) (검증표 && 검증표[i] ? 검증 : 배움).push(i);
    if (배움.length < 100 || 검증.length < 50) { 배움 = []; for (i = 0; i < N; i++) 배움.push(i); 검증 = []; }

    // 입력 눈금 · 배울 줄로만 잰다 (검증 줄의 값이 눈금에 섞이지 않게)
    var 중심 = new Array(P), 눈금 = new Array(P), 쓸열 = [], 빈칸열 = [];
    function 열번호(이름) {
      for (var q = 0; q < 특성표.length; q++) if (특성표[q].이름 === 이름) return q;
      return -1;
    }
    var 범주 = [], 계절 = null, 따로 = {};
    ["앞선기간", "지역"].forEach(function (이름) {
      var c = 열번호(이름);
      if (c < 0 || c >= P) return;
      var 본 = {}, 값들 = [];
      배움.forEach(function (r) { var v = X[c][r]; if (isFinite(v) && !본[v]) { 본[v] = 1; 값들.push(v); } });
      값들.sort(function (a, b) { return a - b; });
      범주.push({ c: c, 값들: 값들 });
      if (이름 === "지역") 따로[c] = 1;     // 앞선기간은 크기로도 넣는다 (멀수록 더 움직인다)
    });
    var 계c = 열번호("계절 자리");
    if (계c >= 0 && 계c < P) {
      var 큰 = 0;
      배움.forEach(function (r) { var v = X[계c][r]; if (isFinite(v) && v > 큰) 큰 = v; });
      if (큰 > 0) { 계절 = { c: 계c, m: 큰 + 1 }; 따로[계c] = 1; }
    }
    for (j = 0; j < P; j++) {
      if (따로[j]) { 중심[j] = 0; 눈금[j] = 1; continue; }
      var 값 = [], 빈 = false;
      for (i = 0; i < 배움.length; i++) {
        var v = X[j][배움[i]];
        if (isFinite(v)) 값.push(v); else 빈 = true;
      }
      값.sort(function (a, b) { return a - b; });
      if (값.length < 20 || 값[0] === 값[값.length - 1]) { 중심[j] = 0; 눈금[j] = 1; continue; }
      var 가 = quantile(값, 0.5), iqr = quantile(값, 0.75) - quantile(값, 0.25);
      var sd = Math.sqrt(값.reduce(function (s, x) { return s + (x - 가) * (x - 가); }, 0) / 값.length);
      중심[j] = 가;
      눈금[j] = iqr > 1e-12 ? iqr / 1.349 : (sd > 1e-12 ? sd : 1);
      쓸열.push(j);
      if (빈) 빈칸열.push(j);
    }
    var 전 = { 쓸열: 쓸열, 빈칸열: 빈칸열, 중심: 중심, 눈금: 눈금, 범주: 범주, 계절: 계절 };
    var D = 범주.reduce(function (s, b) { return s + b.값들.length; }, 0) + (계절 ? 2 : 0)
      + 쓸열.length + 빈칸열.length;
    if (!D) return null;

    var ym = 0, ys = 0;
    for (i = 0; i < 배움.length; i++) ym += y[배움[i]];
    ym /= 배움.length;
    for (i = 0; i < 배움.length; i++) ys += (y[배움[i]] - ym) * (y[배움[i]] - ym);
    ys = Math.sqrt(ys / 배움.length) || 1;
    var yz = new Float64Array(N);
    for (i = 0; i < N; i++) yz[i] = (y[i] - ym) / ys;

    var Z = new Float32Array(N * D), 줄 = new Array(P), 칸 = new Float64Array(D);
    for (i = 0; i < N; i++) {
      for (j = 0; j < P; j++) 줄[j] = X[j][i];
      DL입력(줄, 전, 칸);
      Z.set(칸, i * D);
    }
    /* 앞선기간마다 따로 능선회귀(선형)를 먼저 맞춘다. 짧은 앞날은 선형이 가장 잘 맞는다
       (Milunovich 2020 · Zeng 외 2023). 벌점 크기는 뒤쪽 줄로 고른다. */
    var hc = 범주.length && 범주[0].c === 0 ? 범주[0] : null;
    var h값들 = hc ? hc.값들 : [NaN];
    function h칸(r) { return hc ? h값들.indexOf(X[0][r]) : 0; }
    var 선형 = h값들.map(function (_, k) {
      var 배 = 배움.filter(function (r) { return h칸(r) === k; });
      var 검 = 검증.filter(function (r) { return h칸(r) === k; });
      return 능선고르기(Z, D, yz, 배, 검);
    });
    var 남은 = new Float64Array(N);
    for (i = 0; i < N; i++) {
      var w = 선형[Math.max(0, h칸(i))];
      남은[i] = yz[i] - (w ? 선형값(w, Z, i * D, D) : 0);
    }
    var 망들 = DL설정.씨앗.map(function (s) { return DL한망(Z, D, 남은, 배움, 검증, s, DL설정); });

    var d = { 종류: "딥", 전: 전, D: D, 망들: 망들, ym: ym, ys: ys, 줄수: N,
              선형: 선형, h값들: h값들,
              회: 망들.map(function (m) { return m.회; }) };
    d.가운데 = [];
    for (j = 0; j < P; j++) d.가운데.push(중앙값(X[j]));
    DL조립(d);

    // 중요도 · 검증 줄에서 변수 하나씩 뒤섞어 오차가 얼마나 느는지 (치환 중요도)
    d.중요도 = new Array(P).fill(0);
    if (!설정.중요도안함) {
      var 표본 = (검증.length ? 검증 : 배움).slice();
      var rnd = 씨난수(7);
      if (표본.length > 1500) {
        for (i = 표본.length - 1; i > 0; i--) {
          var jj = Math.floor(rnd() * (i + 1)), tt = 표본[i]; 표본[i] = 표본[jj]; 표본[jj] = tt;
        }
        표본 = 표본.slice(0, 1500);
      }
      var 원줄 = 표본.map(function (r) { var a = new Array(P); for (var k = 0; k < P; k++) a[k] = X[k][r]; return a; });
      var 오차합 = function (줄들) {
        var s = 0;
        for (var q = 0; q < 줄들.length; q++) { var e = d.예측(줄들[q]) - y[표본[q]]; s += e * e; }
        return s / 줄들.length;
      };
      var 기준 = 오차합(원줄), 합 = 0;
      var 잴열 = 쓸열.slice();
      Object.keys(따로).forEach(function (c) { 잴열.push(+c); });
      잴열.forEach(function (c) {
        var 섞 = 원줄.map(function (a) { return a.slice(); });
        var 차례 = 표본.map(function (_, q) { return q; });
        for (var q = 차례.length - 1; q > 0; q--) {
          var w = Math.floor(rnd() * (q + 1)), t2 = 차례[q]; 차례[q] = 차례[w]; 차례[w] = t2;
        }
        for (q = 0; q < 섞.length; q++) 섞[q][c] = 원줄[차례[q]][c];
        var 늘 = Math.max(0, 오차합(섞) - 기준);
        d.중요도[c] = 늘; 합 += 늘;
      });
      if (합 > 0) for (j = 0; j < P; j++) d.중요도[j] /= 합;
    }
    return d;
  }

  /* 배운(또는 미리 배워 둔) 딥러닝 모델에 예측 함수를 붙인다. 씨앗 셋의 평균이다. */
  function DL조립(d) {
    var h1 = new Float64Array(DL설정.은닉1 * 2), h2 = new Float64Array(DL설정.은닉2 * 2);
    var z = new Float64Array(d.D);
    d.예측 = function (원시) {
      DL입력(원시, d.전, z);
      var s = 0, k;
      for (k = 0; k < d.망들.length; k++) if (!d.망들[k].끔) s += DL앞(d.망들[k], z, 0, d.D, h1, h2);
      s /= d.망들.length;
      var hk = d.h값들.length > 1 ? d.h값들.indexOf(원시[0]) : 0;
      var w = d.선형[hk < 0 ? 0 : hk];
      if (w) s += 선형값(w, z, 0, d.D);
      return d.ym + d.ys * s;
    };
    return d;
  }
  function DL내보내기(d) {
    function 줄여(a) { return Array.prototype.map.call(a, function (v) { return Number(v.toPrecision(7)); }); }
    return {
      종류: "딥", D: d.D, ym: d.ym, ys: d.ys, 줄수: d.줄수, 회: d.회,
      전: { 쓸열: d.전.쓸열, 빈칸열: d.전.빈칸열, 중심: d.전.중심, 눈금: d.전.눈금,
            범주: d.전.범주, 계절: d.전.계절 },
      h값들: d.h값들,
      선형: d.선형.map(function (w) { return w ? 줄여(w) : null; }),
      망들: d.망들.map(function (m) {
        if (m.끔) return { 끔: true, 회: 0 };
        var o = { H1: m.H1, H2: m.H2, b3: Number(m.b3.toPrecision(7)) };
        DL묶음키.forEach(function (k) { o[k] = 줄여(m[k]); });
        return o;
      }),
      중요도: d.중요도.map(function (v) { return Number(v.toPrecision(4)); }),
      가운데: d.가운데
    };
  }
  function DL되살리기(o) {
    var d = { 종류: "딥", D: o.D, ym: o.ym, ys: o.ys, 줄수: o.줄수, 회: o.회, 전: o.전,
              중요도: o.중요도, 가운데: 빈칸되돌리기(o.가운데) };
    d.전.중심 = 빈칸되돌리기(o.전.중심);
    d.전.눈금 = 빈칸되돌리기(o.전.눈금);
    d.h값들 = o.h값들;
    d.선형 = o.선형.map(function (w) { return w ? Float64Array.from(w) : null; });
    d.망들 = o.망들.map(function (m) {
      if (m.끔) return m;
      var c = { H1: m.H1, H2: m.H2, b3: m.b3 };
      DL묶음키.forEach(function (k) { c[k] = Float64Array.from(m[k]); });
      return c;
    });
    return DL조립(d);
  }

  /* ================= 동적모형평균 (ADMA) 예측 (2026-12-31 · 홍박사님 요청) =================
     위쪽 「동적모형평균(ADMA) 예측」 단추를 누르면 이 방법으로 예측한다.
     근거: Yusupova, Pavlidis & Pavlidis (2019) "Adaptive Dynamic Model Averaging with an
     Application to House Price Forecasting" (arXiv 1912.04661) 와 Raftery, Kárný & Ettler (2010).
     설계 규칙은 C:\my skill\.claude\skills\adma-forecast\SKILL.md 에 있다.

       · 동적 선형모형(DLM) 여러 개를 동시에 돌리고, 그 예측을 시점마다 바뀌는 가중치로 평균한다.
       · 각 DLM 의 계수는 칼만 필터로 매 시점 갱신된다 (계수가 시간에 따라 변한다).
       · 망각계수 λ 는 고정하지 않고, 1기 앞 제곱오차를 줄이는 쪽으로 ADAM 으로 매 시점 고친다
         (적응형 망각 · 논문 2.2절 · 부록 A). 시작 0.99 · 범위 0.9~0.999 · γ=0.005 · β1=β2=0.8.
       · 모형 가중치는 ConfHedge (V'yugin & Trunov 2019 · 논문 2.3절) 로 정한다. 손을 볼 설정값이 없다.
       · 변수는 모두 넣되 8개 묶음으로 나눠, 묶음을 넣고 빼는 모든 조합 2^8 = 256 개 모형을 만든다.
         최근 흐름(1기 · 3기 · 반년 변화)과 상수는 모든 모형에 들어간다 (자기회귀 몫).
       · 한 묶음 안의 여러 변수는 첫 주성분 하나로 줄인다 (모형 하나의 차원을 작게 하려고).
         주성분과 눈금은 감춘 구간 앞의 자료로만 잰다.
       · 지역마다 · 앞선기간마다 따로 돌린다 (논문도 지역마다 따로 돌렸다).
       · h기 뒤 값은 h기가 지나야 보이므로, 그때 가서 계수를 갱신한다 (Raftery 외 2010 의 「측정 지연」).
     ⛔ 감춘 구간의 성적은 「그 시점까지 보인 자료만으로 낸 예측」의 오차다 (재귀적 표본 밖 예측).
        GBDT · 딥러닝은 감춘 구간 앞에서 배움을 멈추지만, ADMA 는 원래 매 시점 갱신하는 방법이라
        감춘 구간 안에서도 지난 자료로 계수를 고친다. 미래 값은 쓰지 않는다. */
  var ADMA묶음 = [
    { 이름: "추세 · 평균회귀", 묶음: ["한 해 · 세 해 추세", "이동평균과의 거리", "출렁임", "장기 상승세", "최근 고점·저점 사이 위치"] },
    { 이름: "전국 흐름", 묶음: ["전국 흐름"] },
    { 이름: "대출금리", 묶음: ["금리 (한국은행)"] },
    { 이름: "시장금리 · 환율", 묶음: ["시장금리 · 환율 (한국은행)"] },
    { 이름: "물가 · 경기", 묶음: ["물가 · 경기 (한국은행)"] },
    { 이름: "주택 공급", 묶음: ["주택 공급 (국토교통부)"] },
    { 이름: "인구 · 고용", 묶음: ["인구 구조 (지금까지)", "인구 구조 (앞날 추계)", "고용", "인구 이동", "인구 · 가구 (KOSIS)"] },
    { 이름: "부동산 시장", 묶음: ["부동산 시장 (부동산원 · KOSIS)", "이 구 전세 · 거래 (부동산원)"] }
  ];
  var ADMA핵심 = "최근 흐름";
  var ADMA설정 = { g: 100, 람다0: 0.99, 람다위: 0.999, 람다아래: 0.9, 걸음: 5e-3, b1: 0.8, b2: 0.8 };
  function ADMA인가() { return 예측방식 === "ADMA"; }
  function 특성열(이름) {
    for (var q = 0; q < 특성표.length; q++) if (특성표[q].이름 === 이름) return q;
    return -1;
  }

  /* 입력 변환 만들기 · 감춘 구간 앞의 줄들로만 잰다 */
  function ADMA변환만들기(줄들) {
    var P = 특성표.length, j, i;
    var 평균 = new Array(P).fill(0), 표준 = new Array(P).fill(0), 가운데 = new Array(P).fill(0);
    for (j = 0; j < P; j++) {
      var 값 = [];
      for (i = 0; i < 줄들.length; i++) { var v = 줄들[i][j]; if (isFinite(v)) 값.push(v); }
      if (값.length < 20) continue;
      var a = mean(값), s = 0;
      for (i = 0; i < 값.length; i++) s += (값[i] - a) * (값[i] - a);
      s = Math.sqrt(s / 값.length);
      값.sort(function (x, y) { return x - y; });
      가운데[j] = quantile(값, 0.5);
      if (s > 1e-12) { 평균[j] = a; 표준[j] = s; }
    }
    function z(줄, j2) {
      var v = 줄[j2];
      if (!isFinite(v) || !표준[j2]) return 0;
      var w = (v - 평균[j2]) / 표준[j2];
      return w > 5 ? 5 : (w < -5 ? -5 : w);
    }
    var 핵심 = [];
    특성표.forEach(function (f, j2) { if (f.묶음 === ADMA핵심 && 표준[j2]) 핵심.push(j2); });
    var 묶음들 = [];
    ADMA묶음.forEach(function (g) {
      var 열 = [];
      특성표.forEach(function (f, j2) { if (g.묶음.indexOf(f.묶음) >= 0 && 표준[j2]) 열.push(j2); });
      if (!열.length) return;
      var c = 열.length, 짐 = new Array(c).fill(1 / Math.sqrt(c)), r, p, q;
      if (c > 1) {
        // 첫 주성분 · 공분산 행렬에 거듭제곱법
        var 공 = new Float64Array(c * c), 줄z = new Float64Array(c);
        for (i = 0; i < 줄들.length; i++) {
          for (p = 0; p < c; p++) 줄z[p] = z(줄들[i], 열[p]);
          for (p = 0; p < c; p++) for (q = 0; q < c; q++) 공[p * c + q] += 줄z[p] * 줄z[q];
        }
        for (r = 0; r < 200; r++) {
          var 새 = new Array(c).fill(0), 길이 = 0;
          for (p = 0; p < c; p++) for (q = 0; q < c; q++) 새[p] += 공[p * c + q] * 짐[q];
          for (p = 0; p < c; p++) 길이 += 새[p] * 새[p];
          길이 = Math.sqrt(길이);
          if (!(길이 > 0)) break;
          for (p = 0; p < c; p++) 새[p] /= 길이;
          짐 = 새;
        }
        // 부호 · 가장 큰 짐이 + 가 되게 (해석을 쉽게)
        var 큰 = 0;
        for (p = 0; p < c; p++) if (Math.abs(짐[p]) > Math.abs(짐[큰])) 큰 = p;
        if (짐[큰] < 0) 짐 = 짐.map(function (v) { return -v; });
      }
      var 점수 = [];
      for (i = 0; i < 줄들.length; i++) {
        var s2 = 0;
        for (p = 0; p < c; p++) s2 += 짐[p] * z(줄들[i], 열[p]);
        점수.push(s2);
      }
      var m2 = mean(점수), sd = 0;
      for (i = 0; i < 점수.length; i++) sd += (점수[i] - m2) * (점수[i] - m2);
      sd = Math.sqrt(sd / Math.max(1, 점수.length)) || 1;
      묶음들.push({ 이름: g.이름, 열: 열, 짐: 짐, 눈금: sd });
    });
    return { 평균: 평균, 표준: 표준, 가운데: 가운데, 핵심: 핵심, 묶음들: 묶음들 };
  }
  function ADMA입력(원시, 변, out) {
    function z(j2) {
      var v = 원시[j2];
      if (!isFinite(v) || !변.표준[j2]) return 0;
      var w = (v - 변.평균[j2]) / 변.표준[j2];
      return w > 5 ? 5 : (w < -5 ? -5 : w);
    }
    var k = 0, p;
    out[k++] = 1;
    for (p = 0; p < 변.핵심.length; p++) out[k++] = z(변.핵심[p]);
    for (var g = 0; g < 변.묶음들.length; g++) {
      var b = 변.묶음들[g], s = 0;
      for (p = 0; p < b.열.length; p++) s += b.짐[p] * z(b.열[p]);
      s /= b.눈금;
      out[k++] = s > 5 ? 5 : (s < -5 ? -5 : s);
    }
    return out;
  }

  /* 적응형 망각 DLM 하나 (논문 식 13~19 · 부록 A 를 다시 유도해 옮김) */
  function AF새(자리) {
    return { 자리: 자리, d: 자리.length, 시작: false };
  }
  function AF첫(M, x, y) {
    var d = M.d, g = ADMA설정.g, i, Q = 0;
    M.θ = new Float64Array(d); M.dθ = new Float64Array(d);
    M.C = new Float64Array(d * d); M.dC = new Float64Array(d * d);
    for (i = 0; i < d; i++) { M.C[i * d + i] = g; Q += g * x[i] * x[i]; }
    if (!(Q > 0)) Q = 1;
    for (i = 0; i < d; i++) M.θ[i] = y * g * x[i] / Q;           // θ1 = ε1 A1 , A1 = C1 x / Q1
    M.S = Math.max(1e-6, 0.5 * (y * y + y * y / Q));
    M.dS = 0; M.n = 2; M.λ = ADMA설정.람다0; M.am = 0; M.av = 0; M.at = 0;
    M.시작 = true;
  }
  function AF갱신(M, x, y, 칸) {
    if (!M.시작) { AF첫(M, x, y); return; }
    var d = M.d, λ = M.λ, C = M.C, dC = M.dC, θ = M.θ, dθ = M.dθ, i, j;
    var Cx = 칸.Cx, dCx = 칸.dCx, A = 칸.A, dA = 칸.dA;
    var xCx = 0, xdCx = 0, 예 = 0, xdθ = 0;
    for (i = 0; i < d; i++) {
      var s1 = 0, s2 = 0, o = i * d;
      for (j = 0; j < d; j++) { s1 += C[o + j] * x[j]; s2 += dC[o + j] * x[j]; }
      Cx[i] = s1; dCx[i] = s2;
      xCx += x[i] * s1; xdCx += x[i] * s2;
      예 += x[i] * θ[i]; xdθ += x[i] * dθ[i];
    }
    M.n += 1;
    var n = M.n, S = M.S, dS = M.dS;
    var Q = xCx / λ + S;
    if (!(Q > 1e-12)) Q = 1e-12;
    var dQ = xdCx / λ - xCx / (λ * λ) + dS;
    var ε = y - 예;
    var dJ = -ε * xdθ;
    for (i = 0; i < d; i++) {
      A[i] = Cx[i] / (λ * Q);
      dA[i] = dCx[i] / (λ * Q) - A[i] / λ - A[i] * dQ / Q;
    }
    var r = ε * ε / Q;
    M.dS = dS + (dS * (r - 1) + S * (-2 * ε * xdθ / Q - ε * ε * dQ / (Q * Q))) / n;
    M.S = Math.max(1e-10, S + S * (r - 1) / n);
    for (i = 0; i < d; i++) {
      dθ[i] = dθ[i] + dA[i] * ε - A[i] * xdθ;
      θ[i] = θ[i] + A[i] * ε;
    }
    // C ← C/λ − A A' Q ,  dC ← dC/λ − C/λ² − Q (dA A' + A dA') − dQ A A'
    for (i = 0; i < d; i++) {
      var o2 = i * d;
      for (j = 0; j < d; j++) {
        var c = C[o2 + j], AA = A[i] * A[j];
        dC[o2 + j] = dC[o2 + j] / λ - c / (λ * λ) - Q * (dA[i] * A[j] + A[i] * dA[j]) - dQ * AA;
        C[o2 + j] = c / λ - AA * Q;
      }
    }
    // λ 를 ADAM 으로 고친다
    if (isFinite(dJ)) {
      var b1 = ADMA설정.b1, b2 = ADMA설정.b2;
      M.at += 1;
      M.am = b1 * M.am + (1 - b1) * dJ;
      M.av = b2 * M.av + (1 - b2) * dJ * dJ;
      var mh = M.am / (1 - Math.pow(b1, M.at)), vh = M.av / (1 - Math.pow(b2, M.at));
      var 새λ = λ - ADMA설정.걸음 * mh / (Math.sqrt(vh) + 1e-8);
      M.λ = Math.min(ADMA설정.람다위, Math.max(ADMA설정.람다아래, 새λ));
    }
    // 수치가 깨지면 그 모형만 처음부터 다시 (드묾)
    if (!isFinite(M.S) || !isFinite(θ[0]) || !isFinite(C[0])) M.시작 = false;
  }

  /* ConfHedge (V'yugin & Trunov 2019 · 논문 식 25~32 · Fixed Share 섞기) */
  function CH새(K) {
    var w = new Float64Array(K).fill(1 / K);
    return { K: K, w: w, η: Infinity, Δ: 0, τ: 0 };
  }
  function CH갱신(H, 손실) {
    var K = H.K, w = H.w, k, 최소 = Infinity, h = 0, mu = new Float64Array(K), m;
    for (k = 0; k < K; k++) { h += w[k] * 손실[k]; if (손실[k] < 최소) 최소 = 손실[k]; }
    if (H.η === Infinity) {
      var 셈 = 0;
      for (k = 0; k < K; k++) if (손실[k] === 최소) { mu[k] = 1; 셈++; }
      for (k = 0; k < K; k++) mu[k] /= 셈;
      m = 최소;
    } else {
      var Z = 0;
      for (k = 0; k < K; k++) { mu[k] = w[k] * Math.exp(-H.η * (손실[k] - 최소)); Z += mu[k]; }
      for (k = 0; k < K; k++) mu[k] /= Z;
      m = 최소 - Math.log(Z) / H.η;
    }
    H.Δ += Math.max(0, h - m);
    H.η = H.Δ > 0 ? Math.max(1, Math.log(K)) / H.Δ : Infinity;
    H.τ += 1;
    var 고르게 = 1 / ((H.τ + 1) * K), 몫 = H.τ / (H.τ + 1);
    for (k = 0; k < K; k++) w[k] = 고르게 + 몫 * mu[k];
  }

  /* 한 분야의 ADMA · 지역마다 · 앞선기간마다 재귀적으로 돌린다 */
  function ADMA학습(계열들, 자리들, m, 홀드) {
    var 쓸계열 = 계열들.filter(function (s) { return !s.빌림; });
    if (!쓸계열.length) return null;
    // 1) 변환 · 감춘 구간 앞의 줄로만
    var 앞줄 = [];
    쓸계열.forEach(function (s) {
      var n = s.x.length, 자름 = n - 홀드;
      자리들.forEach(function (h) {
        for (var t = 3 * s.m; t < 자름; t += 2) {
          앞줄.push(특성한줄(s.x, t, h, s.m, s.지역번호, s.인구, s.전국, s.공급, s.금리, s.보조));
        }
      });
    });
    if (앞줄.length < 50) return null;
    var 변 = ADMA변환만들기(앞줄);
    var G = 변.묶음들.length, P = 1 + 변.핵심.length + G, K = 1 << G, k, i;
    var 기본 = [];
    for (i = 0; i <= 변.핵심.length; i++) 기본.push(i);
    var 모형자리 = [];
    for (k = 0; k < K; k++) {
      var 자리 = 기본.slice();
      for (var g = 0; g < G; g++) if (k & (1 << g)) 자리.push(1 + 변.핵심.length + g);
      모형자리.push(자리);
    }
    var 칸 = { Cx: new Float64Array(P), dCx: new Float64Array(P), A: new Float64Array(P), dA: new Float64Array(P) };
    var xs = new Float64Array(P), u = new Float64Array(P);
    var 오차 = { gbdt: {}, flat: {}, rw: {} }, 잰자리 = {};
    var 계수 = {}, PIP합 = new Array(G).fill(0), PIP셈 = 0, λ합 = 0, λ무게 = 0, λ셈 = 0, 기준몫합 = { rw: 0, flat: 0 };

    쓸계열.forEach(function (s) {
      var x = s.x, n = x.length, 시작 = 3 * s.m, 자름 = n - 홀드;
      계수[s.지역번호] = {};
      자리들.forEach(function (h) {
        // 맞힐 값과 입력 (t = 예측 시점)
        var U = [], Y = [], t;
        for (t = 0; t < n; t++) { U.push(null); Y.push(NaN); }
        for (t = 시작; t < n; t++) {
          var 줄 = 특성한줄(x, t, h, s.m, s.지역번호, s.인구, s.전국, s.공급, s.금리, s.보조);
          U[t] = ADMA입력(줄, 변, new Float64Array(P));
          if (t + h <= n - 1) Y[t] = 목표값(x, t, h);
        }
        // 눈금 · 감춘 구간 앞에 실현된 값들로
        var 앞값 = [];
        for (t = 시작; t + h < 자름; t++) if (isFinite(Y[t])) 앞값.push(Y[t]);
        var ysd = 0;
        if (앞값.length >= 8) {
          var ya = mean(앞값);
          for (t = 0; t < 앞값.length; t++) ysd += (앞값[t] - ya) * (앞값[t] - ya);
          ysd = Math.sqrt(ysd / 앞값.length);
        }
        if (!(ysd > 1e-9)) ysd = 0.01;

        /* 망각계수 범위 · 앞선기간이 길수록 기억을 길게 (기억 길이 1/(1−λ) 가 h 의 10배 이상).
           h = 1 이면 논문 값(0.9 ~ 0.999)과 같다. 2026-12-31 · 시도 아파트 · 단독 자료로 견주어 정함 */
        ADMA설정.람다아래 = 1 - 0.1 / h;
        ADMA설정.람다위 = Math.max(0.999, 1 - 0.01 / h);
        ADMA설정.람다0 = Math.max(0.99, 1 - 0.1 / h);
        var 모형들 = 모형자리.map(function (z) { return AF새(z); });
        /* 전문가 풀에 기준 예측 둘을 함께 넣는다 · [K] 표류 랜덤워크 (맞힐 값 0) · [K+1] 무변동.
           ConfHedge 는 가장 나은 전문가(의 연속)에 가깝게 따라가도록 보장되므로, 회귀 모형들이
           기준선보다 못한 앞선기간에서는 가중치가 기준선으로 옮겨 간다. */
        var KK = K + 2;
        var CH = CH새(KK);
        var 지난예측 = {};
        var f = new Float64Array(KK);
        for (var o = 시작; o < n; o++) {
          var r0 = o - h;
          if (r0 >= 시작 && isFinite(Y[r0])) {
            var yv = Y[r0] / ysd, ur = U[r0];
            for (k = 0; k < K; k++) {
              var Mk = 모형들[k];
              for (i = 0; i < Mk.d; i++) xs[i] = ur[Mk.자리[i]];
              AF갱신(Mk, xs, yv, 칸);
            }
            var F = 지난예측[r0];
            if (F) {
              var 손실 = new Float64Array(KK);
              for (k = 0; k < KK; k++) { var e = yv - F[k]; 손실[k] = 0.5 * e * e; }
              CH갱신(CH, 손실);
              delete 지난예측[r0];
            }
          }
          var uo = U[o], 합 = 0;
          for (k = 0; k < K; k++) {
            var M2 = 모형들[k], v = 0;
            if (M2.시작) for (i = 0; i < M2.d; i++) v += uo[M2.자리[i]] * M2.θ[i];
            f[k] = v;
          }
          f[K] = 0;
          f[K + 1] = -표류몫(x, o) * Math.sqrt(h) / ysd;
          var 합w0 = 0;
          for (k = 0; k < KK; k++) 합w0 += CH.w[k];
          for (k = 0; k < KK; k++) 합 += CH.w[k] * f[k] / 합w0;
          if (o + h <= n - 1) 지난예측[o] = Float64Array.from(f);
          if (o >= Math.max(시작, 자름 - 1) && o + h <= n - 1 && o + h >= 자름) {
            var 실제 = x[o + h] - x[o];
            var 밀림 = { gbdt: 목표되돌리기(x, o, h, 합 * ysd), flat: 0, rw: 표류(x, o) * h };
            잰자리[h] = 1;
            for (var kk in 밀림) (오차[kk][h] = 오차[kk][h] || []).push(실제 - 밀림[kk]);
          }
        }
        // 2) 마지막 시점의 평균 계수 = Σ w_k θ_k (모형마다 빠진 자리는 0)
        var β = new Array(P).fill(0), 합w = 0;
        for (k = 0; k < KK; k++) 합w += CH.w[k];
        for (k = 0; k < K; k++) {
          var M3 = 모형들[k], wk = CH.w[k] / 합w;
          if (M3.시작) {
            for (i = 0; i < M3.d; i++) β[M3.자리[i]] += wk * M3.θ[i] * ysd;
            λ합 += wk * M3.λ; λ무게 += wk;
          }
          for (var g2 = 0; g2 < G; g2++) if (k & (1 << g2)) PIP합[g2] += wk;
        }
        λ셈 += 1; PIP셈 += 1;
        기준몫합.rw += CH.w[K] / 합w; 기준몫합.flat += CH.w[K + 1] / 합w;
        // 끝 자리 = 무변동 전문가의 가중치 (예측 때 −표류몫·√h 에 곱한다)
        계수[s.지역번호][h] = β.map(function (v) { return Number(v.toPrecision(7)); })
          .concat([Number((CH.w[K + 1] / 합w).toPrecision(7))]);
      });
    });
    if (!Object.keys(오차.gbdt).length) return null;
    오차.잰자리 = Object.keys(잰자리).map(Number).sort(function (a, b) { return a - b; });

    var PIP = 변.묶음들.map(function (b, g) { return { 이름: b.이름, 값: PIP합[g] / Math.max(1, PIP셈) }; });
    // 중요도 · 묶음의 포함확률을 그 묶음 변수들에 주성분 짐 크기대로 나눠 준다 (핵심 변수는 늘 1)
    var 중요도 = new Array(특성표.length).fill(0), 전체 = 0;
    변.핵심.forEach(function (j) { 중요도[j] = 1 / Math.max(1, 변.핵심.length); });
    변.묶음들.forEach(function (b, g) {
      var 짐합 = b.짐.reduce(function (a, v) { return a + Math.abs(v); }, 0) || 1;
      b.열.forEach(function (j, p) { 중요도[j] += PIP[g].값 * Math.abs(b.짐[p]) / 짐합; });
    });
    중요도.forEach(function (v) { 전체 += v; });
    if (전체 > 0) 중요도 = 중요도.map(function (v) { return v / 전체; });

    var 모델 = {
      종류: "ADMA", 변: 변, 계수: 계수, 자리들: 자리들.slice(), PIP: PIP, 모형수: K,
      λ평균: λ무게 > 0 ? λ합 / λ무게 : ADMA설정.람다0, 중요도: 중요도, 가운데: 변.가운데,
      기준몫: { rw: 기준몫합.rw / Math.max(1, λ셈), flat: 기준몫합.flat / Math.max(1, λ셈) },
      구범위: 지금범위 === "구",
      줄수: 쓸계열.length * 자리들.length
    };
    return { 모델: ADMA조립(모델), 오차: 오차 };
  }
  function ADMA조립(d) {
    var P = 1 + d.변.핵심.length + d.변.묶음들.length, u = new Float64Array(P);
    var 지역c = 특성열("지역"), hc = 특성열("앞선기간"), 표류c = 특성열("장기 상승세");
    d.예측 = function (원시) {
      var 표 = d.계수[원시[지역c]] || d.계수[String(원시[지역c])];
      if (!표) return 0;
      var h = 원시[hc], β = 표[h] || 표[String(h)];
      if (!β) {
        var 가까운 = d.자리들[0];
        d.자리들.forEach(function (k) { if (Math.abs(k - h) < Math.abs(가까운 - h)) 가까운 = k; });
        β = 표[가까운] || 표[String(가까운)];
      }
      ADMA입력(원시, d.변, u);
      var s = 0;
      for (var i = 0; i < P; i++) s += β[i] * u[i];
      // 무변동 전문가 몫 (자치구 범위는 표류몫이 0 이라 랜덤워크와 같다)
      var 표류값 = d.구범위 ? 0 : 원시[표류c];
      if (β.length > P && isFinite(표류값)) s += β[P] * (-표류값 * Math.sqrt(h));
      return s;
    };
    return d;
  }
  function ADMA내보내기(d) {
    var o = {}, k;
    for (k in d) if (k !== "예측") o[k] = d[k];
    o.중요도 = d.중요도.map(function (v) { return Number(v.toPrecision(4)); });
    return o;
  }
  function ADMA되살리기(o) { return ADMA조립(o); }

  /* 지금 고른 방식으로 배운다 (GBDT 또는 딥러닝) */
  function 학습하기(X, y, 검증, 중요도안함) {
    if (딥인가()) return DL학습(X, y, { 검증: 검증, 중요도안함: 중요도안함 });
    return GBDT학습(X, y, { 나무: 400, 깊이: 4, lr: 0.05, 최소잎: 40, 검증: 검증 });
  }

  /* ================= 특성 만들기 ================= */

  var 특성표 = [
    { 이름: "앞선기간",            묶음: null },
    { 이름: "최근 1기 변화",        묶음: "최근 흐름" },
    { 이름: "최근 3기 변화",        묶음: "최근 흐름" },
    { 이름: "최근 반년 변화",       묶음: "최근 흐름" },
    { 이름: "한 해 변화",          묶음: "한 해 · 세 해 추세" },
    { 이름: "세 해 변화",          묶음: "한 해 · 세 해 추세" },
    { 이름: "1년 이동평균 이격",     묶음: "이동평균과의 거리" },
    { 이름: "3년 이동평균 이격",     묶음: "이동평균과의 거리" },
    { 이름: "최근 출렁임",          묶음: "출렁임" },
    { 이름: "장기 상승세",          묶음: "장기 상승세" },
    { 이름: "최근 5년 구간 내 위치", 묶음: "최근 고점·저점 사이 위치" },
    { 이름: "계절 자리",           묶음: "계절" },
    { 이름: "지역",               묶음: "지역 고유 성격" },
    { 이름: "생산연령인구 비중 변화", 묶음: "인구 구조 (지금까지)" },
    { 이름: "고령인구 비중 변화",    묶음: "인구 구조 (지금까지)" },
    { 이름: "고용률",              묶음: "고용" },
    { 이름: "고용률 변화",          묶음: "고용" },
    { 이름: "앞날 생산연령인구 비중 변화", 묶음: "인구 구조 (앞날 추계)" },
    { 이름: "앞날 고령인구 비중 변화",   묶음: "인구 구조 (앞날 추계)" },
    { 이름: "최근 순이동",          묶음: "인구 이동" },
    { 이름: "전국 지수와의 거리",     묶음: "전국 흐름" },
    { 이름: "전국 한 해 변화",       묶음: "전국 흐름" },
    { 이름: "준공 물량 수준",        묶음: "주택 공급 (국토교통부)" },
    { 이름: "착공 대비 준공 (앞으로 풀릴 물량)", 묶음: "주택 공급 (국토교통부)" },
    { 이름: "분양 한 해 흐름",       묶음: "주택 공급 (국토교통부)" },
    { 이름: "주택담보대출 금리 수준",     묶음: "금리 (한국은행)" },
    { 이름: "주택담보대출 금리 한 해 변화", 묶음: "금리 (한국은행)" },
    { 이름: "전세자금대출 금리 수준",     묶음: "금리 (한국은행)" },
    { 이름: "전세자금대출 금리 한 해 변화", 묶음: "금리 (한국은행)" },
    { 이름: "가계대출 금리 수준",        묶음: "금리 (한국은행)" },
    { 이름: "가계대출 금리 한 해 변화",   묶음: "금리 (한국은행)" },
    { 이름: "기준금리 한 해 변화",       묶음: "금리 (한국은행)" }
  ];

  /* ---------- 보조 변수 · 경제지표 · 부동산지표 · 인구사회 · 공급 탭의 카드 지표 ----------
     (2026-12-25 · 홍박사님 요청 · 화면에 나오는 지표를 모두 예측 변수로)
     카드는 최근 18개월뿐이라, 같은 지표를 20여 년치 월간으로 따로 받아 둔 줄을 읽는다.
       원  보조장기 = 전국 한 줄 (수집기 보조장기) · 인구사회 / 공급 = 지역마다 한 줄
       변환 수준 · 로그12(한 해 증감률) · 차12(한 해 차이 %p) · 합12(최근 12개월 합)
            흐름12(최근 12개월 합의 한 해 증감률 · 거래량처럼 들쭉날쭉한 흐름 자료)
            합4분기(분기 성장률 네 분기 합 ≈ 한 해 성장률) · 차이(다른 지표와의 금리차)
       늦춤 지수의 t 달에 몇 달 앞선 값까지 쓰는지. 발표가 늦는 만큼 늦춘다
            (없으면 3달 더 거슬러 본다). 앞날 값은 지어내지 않는다.
     ⛔ 모두 t 달 이전 값만 쓴다. 그래야 감추고 맞혀 보기 성적이 부풀지 않는다. */
  var 보조특성 = [
    { 이름: "소비자물가 한 해 상승률", 묶음: "물가 · 경기 (한국은행)", 원: "보조장기", 주제: "소비자물가", 변환: "로그12", 늦춤: 1 },
    { 이름: "생산자물가 한 해 상승률", 묶음: "물가 · 경기 (한국은행)", 원: "보조장기", 주제: "생산자물가", 변환: "로그12", 늦춤: 1 },
    { 이름: "GDP 한 해 성장률",       묶음: "물가 · 경기 (한국은행)", 원: "보조장기", 주제: "GDP", 변환: "합4분기", 늦춤: 2 },
    { 이름: "경상수지 최근 12개월",    묶음: "물가 · 경기 (한국은행)", 원: "보조장기", 주제: "경상수지", 변환: "합12", 늦춤: 2 },
    { 이름: "통화량(M2) 한 해 증가율", 묶음: "물가 · 경기 (한국은행)", 원: "보조장기", 주제: "통화량(M2)", 변환: "로그12", 늦춤: 2 },
    { 이름: "원/달러 환율 한 해 변화", 묶음: "시장금리 · 환율 (한국은행)", 원: "보조장기", 주제: "원/달러 환율", 변환: "로그12", 늦춤: 1 },
    { 이름: "국고채(3년) 수준",        묶음: "시장금리 · 환율 (한국은행)", 원: "보조장기", 주제: "국고채(3년)", 변환: "수준", 늦춤: 1 },
    { 이름: "국고채 5년−3년 금리차",   묶음: "시장금리 · 환율 (한국은행)", 원: "보조장기", 주제: "국고채(5년)", 상대: "국고채(3년)", 변환: "차이", 늦춤: 1 },
    { 이름: "CD(91일) 한 해 변화",     묶음: "시장금리 · 환율 (한국은행)", 원: "보조장기", 주제: "CD(91일)", 변환: "차12", 늦춤: 1 },
    { 이름: "회사채−국고채 금리차",    묶음: "시장금리 · 환율 (한국은행)", 원: "보조장기", 주제: "회사채(3년,AA-)", 상대: "국고채(3년)", 변환: "차이", 늦춤: 1 },
    { 이름: "전국 주택종합 매매지수 한 해 변화", 묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "매매가격지수 (주택종합)", 변환: "로그12", 늦춤: 1 },
    { 이름: "전국 아파트 전세지수 한 해 변화",   묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "전세가격지수 (아파트)", 변환: "로그12", 늦춤: 1 },
    { 이름: "전국 지가변동률 최근 12개월",       묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "지가변동률", 변환: "합12", 늦춤: 1 },
    { 이름: "아파트 매매거래 한 해 흐름",       묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "아파트 매매거래 (호수)", 변환: "흐름12", 늦춤: 2 },
    { 이름: "주택 매매거래 한 해 흐름",         묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "주택 매매거래 (호수)", 변환: "흐름12", 늦춤: 2 },
    { 이름: "토지 매매거래 한 해 흐름",         묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "토지 매매거래 (필지수)", 변환: "흐름12", 늦춤: 2 },
    { 이름: "건축물 거래 한 해 흐름",           묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "건축물 거래 (동수)", 변환: "흐름12", 늦춤: 2 },
    { 이름: "미분양 수준",                    묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "미분양", 변환: "수준", 늦춤: 2 },
    { 이름: "미분양 한 해 변화",               묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "미분양", 변환: "로그12", 늦춤: 2 },
    { 이름: "공동주택 실거래가격지수 한 해 변화", 묶음: "부동산 시장 (부동산원 · KOSIS)", 원: "보조장기", 주제: "공동주택 실거래가격지수", 변환: "로그12", 늦춤: 2 },
    { 이름: "총인구 한 해 증감률",   묶음: "인구 · 가구 (KOSIS)", 원: "인구사회", 주제: "총인구", 변환: "로그12", 늦춤: 1 },
    { 이름: "세대수 한 해 증감률",   묶음: "인구 · 가구 (KOSIS)", 원: "인구사회", 주제: "세대수", 변환: "로그12", 늦춤: 1 },
    { 이름: "세대당 인구",          묶음: "인구 · 가구 (KOSIS)", 원: "인구사회", 주제: "세대당 인구", 변환: "수준", 늦춤: 1 },
    { 이름: "실업률",              묶음: "인구 · 가구 (KOSIS)", 원: "인구사회", 주제: "실업률", 변환: "수준", 늦춤: 1 },
    { 이름: "공동주택 재고 한 해 증감률", 묶음: "주택 공급 (국토교통부)", 원: "공급", 주제: "공동주택 재고 (호수)", 변환: "로그12", 늦춤: 1 },
    /* 자치구 고유 변수 (2026-12-26 · 자치구 예측 정확도 개선). 지표묶음 예측구보조 · 서울과 25개 자치구만 있다.
       시도 범위에서는 자료가 없어 늘 빈칸이므로 나무가 가르지 않는다 (시도 예측은 그대로다).
       전세지수는 매매지수와 같은 날 나오므로 늦추지 않고, 거래량은 한 달 늦게 나오므로 1달 늦춘다. */
    { 이름: "이 구 아파트 전세지수 한 해 변화",  묶음: "이 구 전세 · 거래 (부동산원)", 원: "예측구보조", 주제: "전세가격지수", 변환: "로그12", 늦춤: 0 },
    { 이름: "이 구 아파트 전세지수 최근 3개월 변화", 묶음: "이 구 전세 · 거래 (부동산원)", 원: "예측구보조", 주제: "전세가격지수", 변환: "로그3", 늦춤: 0 },
    { 이름: "이 구 전세 − 매매 한 해 상승 격차", 묶음: "이 구 전세 · 거래 (부동산원)", 원: "예측구보조", 주제: "전세가격지수", 상대원: "예측구", 상대: "아파트", 변환: "로그차12", 늦춤: 0 },
    { 이름: "이 구 아파트 매매거래 한 해 흐름",   묶음: "이 구 전세 · 거래 (부동산원)", 원: "예측구보조", 주제: "아파트 매매거래", 변환: "흐름12", 늦춤: 1 },
    { 이름: "이 구 아파트 매매거래 최근 3개월 기세", 묶음: "이 구 전세 · 거래 (부동산원)", 원: "예측구보조", 주제: "아파트 매매거래", 변환: "흐름3", 늦춤: 1 }
  ];
  특성표 = 특성표.concat(보조특성.map(function (f) { return { 이름: f.이름, 묶음: f.묶음 }; }));
  var 보조특성수 = 보조특성.length;
  var 특성수 = 특성표.length;
  var 공급특성수 = 3;
  var 금리특성수 = 7;

  /* 이 지역의 인구 · 고용 · 이동을 지수의 시간축(과거 + 앞날)에 맞춰 편다. */
  function 인구축(지역, 라벨들) {
    var 전부 = 지표들("인구사회");
    function 하나(주제) {
      var 줄 = 전부.filter(function (r) {
        return r.검색주제 === 주제 && r.검색어 === 지역;
      })[0];
      if (!줄) return null;
      return _끼우기(시계열(줄), 라벨들);
    }
    return {
      생산: 하나("생산연령인구 비중"),
      고령: 하나("고령인구 비중"),
      고용: 하나("고용률"),
      순이동: 하나("순이동")
    };
  }

  /* ---------- 주택 공급 · 국토교통부 통계누리 ----------
     착공 · 준공 · 분양(월간 호수)을 지수의 시간축에 맞춰 특성 3개로 편다.

       준공 물량 수준     log(최근 12개월 준공 ÷ 그때까지의 평균 12개월 준공)
       착공 대비 준공     log(최근 36개월 착공 ÷ 최근 36개월 준공) — 크면 앞으로 풀릴 물량이 쌓여 있다
       분양 한 해 흐름    log(최근 12개월 분양 ÷ 그 앞 12개월 분양)

     ▸ 왜 이 셋인가 (2026-09-26 에 감추고 맞혀 보기로 견줌)
       착공 · 준공의 「한 해 흐름」까지 다섯 개를 넣어 보았더니, 달마다 크게 출렁이는
       값이라 나무가 잡음을 배워 아파트 · 토지 · 연립 성적이 나빠졌다. 위 셋만 넣었을
       때 일곱 분야 평균 오차가 가장 작았다 (기존 1.232 → 1.165, 무변동 대비 배수).
     ▸ 넣을지 말지는 분야마다 자료가 정한다 — 예측모델() 참고.

     ▸ 한 달 늦춰 읽는다. 공급 통계는 그 달이 끝나고 한 달쯤 뒤에 나온다.
       지수의 t 달에는 t-1 달까지의 공급만 쓴다(없으면 t-3 달까지 거슬러 본다).
       이렇게 해야 과거를 배울 때 「그때는 몰랐던 숫자」를 쓰지 않고,
       마지막 달(지수는 나왔는데 공급은 아직인 달)에도 값이 빈칸이 되지 않는다.
     ▸ 평균은 그 시점까지만 낸다(앞날을 훔쳐보지 않는다).
     ▸ 아파트 분야는 아파트 착공 · 준공을, 그 밖의 분야는 주택 계를 쓴다.
       분양은 공동주택 하나뿐이라 모든 분야에 같은 것을 쓴다.
     ▸ 2026-07 부터 광주 · 전남이 「전남광주」로 합쳐 나온다. 그래서 광주와 전남
       지수는 둘 다 전남광주 공급을 읽는다 (수집기가 앞 달들을 더해 이어 두었다). */

  function 공급지역(지역) { return (지역 === "광주" || 지역 === "전남") ? "전남광주" : 지역; }

  /* 한 공급 계열을 달 번호가 촘촘한 배열로 편다. 빠진 달은 NaN 으로 둔다. */
  function 공급월표(주제, 지역) {
    var 줄 = 지표들("공급").filter(function (r) {
      return r.검색주제 === 주제 && r.검색어 === 공급지역(지역);
    })[0];
    if (!줄) return null;
    var 점 = {}, 처음 = Infinity, 끝 = -Infinity;
    시계열(줄).forEach(function (p) {
      var t = _시점수(p[0]), v = Number(p[1]);
      if (t === null || !isFinite(v)) return;
      점[t] = v;
      if (t < 처음) 처음 = t;
      if (t > 끝) 끝 = t;
    });
    if (!isFinite(처음)) return null;
    var 값 = [];
    for (var t = 처음; t <= 끝; t++) 값.push(점[t] === undefined ? NaN : 점[t]);
    return { 처음: 처음, 값: 값 };
  }

  /* k 번째 달까지 n 달 합. 빠진 달이 한 해에 두 달을 넘으면 믿지 않는다. */
  function 몇달합(값, k, n) {
    if (k - n + 1 < 0) return NaN;
    var s = 0, 셈 = 0, i;
    for (i = k - n + 1; i <= k; i++) if (isFinite(값[i])) { s += 값[i]; 셈++; }
    if (셈 < n * 10 / 12) return NaN;
    return s * n / 셈;
  }

  /* 달 번호 → 특성 3개. 각 계열마다 한 번씩만 셈해 둔다. */
  function 공급특성표(분야, 지역) {
    var 종류 = 분야 === "아파트" ? "아파트" : "주택 계";
    var 착 = 공급월표("착공 · " + 종류, 지역);
    var 준 = 공급월표("준공 · " + 종류, 지역);
    var 분 = 공급월표("분양 · 공동주택", 지역);
    if (!착 && !준 && !분) return null;

    function 흐름(표) {                // 달 번호 → log(12개월 ÷ 앞 12개월)
      var out = {};
      if (!표) return out;
      for (var k = 0; k < 표.값.length; k++) {
        var a = 몇달합(표.값, k, 12), b = 몇달합(표.값, k - 12, 12);
        if (isFinite(a) && isFinite(b)) out[표.처음 + k] = Math.log((a + 1) / (b + 1));
      }
      return out;
    }
    var 준수준 = {};
    if (준) {
      var 누적 = 0, 개수 = 0;
      for (var k = 0; k < 준.값.length; k++) {
        var a = 몇달합(준.값, k, 12);
        if (!isFinite(a)) continue;
        누적 += a; 개수++;
        if (개수 >= 12) 준수준[준.처음 + k] = Math.log((a + 1) / (누적 / 개수 + 1));
      }
    }
    var 파이프 = {};
    if (착 && 준) {
      for (var k2 = 0; k2 < 착.값.length; k2++) {
        var 달 = 착.처음 + k2, kj = 달 - 준.처음;
        var c36 = 몇달합(착.값, k2, 36), j36 = kj >= 0 ? 몇달합(준.값, kj, 36) : NaN;
        if (isFinite(c36) && isFinite(j36)) 파이프[달] = Math.log((c36 + 1) / (j36 + 1));
      }
    }
    return [준수준, 파이프, 흐름(분)];
  }

  /* 지수의 시점 라벨마다 특성 5개를 붙인다. 한 달 늦춰 읽는다(위 설명). */
  function 공급축(분야, 지역, 라벨들) {
    var 표 = 공급특성표(분야, 지역);
    if (!표) return null;
    return 라벨들.map(function (라벨) {
      var T = _시점수(라벨);
      return 표.map(function (한표) {
        if (T === null) return NaN;
        for (var 늦춤 = 1; 늦춤 <= 3; 늦춤++) {
          if (한표[T - 늦춤] !== undefined) return 한표[T - 늦춤];
        }
        return NaN;
      });
    });
  }

  /* ---------- 금리 · 한국은행 ECOS (지표묶음 = 금리장기) ----------
     2000년부터의 월간 계열을 지수의 시간축에 맞춰 특성 7개로 편다.
       주택담보대출 · 전세자금대출 · 가계대출 금리   수준(%)과 한 해 변화(%p) 각 2개
       기준금리                                   한 해 변화(%p)
     ▸ 예금은행 가중평균 대출금리(신규취급액) · ECOS 121Y006
       BECBLA0302 주택담보대출(2001-09~) · BECBLA03041 전세자금대출(2015-01~) · BECBLA03 가계대출.
       전세자금대출은 2015년부터라 그 전은 빈칸(NaN)으로 두고, 나무가 빈칸을 따로 가른다.
     ▸ 한 달 늦춰 읽는다. 대출금리는 그 달이 끝난 뒤에 나오므로 지수의 t 달에는
       t-1 달 금리까지만 쓴다(없으면 t-3 달까지 거슬러 본다). 공급과 같은 원칙이다.
     ▸ 앞날 금리는 아무도 모르므로 지어내지 않는다. 마지막 시점의 금리 상황이
       앞으로의 변화를 얼마나 설명하는지를 나무가 과거에서 배운다.
     ▸ 2026-12-25 에 추가 (홍박사님 요청 · 금리를 더 반영). */
  function 금리월표(주제) {
    var 줄 = 지표들("금리장기").filter(function (r) { return r.검색주제 === 주제; })[0];
    if (!줄) return null;
    var 점 = {};
    시계열(줄).forEach(function (p) {
      var T = _시점수(p[0]), v = Number(p[1]);
      if (T !== null && isFinite(v)) 점[T] = v;
    });
    return 점;
  }
  function 금리축(라벨들) {
    var 대출들 = [금리월표("주택담보대출 금리"), 금리월표("전세자금대출 금리"),
                  금리월표("가계대출 금리")];
    var 기준 = 금리월표("기준금리");
    if (!기준 && !대출들.some(function (x) { return !!x; })) return null;
    function 읽기(표, T) {
      if (!표 || T === null) return NaN;
      for (var 늦춤 = 1; 늦춤 <= 3; 늦춤++) {
        if (표[T - 늦춤] !== undefined) return 표[T - 늦춤];
      }
      return NaN;
    }
    return 라벨들.map(function (라벨) {
      var T = _시점수(라벨);
      var T12 = T === null ? null : T - 12;
      var 칸 = [];
      대출들.forEach(function (표) {
        var a = 읽기(표, T), a12 = 읽기(표, T12);
        칸.push(a, (isFinite(a) && isFinite(a12)) ? a - a12 : NaN);
      });
      var b = 읽기(기준, T), b12 = 읽기(기준, T12);
      칸.push((isFinite(b) && isFinite(b12)) ? b - b12 : NaN);
      return 칸;
    });
  }

  /* 보조 변수 한 줄을 달 번호 → 값 표로 편다. 분기(2026Q3)는 그 분기 마지막 달에 둔다. */
  var 보조표캐시 = {};
  function 보조월표(원, 주제, 지역) {
    var 키 = 원 + "|" + 주제 + "|" + (원 === "보조장기" ? "" : 지역);
    if (키 in 보조표캐시) return 보조표캐시[키];
    var 후보 = 지표들(원).filter(function (r) { return r.검색주제 === 주제; });
    var 줄 = null;
    if (원 === "보조장기") 줄 = 후보[0];
    else {
      줄 = 후보.filter(function (r) { return r.검색어 === 지역; })[0];
      // 광주 · 전남 공급은 2026-07부터 「전남광주」로 합쳐 나온다
      if (!줄 && (지역 === "광주" || 지역 === "전남")) {
        줄 = 후보.filter(function (r) { return r.검색어 === "전남광주"; })[0];
      }
    }
    var 점 = null;
    if (줄) {
      점 = {};
      시계열(줄).forEach(function (p) {
        var s = String(p[0]), v = Number(p[1]), T;
        var q = s.match(/^(\d{4})Q([1-4])$/);
        T = q ? parseInt(q[1], 10) * 12 + parseInt(q[2], 10) * 3 - 1 : _시점수(s);
        if (T !== null && isFinite(v)) 점[T] = v;
      });
    }
    보조표캐시[키] = 점;
    return 점;
  }
  function 보조값(f, 지역, T) {
    // 자치구 고유 변수는 자치구 범위에서만 읽는다 (시도 범위의 「서울」이 이 자료의 서울 줄을 읽지 않도록)
    if (f.원 === "예측구보조" && 지금범위 !== "구") return NaN;
    var 표 = 보조월표(f.원, f.주제, 지역);
    if (!표 || T === null) return NaN;
    // 발표가 늦는 만큼 늦춰 읽는다 · 없으면 3달 더 거슬러 본다
    var 때 = null, 늦;
    for (늦 = f.늦춤; 늦 <= f.늦춤 + 3; 늦++) {
      if (표[T - 늦] !== undefined) { 때 = T - 늦; break; }
    }
    if (때 === null) return NaN;
    var v = 표[때];
    function 거슬러(t0) {           // t0 이하 3달 안의 가장 가까운 값
      for (var k = 0; k <= 3; k++) if (표[t0 - k] !== undefined) return 표[t0 - k];
      return NaN;
    }
    function 합12(t0) {
      var 합 = 0, 셈 = 0;
      for (var k = 0; k < 12; k++) if (표[t0 - k] !== undefined) { 합 += 표[t0 - k]; 셈++; }
      return 셈 >= 10 ? 합 * 12 / 셈 : NaN;
    }
    switch (f.변환) {
      case "수준": return v;
      case "로그12":
        var a12 = 거슬러(때 - 12);
        return (v > 0 && a12 > 0) ? Math.log(v / a12) : NaN;
      case "로그3":
        var a3 = 거슬러(때 - 3);
        return (v > 0 && a3 > 0) ? Math.log(v / a3) : NaN;
      case "로그차12":            // 이 지표의 한 해 로그변화 − 다른 지표의 같은 기간 로그변화
        var 남 = 보조월표(f.상대원 || f.원, f.상대, 지역);
        var b0 = 남 ? 남[때] : undefined, b12x = 남 ? 남[때 - 12] : undefined, c12 = 거슬러(때 - 12);
        return (v > 0 && c12 > 0 && b0 > 0 && b12x > 0)
          ? Math.log(v / c12) - Math.log(b0 / b12x) : NaN;
      case "흐름3":              // 최근 3개월 합이 최근 12개월 평균 석 달치보다 얼마나 많은가
        var 석 = 0, 셈3 = 0;
        for (var k3 = 0; k3 < 3; k3++) if (표[때 - k3] !== undefined) { 석 += 표[때 - k3]; 셈3++; }
        var 열둘 = 합12(때);
        return (셈3 === 3 && 석 > 0 && 열둘 > 0) ? Math.log(석 / (열둘 / 4)) : NaN;
      case "차12":
        var b12 = 거슬러(때 - 12);
        return isFinite(b12) ? v - b12 : NaN;
      case "합12": return 합12(때);
      case "흐름12":
        var 지금합 = 합12(때), 전합 = 합12(때 - 12);
        return (지금합 > 0 && 전합 > 0) ? Math.log(지금합 / 전합) : NaN;
      case "합4분기":
        var 합 = 0;
        for (var k = 0; k < 4; k++) {
          if (표[때 - 3 * k] === undefined) return NaN;
          합 += 표[때 - 3 * k];
        }
        return 합;
      case "차이":
        var 상대 = 보조월표(f.원, f.상대, 지역);
        return (상대 && 상대[때] !== undefined) ? v - 상대[때] : NaN;
    }
    return NaN;
  }
  function 보조축(지역, 라벨들) {
    return 라벨들.map(function (라벨) {
      var T = _시점수(라벨);
      return 보조특성.map(function (f) { return 보조값(f, 지역, T); });
    });
  }

  /* 그 시점까지의 평균 상승 속도. 앞날을 훔쳐보지 않도록 t 까지만 본다. */
  function 표류(x, t) { return (x[t] - x[0]) / Math.max(1, t); }

  /* 시점 t 에서 앞선기간 h 를 내다볼 때의 특성 한 줄.
     ⛔ 여기 쓰는 값은 모두 t 시점까지의 것이어야 한다. 전체 계열로 구한 값을
        하나라도 넣으면 「답을 본 채로 배우는」 꼴이 되어 성적이 부풀고,
        정작 실제 예측에서는 맞지 않는다. */
  function 특성한줄(x, t, h, m, 지역번호, 인구, 전국, 공급, 금리, 보조) {
    var 장기표류 = 표류(x, t);
    function 차(a, b) { return (a >= 0 && b >= 0) ? x[a] - x[b] : NaN; }
    var k3 = Math.max(1, Math.round(m / 4));
    var k6 = Math.max(1, Math.round(m / 2));
    var i;

    var 최근값 = [];
    for (i = Math.max(0, t - m + 1); i <= t; i++) 최근값.push(x[i]);
    var 긴값 = [];
    for (i = Math.max(0, t - 3 * m + 1); i <= t; i++) 긴값.push(x[i]);
    var 차분 = [];
    for (i = Math.max(1, t - m + 1); i <= t; i++) 차분.push(x[i] - x[i - 1]);

    var 창 = [];
    for (i = Math.max(0, t - 5 * m + 1); i <= t; i++) 창.push(x[i]);
    var 최저 = Math.min.apply(null, 창), 최고 = Math.max.apply(null, 창);
    var 위치 = (최고 > 최저) ? (x[t] - 최저) / (최고 - 최저) : 0.5;

    function 인구차(계열, 앞) {
      if (!계열) return NaN;
      var a = 계열[앞 ? t + h : t], b = 계열[앞 ? t : Math.max(0, t - m)];
      return (isFinite(a) && isFinite(b)) ? a - b : NaN;
    }
    var 고용지금 = 인구.고용 && isFinite(인구.고용[t]) ? 인구.고용[t] : NaN;
    var 순이동최근 = NaN;
    if (인구.순이동) {
      var 모음 = [];
      for (i = Math.max(0, t - m + 1); i <= t; i++) {
        if (isFinite(인구.순이동[i])) 모음.push(인구.순이동[i]);
      }
      if (모음.length) 순이동최근 = mean(모음);
    }

    // 주택 공급 3개 · t 달보다 한 달 앞선 공급까지만 들어 있다 (공급축 참고)
    var 공급칸 = (공급 && 공급[t]) ? 공급[t] : [];
    var 공급값 = [];
    for (i = 0; i < 공급특성수; i++) 공급값.push(isFinite(공급칸[i]) ? 공급칸[i] : NaN);

    // 금리 7개 · t 달보다 한 달 앞선 금리까지만 들어 있다 (금리축 참고)
    var 금리칸 = (금리 && 금리[t]) ? 금리[t] : [];
    var 금리값 = [];
    for (i = 0; i < 금리특성수; i++) 금리값.push(isFinite(금리칸[i]) ? 금리칸[i] : NaN);

    // 보조 변수 · 경제 · 부동산 · 인구사회 · 공급 카드 지표 (보조축 참고)
    var 보조칸 = (보조 && 보조[t]) ? 보조[t] : [];
    var 보조값들 = [];
    for (i = 0; i < 보조특성수; i++) 보조값들.push(isFinite(보조칸[i]) ? 보조칸[i] : NaN);

    return [
      h,
      차(t, t - 1),
      차(t, t - k3),
      차(t, t - k6),
      차(t, t - m),
      차(t, t - 3 * m),
      x[t] - mean(최근값),
      x[t] - mean(긴값),
      표준편차(차분),
      장기표류,
      위치,
      t % m,
      지역번호,
      인구차(인구.생산, false),
      인구차(인구.고령, false),
      고용지금,
      (인구.고용 && isFinite(인구.고용[t]) && isFinite(인구.고용[Math.max(0, t - m)]))
        ? 인구.고용[t] - 인구.고용[Math.max(0, t - m)] : NaN,
      인구차(인구.생산, true),
      인구차(인구.고령, true),
      순이동최근,
      // 부동산은 지역끼리 같이 움직인다. 이 지역이 전국보다 얼마나 앞서 있는지와
      // 전국이 지금 어느 쪽으로 가고 있는지를 함께 본다.
      (전국 && isFinite(전국[t])) ? x[t] - 전국[t] : NaN,
      (전국 && isFinite(전국[t]) && t - m >= 0 && isFinite(전국[t - m]))
        ? 전국[t] - 전국[t - m] : NaN
    ].concat(공급값).concat(금리값).concat(보조값들);
  }

  /* 배울 앞선기간 자리. 사이는 곧게 이어 준다. */
  function 앞선기간자리(m, H) {
    var 후보 = [1, 2, 3, Math.round(m / 2), m, Math.round(1.5 * m),
                2 * m, 3 * m, 4 * m, 5 * m, 7 * m, 10 * m];
    var 본 = {}, out = [];
    후보.forEach(function (h) {
      h = Math.round(h);
      if (h >= 1 && h <= H && !본[h]) { 본[h] = 1; out.push(h); }
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* ================= 한 분야(아파트 · 토지 …) 모델 ================= */

  var 모델캐시 = {};

  function 계열준비(분야) {
    var 줄들 = 지표들(범위().묶음).filter(function (r) { return r.검색주제 === 분야; });
    /* 자치구 범위에서는 같은 분야의 시도 17곳 지수도 함께 배운다 (2026-12-26 · 자치구 정확도 개선).
       자치구 26개 계열만으로는 「오르내림의 모양」을 배울 사례가 모자라다. 시도 계열은 배우는 데만 쓰고
       (빌림), 성적을 잴 때와 화면에는 넣지 않는다. 감추고 맞혀 보니 아파트 1년 앞 오차 배수가
       1.01 → 0.86 으로 줄었다. 서울은 자치구 쪽 줄이 이미 있으므로 빌리지 않는다. */
    if (지금범위 === "구") {
      줄들 = 줄들.concat(지표들("예측").filter(function (r) {
        return r.검색주제 === 분야 && r.검색어 !== "서울";
      }));
    }
    var 계열들 = [];
    줄들.forEach(function (r) {
      var 값 = 시계열(r).filter(function (p) {
        return isFinite(Number(p[1])) && Number(p[1]) > 0;
      });
      var m = 한해점수(r);
      if (값.length < Math.max(m * 4, 24)) return;      // 너무 짧으면 배울 것이 없다
      var x = 값.map(function (p) { return Math.log(Number(p[1])); });
      var 라벨 = 값.map(function (p) { return String(p[0]); });
      var H = 10 * m;
      var 끝 = 라벨[라벨.length - 1];
      for (var h = 1; h <= H; h++) 라벨.push(다음시점(끝, h, r.주기));
      var 번호 = 범위().지역들.indexOf(r.검색어);
      var 빌림 = r.지표묶음 !== 범위().묶음;
      if (빌림) 번호 = 100 + 지역차례.indexOf(r.검색어);     // 빌린 시도 계열은 제 번호를 따로 둔다
      계열들.push({
        줄: r, 빌림: 빌림, 지역: r.검색어, 지역번호: 번호 < 0 ? 99 : 번호,
        x: x, 값: 값, m: m, H: H, 주기: r.주기,
        제때: 값.map(function (p) { return String(p[0]); }),
        인구: 인구축(r.검색어, 라벨),
        // 공급은 지나온 시점에만 붙인다 (앞날 공급은 아무도 모른다)
        // 자치구 범위에서는 공급을 쓰지 않는다 (자치구 공급 자료가 없어, 빌린 시도 줄에만 값이 생긴다)
        공급: 지금범위 === "구" ? null
          : 공급축(분야, r.검색어, 값.map(function (p) { return String(p[0]); })),
        // 금리도 지나온 시점에만 붙인다 (앞날 금리는 아무도 모른다)
        금리: 금리축(값.map(function (p) { return String(p[0]); })),
        // 경제 · 부동산 · 인구사회 · 공급 카드 지표도 지나온 시점에만 붙인다
        보조: 보조축(r.검색어, 값.map(function (p) { return String(p[0]); }))
      });
    });

    /* 전국 지수를 각 지역의 시간축에 맞춰 붙인다.
       부동산은 지역끼리 같이 움직이므로, 제 계열만 보는 것보다 훨씬 많이 안다. */
    // 자치구 범위에서는 서울 지수가 이 자리(상위 지역 흐름)를 맡는다
    var 기준지역 = 범위().기준;
    var 전국계열 = 계열들.filter(function (s) { return s.지역 === 기준지역; })[0];
    if (전국계열) {
      var 전국표 = {};
      전국계열.제때.forEach(function (때, i) { 전국표[때] = 전국계열.x[i]; });
      계열들.forEach(function (s) {
        s.전국 = s.제때.map(function (때) {
          return 전국표[때] === undefined ? NaN : 전국표[때];
        });
      });
    }
    return 계열들;
  }

  /* ---------- 맞힐 값을 다듬는다 ----------
     그냥 log(지수[t+h]) - log(지수[t]) 를 맞히게 하면 두 가지가 어긋난다.

     ① 앞선기간이 길수록 값이 크게 흔들린다(랜덤워크면 분산이 h 에 비례).
        한 표에 1개월짜리와 120개월짜리를 같이 쌓으면, 제곱오차를 줄이는 나무는
        긴 쪽만 신경 쓰고 짧은 쪽을 버린다. 그래서 √h 로 나눠 눈금을 맞춘다.
     ② 지수는 웬만하면 오른다. 그 뻔한 부분까지 나무가 외우게 두면 정작
        「남들과 다르게 움직이는 부분」을 배울 자리가 없다. 그래서 그 시점까지의
        평균 상승 속도(표류)로 설명되는 몫을 먼저 빼고, 남은 것만 맞히게 한다.

       맞힐 값 = ( 실제변화 − 표류(t)·h ) / √h
       되돌릴 때 = 표류(t)·h + 예측값·√h                                  */
  /* 자치구 범위에서는 표류를 빼지 않는다 (2026-12-26). 서울 자치구는 2006년 이후 평균 상승 속도가
     워낙 빨라, 그 속도를 기본값으로 깔면 오른 뒤 꺾인 최근 몇 해를 계속 높게 본다.
     감추고 맞혀 보니 표류를 빼지 않을 때 3 · 5년 앞 오차가 줄었다. 시도 범위는 그대로다. */
  function 표류몫(x, t) { return 지금범위 === "구" ? 0 : 표류(x, t); }
  function 목표값(x, t, h) {
    return (x[t + h] - x[t] - 표류몫(x, t) * h) / Math.sqrt(h);
  }
  function 목표되돌리기(x, t, h, 맞힌값) {
    return 표류몫(x, t) * h + 맞힌값 * Math.sqrt(h);
  }

  /* 학습표를 만든다. 끝빼기 = 뒤 몇 시점을 아예 안 보여 줄지 (감추고 맞혀 보기용).
     검증 = 각 계열의 뒤쪽 일부. 나무를 몇 그루에서 멈출지 정하는 데만 쓴다. */
  function 학습표(계열들, 자리들, 끝빼기) {
    var X = [], y = [], 검증 = [], j;
    for (j = 0; j < 특성수; j++) X.push([]);
    계열들.forEach(function (s) {
      var n = s.x.length - (끝빼기 || 0);
      var 시작 = 3 * s.m;
      var 검증경계 = 시작 + Math.floor((n - 시작) * 0.85);
      자리들.forEach(function (h) {
        // 자치구 범위는 시도 17곳까지 빌려 줄이 1.7배라, 한 달 건너 하나씩 배운다 (바로 옆 달은 정보가
        // 거의 겹친다). 감추고 맞혀 보니 아파트는 2~5년 앞이 오히려 나아졌고 학습 시간은 40% 남짓 줄었다.
        for (var t = 시작; t + h <= n - 1; t += (지금범위 === "구" ? 2 : 1)) {
          var 답 = 목표값(s.x, t, h);
          if (!isFinite(답)) continue;
          var 줄 = 특성한줄(s.x, t, h, s.m, s.지역번호, s.인구, s.전국, s.공급, s.금리, s.보조);
          for (var k = 0; k < 특성수; k++) X[k].push(줄[k]);
          y.push(답);
          검증.push(t >= 검증경계 ? 1 : 0);
        }
      });
    });
    return { X: X, y: y, 검증: 검증 };
  }

  /* 감추고 맞혀 보기 — 뒤 구간을 떼어 내고 배운 모델로 그 구간을 맞혀 본다.
     GBDT · 무변동 · 표류 랜덤워크를 같은 자리에서 견준다. */
  function 감추고맞히기(계열들, 자리들, m, 홀드) {
    var 표 = 학습표(계열들, 자리들, 홀드);
    if (표.y.length < 200) return null;
    var 모델 = 학습하기(표.X, 표.y, 표.검증, true);   // GBDT 또는 딥러닝 (지금 고른 방식)
    if (!모델) return null;

    var 오차 = { gbdt: {}, flat: {}, rw: {} };
    var 잰자리 = {};
    계열들.forEach(function (s) {
      if (s.빌림) return;                  // 빌린 시도 계열은 성적에 넣지 않는다
      var n = s.x.length;
      var 자름 = n - 홀드;                 // 이 시점까지만 배웠다
      for (var o = Math.max(3 * s.m, 자름 - 1); o < n - 1; o++) {
        var 표류값 = 표류(s.x, o);
        for (var hi = 0; hi < 자리들.length; hi++) {
          var h = 자리들[hi];
          if (o + h > n - 1) break;
          if (o + h < 자름) continue;      // 감춘 구간에 떨어지는 것만 센다
          var 실제 = s.x[o + h] - s.x[o];
          var 줄 = 특성한줄(s.x, o, h, s.m, s.지역번호, s.인구, s.전국, s.공급, s.금리, s.보조);
          var 밀림 = {
            gbdt: 목표되돌리기(s.x, o, h, 모델.예측(줄)),
            flat: 0,
            rw: 표류값 * h
          };
          잰자리[h] = 1;
          for (var k in 밀림) {
            (오차[k][h] = 오차[k][h] || []).push(실제 - 밀림[k]);
          }
        }
      }
    });
    if (!Object.keys(오차.gbdt).length) return null;
    오차.잰자리 = Object.keys(잰자리).map(Number).sort(function (a, b) { return a - b; });
    return 오차;
  }

  function mse(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += a[i] * a[i]; return a.length ? s / a.length : 0; }
  function mae(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += Math.abs(a[i]); return a.length ? s / a.length : 0; }

  /* 앞선기간 h 근처의 오차를 모은다 (h 하나만으로는 표본이 적다).
     ⛔ h 자리에서 재 본 적이 없으면 아무 자리나 섞어 돌려주지 않는다.
        그랬다가는 「5년 앞 성적」이라며 사실은 1~3년치 오차를 보여 주게 된다.
        대신 실제로 잰 가장 가까운 자리를 쓰고, 어느 자리였는지 함께 알려 준다. */
  function 근처오차(통, h, 자리들) {
    var 잰것 = [], i;
    for (i = 0; i < 자리들.length; i++) {
      var k0 = 자리들[i];
      if (통[k0] && 통[k0].length) 잰것.push(k0);
    }
    if (!잰것.length) return { 값: [], 잰h: null };

    var out = [];
    for (i = 0; i < 잰것.length; i++) {
      var k = 잰것[i];
      if (k >= h * 0.6 && k <= h * 1.7) out = out.concat(통[k]);
    }
    if (out.length >= 12) return { 값: out, 잰h: h };

    var 가까운 = 잰것[0];
    for (i = 0; i < 잰것.length; i++) {
      if (Math.abs(잰것[i] - h) < Math.abs(가까운 - h)) 가까운 = 잰것[i];
    }
    return { 값: 통[가까운].slice(), 잰h: 가까운 };
  }

  /* ---------- 미리 배워 둔 모델 (2026-12-27 · 처음 열 때 기다림 줄이기) ----------
     배포하기.py 가 배포할 때마다 이 script.js 와 그날 올린 자료로 모델을 모두 배워
     forecast-cache.js (window.FORECAST_CACHE) 로 함께 올린다. 화면은 자료의 지문이 같으면
     배우지 않고 그 모델을 쓴다. JSON 은 실수를 그대로 되돌려 주므로 예측값은 그 자리에서
     배운 것과 똑같다. 배포 없이 자료만 바뀌어 지문이 다르면 예전처럼 그 자리에서 배운다. */
  var 지문묶음 = ["예측", "예측구", "예측구보조", "금리장기", "보조장기", "인구사회", "공급"];
  var 지문값 = null;
  function 예측지문() {
    if (지문값 !== null) return 지문값;
    var 글들 = rows.filter(function (r) {
      return r.갈래 === "지표" && 지문묶음.indexOf(r.지표묶음) >= 0;
    }).map(function (r) {
      return [r.지표묶음 || "", r.검색주제 || "", r.검색어 || "", r.지표시계열 || ""].join("\u0001");
    });
    글들.sort();
    var h = 2166136261, 글 = 글들.join("\u0002"), i;
    for (i = 0; i < 글.length; i++) {
      h ^= 글.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    지문값 = 글들.length + "-" + 글.length + "-" + h.toString(16);
    return 지문값;
  }
  function 나무접기(t) { return t.왼 ? [t.j, t.b, 나무접기(t.왼), 나무접기(t.오)] : t.값; }
  function 나무펴기(a) {
    return Array.isArray(a) ? { j: a[0], b: a[1], 왼: 나무펴기(a[2]), 오: 나무펴기(a[3]) } : { 값: a };
  }
  function 빈칸되돌리기(v) {
    if (v === null) return NaN;
    return Array.isArray(v) ? v.map(빈칸되돌리기) : v;
  }
  function 거시빼기(계열들) {
    var 거시칸 = [];
    보조특성.forEach(function (f, i) { if (f.원 === "보조장기") 거시칸.push(i); });
    return 계열들.map(function (s) {
      var c = {}, k;
      for (k in s) c[k] = s[k];
      c.보조 = s.보조 ? s.보조.map(function (줄) {
        var 새 = 줄.slice();
        거시칸.forEach(function (i) { 새[i] = NaN; });
        return 새;
      }) : null;
      return c;
    });
  }
  function 방식머리() { return 딥인가() ? "딥|" : (ADMA인가() ? "adma|" : ""); }
  function 미리모델(분야) {
    var C = window.FORECAST_CACHE;
    if (!C || !C.모델) return null;
    var d = C.모델[방식머리() + 지금범위 + "|" + 분야];
    if (!d) return null;
    if (C.지문 !== 예측지문()) {
      if (!미리모델.알림) {
        미리모델.알림 = 1;
        console.info("[예측] 미리 배운 모델의 자료 지문이 달라 그 자리에서 배웁니다 · 캐시 "
                     + C.지문 + " · 자료 " + 예측지문());
      }
      return null;
    }
    var 계열들 = 계열준비(분야);
    if (!계열들.length) return null;
    if (d.변형 === "공급뺌") {
      계열들 = 계열들.map(function (s) {
        var c = {}, k;
        for (k in s) c[k] = s[k];
        c.공급 = null;
        return c;
      });
    } else if (d.변형 === "거시뺌") {
      계열들 = 거시빼기(계열들);
    }
    var 모델 = d.모델.종류 === "ADMA" ? ADMA되살리기(d.모델) : d.모델.종류 === "딥" ? DL되살리기(d.모델) : 모델조립({
      시작값: d.모델.시작값, lr: d.모델.lr, 줄수: d.모델.줄수,
      나무들: d.모델.나무들.map(나무펴기), 경계: 빈칸되돌리기(d.모델.경계),
      중요도: d.모델.중요도, 가운데: 빈칸되돌리기(d.모델.가운데)
    });
    return {
      모델: 모델, 계열들: 계열들, 자리들: d.자리들, m: 계열들[0].m, H: 계열들[0].H,
      오차: d.오차, 홀드: d.홀드, 공급: d.공급, 거시: d.거시, 변형: d.변형, 미리: true,
      계열찾기: function (지역) {
        return 계열들.filter(function (s) { return s.지역 === 지역; })[0] || null;
      }
    };
  }
  /* 감춰 맞혀 본 오차는 소수 일곱째 자리에서 반올림해 싣는다 (로그 변화량 · 지수 100 에서 0.00001 포인트).
     파일이 절반 아래로 준다. 이 값은 구간 · 성적 · 섞는 비율에만 쓰여 화면 숫자는 그대로다.
     나무 · 경계는 예측값을 바로 정하므로 반올림하지 않는다. */
  function 오차줄이기(오) {
    var out = { 잰자리: 오.잰자리 }, k, h;
    ["gbdt", "flat", "rw"].forEach(function (k) {
      out[k] = {};
      for (h in 오[k]) out[k][h] = 오[k][h].map(function (v) { return Math.round(v * 1e7) / 1e7; });
    });
    return out;
  }
  function 모델내보내기(M) {
    if (M.모델.종류 === "ADMA") {
      return {
        자리들: M.자리들, 홀드: M.홀드, 공급: M.공급, 거시: M.거시, 변형: M.변형, 오차: 오차줄이기(M.오차),
        모델: ADMA내보내기(M.모델)
      };
    }
    if (M.모델.종류 === "딥") {
      return {
        자리들: M.자리들, 홀드: M.홀드, 공급: M.공급, 거시: M.거시, 변형: M.변형, 오차: 오차줄이기(M.오차),
        모델: DL내보내기(M.모델)
      };
    }
    return {
      자리들: M.자리들, 홀드: M.홀드, 공급: M.공급, 거시: M.거시, 변형: M.변형, 오차: 오차줄이기(M.오차),
      모델: {
        시작값: M.모델.시작값, lr: M.모델.lr, 줄수: M.모델.줄수,
        나무들: M.모델.나무들.map(나무접기), 경계: M.모델.경계,
        중요도: M.모델.중요도, 가운데: M.모델.가운데
      }
    };
  }
  /* 배포 때 Node 가 부른다 (데이터/예측미리.js). 키 = "시도|아파트" 처럼 범위|분야. */
  function 미리만들기(키들) {
    var out = { 지문: 예측지문(), 모델: {} };
    키들.forEach(function (키) {
      var p = 키.split("|");
      var 딥 = p[0] === "딥", 동 = p[0] === "adma";
      if (딥 || 동) p = p.slice(1);
      예측방식 = 딥 ? "딥러닝" : (동 ? "ADMA" : "일반");
      범위로(p[0]);
      var M = 예측모델(p[1]);
      if (M) out.모델[키] = 모델내보내기(M);
    });
    예측방식 = "일반";
    범위로("시도");
    return out;
  }
  /* 키 = "시도|아파트" (GBDT) · "딥|시도|아파트" (딥러닝) · "adma|시도|아파트" (ADMA) */
  function 미리키목록() {
    var 키들 = [];
    ["", "딥|", "adma|"].forEach(function (머리) {
      ["시도", "구"].forEach(function (b) {
        var 본 = {};
        rows.forEach(function (r) {
          if (r.갈래 === "지표" && r.지표묶음 === 예측범위들[b].묶음 && !본[r.검색주제]) {
            본[r.검색주제] = 1;
            키들.push(머리 + b + "|" + r.검색주제);
          }
        });
      });
    });
    return 키들;
  }

  function 예측모델(분야) {
    var 모델키 = 방식머리() + 지금범위 + "|" + 분야;
    if (모델캐시[모델키] !== undefined) return 모델캐시[모델키];
    모델캐시[모델키] = null;
    var 미리 = null;
    try { 미리 = 미리모델(분야); } catch (e) { 미리 = null; }
    if (미리) { 모델캐시[모델키] = 미리; return 미리; }
    try {
      var 계열들 = 계열준비(분야);
      if (!계열들.length) return null;
      var m = 계열들[0].m, H = 계열들[0].H;
      var 자리들 = 앞선기간자리(m, H);

      // 감출 구간은 넉넉히 둔다. 짧게 감추면 1~2년 앞밖에 재지 못한다.
      var 홀드 = Math.max(2 * m, Math.min(6 * m, Math.floor(계열들[0].x.length * 0.3)));

      /* 동적모형평균(ADMA) · 변수는 모두 넣고, 어느 묶음을 쓸지는 시점마다 모형 가중치가 정한다 */
      if (ADMA인가()) {
        var 결과 = ADMA학습(계열들, 자리들, m, 홀드);
        if (!결과) return null;
        var 공있 = 계열들.some(function (s) { return !!s.공급; });
        var 고정계열 = 계열들;
        모델캐시[모델키] = {
          모델: 결과.모델, 계열들: 계열들, 자리들: 자리들, m: m, H: H,
          오차: 결과.오차, 홀드: 홀드,
          공급: { 있나: 공있, 씀: 공있, 배수: null },
          거시: 지금범위 === "구" ? { 씀: true, 배수: null } : null, 변형: "그대로",
          계열찾기: function (지역) {
            return 고정계열.filter(function (s) { return s.지역 === 지역; })[0] || null;
          }
        };
        return 모델캐시[모델키];
      }

      /* 주택 공급을 넣을지 말지를 자료가 정한다.
         공급을 넣은 모델과 뺀 모델을 같은 구간을 감춘 채 배워 그 구간을 맞혀 보고,
         무변동 대비 오차 배수의 평균이 더 작은 쪽을 쓴다. 공급 자료가 도움이 안 되는
         분야에 억지로 넣어 예측을 나쁘게 만들지 않으려는 것이다. */
      var 공급없는계열 = 계열들.map(function (s) {
        var c = {}, k;
        for (k in s) c[k] = s[k];
        c.공급 = null;
        return c;
      });
      var 공급있나 = 계열들.some(function (s) { return !!s.공급; });
      var 거시 = null;
      if (지금범위 === "구") {
        /* 자치구 범위 · 전국 거시 변수(물가 · 시장금리 · 전국 부동산 시장 19개)를 넣을지 자료가 정한다.
           자치구끼리는 이 값이 모두 같아, 넣으면 「그 시점」을 외우기만 할 수도 있다.
           감추고 맞혀 보니 아파트는 빼는 편이, 토지는 넣는 편이 나았다. 해마다 자료가 쌓이면 다시 고른다.
           (자치구 범위에는 공급 자료가 없으니 공급을 견주던 자리를 이 견주기에 쓴다) */
        var 거시뺀계열 = 거시빼기(계열들);
        공급없는계열 = 거시뺀계열;           // 아래의 「뺀 쪽」 자리에 거시를 뺀 계열을 둔다
        공급있나 = true;
        거시 = {};
      }
      /* 딥러닝 예측은 모든 변수를 넣는다 (2026-12-31 홍박사님 요청) · 넣고 빼기를 견주지 않는다 */
      var 딥 = 딥인가();
      var 오차뺌 = 딥 ? null : 감추고맞히기(공급없는계열, 자리들, m, 홀드);
      var 오차넣음 = (공급있나 || 딥) ? 감추고맞히기(계열들, 자리들, m, 홀드) : null;
      function 평균배수(오) {
        if (!오) return Infinity;
        var 합 = 0, 셈 = 0;
        오.잰자리.forEach(function (h) {
          var 기준 = mae(오.flat[h] || []);
          if (기준 > 0 && (오.gbdt[h] || []).length) { 합 += mae(오.gbdt[h]) / 기준; 셈++; }
        });
        return 셈 ? 합 / 셈 : Infinity;
      }
      var 배수 = { 넣음: 평균배수(오차넣음), 뺌: 평균배수(오차뺌) };
      var 공급씀 = 공급있나 && (딥 || 배수.넣음 < 배수.뺌);
      if (딥) { 배수 = null; 공급씀 = 공급있나; }
      if (!공급씀) 계열들 = 공급없는계열;
      var 오차 = (공급씀 || 딥) ? 오차넣음 : 오차뺌;
      // 어느 계열 모양으로 배웠는지 적어 둔다 (미리 배운 모델을 되살릴 때 같은 모양을 만든다)
      var 변형 = (공급씀 || 딥) ? "그대로" : (거시 ? "거시뺌" : "공급뺌");
      if (거시) {                          // 자치구 범위 · 위 견주기는 거시 변수를 두고 한 것이다
        if (딥) 공급씀 = true;
        거시 = { 씀: 공급씀, 배수: 배수 };
        공급있나 = false; 공급씀 = false;
      }

      var 표 = 학습표(계열들, 자리들, 0);
      if (표.y.length < 300) return null;
      var 모델 = 학습하기(표.X, 표.y, 표.검증, false);
      if (!모델) return null;

      모델캐시[모델키] = {
        모델: 모델, 계열들: 계열들, 자리들: 자리들, m: m, H: H,
        오차: 오차, 홀드: 홀드,
        공급: { 있나: 공급있나, 씀: 공급씀, 배수: 배수 },
        거시: 거시, 변형: 변형,
        계열찾기: function (지역) {
          return 계열들.filter(function (s) { return s.지역 === 지역; })[0] || null;
        }
      };
    } catch (e) {
      모델캐시[모델키] = null;
    }
    return 모델캐시[모델키];
  }

  /* h 자리들 사이를 곧게 이어 1..H 를 모두 채운다. */
  function 이어붙이기(자리들, 값들, H) {
    var out = [], h, i;
    for (h = 1; h <= H; h++) {
      if (h <= 자리들[0]) {
        out.push(값들[0] * (h / 자리들[0]));
        continue;
      }
      if (h >= 자리들[자리들.length - 1]) { out.push(값들[값들.length - 1]); continue; }
      for (i = 0; i < 자리들.length - 1; i++) {
        if (h >= 자리들[i] && h <= 자리들[i + 1]) {
          var w = (h - 자리들[i]) / (자리들[i + 1] - 자리들[i]);
          out.push(값들[i] + w * (값들[i + 1] - 값들[i]));
          break;
        }
      }
    }
    return out;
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
  /* 지표값을 사람이 읽을 글로.
     수집기가 큰 수를 5.10842e+07 처럼 지수 표기로 적어 두는 일이 있다.
     총인구 · 세대수가 그렇다. 자릿점을 찍어 보여 준다.
     소수 자릿수는 손대지 않는다 — 0.390 을 0.39 로 줄이면 원본과 달라 보인다. */
  function 지표값글(v) {
    var s = String(v === undefined || v === null ? "" : v).trim();
    if (!s) return "—";
    var n = Number(s);
    if (!isFinite(n)) return s;
    if (/e[+-]?\d+$/i.test(s) || Math.abs(n) >= 10000) {
      return n.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
    }
    return s;
  }

  function 시계열(r) {
    try { return JSON.parse(r.지표시계열 || "[]"); } catch (e) { return []; }
  }

  var 고른지표 = { 대표: null, 부동산: null };   // 묶음마다 차트에 그릴 지표

  /* 이름 을 주면 카드에 그 이름을 쓴다. 인구사회지표는 제목이 "총인구 · 서울" 처럼
     지역까지 붙어 있어 카드에는 "총인구" 만 보이는 편이 읽기 좋다. */
  function 지표카드(r, 키, 이름) {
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
    머리.appendChild(el("span", "eco-name", 이름 || r.제목));
    머리.appendChild(el("span", "eco-when", r.게재일));
    c.appendChild(머리);
    c.appendChild(el("div", "eco-sub",
      r.주기 === "분기" ? "전기대비"
        : (r.지표변화 === "전기 대비" || r.지표변화 === "전월대비") ? "전월대비" : "최근값"));

    var 값줄 = el("div", "eco-val" + (String(r.지표값).indexOf("-") === 0 ? " minus" : ""));
    값줄.appendChild(el("span", "n", 지표값글(r.지표값)));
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

  /* ---------- 부동산 예측 판 ----------
     지역 × 분야를 골라 1년 · 2년 · 3년 · 5년 앞을 그린다.
     바탕 자료는 한국부동산원 R-ONE 의 지수 시계열이다 (지표묶음 = 예측). */

  var 분야차례 = ["아파트", "단독·다가구", "연립·다세대", "토지",
                  "오피스", "중대형 상가", "소규모 상가"];
  var 지역차례 = ["전국", "서울", "경기", "인천", "부산", "대구", "광주", "대전", "울산",
                  "세종", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
  var 고른예측 = { 분야: null, 지역: "전국", 년: 1 };
  var 예측캐시 = {};

  /* ---------- 예측 범위 · 광역시도 단위 / 서울 자치구 단위 (2026-12-26 · 홍박사님 요청) ----------
     두 탭이 같은 모델 코드를 쓴다. 범위가 정하는 것은
       묶음  어느 바탕 줄을 읽는가 (예측 = 시도 · 예측구 = 서울과 25개 자치구)
       지역들 단추 순서 · 기준 「전국 흐름」 특성이 기댈 상위 지역 (시도는 전국, 자치구는 서울)
     자치구 단위 장기 지수는 부동산원이 아파트 · 토지에만 낸다. 단독·다가구 · 연립·다세대는 국토부 실거래가로
     직접 만든 지수를 쓴다 (2026-12-27 · 데이터\실거래지수.py).
     인구 · 공급 같은 지역 변수는 자치구 자료가 없어 빈칸이고, 전국 단위 변수는 그대로 쓴다. */
  var 서울구차례 = ["서울", "종로구", "중구", "용산구", "성동구", "광진구", "동대문구", "중랑구",
                    "성북구", "강북구", "도봉구", "노원구", "은평구", "서대문구", "마포구", "양천구",
                    "강서구", "구로구", "금천구", "영등포구", "동작구", "관악구", "서초구", "강남구",
                    "송파구", "강동구"];
  var 예측범위들 = {
    시도: { 묶음: "예측", 지역들: 지역차례, 기준: "전국", 제목: "부동산 예측 (광역시도 단위)",
            고른: 고른예측 },
    구:   { 묶음: "예측구", 지역들: 서울구차례, 기준: "서울", 제목: "부동산 예측 (서울 자치구 단위)",
            고른: { 분야: null, 지역: "서울", 년: 1 } }
  };
  var 지금범위 = "시도";
  function 범위() { return 예측범위들[지금범위]; }
  function 범위로(이름) { 지금범위 = 이름; 고른예측 = 예측범위들[이름].고른; }

  function 예측줄찾기(분야, 지역) {
    var 것 = 지표들(범위().묶음).filter(function (r) {
      return r.검색주제 === 분야 && r.검색어 === 지역;
    });
    return 것[0] || null;
  }

  function 한해점수(r) { return r.주기 === "분기" ? 4 : 12; }

  /* ---------- 인구 · 고용을 예측 시간축에 맞춰 끼우기 ----------
     지수는 월간(또는 분기)이고 인구 자료는 월간과 연간이 섞여 있다.
     그래서 지수의 시점마다 값을 하나씩 만들어 준다.
       · 사이는 선형보간 (연간 자료를 월로 펴는 자리)
       · 자료가 시작되기 전과 끝난 뒤는 양 끝 값을 그대로 둔다
         (없는 값을 지어내지 않기 위해서다. 고용률의 앞날이 여기 해당한다) */

  function _시점수(라벨) {
    var s = String(라벨);
    var p = s.split("-");
    var y = parseInt(p[0], 10);
    if (!isFinite(y)) return null;
    if (p.length === 1) return y * 12 + 6;          // "2026" → 그 해 한가운데
    return y * 12 + (parseInt(p[1], 10) - 1);
  }

  function _끼우기(시계열들, 목표들) {
    var 점 = [];
    시계열들.forEach(function (p) {
      var t = _시점수(p[0]), v = Number(p[1]);
      if (t !== null && isFinite(v)) 점.push([t, v]);
    });
    점.sort(function (a, b) { return a[0] - b[0]; });
    if (점.length < 2) return null;
    var out = [], k = 0;
    목표들.forEach(function (라벨) {
      var t = _시점수(라벨);
      if (t === null) { out.push(NaN); return; }
      if (t <= 점[0][0]) { out.push(점[0][1]); return; }
      if (t >= 점[점.length - 1][0]) { out.push(점[점.length - 1][1]); return; }
      while (k < 점.length - 2 && 점[k + 1][0] < t) k++;
      var i = k;
      while (i < 점.length - 2 && 점[i + 1][0] < t) i++;
      var a = 점[i], b = 점[i + 1];
      var w = (b[0] === a[0]) ? 0 : (t - a[0]) / (b[0] - a[0]);
      out.push(a[1] + w * (b[1] - a[1]));
    });
    return out;
  }

  /* ================= 한 지역의 예측 결과 =================
     모델은 분야마다 하나다(지역 18곳을 함께 배운 것). 여기서는 그 모델에
     이 지역의 지금 모습을 넣어 앞선기간마다 답을 받고, 기준선과 섞고,
     구간을 씌우고, 「무엇이 몇 포인트 올렸나」까지 뽑아 둔다. */

  function 예측결과(r) {
    if (!r) return null;
    var 키 = 방식머리() + (r.지표묶음 || "") + "|" + r.검색주제 + "|" + r.검색어 + "|" + (r.게재일 || "");
    if (예측캐시[키] !== undefined) return 예측캐시[키];
    예측캐시[키] = null;
    try {
      var M = 예측모델(r.검색주제);
      if (!M) return null;
      var s = M.계열찾기(r.검색어);
      if (!s) return null;

      var x = s.x, n = x.length, m = s.m, H = s.H;
      var t = n - 1, 자리들 = M.자리들, i, h;

      /* 1) 자리마다 세 모델의 답을 받는다 (로그 변화량) */
      var 줄들 = [], gb = [], flat = [], rw = [];
      var 표류값 = 표류(x, t);
      for (i = 0; i < 자리들.length; i++) {
        h = 자리들[i];
        var 줄 = 특성한줄(x, t, h, m, s.지역번호, s.인구, s.전국, s.공급, s.금리, s.보조);
        줄들.push(줄);
        gb.push(목표되돌리기(x, t, h, M.모델.예측(줄)));   // 눈금을 되돌린다
        flat.push(0);
        rw.push(표류값 * h);
      }

      /* 2) 감춰 둔 구간에서 실제로 잘 맞힌 만큼 섞는다.
            먼 앞에서 GBDT 가 무변동을 못 이기면 자리를 내주게 된다. */
      var 섞음 = [], 가중표 = [];
      for (i = 0; i < 자리들.length; i++) {
        h = 자리들[i];
        var w = { gbdt: 1, flat: 0, rw: 0 };
        if (M.오차) {
          var tot = 0, k;
          var v = {
            gbdt: mse(근처오차(M.오차.gbdt, h, 자리들).값),
            flat: mse(근처오차(M.오차.flat, h, 자리들).값),
            rw: mse(근처오차(M.오차.rw, h, 자리들).값)
          };
          w = {};
          for (k in v) { w[k] = 1 / (v[k] + 1e-9); tot += w[k]; }
          for (k in w) w[k] = w[k] / tot;
        }
        가중표.push(w);
        섞음.push(w.gbdt * gb[i] + w.flat * flat[i] + w.rw * rw[i]);
      }

      /* 3) 자리 사이를 곧게 이어 1..H 를 채우고 지수로 되돌린다 */
      var 변화 = 이어붙이기(자리들, 섞음, H);
      var 점 = [], 구간 = [];
      var 마지막 = x[t];
      for (h = 1; h <= H; h++) {
        var d = 변화[h - 1];
        점.push(Math.exp(마지막 + d));
      }

      /* 4) 구간 — 감춰 두고 맞혀 본 오차 분포에서 뽑는다.
            감춰 본 것보다 먼 앞은 √h 로 넓힌다 (오차가 쌓이는 속도). */
      var 아래자리 = [], 위자리 = [];
      for (i = 0; i < 자리들.length; i++) {
        h = 자리들[i];
        var 모음 = [], 잰h = null;
        if (M.오차) {
          var eg = 근처오차(M.오차.gbdt, h, 자리들);
          var ef = 근처오차(M.오차.flat, h, 자리들);
          var wh = 가중표[i];
          잰h = eg.잰h;
          for (var q = 0; q < Math.min(eg.값.length, ef.값.length); q++) {
            모음.push(wh.gbdt * eg.값[q] + (wh.flat + wh.rw) * ef.값[q]);
          }
        }
        모음.sort(function (a, b) { return a - b; });
        var lo = 모음.length ? quantile(모음, 0.10) : -0.02;
        var hi2 = 모음.length ? quantile(모음, 0.90) : 0.02;
        // 재 본 자리보다 먼 앞은 √h 로 넓힌다 (오차가 쌓이는 속도)
        var 넓힘 = (잰h && h > 잰h) ? Math.sqrt(h / 잰h) : 1;
        아래자리.push(lo * 넓힘);
        위자리.push(hi2 * 넓힘);
      }
      var 아래 = 이어붙이기(자리들, 아래자리, H);
      var 위 = 이어붙이기(자리들, 위자리, H);
      for (h = 1; h <= H; h++) {
        구간.push([Math.exp(마지막 + 변화[h - 1] + 아래[h - 1]),
                   Math.exp(마지막 + 변화[h - 1] + 위[h - 1])]);
      }

      예측캐시[키] = {
        점: 점, 구간: 구간, 자리들: 자리들, 가중표: 가중표,
        줄들: 줄들, m: m, H: H, 계열: s, 모델: M,
        마지막로그: 마지막, 지금값: Math.exp(마지막)
      };
    } catch (e) {
      예측캐시[키] = null;
    }
    return 예측캐시[키];
  }

  /* ---------- 왜 이렇게 나왔나 · 특성 묶음별 기여 ----------
     한 묶음의 특성만 「보통 수준(학습자료 중앙값)」으로 바꿔 다시 물어본다.
     그때 예측이 얼마나 내려앉는지가 그 묶음이 끌어올린 몫이다.
     (트리 모델의 국소 설명으로 널리 쓰는 ablation 방식이다.) */
  function 예측기여(res, 칸수) {
    if (!res || !res.모델 || !res.모델.모델) return null;
    var 자리들 = res.자리들, i;
    // 고른 앞선기간에 가장 가까운 학습 자리를 쓴다
    var 고른 = 0;
    for (i = 0; i < 자리들.length; i++) {
      if (Math.abs(자리들[i] - 칸수) < Math.abs(자리들[고른] - 칸수)) 고른 = i;
    }
    var 줄 = res.줄들[고른].slice();
    var 모델 = res.모델.모델;
    var 기준 = 모델.예측(줄);
    var 지금 = res.지금값;

    function 포인트(로그변화) { return 지금 * (Math.exp(로그변화) - 1); }

    var 묶음들 = {};
    특성표.forEach(function (f, j) {
      if (!f.묶음) return;
      (묶음들[f.묶음] = 묶음들[f.묶음] || []).push(j);
    });

    var 결과 = [];
    for (var 이름 in 묶음들) {
      var 자리 = 묶음들[이름];
      var 바꾼 = 줄.slice();
      var 쓸모있나 = false;
      자리.forEach(function (j) {
        if (isFinite(줄[j])) 쓸모있나 = true;
        바꾼[j] = 모델.가운데[j];
      });
      if (!쓸모있나) continue;
      var 없을때 = 모델.예측(바꾼);
      결과.push({
        이름: 이름,
        포인트: 포인트(기준) - 포인트(없을때),
        중요도: 자리.reduce(function (a, j) { return a + 모델.중요도[j]; }, 0)
      });
    }
    결과.sort(function (a, b) { return Math.abs(b.포인트) - Math.abs(a.포인트); });
    return { 목록: 결과, 쓴자리: 자리들[고른], 전체변화포인트: 포인트(기준) };
  }

  /* 감춰 두고 맞혀 본 성적을 사람이 읽을 말로 바꾼다.
     배수 = GBDT 오차 ÷ 무변동 오차. 1 보다 작아야 이긴 것이다. */
  function 예측성적(M, m) {
    if (!M || !M.오차) return null;
    var 자리들 = M.자리들;
    function 한칸(년) {
      var h = Math.round(년 * m);
      var a = 근처오차(M.오차.gbdt, h, 자리들);
      var b = 근처오차(M.오차.flat, h, 자리들);
      // 그 기간에서 실제로 재 본 것만 성적으로 말한다. 가까운 자리로 대신한 것은 버린다.
      if (a.잰h !== h || b.잰h !== h) return null;
      if (a.값.length < 12 || b.값.length < 12) return null;
      var 기준 = mae(b.값);
      if (!(기준 > 0)) return null;
      return { 년: 년, 배수: mae(a.값) / 기준, 표본: a.값.length };
    }
    var out = [];
    [1, 2, 3, 5].forEach(function (y) { var g = 한칸(y); if (g) out.push(g); });
    return out.length ? out : null;
  }

  /* 마지막 시점에서 i 칸 뒤의 날짜 라벨 */
  function 다음시점(마지막, i, 주기) {
    var p = String(마지막).split("-");
    var y = parseInt(p[0], 10), mo = parseInt(p[1] || "1", 10);
    var 더할달 = (주기 === "분기" ? 3 : 1) * i;
    var 총 = (y * 12 + (mo - 1)) + 더할달;
    return String(Math.floor(총 / 12)) + "-" + ("0" + (총 % 12 + 1)).slice(-2) + "-01";
  }

  /* 과거 + 예측 + 80% 구간을 한 그림에 그린다 */
  function 예측차트(node, 과거, 미래, 구간, 단위) {
    node.innerHTML = "";
    var W = 900, H = 260, P = { l: 62, r: 12, t: 14, b: 32 };
    var 값들 = [];
    과거.forEach(function (p) { 값들.push(p[1]); });
    미래.forEach(function (p) { 값들.push(p[1]); });
    구간.forEach(function (b) { 값들.push(b[0]); 값들.push(b[1]); });
    var lo = Math.min.apply(null, 값들), hi = Math.max.apply(null, 값들);
    var 여유 = (hi - lo) * 0.1 || 1;
    lo -= 여유; hi += 여유;

    var n = 과거.length + 미래.length;
    function px(i) { return P.l + (W - P.l - P.r) * (n <= 1 ? 0.5 : i / (n - 1)); }
    function py(v) { return P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo)); }

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img" });
    var i;
    for (i = 0; i <= 4; i++) {
      var y = P.t + (H - P.t - P.b) * i / 4;
      svg.appendChild(svgEl("line", { x1: P.l, y1: y, x2: W - P.r, y2: y, stroke: "#26304f" }));
      var tx = svgEl("text", { x: 6, y: y + 4, fill: "#8e9ab8", "font-size": 12.67 });
      tx.textContent = (lo + (hi - lo) * (1 - i / 4)).toFixed(1);
      svg.appendChild(tx);
    }

    // 오늘 자리 세로선
    var 경계 = px(과거.length - 1);
    svg.appendChild(svgEl("line", { x1: 경계, y1: P.t, x2: 경계, y2: H - P.b,
                                    stroke: "#4b5878", "stroke-dasharray": "4 4" }));
    var 표 = svgEl("text", { x: 경계 + 4, y: P.t + 12, fill: "#8e9ab8", "font-size": 12.67 });
    표.textContent = "여기까지 실제";
    svg.appendChild(표);

    // 80% 구간 (위로 갔다가 아래로 되돌아오는 하나의 면)
    if (구간.length) {
      var 위 = [], 아래 = [];
      구간.forEach(function (b, k) {
        var xx = px(과거.length + k);
        위.push(xx.toFixed(1) + " " + py(b[1]).toFixed(1));
        아래.unshift(xx.toFixed(1) + " " + py(b[0]).toFixed(1));
      });
      var 시작 = px(과거.length - 1).toFixed(1) + " " + py(과거[과거.length - 1][1]).toFixed(1);
      svg.appendChild(svgEl("path", {
        d: "M" + 시작 + " L" + 위.join(" L") + " L" + 아래.join(" L") + " Z",
        fill: "#7c5cff", "fill-opacity": 0.16, stroke: "none"
      }));
    }

    // 과거 선
    var d1 = 과거.map(function (p, k) { return (k ? "L" : "M") + px(k).toFixed(1) + " " + py(p[1]).toFixed(1); }).join(" ");
    svg.appendChild(svgEl("path", { d: d1, fill: "none", stroke: "#4da3ff", "stroke-width": 2 }));

    // 예측 선 (과거 끝점에서 이어 붙인다)
    if (미래.length) {
      var d2 = "M" + px(과거.length - 1).toFixed(1) + " " + py(과거[과거.length - 1][1]).toFixed(1);
      미래.forEach(function (p, k) { d2 += " L" + px(과거.length + k).toFixed(1) + " " + py(p[1]).toFixed(1); });
      svg.appendChild(svgEl("path", { d: d2, fill: "none", stroke: "#7c5cff",
                                      "stroke-width": 2, "stroke-dasharray": "6 4" }));
    }

    var 라벨 = 과거.concat(미래);
    var step = Math.max(1, Math.ceil(n / 9));
    라벨.forEach(function (p, k) {
      if (k % step) return;
      var t2 = svgEl("text", { x: px(k), y: H - 8, fill: "#8e9ab8", "font-size": 12.67, "text-anchor": "middle" });
      t2.textContent = String(p[0]).slice(0, 7);
      svg.appendChild(t2);
    });
    node.appendChild(svg);

    var lg = el("div", "legend");
    [["실제 " + (단위 || ""), "#4da3ff"], ["예측", "#7c5cff"], ["80% 구간", "#3b3570"]].forEach(function (a) {
      var w = el("span");
      var ic = el("i"); ic.style.background = a[1];
      w.appendChild(ic); w.appendChild(document.createTextNode(a[0]));
      lg.appendChild(w);
    });
    node.appendChild(lg);
  }

  function 예측판() {
    var 전부 = 지표들(범위().묶음);
    if (!전부.length) return null;

    var 분야들 = 분야차례.filter(function (f) {
      return 전부.some(function (r) { return r.검색주제 === f; });
    });
    전부.forEach(function (r) {
      if (분야들.indexOf(r.검색주제) < 0) 분야들.push(r.검색주제);
    });
    if (!고른예측.분야 || 분야들.indexOf(고른예측.분야) < 0) 고른예측.분야 = 분야들[0];

    var 지역들 = 범위().지역들.filter(function (g) {
      return 전부.some(function (r) { return r.검색주제 === 고른예측.분야 && r.검색어 === g; });
    });
    if (지역들.indexOf(고른예측.지역) < 0) 고른예측.지역 = 지역들[0];

    var box = el("div", "panel forecastpanel");
    var head = el("div", "gal-head");
    head.appendChild(el("h3", null, 범위().제목));
    // 기간 단추는 제목 바로 옆에 둔다 (2026-09-26 부장님 지시 · 예전에는 맨 오른쪽 끝)
    var 기간단추 = el("span", "fc-years");
    // 기간 단추 1 · 2 · 3 · 5년 (2026-12-27 · 홍박사님 요청, 예전에는 1 · 5 · 10년)
    [1, 2, 3, 5].forEach(function (y) {
      var b = el("button", "btn small" + (고른예측.년 === y ? "" : " ghost"), y + "년");
      b.type = "button";
      b.addEventListener("click", function () { 고른예측.년 = y; renderToday(); });
      기간단추.appendChild(b);
    });
    head.appendChild(기간단추);
    head.appendChild(el("span", "gcount", "한국부동산원 지수 · 지역 " + 지역들.length + "곳 · 분야 " + 분야들.length + "가지"
      + (function () {
          var MM = 예측모델(고른예측.분야);
          if (MM && MM.거시) {
            return " · 시도 17곳 지수도 함께 배움 · 전국 거시 변수 "
              + (MM.거시.씀 ? "반영" : "는 이 분야에서 성적이 나아지지 않아 뺌");
          }
          if (!MM || !MM.공급 || !MM.공급.있나) return "";
          return MM.공급.씀 ? " · 주택 공급(국토교통부) 반영" : " · 주택 공급은 이 분야에서 성적이 나아지지 않아 뺌";
        })()));
    box.appendChild(head);

    // 분야 고르기
    var 줄1 = el("div", "fc-pick");
    줄1.appendChild(el("span", "fc-lab", "분야"));
    분야들.forEach(function (f) {
      var b = el("button", "btn small" + (고른예측.분야 === f ? "" : " ghost"), f);
      b.type = "button";
      b.addEventListener("click", function () { 고른예측.분야 = f; renderToday(); });
      줄1.appendChild(b);
    });
    box.appendChild(줄1);

    // 지역 고르기
    var 줄2 = el("div", "fc-pick");
    줄2.appendChild(el("span", "fc-lab", "지역"));
    지역들.forEach(function (g) {
      var b = el("button", "btn small" + (고른예측.지역 === g ? "" : " ghost"), g);
      b.type = "button";
      b.addEventListener("click", function () { 고른예측.지역 = g; renderToday(); });
      줄2.appendChild(b);
    });
    box.appendChild(줄2);

    var r = 예측줄찾기(고른예측.분야, 고른예측.지역);
    var res = 예측결과(r);
    if (!r || !res) {
      box.appendChild(el("p", "desc", "이 지역 · 분야는 바탕 자료가 모자라 예측하지 못합니다."));
      return box;
    }

    var 값 = 시계열(r);
    var m = 한해점수(r);
    var 칸수 = 고른예측.년 * m;
    var 지금 = 값[값.length - 1][1];
    var 예상 = res.점[칸수 - 1];
    var 구간 = res.구간[칸수 - 1];
    var 누적 = (예상 / 지금 - 1) * 100;
    var 연평균 = (Math.pow(예상 / 지금, 1 / 고른예측.년) - 1) * 100;

    // 요약 카드
    var 요약 = el("div", "grid kpis fc-sum");
    function 칸(제목, 값글, cls, 아래) {
      var c = el("div", "kpi " + (cls || ""));
      c.appendChild(el("div", "label", 제목));
      c.appendChild(el("div", "value", 값글));
      c.appendChild(el("div", "foot", 아래));
      return c;
    }
    요약.appendChild(칸("지금 (" + String(값[값.length - 1][0]).slice(0, 7) + ")",
                        지금.toFixed(1), "", r.주기 + " 지수 · 실제 값"));
    요약.appendChild(칸(고른예측.년 + "년 뒤 예상", 예상.toFixed(1),
                        누적 >= 0 ? "ok" : "warn",
                        "80% 구간 " + 구간[0].toFixed(1) + " ~ " + 구간[1].toFixed(1)));
    요약.appendChild(칸("누적 변동", (누적 >= 0 ? "+" : "") + 누적.toFixed(1) + "%",
                        누적 >= 0 ? "ok" : "warn", 고른예측.년 + "년 동안 모두 합해"));
    요약.appendChild(칸("연평균 변동", (연평균 >= 0 ? "+" : "") + 연평균.toFixed(2) + "%",
                        연평균 >= 0 ? "ok" : "warn", "해마다 이만큼씩 오르는 셈"));
    box.appendChild(요약);

    // 그림 · 과거는 예측 기간의 두 배만 보여 준다 (너무 길면 최근이 안 보인다)
    var 보일과거 = Math.min(값.length, Math.max(칸수 * 2, m * 5));
    var 과거 = 값.slice(값.length - 보일과거);
    var 마지막때 = 값[값.length - 1][0];
    var 미래 = [], 밴드 = [];
    for (var i = 1; i <= 칸수; i++) {
      미래.push([다음시점(마지막때, i, r.주기), res.점[i - 1]]);
      밴드.push(res.구간[i - 1]);
    }
    var 그림 = el("div", "chartpanel");
    그림.appendChild(el("h3", null, 고른예측.지역 + " · " + 고른예측.분야 + " " + (r.지표단위 || "지수")
                        + " — 앞으로 " + 고른예측.년 + "년"));
    var 칸그림 = el("div");
    예측차트(칸그림, 과거, 미래, 밴드, r.지표단위);
    그림.appendChild(칸그림);
    box.appendChild(그림);

    // 지역 비교 · 같은 분야에서 어디가 더 오를 것으로 보는가
    var 비교 = [];
    지역들.forEach(function (g) {
      var rr = 예측줄찾기(고른예측.분야, g);
      var ss = 예측결과(rr);
      if (!rr || !ss) return;
      var vv = 시계열(rr);
      var mm = 한해점수(rr);
      var 칸2 = 고른예측.년 * mm;
      if (!ss.점[칸2 - 1]) return;
      var 이제 = vv[vv.length - 1][1];
      비교.push({ 지역: g, 값: (Math.pow(ss.점[칸2 - 1] / 이제, 1 / 고른예측.년) - 1) * 100 });
    });
    비교.sort(function (a, b) { return b.값 - a.값; });

    if (비교.length > 1) {
      var 막대판 = el("div", "fc-region");
      막대판.appendChild(el("div", "rb-title",
        "지역별 " +고른예측.분야 + " · 앞으로 " + 고른예측.년 + "년 연평균 예상 변동률 (%)"));
      var 최대 = Math.max.apply(null, 비교.map(function (x) { return Math.abs(x.값); })) || 1;
      var 막대 = el("div", "regionbars");
      비교.forEach(function (x) {
        var row = el("div", "rbar" + (x.지역 === 고른예측.지역 ? " on" : ""));
        var 이름 = el("span", "rbar-n", x.지역);
        이름.style.cursor = "pointer";
        이름.addEventListener("click", function () { 고른예측.지역 = x.지역; renderToday(); });
        row.appendChild(이름);
        var 통 = el("span", "rbar-track");
        var 심 = el("i", x.값 < 0 ? "neg" : "pos");
        심.style.width = (Math.abs(x.값) / 최대 * 50).toFixed(1) + "%";
        심.style[x.값 < 0 ? "right" : "left"] = "50%";
        통.appendChild(심);
        row.appendChild(통);
        row.appendChild(el("span", "rbar-v", (x.값 >= 0 ? "+" : "") + x.값.toFixed(2)));
        막대.appendChild(row);
      });
      막대판.appendChild(막대);
      box.appendChild(막대판);
    }

    // ---------- 이 숫자는 어떻게 나왔나 ----------
    var M = res.모델;
    var 성적 = 예측성적(M, m);
    var 가중 = (function () {
      // 화면에 고른 기간에 가장 가까운 학습 자리의 섞은 비율을 보여 준다
      var 자리들 = res.자리들, 고름 = 0, i;
      for (i = 0; i < 자리들.length; i++) {
        if (Math.abs(자리들[i] - 칸수) < Math.abs(자리들[고름] - 칸수)) 고름 = i;
      }
      return res.가중표[고름] || { gbdt: 1, flat: 0, rw: 0 };
    })();
    function 퍼(v) { return (v * 100).toFixed(0) + "%"; }

    var 주 = el("div", "fc-note");
    주.appendChild(el("div", "fc-note-t", "이 숫자는 어떻게 나왔나"));
    주.appendChild(el("p", null,
      "바탕은 " + r.출처 + " 의 " + (r.지표단위 || "지수") + " " + 값.length + "개 시점 ("
      + String(값[0][0]).slice(0, 7) + " ~ " + String(마지막때).slice(0, 7) + ") 입니다. "
      + (M.모델.종류 === "ADMA"
        ? "예측은 동적모형평균(ADMA · Adaptive Dynamic Model Averaging)으로 합니다. "
          + "계수가 시간에 따라 변하는 동적 선형모형 " + M.모델.모형수 + "개를 함께 돌리고, 그 예측을 시점마다 "
          + "바뀌는 가중치로 평균합니다. 모형마다 칼만 필터로 매달 계수를 고치고, 옛 자료를 얼마나 빨리 "
          + "잊을지(망각계수 λ)도 직전 예측 오차를 줄이는 쪽으로 스스로 고칩니다(지금 평균 λ "
          + M.모델.λ평균.toFixed(3) + "). 모형 가중치는 ConfHedge 알고리즘이 정하며, 손볼 설정값이 없습니다. "
          + "모형 풀에는 「지금 값이 그대로 간다」와 「장기 평균 상승률로 간다」 두 기준 예측도 함께 넣어, "
          + "회귀 모형들이 기준선보다 못한 앞날에서는 가중치가 기준선으로 옮겨 가게 했습니다(지금 두 기준의 몫 "
          + ((M.모델.기준몫.rw + M.모델.기준몫.flat) * 100).toFixed(0) + "%). "
          + "Yusupova · Pavlidis · Pavlidis(2019)가 영국 지역 주택가격 예측에 쓴 방법을 따랐습니다. "
          + "아래 설명의 특성과 기준선 섞기 · 구간 · 기여 계산은 머신러닝(GBDT) 예측과 같습니다."
        : M.모델.종류 === "딥"
        ? "예측은 딥러닝(다층 신경망)으로 합니다. 앞선기간마다 입력에서 출력으로 바로 가는 선형층을 "
          + "먼저 맞추고, 은닉층 둘(" + DL설정.은닉1 + " · " + DL설정.은닉2 + "개 노드, ReLU)의 망이 "
          + "선형층이 못 맞힌 나머지를 배웁니다. 선형층은 짧은 앞날을, 은닉층은 꺾임을 맡습니다. "
          + "씨앗을 달리한 망 " + M.모델.망들.length + "개를 배워 평균하고, 각 망은 지역마다 뒤쪽 시점을 "
          + "떼어 두고 그 오차가 더 줄지 않으면 멈춥니다(배운 횟수 " + M.모델.회.join(" · ") + "회). "
          + (function () {
              var 끈 = M.모델.망들.filter(function (n) { return n.끔; }).length;
              if (!끈) return "";
              return 끈 === M.모델.망들.length
                ? "이 분야에서는 은닉층 망이 뒤쪽 시점 오차를 줄이지 못해 " + 끈 + "개 모두 껐습니다. "
                  + "그래서 지금 숫자는 신경망의 선형층만으로 낸 것입니다. "
                : "그 가운데 " + 끈 + "개는 뒤쪽 시점 오차를 줄이지 못해 껐습니다. ";
            })()
          + "LSTM · 트랜스포머는 쓰지 않았습니다 — 부동산 지수처럼 짧은 시계열에서는 단순한 망이 "
          + "더 잘 맞는다는 연구 결과(Zeng 외 2023 · Milunovich 2020)를 따랐습니다. "
          + "아래 설명의 특성과 기준선 섞기 · 구간 · 기여 계산은 머신러닝(GBDT) 예측과 같습니다."
        : "예측은 그래디언트 부스팅 회귀나무(GBDT)로 합니다. 얕은 나무 "
          + M.모델.나무들.length + "그루를 차례로 이어 붙이되, 각 그루는 앞 그루들이 "
          + "남긴 오차만 맞히도록 배웁니다. 표 형태 자료에서 가장 꾸준히 이기는 방법입니다.")));
    if (M.모델.종류 === "ADMA") 주.appendChild(el("p", null,
      "지역마다 따로 계산합니다. 「" + 고른예측.분야 + "」 지역 " + Object.keys(M.모델.계수).length
      + "곳 각각에 대해, 앞선기간마다 모형 " + M.모델.모형수 + "개를 돌렸습니다. "
      + "변수는 모두 넣되 " + M.모델.PIP.length + "개 묶음("
      + M.모델.PIP.map(function (b) { return "「" + b.이름 + "」"; }).join(", ")
      + ")으로 나누어, 묶음을 넣고 빼는 모든 조합을 모형으로 삼았습니다. 최근 흐름(1기 · 3기 · 반년 변화)과 "
      + "상수는 모든 모형에 들어갑니다. 한 묶음 안의 여러 변수는 첫 주성분 하나로 줄였습니다. "
      + "계절 자리 · 지역 번호는 지역마다 따로 돌리므로 넣지 않았습니다. "
      + "또 「" + 고른예측.년 + "년 뒤에 얼마나 달라지는가」를 바로 맞히며, 그 값은 " + 고른예측.년
      + "년이 지나야 보이므로 그때 가서 계수를 고칩니다. "
      + "지금 묶음별 포함확률(모형 가중치 가운데 그 묶음이 든 모형의 몫, 지역 · 앞선기간 평균)은 "
      + M.모델.PIP.slice().sort(function (a, b) { return b.값 - a.값; }).map(function (b) {
          return "「" + b.이름 + "」 " + (b.값 * 100).toFixed(0) + "%";
        }).join(", ") + " 입니다. "
      + "감춘 구간의 성적은 그 시점까지 보인 자료만으로 낸 예측의 오차입니다. 다른 두 방식은 감춘 구간 앞에서 "
      + "배움을 멈추지만, ADMA 는 매달 계수를 고치는 방법이라 감춘 구간 안에서도 지난 자료로 고쳐 나갑니다(미래 값은 쓰지 않음)."));
    if (M.모델.종류 !== "ADMA") 주.appendChild(el("p", null,
      "이 지역 하나만 보지 않습니다. 같은 「" + 고른예측.분야 + "」 의 지역 "
      + M.계열들.length + "곳을 한 표에 쌓아 " + num(M.모델.줄수) + "줄로 모델 하나를 배웠습니다. "
      + "한 지역만 보면 200여 시점뿐이라 " + (M.모델.종류 === "딥" ? "망이" : "나무가") + " 배울 것이 없습니다. "
      + "지역마다 다른 성격은 「지역」 특성으로 따로 넣어 구분합니다. "
      + "또 한 칸씩 이어 붙여 나가지 않고 「" + 고른예측.년 + "년 뒤에 얼마나 달라지는가」를 "
      + "바로 맞힙니다. 되풀이해 이으면 오차가 눈덩이로 불어나기 때문입니다."));
    주.appendChild(el("p", null,
      (M.모델.종류 === "딥" ? "망이" : M.모델.종류 === "ADMA" ? "모형들이" : "나무가") + " 보는 것은 " + (특성수 - 1) + "가지입니다 — 최근 흐름(1기 · 3기 · 반년), "
      + "한 해 · 세 해 변화, 이동평균과의 거리, 출렁임, 장기 상승세, 최근 고점·저점 사이 위치, "
      + "계절 자리, 지역, 전국 지수와의 거리와 전국의 한 해 변화(부동산은 지역끼리 같이 "
      + "움직이므로 제 계열만 보는 것보다 훨씬 많이 압니다), 그리고 KOSIS 인구 · 고용 "
      + "자료(생산연령인구 비중 · 고령인구 비중 · 고용률 · 순이동)입니다. "
      + "인구 비중 둘은 장래인구추계라 2052년까지 공식 수치가 이미 "
      + "있어, 「" + 고른예측.년 + "년 뒤 인구가 얼마나 바뀌는지」를 지어내지 않고 그대로 "
      + "넣을 수 있습니다. 고용률 · 순이동은 앞날 공식 수치가 없어 마지막 실측값을 이어 둡니다."
      + (M.모델.종류 === "ADMA" ? " (ADMA 는 이 가운데 계절 자리 · 지역을 쓰지 않습니다.)" : "")));
    if (M.공급 && M.공급.있나) {
      var 공 = M.공급;
      주.appendChild(el("p", null,
        "주택 공급도 변수로 넣어 봅니다 — 국토교통부 통계누리의 "
        + (고른예측.분야 === "아파트" ? "아파트" : "주택 계") + " 착공 · 준공과 공동주택 분양 호수입니다. "
        + "준공이 평소보다 많은지, 최근 3년 착공이 준공보다 얼마나 쌓여 있는지(앞으로 풀릴 물량), "
        + "최근 12개월 분양이 그 앞 12개월보다 늘었는지를 특성 3개로 넣습니다. "
        + "공급 통계는 한 달 늦게 나오므로 지수의 그 달에는 한 달 앞선 공급까지만 씁니다. "
        + "앞날 공급은 공식 수치가 없어 지어내지 않습니다."
        + (고른예측.지역 === "광주" || 고른예측.지역 === "전남"
            ? " 광주 · 전남은 2026년 7월부터 「전남광주」로 합쳐 나와, 두 지역 모두 합친 공급을 읽습니다."
            : "")));
      if (공.배수) 주.appendChild(el("p", 공.씀 ? null : "warn-line",
        "공급을 넣은 모델과 뺀 모델을 같은 " + M.홀드 + "개 시점을 감추고 맞혀 보았더니, "
        + "「지금 값이 그대로 간다」 대비 평균 오차 배수가 넣으면 " + 공.배수.넣음.toFixed(2)
        + " · 빼면 " + 공.배수.뺌.toFixed(2) + " 였습니다. "
        + (공.씀
            ? "그래서 이 분야는 공급을 넣은 모델로 예측했습니다."
            : "이 분야에서는 공급을 넣어도 더 맞지 않아 공급 없이 예측했습니다. "
              + "공급 자료는 계속 받아 두므로, 자료가 쌓여 더 잘 맞게 되면 저절로 들어갑니다.")));
    }
    if (M.계열들.some(function (s) { return !!s.금리; })) {
      주.appendChild(el("p", null,
        "금리도 변수로 넣습니다 — 부동산 지표 탭의 「부동산 금리」 카드와 같은 한국은행 ECOS "
        + "예금은행 신규취급 금리(주택담보대출 · 전세자금대출 · 가계대출)와 기준금리의 "
        + "월간 자료입니다. 세 대출금리의 수준과 한 해 변화, 기준금리의 한 해 변화를 "
        + "특성 7개로 넣어 (전세자금대출 금리는 2015년부터 있습니다), 과거에 금리가 오르내린 뒤 지수가 어떻게 "
        + "움직였는지를 모델이 배우게 합니다. 대출금리는 한 달 늦게 나오므로 지수의 그 달에는 "
        + "한 달 앞선 금리까지만 씁니다. 앞날 금리는 아무도 모르므로 지어내지 않습니다. "
        + "아래 「무엇이 몇 포인트 올렸나」에서 「금리 (한국은행)」 줄이 금리가 예측을 "
        + "얼마나 끌어올리거나 내렸는지입니다."));
    }
    if (M.계열들.some(function (s) { return !!s.보조; })) {
      주.appendChild(el("p", null,
        "경제 지표 · 부동산 지표 · 부동산 공급 · 인구사회 지표 탭의 카드 지표도 모두 변수로 넣습니다 ("
        + 보조특성수 + "개). 물가 · GDP · 경상수지 · 통화량(한국은행), 국고채 · CD · 회사채 금리와 환율, "
        + "전국 주택종합 매매지수 · 아파트 전세지수 · 지가변동률 · 거래량 4종(한국부동산원), "
        + "미분양 · 공동주택 실거래가격지수(KOSIS), 이 지역의 총인구 · 세대수 · 세대당 인구 · 실업률과 "
        + "공동주택 재고입니다. 카드는 최근 18개월뿐이라 같은 지표를 2000년 무렵부터의 월간 자료로 "
        + "따로 받아 배웁니다. 발표가 늦는 지표는 그만큼 늦춰 그 달까지 나와 있던 값만 쓰고, "
        + "앞날 값은 지어내지 않습니다. 자료가 늦게 시작하는 지표(토지 거래 2019년~, "
        + "공동주택 재고 2019년~ 등)는 그 전을 빈칸으로 둡니다."));
    }
    주.appendChild(el("p", null,
      모델이름() + " 하나만 믿지 않습니다. 「지금 값이 그대로 간다(무변동)」와 「장기 평균 상승률로 간다"
      + "(표류 랜덤워크)」를 기준선으로 함께 두고, 뒤 " + M.홀드 + "개 시점을 감춘 채 배운 뒤 "
      + "그 감춘 구간을 맞혀 보아 잘 맞힌 만큼 섞습니다. "
      + "지금 고르신 " + 고른예측.년 + "년 앞에서 섞은 비율은 " + 모델이름() + " " + 퍼(가중.gbdt)
      + " · 무변동 " + 퍼(가중.flat) + " · 표류 " + 퍼(가중.rw) + " 입니다."));
    if (성적) {
      var 글 = 성적.map(function (g) {
        return g.년 + "년 앞 " + g.배수.toFixed(2) + "배";
      }).join(" · ");
      var 이김 = 성적.filter(function (g) { return g.배수 < 1; }).length;
      주.appendChild(el("p", null,
        "실제로 얼마나 맞았는지 — 뒤 " + M.홀드 + "개 시점을 감추고 맞혀 본 결과입니다. "
        + "「지금 값이 그대로 간다」고 볼 때의 오차를 1 로 놓았을 때 " + 글 + " 였습니다"
        + "(1보다 작아야 이긴 것입니다). "
        + (이김 === 성적.length
            ? "잰 구간 모두에서 기준선을 이겼습니다."
            : (이김 === 0
                ? "잰 구간 어디에서도 기준선을 이기지 못했습니다. 그래서 위의 섞는 비율이 "
                  + "무변동 쪽으로 기울어 있습니다."
                : "먼 앞으로 갈수록 기준선을 이기기 어려워집니다."))
        + " 이 숫자는 미리 적어 둔 값이 아니라 지금 이 자료로 그 자리에서 잰 것입니다."));
    } else {
      주.appendChild(el("p", "warn-line",
        "⚠ 감추고 맞혀 볼 자료가 모자라 성적을 재지 못했습니다. 예측선은 그리되 "
        + "얼마나 믿을 만한지는 확인되지 않았습니다."));
    }
    주.appendChild(el("p", "warn-line",
      "⚠ 3년 · 5년 앞은 방향을 가늠하는 참고치이지 보상액 산정의 근거로 쓸 수 없습니다. "
      + "정책 · 금리 · 공급 계획이 바뀌면 이 선은 그대로 무너집니다. "
      + "시점수정의 근거로는 지가변동률 실측치를 쓰십시오."));
    box.appendChild(주);

    // ---------- 예측지표에 대한 해석 ----------
    box.appendChild(해석판(res, r, 칸수, 지금, 예상, 누적, 비교));

    return box;
  }

  /* 왜 이 그래프가 이만큼 오르내리는지, 특성 묶음별로 몇 포인트인지 적는다.
     숫자는 모두 위의 모델에서 그때그때 뽑는다 (지어낸 설명이 아니다). */
  function 해석판(res, r, 칸수, 지금, 예상, 누적, 비교) {
    var 판 = el("div", "fc-note fc-why");
    판.appendChild(el("div", "fc-note-t", "예측지표에 대한 해석"));

    var 기여 = 예측기여(res, 칸수);
    var 단위 = r.지표단위 || "지수";
    var 오름 = 예상 >= 지금;
    var 차이 = 예상 - 지금;

    판.appendChild(el("p", "why-head",
      고른예측.지역 + " " + 고른예측.분야 + " " + 단위 + "는 앞으로 " + 고른예측.년
      + "년 동안 " + 지금.toFixed(1) + " 에서 " + 예상.toFixed(1) + " 로 "
      + (오름 ? "＋" : "－") + Math.abs(차이).toFixed(1) + "포인트("
      + (누적 >= 0 ? "+" : "") + 누적.toFixed(1) + "%) "
      + (오름 ? "오를" : "내릴") + " 것으로 봅니다."));

    if (!기여 || !기여.목록.length) {
      판.appendChild(el("p", null,
        "이 계열은 기여를 나눠 볼 만큼 자료가 넉넉하지 않습니다."));
      return 판;
    }

    판.appendChild(el("p", "desc",
      "아래는 「그 요인이 보통 수준이었다면 예측이 어떻게 달라졌을까」를 모델에 다시 물어본 "
      + "것입니다. 예컨대 ＋0.8포인트는, 그 요인이 평범했다면 예측이 0.8포인트 낮았을 것이라는 "
      + "뜻입니다. 각 몫을 그냥 더하면 전체와 딱 맞지는 않습니다(요인끼리 겹칩니다)."));

    var 올림 = 기여.목록.filter(function (x) { return x.포인트 > 0.01; });
    var 내림 = 기여.목록.filter(function (x) { return x.포인트 < -0.01; });

    function 줄판(제목, 것들, 위인가) {
      if (!것들.length) return null;
      var c = el("div", "why-box " + (위인가 ? "up" : "down"));
      c.appendChild(el("div", "rb-title", 제목));
      var 최대 = Math.max.apply(null, 기여.목록.map(function (x) { return Math.abs(x.포인트); })) || 1;
      것들.slice(0, 5).forEach(function (x) {
        var row = el("div", "rbar");
        row.appendChild(el("span", "rbar-n", x.이름));
        var 통 = el("span", "rbar-track");
        var 심 = el("i", 위인가 ? "pos" : "neg");
        심.style.width = (Math.abs(x.포인트) / 최대 * 50).toFixed(1) + "%";
        심.style[위인가 ? "left" : "right"] = "50%";
        통.appendChild(심);
        row.appendChild(통);
        row.appendChild(el("span", "rbar-v",
          (x.포인트 >= 0 ? "+" : "−") + Math.abs(x.포인트).toFixed(2) + "p"));
        c.appendChild(row);
      });
      return c;
    }
    var 두칸 = el("div", "why-grid");
    var a = 줄판("올리는 쪽", 올림, true);
    var b = 줄판("누르는 쪽", 내림, false);
    if (a) 두칸.appendChild(a);
    if (b) 두칸.appendChild(b);
    판.appendChild(두칸);

    // 말로 풀어 쓴 해석
    var 말 = [];
    var 으뜸 = 기여.목록[0];
    if (으뜸 && Math.abs(으뜸.포인트) > 0.01) {
      말.push("가장 크게 움직인 것은 「" + 으뜸.이름 + "」입니다. 이 요인 하나가 "
        + (으뜸.포인트 >= 0 ? "＋" : "－") + Math.abs(으뜸.포인트).toFixed(2)
        + "포인트를 " + (으뜸.포인트 >= 0 ? "밀어 올렸습니다" : "끌어내렸습니다") + ".");
    }
    if (올림.length && 내림.length) {
      말.push("올리는 쪽이 " + 올림.length + "가지, 누르는 쪽이 " + 내림.length
        + "가지로 맞서고 있어, 한 방향으로 크게 벌어지는 모양은 아닙니다.");
    } else if (올림.length && !내림.length) {
      말.push("누르는 요인이 잡히지 않아, 모델이 본 신호는 모두 같은 방향입니다. "
        + "한쪽으로만 쏠린 만큼 빗나갈 때는 크게 빗나갈 수 있습니다.");
    }
    var 인구몫 = 기여.목록.filter(function (x) { return x.이름.indexOf("인구") === 0; })
                         .reduce(function (s, x) { return s + x.포인트; }, 0);
    if (Math.abs(인구몫) > 0.01) {
      말.push("인구 관련 요인(인구 구조 · 인구 이동)을 모두 합하면 "
        + (인구몫 >= 0 ? "＋" : "－") + Math.abs(인구몫).toFixed(2) + "포인트입니다. "
        + "생산연령인구 비중과 고령인구 비중은 2052년까지 공식 추계가 있어 "
        + "앞날 값을 지어내지 않고 넣은 것입니다.");
    }
    var 공급몫 = 기여.목록.filter(function (x) { return x.이름.indexOf("주택 공급") === 0; })[0];
    if (공급몫 && Math.abs(공급몫.포인트) > 0.01) {
      말.push("주택 공급(착공 · 준공 · 분양의 흐름)은 "
        + (공급몫.포인트 >= 0 ? "＋" : "－") + Math.abs(공급몫.포인트).toFixed(2) + "포인트입니다. "
        + (공급몫.포인트 >= 0
            ? "공급 흐름이 값을 받치는 쪽으로 읽혔습니다."
            : "공급 흐름이 값을 누르는 쪽으로 읽혔습니다.")
        + " 국토교통부 통계누리의 실측 호수이며, 앞날 공급은 넣지 않았습니다.");
    }
    if (비교 && 비교.length > 1) {
      var 나 = null, i;
      for (i = 0; i < 비교.length; i++) if (비교[i].지역 === 고른예측.지역) 나 = i;
      if (나 !== null) {
        말.push("같은 분야 " + 비교.length + "곳 가운데 " + (나 + 1) + "번째로 높은 상승률입니다"
          + " (가장 높은 곳은 " + 비교[0].지역 + " " + 비교[0].값.toFixed(2) + "%, "
          + "가장 낮은 곳은 " + 비교[비교.length - 1].지역 + " "
          + 비교[비교.length - 1].값.toFixed(2) + "%).");
      }
    }
    말.push("이 해석은 모델이 무엇을 보고 그렇게 답했는지를 풀어 쓴 것이지, "
      + "「그래서 그렇게 된다」는 인과 관계가 아닙니다. 정책 · 금리가 바뀌면 "
      + "모델이 본 신호 자체가 달라집니다.");
    말.forEach(function (s) { 판.appendChild(el("p", null, s)); });

    if (기여.쓴자리 !== 칸수) {
      판.appendChild(el("p", "desc",
        "※ 모델이 배운 앞선기간 자리 가운데 " + 기여.쓴자리 + "칸 자리로 나눠 본 몫입니다 "
        + "(고른 기간 " + 칸수 + "칸에 가장 가깝습니다)."));
    }
    return 판;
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

  /* ---------- 인구사회지표 판 · KOSIS ----------
     지역을 고르면 그 지역의 인구 · 고용 8종이 카드로 나오고,
     카드를 누르면 오른쪽에 추이가 그려진다.
     이 줄들은 예측 판의 다섯째 모델(인구·고용 회귀)이 읽는 바탕자료이기도 하다. */

  var 고른인구지역 = "전국";
  var 인구지표차례 = ["총인구", "세대수", "세대당 인구", "순이동",
                      "생산연령인구 비중", "고령인구 비중", "고용률", "실업률"];

  function 인구사회판() {
    var 전부 = 지표들("인구사회");
    if (!전부.length) return null;

    var 지역들 = [];
    전부.forEach(function (r) {
      if (지역들.indexOf(r.검색어) < 0) 지역들.push(r.검색어);
    });
    지역들.sort(function (a, b) {
      var i = 지역차례.indexOf(a), j = 지역차례.indexOf(b);
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    });
    if (지역들.indexOf(고른인구지역) < 0) 고른인구지역 = 지역들[0];

    var 목록 = 전부.filter(function (r) { return r.검색어 === 고른인구지역; });
    목록.sort(function (a, b) {
      var i = 인구지표차례.indexOf(a.검색주제), j = 인구지표차례.indexOf(b.검색주제);
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    });
    if (!목록.length) return null;

    // 고른 카드가 이 지역에 없으면 첫 카드로 되돌린다
    if (!고른지표["인구사회"] ||
        !목록.some(function (r) { return r.제목 === 고른지표["인구사회"]; })) {
      고른지표["인구사회"] = 목록[0].제목;
    }

    var 겉 = el("div", "ecoblock");
    var 머리 = el("div", "ecohead");
    머리.appendChild(el("div", "ecotitle", "인구사회지표 · KOSIS 인구통계 · 고용통계"));
    머리.appendChild(el("span", "gcount", "지역 " + 지역들.length + "곳 · 지표 " + 목록.length + "종"));
    머리.appendChild(el("span", "spacer"));
    머리.appendChild(내려받기단추("인구사회지표", 전부, "인구사회지표"));
    겉.appendChild(머리);

    // 지역 고르기
    var 지역줄 = el("div", "fc-pick");
    지역줄.appendChild(el("span", "fc-lab", "지역"));
    지역들.forEach(function (g) {
      var b = el("button", "btn small" + (고른인구지역 === g ? "" : " ghost"), g);
      b.type = "button";
      b.addEventListener("click", function () { 고른인구지역 = g; renderToday(); });
      지역줄.appendChild(b);
    });
    겉.appendChild(지역줄);

    var 줄 = el("div", "ecorow");
    var 카드들 = el("div", "ecocards");
    목록.forEach(function (r) {
      카드들.appendChild(지표카드(r, "인구사회", r.검색주제));
    });
    줄.appendChild(카드들);
    줄.appendChild(지표차트(목록.filter(function (r) {
      return r.제목 === 고른지표["인구사회"];
    })[0]));
    겉.appendChild(줄);

    겉.appendChild(el("p", "desc",
      "주민등록인구 · 국내인구이동 · 경제활동인구조사는 실측값입니다. " +
      "생산연령인구 비중 · 고령인구 비중은 장래인구추계(2022년 기준)라 " +
      "2023년부터는 추계값이며, 차트는 2052년까지 그립니다. " +
      "카드의 값은 올해 것입니다. 순이동은 전국이 언제나 0이라(전입=전출) 시도만 둡니다."));
    return 겉;
  }

  /* ---------- 부동산 공급 데이터 판 · 국토교통부 통계누리 ----------
     지역을 고르면 그 지역의 착공 · 준공 · 분양 · 공동주택 재고가 카드로 나오고,
     카드를 누르면 오른쪽에 추이가, 아래에 지역별 최근 12개월 합이 그려진다.
     이 줄들은 부동산 예측 모델의 「주택 공급」 특성이 읽는 바탕자료이기도 하다. */

  var 고른공급지역 = "전국";
  var 공급지표차례 = ["준공 · 주택 계", "준공 · 아파트", "착공 · 주택 계", "착공 · 아파트",
                      "분양 · 공동주택", "공동주택 재고 (호수)"];
  var 공급지역차례 = ["전국", "서울", "경기", "인천", "부산", "대구", "대전", "울산",
                      "세종", "강원", "충북", "충남", "전북", "전남광주", "경북", "경남", "제주"];
  function 재고인가(주제) { return 주제.indexOf("재고") >= 0; }
  function 공급순서(목록, 차례, 키) {
    return 목록.sort(function (a, b) {
      var i = 차례.indexOf(키(a)), j = 차례.indexOf(키(b));
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    });
  }

  /* 월별 값과 12개월 평균을 함께 그린다. 달마다 들쭉날쭉한 공급은 평균선이 흐름을 보여 준다. */
  function 공급차트(r) {
    var box = el("div", "panel chartpanel");
    box.appendChild(el("h3", null, r ? r.제목 : "추이"));
    if (!r) { box.appendChild(el("p", "desc", "지표가 없습니다.")); return box; }
    var 값 = 시계열(r);
    var 재고 = 재고인가(r.검색주제);
    box.appendChild(el("p", "desc",
      r.출처 + " · 월간 · " + 값.length + "개 시점 (" + String(값[0][0]).slice(0, 7) + " ~ "
      + String(값[값.length - 1][0]).slice(0, 7) + ") · 위 카드를 누르면 바뀝니다"));
    if (값.length < 2) { box.appendChild(el("p", "desc", "그릴 값이 모자랍니다.")); return box; }

    var 표 = 공급월표(r.검색주제, r.검색어);
    var 라벨 = [], 월 = [], 평균 = [];
    for (var k = 0; 표 && k < 표.값.length; k++) {
      if (!isFinite(표.값[k])) continue;
      var 평 = 재고 ? NaN : 몇달합(표.값, k, 12) / 12;
      if (!재고 && !isFinite(평)) continue;       // 평균이 서는 달부터 그린다
      var 달 = 표.처음 + k;
      라벨.push(Math.floor(달 / 12) + "-" + ("0" + (달 % 12 + 1)).slice(-2));
      월.push(표.값[k]);
      평균.push(평);
    }
    var 칸 = el("div");
    var 선 = [{ name: (재고 ? "공동주택 호수" : "월별") + " (호)", v: 월 }];
    var 색 = ["#4da3ff"];
    if (!재고) { 선.push({ name: "12개월 평균 (호)", v: 평균 }); 색.push("#7c5cff"); }
    lineChart(칸, 라벨, 선, 색, function (l) { return l; });
    box.appendChild(칸);
    return box;
  }

  function 공급판() {
    var 전부 = 지표들("공급");
    if (!전부.length) return null;

    var 지역들 = [];
    전부.forEach(function (r) { if (지역들.indexOf(r.검색어) < 0) 지역들.push(r.검색어); });
    공급순서(지역들, 공급지역차례, function (g) { return g; });
    if (지역들.indexOf(고른공급지역) < 0) 고른공급지역 = 지역들[0];

    var 목록 = 공급순서(전부.filter(function (r) { return r.검색어 === 고른공급지역; }),
                       공급지표차례, function (r) { return r.검색주제; });
    if (!목록.length) return null;
    if (!고른지표["공급"] || !목록.some(function (r) { return r.제목 === 고른지표["공급"]; })) {
      고른지표["공급"] = 목록[0].제목;
    }
    var 고른줄 = 목록.filter(function (r) { return r.제목 === 고른지표["공급"]; })[0];

    var 겉 = el("div", "ecoblock");
    var 머리 = el("div", "ecohead");
    머리.appendChild(el("div", "ecotitle", "부동산 공급 데이터 · 국토교통부 통계누리"));
    머리.appendChild(el("span", "gcount", "지역 " + 지역들.length + "곳 · 지표 " + 목록.length + "종 · 단위 호"));
    머리.appendChild(el("span", "spacer"));
    머리.appendChild(내려받기단추("부동산 공급 데이터", 전부, "부동산공급"));
    겉.appendChild(머리);

    var 지역줄 = el("div", "fc-pick");
    지역줄.appendChild(el("span", "fc-lab", "지역"));
    지역들.forEach(function (g) {
      var b = el("button", "btn small" + (고른공급지역 === g ? "" : " ghost"), g);
      b.type = "button";
      b.addEventListener("click", function () { 고른공급지역 = g; renderToday(); });
      지역줄.appendChild(b);
    });
    겉.appendChild(지역줄);

    // 16년치 월별 값이라 차트는 카드 아래 한 줄 전체로 넓게 그린다
    var 줄 = el("div", "ecorow stack");
    var 카드들 = el("div", "ecocards");
    목록.forEach(function (r) { 카드들.appendChild(지표카드(r, "공급", r.검색주제)); });
    줄.appendChild(카드들);
    줄.appendChild(공급차트(고른줄));
    겉.appendChild(줄);

    // 지역별 막대 · 고른 지표의 최근 12개월 합 (재고는 최신 호수)
    var 주제 = 고른줄.검색주제, 재고 = 재고인가(주제);
    var 막대목록 = [];
    전부.forEach(function (r) {
      if (r.검색주제 !== 주제 || r.검색어 === "전국") return;
      var 표 = 공급월표(주제, r.검색어);
      if (!표) return;
      var 끝 = 표.값.length - 1;
      var v = 재고 ? 표.값[끝] : 몇달합(표.값, 끝, 12);
      if (isFinite(v)) 막대목록.push({ 지역: r.검색어, 값: v });
    });
    막대목록.sort(function (a, b) { return b.값 - a.값; });
    if (막대목록.length) {
      var 판 = el("div", "panel");
      var h = el("div", "gal-head");
      h.appendChild(el("h3", null, "지역별 " + 주제 + (재고 ? " · 최신 호수" : " · 최근 12개월 합")));
      h.appendChild(el("span", "gcount", 고른줄.게재일.slice(0, 7) + " 까지 · 시도 " + 막대목록.length + "곳 · 단위 호"));
      판.appendChild(h);
      var 최대 = 막대목록[0].값 || 1;
      var 막대 = el("div", "regionbars supplybars");
      막대목록.forEach(function (x) {
        var row = el("div", "rbar" + (x.지역 === 고른공급지역 ? " on" : ""));
        var 이름 = el("span", "rbar-n", x.지역);
        이름.style.cursor = "pointer";
        이름.addEventListener("click", function () { 고른공급지역 = x.지역; renderToday(); });
        row.appendChild(이름);
        var 통 = el("span", "rbar-track");
        var 심 = el("i", "pos");
        심.style.left = "0";
        심.style.width = (x.값 / 최대 * 100).toFixed(1) + "%";
        통.appendChild(심);
        row.appendChild(통);
        row.appendChild(el("span", "rbar-v", num(Math.round(x.값))));
        막대.appendChild(row);
      });
      판.appendChild(막대);
      겉.appendChild(판);
    }

    겉.appendChild(el("p", "desc",
      "준공은 사용검사 실적, 착공은 착공 실적, 분양은 공동주택 분양 실적(그 달 순계)이며 모두 호수입니다. " +
      "주택 계는 다가구를 동수로 센 합계입니다. 공동주택 재고는 그 달의 공동주택 호수(누적)입니다. " +
      "광주 · 전남은 2026년 7월부터(재고는 6월부터) 「전남광주」로 합쳐 나와, 그 앞 달들도 둘을 더해 한 줄로 이었습니다. " +
      "이 자료는 부동산 예측의 「주택 공급」 특성으로도 쓰입니다."));
    return 겉;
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
    // 논문 · 뉴스를 각각 한 판으로 만든다
    var 갈래전체 = shown.filter(function (r) { return r.갈래 === gal; });
    var 기간안목록 = 갈래전체.filter(기간맞나);
    var list = 기간안목록;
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

    if (gal === "뉴스") {
      box.appendChild(뉴스결과판(기간안목록, list));
      box.appendChild(뉴스조건박스(기간안, list.length));
    }

    if (gal === "논문" && CFG.criteria.top_journal_first) {
      list = list.slice().sort(function (a, b) { return (isTop(b) ? 1 : 0) - (isTop(a) ? 1 : 0); });
    }
    box.appendChild(galTable(gal, list));
    return box;
  }

  /* ================= 탭마다 하나씩 그린다 =================
     2026-09-20 에 탭을 여섯으로 새로 짰다. 예전에는 01 탭 하나에
     예측 · 경제지표 · 부동산지표 · 인구사회 · 뉴스 · 논문이 모두 들어 있어
     화면이 끝없이 길었다. 판마다 탭을 하나씩 주었다.

     예전 이름 renderToday 는 판 안 여러 곳에서 「다시 그려라」는 뜻으로
     부르고 있다(예측 기간 단추 · 지표 카드 · 검색기간 · 검색조건).
     그래서 이름은 그대로 두고, 안에서 여섯을 모두 다시 그린다. */

  var 볼날짜 = null;

  /* 그 날 그 갈래의 자료를 상태별로 나눈다.
     탭이 갈래마다 하나씩이므로, 상태 건수도 그 갈래 것만 센다.
     (예전 01 탭에서는 논문 · 뉴스 · 지표를 한데 세어 「전체 1,320건」처럼 나왔다) */
  function 오늘자료(gal) {
    var 전부 = onDate(볼날짜);
    if (gal) 전부 = 전부.filter(function (r) { return r.갈래 === gal; });
    return {
      전부: 전부,
      채택: byStatus(전부, "채택"),
      보류: byStatus(전부, "보류"),
      제외: byStatus(전부, "제외")
    };
  }

  /* 볼 날짜 고르는 칸. 뉴스 · 논문 탭 머리에 하나씩 붙는다.
     id 가 하나뿐이면 두 탭에 같이 둘 수 없으므로 그때그때 만든다. */
  function 날짜칸(자리, gal) {
    if (!자리) return;
    자리.innerHTML = "";
    /* 그 갈래 자료가 실제로 있는 날만 고르게 한다.
       지표만 새로 받은 날을 고르면 뉴스 · 논문이 0건이 되어 고장 난 것처럼 보인다.
       2026-09-21 에 실제로 그렇게 보였다 (뉴스는 09-17 에만 있는데 09-20 을 고름). */
    var 있는날 = {};
    rows.forEach(function (r) { if (!gal || r.갈래 === gal) 있는날[r.수집일] = 1; });
    var 목록 = Object.keys(있는날).sort().reverse();
    if (!목록.length) 목록 = dates().slice().reverse();
    if (목록.indexOf(볼날짜) < 0) 볼날짜 = 목록[0];
    var lab = el("label", "saveinfo", "볼 날짜 ");
    var sel = document.createElement("select");
    목록.forEach(function (d) {
      var o = el("option", null, d);
      o.value = d;
      sel.appendChild(o);
    });
    sel.value = 볼날짜;
    sel.addEventListener("change", function () { 볼날짜 = sel.value; renderToday(); });
    lab.appendChild(sel);
    자리.appendChild(lab);
  }

  /* 채택 · 보류 · 제외 · 전체를 갈아 보는 줄 */
  function 상태줄(s) {
    var 보일것 = todayFilter === "전체" ? s.전부 : byStatus(s.전부, todayFilter);
    var bar = el("div", "filterbar");
    bar.appendChild(el("span", "chip",
      "지금 보는 것 · " + todayFilter + " " + num(보일것.length) + "건"));
    [["전체", s.전부.length], ["채택", s.채택.length],
     ["보류", s.보류.length], ["제외", s.제외.length]].forEach(function (a) {
      var b = el("button", "btn small" + (todayFilter === a[0] ? "" : " ghost"),
                 a[0] + " " + num(a[1]));
      b.type = "button";
      b.addEventListener("click", function () { todayFilter = a[0]; renderToday(); });
      bar.appendChild(b);
    });
    return { 줄: bar, 보일것: 보일것 };
  }

  function 없다고(자리, 말) { 자리.appendChild(el("p", "desc", 말)); }

  function render예측() {
    var 자리 = $("#forecast-body");
    if (!자리) return;
    자리.innerHTML = "";
    범위로("시도");
    var p = 예측판();
    if (p) 자리.appendChild(p);
    else 없다고(자리, "예측에 쓸 바탕자료(한국부동산원 지수)가 없습니다. 수집기를 먼저 돌리십시오.");
  }

  function render예측구() {
    var 자리 = $("#forecastgu-body");
    if (!자리) return;
    자리.innerHTML = "";
    // 범위를 되돌리지 않는다. 이 탭의 단추가 눌리면 고른예측(= 자치구 상태)을 바꾸고,
    // 다시 그릴 때는 펼쳐진 탭의 render 가 제 범위를 먼저 고른다.
    범위로("구");
    var p = 예측판();
    if (p) {
      p.appendChild(el("p", "desc",
        "아파트 · 토지는 한국부동산원 자치구 지수를 씁니다. 부동산원은 단독·다가구와 연립·다세대를 "
        + "서울 권역 5곳까지만 내므로, 이 두 분야는 국토교통부 실거래가(2006년~)로 구마다 직접 만든 "
        + "헤도닉 지수(2021년 6월 = 100)를 씁니다. 연립·다세대는 같은 건물끼리, 단독·다가구는 지번이 "
        + "가려져 같은 법정동 안에서 연면적 · 대지면적 · 경과연수를 맞춰 견줍니다. 공식 통계가 아닙니다. "
        + "단독·다가구는 구마다 거래가 한 달 수십 건에 그쳐, 감추고 맞혀 보면 1년 앞은 「지금 값 유지」보다 "
        + "잘 맞지만 2년 이상 앞은 덜 맞습니다. "
        + "자치구 26개 계열만으로는 배울 사례가 모자라 같은 분야의 시도 17곳 지수도 함께 배우고"
        + "(성적과 화면에는 넣지 않습니다), 각 구의 아파트 전세지수 · 매매거래량(한국부동산원)을 "
        + "자치구 고유 변수로 넣습니다. 서울 자치구는 2006년 이후 평균 상승 속도가 빨라 그 속도를 "
        + "기본값으로 깔지 않고, 전국 거시 변수는 넣은 모델과 뺀 모델을 견주어 더 잘 맞는 쪽을 씁니다. "
        + "「전국 흐름」 묶음은 이 탭에서 서울 지수를 기준으로 셉니다."));
      자리.appendChild(p);
    } else 없다고(자리, "서울 자치구 바탕자료가 없습니다. python 수집기.py --only 예측구 를 돌리십시오.");
  }

  function render경제() {
    var 자리 = $("#econ-body");
    if (!자리) return;
    자리.innerHTML = "";
    var p = 지표줄(["대표", "일일"], "경제지표 · 한국은행 ECOS");
    if (p) 자리.appendChild(p);
    else 없다고(자리, "경제지표 자료가 없습니다.");
  }

  function render부동산() {
    var 자리 = $("#realty-body");
    if (!자리) return;
    자리.innerHTML = "";
    var a = 지표줄("부동산", "부동산지표 · 한국부동산원 R-ONE");
    if (a) 자리.appendChild(a);
    // 부동산 금리 (2026-12-25 · 홍박사님 요청) — 예측 모델도 같은 금리를 변수로 읽는다
    var c = 지표줄("부동산금리", "부동산 금리 · 한국은행 ECOS (예금은행 신규취급액 가중평균)");
    if (c) 자리.appendChild(c);
    var b = 지역판();
    if (b) 자리.appendChild(b);
    if (!a && !b && !c) 없다고(자리, "부동산지표 자료가 없습니다.");
  }

  function render공급() {
    var 자리 = $("#supply-body");
    if (!자리) return;
    자리.innerHTML = "";
    var p = 공급판();
    if (p) 자리.appendChild(p);
    else 없다고(자리, "부동산 공급 자료가 없습니다. python 수집기.py --only 공급 을 돌리십시오 (MOLIT_KEY 필요).");
  }

  function render인구사회() {
    var 자리 = $("#pop-body");
    if (!자리) return;
    자리.innerHTML = "";
    var p = 인구사회판();
    if (p) 자리.appendChild(p);
    else 없다고(자리, "인구사회지표 자료가 없습니다. python 수집기.py --only 인구사회 를 돌리십시오.");
  }

  /* 뉴스 · 논문은 짜임이 같다. 날짜칸 + 상태줄 + 그 갈래의 판. */
  function render갈래탭(몸자리, 머리자리, gal) {
    var 자리 = $(몸자리);
    if (!자리) return;
    날짜칸($(머리자리), gal);
    자리.innerHTML = "";
    // 뉴스 탭 맨 위에 빅데이터 분석을 얹는다.
    // 이 판은 아래 검색기간 · 검색조건과 상관없이 제 기간(주 · 월 · 분기)으로 센다.
    if (gal === "뉴스") 자리.appendChild(뉴스분석판());
    var st = 상태줄(오늘자료(gal));
    자리.appendChild(st.줄);
    자리.appendChild(갈래판(gal, st.보일것, CFG.criteria.daily_target));
  }
  function render뉴스() { render갈래탭("#news-body", "#news-toolbar", "뉴스"); }
  function render논문() { render갈래탭("#papers-body", "#papers-toolbar", "논문"); }

  /* 지금 펼쳐진 탭만 그린다.
     여섯을 늘 다 그리면, 예측 기간 단추 하나를 누를 때마다 1,000줄짜리 뉴스 표까지
     다시 만들게 된다. 탭을 옮길 때 showTab 이 그 탭을 그려 주므로 빈 채로 남지 않는다. */
  function 펼쳐졌나(id) {
    var p = document.querySelector('.page[data-page="' + id + '"]');
    return !!p && !p.classList.contains("hide");
  }
  var 탭그리기 = [
    ["forecast", render예측], ["forecast_gu", render예측구], ["econ", render경제], ["realty", render부동산],
    ["supply", render공급], ["pop", render인구사회], ["news", render뉴스], ["papers", render논문]
  ];
  function 다시그리기() {
    탭그리기.forEach(function (a) { if (펼쳐졌나(a[0])) a[1](); });
  }
  /* 모래시계 (2026-11-10 · 홍박사 요청)
     단추나 탭을 누르면 ⏳ 를 먼저 띄우고, 브라우저가 그것을 그린 다음에 화면을 다시 만든다.
     바로 그리면 계산하는 동안 화면이 멈춰 모래시계가 보일 틈이 없다.
     너무 빨리 끝나면 깜빡이기만 하므로 적어도 0.35초는 보여 준다.
     계산 중에 또 누르면 한 번만 그린다 (그릴 때 마지막 고른 값을 읽는다). */
  var 모래 = null, 모래대기 = false, 모래시각 = 0, 모래끄기 = null;
  function 모래시계보이기() {
    if (!모래) {
      모래 = el("div", "", null);
      모래.id = "busy";
      모래.setAttribute("role", "status");
      모래.setAttribute("aria-live", "polite");
      모래.appendChild(el("span", "hg", "⏳"));
      모래.appendChild(el("span", "msg", "데이터 불러오는 중…"));
      document.body.appendChild(모래);
    }
    clearTimeout(모래끄기);
    모래시각 = Date.now();
    모래.classList.add("on");
    document.documentElement.classList.add("busy");
  }
  function 모래시계감추기() {
    var 남음 = Math.max(0, 350 - (Date.now() - 모래시각));
    모래끄기 = setTimeout(function () {
      if (모래) 모래.classList.remove("on");
      document.documentElement.classList.remove("busy");
    }, 남음);
  }
  function 모래시계로(fn) {
    모래시계보이기();
    if (모래대기) return;
    모래대기 = true;
    requestAnimationFrame(function () {
      setTimeout(function () {
        try { fn(); }
        finally { 모래대기 = false; 모래시계감추기(); }
      }, 0);
    });
  }
  function renderToday() { 모래시계로(다시그리기); }

  /* ---------- 02 흐름 ---------- */
  function svgEl(t, at) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", t);
    for (var k in at) e.setAttribute(k, at[k]);
    return e;
  }
  /* 라벨글 을 주면 가로축 글자를 그 함수로 만든다 (없으면 앞 다섯 글자를 떼어 월-일만).
     여러 해를 그리는 공급 추이는 해가 보여야 해서 "2026-07" 로 쓴다. */
  function lineChart(node, labels, series, colors, 라벨글) {
    node.innerHTML = "";
    var W = 900, H = 240, P = { l: 62, r: 12, t: 14, b: 32 };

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
      var tx = svgEl("text", { x: 6, y: y + 4, fill: "#8e9ab8", "font-size": 12.67 });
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
      var tx2 = svgEl("text", { x: px(i), y: H - 8, fill: "#8e9ab8", "font-size": 12.67, "text-anchor": "middle" });
      tx2.textContent = 라벨글 ? 라벨글(l) : l.slice(5);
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
    var t1 = svgEl("text", { x: cx, y: cy - 2, fill: "#e8ecf8", "font-size": 28.67, "font-weight": 700, "text-anchor": "middle" });
    t1.textContent = total;
    svg.appendChild(t1);
    var t2 = svgEl("text", { x: cx, y: cy + 18, fill: "#8e9ab8", "font-size": 13.67, "text-anchor": "middle" });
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
  function showTab(id, 바로) {
    document.querySelectorAll(".tab").forEach(function (t) {
      t.setAttribute("aria-selected", String(t.dataset.tab === id));
    });
    document.querySelectorAll(".page").forEach(function (p) {
      p.classList.toggle("hide", p.dataset.page !== id);
    });
    // 방금 펼친 탭을 그린다 (다른 탭은 건드리지 않는다). 처음 열 때는 모래시계 없이 바로.
    if (바로) 다시그리기(); else 모래시계로(다시그리기);
  }

  /* 흐름 · 전체 기록 · 챙길 것 · 발견 탭은 2026-09-20 에 뺐다 (부장님 지시).
     renderTrend · renderTable · renderTodo · renderInsight 와 그 도우미들은
     지우지 않고 그대로 두었다. 탭을 되살리고 싶으면
       ① config.md 의 menu_items 에 그 넷을 다시 넣고
       ② build.py 의 PAGES 에 그 판들의 HTML 을 되돌린 뒤
       ③ 아래 다시그리기() 에 네 줄을 더하면 된다.
     지금은 붙을 자리(#tbody · #findings …)가 없으므로 부르지 않는다. */
  function renderAll() {
    다시그리기();
  }

  /* ---------- 예측 방식 단추 (2026-12-31) ----------
     제목 아래 · 탭 위에 「머신러닝(GBDT) 예측」「딥러닝 예측」「동적모형평균(ADMA) 예측」 단추 셋을 둔다.
     (처음 이름 「일반 시계열 예측」은 2026-12-31 에 바꿨다 · GBDT 는 고전 시계열 모형이 아니라 머신러닝이다)
     처음에는 머신러닝(GBDT) 예측이 눌린(반전) 상태로 연다. 화면 모양은 같고 예측 숫자만 바뀐다. */
  function 방식단추깔기() {
    var 탭줄 = document.querySelector("nav.tabs");
    if (!탭줄 || document.querySelector(".modebar")) return;
    var 줄 = el("div", "modebar");
    줄.setAttribute("role", "group");
    줄.setAttribute("aria-label", "예측 방식");
    [["일반", "머신러닝(GBDT) 예측"], ["딥러닝", "딥러닝 예측"], ["ADMA", "동적모형평균(ADMA) 예측"]].forEach(function (p) {
      var b = el("button", "mode-btn", p[1]);
      b.type = "button";
      b.dataset.mode = p[0];
      b.setAttribute("aria-pressed", String(예측방식 === p[0]));
      b.addEventListener("click", function () {
        if (예측방식 === p[0]) return;
        예측방식 = p[0];
        줄.querySelectorAll(".mode-btn").forEach(function (x) {
          x.setAttribute("aria-pressed", String(x.dataset.mode === 예측방식));
        });
        연결선그리기();
        renderToday();
      });
      줄.appendChild(b);
    });
    탭줄.parentNode.insertBefore(줄, 탭줄);
    연결선그리기();
    window.addEventListener("resize", 연결선그리기);
    탭줄.addEventListener("scroll", 연결선그리기, { passive: true });   // 좁은 화면에서 탭 줄이 옆으로 밀릴 때
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(연결선그리기);
    setTimeout(연결선그리기, 300);
  }

  /* ---------- 눌린 예측 방식 단추 → 01 · 02 예측 탭 연결선 (2026-12-31 · 홍박사님 요청) ----------
     눌린 단추 밑에서 내려와 옆으로 가서 두 예측 탭 사이에서 갈라져 각 탭으로 들어간다.
     밝은 점선이 단추에서 탭 쪽으로 흘러 전류가 흐르는 것처럼 보이게 한다 (CSS .mode-link .flow).
     자리는 그릴 때마다 실제 화면 좌표로 잰다 (창 크기를 바꾸거나 단추를 누를 때 다시 그린다). */
  function 연결선그리기() {
    var 줄 = document.querySelector(".modebar"), 탭줄 = document.querySelector("nav.tabs");
    if (!줄 || !탭줄) return;
    var 부모 = 줄.parentNode;
    if (getComputedStyle(부모).position === "static") 부모.style.position = "relative";
    var 단추 = 줄.querySelector('.mode-btn[aria-pressed="true"]');
    var 탭1 = 탭줄.querySelector('.tab[data-tab="forecast"]'), 탭2 = 탭줄.querySelector('.tab[data-tab="forecast_gu"]');
    var svg = 부모.querySelector("svg.mode-link");
    if (!단추 || !탭1 || !탭2) { if (svg) svg.style.display = "none"; return; }
    var NS = "http://www.w3.org/2000/svg";
    if (!svg) {
      svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "mode-link");
      svg.setAttribute("aria-hidden", "true");
      부모.insertBefore(svg, 줄);
    }
    svg.style.display = "";
    var 기준 = 부모.getBoundingClientRect();
    function 자리(e) {
      var r = e.getBoundingClientRect();
      return { x: r.left - 기준.left + r.width / 2, 위: r.top - 기준.top, 아래: r.bottom - 기준.top };
    }
    var b = 자리(단추), t1 = 자리(탭1), t2 = 자리(탭2);
    var 탭위 = Math.min(t1.위, t2.위);
    var 틈 = 탭위 - b.아래;
    if (틈 < 12) { svg.style.display = "none"; return; }   // 줄이 겹쳐 그릴 자리가 없으면 그리지 않는다
    var y1 = b.아래 + 틈 * 0.4, y2 = b.아래 + 틈 * 0.72, 가운데 = (t1.x + t2.x) / 2;
    function 길(끝) {
      return "M" + b.x + " " + b.아래 + " V" + y1 + " H" + 가운데 + " V" + y2
        + " H" + 끝.x + " V" + 끝.위;
    }
    var 길들 = [길(t1), 길(t2)];
    svg.setAttribute("width", 기준.width);
    svg.setAttribute("height", 탭위 + 4);
    svg.innerHTML = "";
    ["base", "flow"].forEach(function (층) {
      길들.forEach(function (d) {
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        p.setAttribute("class", 층);
        svg.appendChild(p);
      });
    });
    [t1, t2].forEach(function (끝) {
      var c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", 끝.x); c.setAttribute("cy", 끝.위);
      c.setAttribute("r", 3.5); c.setAttribute("class", "spark");
      svg.appendChild(c);
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    판정불러오기();
    기간불러오기();
    뉴스조건불러오기();
    load();
    기본기간깔기();
    // 지표만 새로 받은 날이 아니라, 논문 · 뉴스가 실제로 수집된 마지막 날로 연다
    볼날짜 = 기본볼날짜();

    방식단추깔기();

    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () { showTab(t.dataset.tab); });
      t.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showTab(t.dataset.tab); }
      });
    });

    /* 전체 기록 탭에 있던 칸들(검색 · 정렬 · 한 줄 추가 · CSV)은 탭과 함께 빠졌다.
       탭을 되살리면 아래 붙이기도 저절로 살아나도록 있을 때만 붙인다. */
    var 붙이기 = [
      ["#q", "input", function () { renderTable(); }],
      ["#fgal", "change", function () { renderTable(); }],
      ["#fstat", "change", function () { renderTable(); }],
      ["#btn-add", "click", addRow],
      ["#btn-reset", "click", resetAdded],
      ["#btn-dl", "click", downloadCsv]
    ];
    붙이기.forEach(function (a) {
      var n = $(a[0]);
      if (n) n.addEventListener(a[1], a[2]);
    });
    document.querySelectorAll("#thead th").forEach(function (th) {
      th.addEventListener("click", function () {
        var k = th.dataset.k;
        if (sortKey === k) sortDir = -sortDir;
        else { sortKey = k; sortDir = 1; }
        renderTable();
      });
    });
    var 파일칸 = $("#file");
    if (파일칸) {
      파일칸.addEventListener("change", function (e) {
        if (e.target.files && e.target.files[0]) uploadCsv(e.target.files[0]);
      });
    }
    var dfield = document.querySelector('[data-f="수집일"]');
    if (dfield) dfield.value = META.date_max;

    // 채택한 것이 하나도 없는 날이면 「전체」로 열어 준다.
    // (실제 수집 자료는 전부 보류로 들어오므로 채택 화면이 비어 보인다)
    if (!byStatus(onDate(볼날짜), "채택").length) todayFilter = "전체";
    볼날짜 = 볼날짜 || 기본볼날짜();

    save();
    showTab(CFG.menu_items[0].id, true);
    renderAll();
  }
  /* 배포판(vercel-deploy)은 Supabase 자료를 받은 뒤에야 이 파일을 붙인다.
     그때는 DOMContentLoaded 가 이미 지나가 있어 기다리면 영영 시작하지 못한다.
     이 가드를 지우면 배포된 화면이 머리말만 남고 텅 빈다. */
  if (window.__예측미리) {
    // 배포 때 모델을 미리 배우는 Node 실행 (데이터/예측미리.js) · 화면은 그리지 않는다
    rows = ORIG.filter(function (r) { return r.갈래 !== "법령"; });
    window.__예측미리.만들기 = 미리만들기;
    window.__예측미리.키목록 = 미리키목록;
    window.__예측미리.지문 = 예측지문;
  } else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
