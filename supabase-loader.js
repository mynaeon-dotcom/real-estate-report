/* Supabase 의 records 표를 읽어 window.APP_DATA 를 채운 뒤 script.js 를 띄운다.
   기존 script.js 는 한글 열 이름을 쓰므로 영문 열 이름을 되돌려 준다. */
(function () {
  "use strict";

  var COLS = {
    record_id: "기록ID", collected_at: "수집일", category: "갈래", title: "제목",
    title_ko: "제목한글", published_at: "게재일", source: "출처", origin: "국내해외",
    journal_tier: "저널등급", case_no: "사건번호", url: "원문링크", summary: "핵심내용",
    summary_ko: "핵심내용한글", methodology: "방법론", conclusion: "주요결론",
    relevance: "업무관련성", search_topic: "검색주제", search_query: "검색어",
    metric_value: "지표값", metric_unit: "지표단위", metric_change: "지표변화",
    yoy: "전년대비", frequency: "주기", metric_group: "지표묶음",
    metric_series: "지표시계열", status: "상태", exclude_reason: "제외사유",
    hold_days: "보류일수", en_banc: "전원합의체"
  };

  var PAGE = 1000;   // Supabase REST 는 한 번에 최대 1000줄만 준다

  function say(msg) {
    var el = document.getElementById("load-msg");
    if (el) el.textContent = msg;
  }

  /* 「데이터 로딩중...」 안내를 걷는다. 화면이 실제로 한 번 그려진 뒤에 걷도록
     두 프레임을 기다린다 (바로 걷으면 잠깐 빈 화면이 보인다). */
  function hideOverlay() {
    var el = document.getElementById("load-overlay");
    if (!el) return;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
    });
  }

  function fetchPage(from) {
    var url = window.SUPABASE_URL + "/rest/v1/records" +
              "?select=*&order=record_id.asc" +
              "&limit=" + PAGE + "&offset=" + from;
    return fetch(url, {
      headers: {
        apikey: window.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + window.SUPABASE_ANON_KEY
      }
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        throw new Error("Supabase 응답 " + r.status + " · " + t.slice(0, 200));
      });
      return r.json();
    });
  }

  function fetchAll() {
    var all = [];
    function step(from) {
      return fetchPage(from).then(function (batch) {
        all = all.concat(batch);
        say("자료 불러오는 중… " + all.length + "줄");
        if (batch.length < PAGE) return all;
        return step(from + PAGE);
      });
    }
    return step(0);
  }

  function toKorean(rows) {
    return rows.map(function (r) {
      var o = {};
      for (var en in COLS) {
        var v = r[en];
        o[COLS[en]] = (v === null || v === undefined) ? "" : v;
      }
      o["보류일수"] = parseInt(o["보류일수"], 10) || 0;   // script.js 가 숫자로 쓴다
      return o;
    });
  }

  function makeMeta(rows) {
    var ds = rows.map(function (r) { return r["수집일"]; })
                 .filter(Boolean).sort();
    return {
      src_name: "Supabase · public.records",
      n_rows: rows.length,
      date_min: ds[0] || "",
      date_max: ds[ds.length - 1] || "",
      blank_core: rows.filter(function (r) { return !r["핵심내용"]; }).length,
      blank_link: rows.filter(function (r) { return !r["원문링크"]; }).length
    };
  }

  /* 머리말 · 꼬리말의 줄 수와 기간을 방금 읽어 온 자료로 채운다.
     index.html 에 숫자를 박아 두면 Supabase 자료가 늘어도 옛 숫자가 남는다. */
  function 머리말채우기(m) {
    function 넣기(id, 값) {
      var el = document.getElementById(id);
      if (el) el.textContent = 값;
    }
    var 기간 = m.date_min === m.date_max ? m.date_min
                                        : m.date_min + " ~ " + m.date_max;
    넣기("meta-src", m.src_name);
    넣기("meta-rows", m.n_rows.toLocaleString("ko-KR"));
    넣기("meta-range", 기간 || "—");
    넣기("meta-blank-core", m.blank_core.toLocaleString("ko-KR"));
    넣기("meta-blank-link", m.blank_link.toLocaleString("ko-KR"));
    넣기("meta-foot", "원본 · " + m.src_name +
                      " (" + m.n_rows.toLocaleString("ko-KR") + "줄 · " +
                      (기간 || "—") + ")");
  }

  function boot() {
    var s = document.createElement("script");
    // 캐시 번호는 index.html 이 window.APP_VER 로 넘겨 준다 (배포하기.py 가 박아 넣는다)
    s.src = "script.js" + (window.APP_VER ? "?v=" + window.APP_VER : "");
    /* 이 파일은 자료를 다 받은 뒤에 script.js 를 붙인다. 그 시점에는
       DOMContentLoaded 가 이미 지나간 뒤다. script.js 가 그 사건만 기다리도록
       쓰여 있으면 시작을 못 하고 화면이 머리말만 남는다 (2026-09-20 에 실제로 겪음).
       script.js 쪽 readyState 가드가 제대로 있으면 아래 한 줄은 아무 일도 하지 않는다. */
    s.onload = function () {
      document.dispatchEvent(new Event("DOMContentLoaded"));
      hideOverlay();
    };
    s.onerror = function () {
      fail(new Error("script.js 를 불러오지 못했습니다."));
    };
    document.body.appendChild(s);
  }

  function fail(err) {
    console.error(err);
    say("");
    var ov = document.getElementById("load-overlay");
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    var box = document.createElement("div");
    box.style.cssText = "margin:24px;padding:16px;border:1px solid #DC2626;" +
                        "border-radius:8px;color:#DC2626;font:16.67px/1.7 sans-serif";
    box.innerHTML = "<b>자료를 불러오지 못했습니다.</b><br>" +
      String(err.message || err) + "<br><br>" +
      "확인할 것<br>" +
      "· config.js 의 anon 키를 붙여넣었는지<br>" +
      "· Supabase 에서 records 표에 읽기 정책(RLS)이 켜져 있는지<br>" +
      "· 표에 자료 1,326줄이 들어 있는지";
    document.body.appendChild(box);
  }

  if (!window.SUPABASE_ANON_KEY || window.SUPABASE_ANON_KEY.indexOf("여기에") === 0) {
    return fail(new Error("config.js 에 anon public 키가 아직 들어 있지 않습니다."));
  }

  say("자료 불러오는 중…");
  fetchAll().then(function (rows) {
    window.APP_DATA = toKorean(rows);
    window.APP_META = makeMeta(window.APP_DATA);
    머리말채우기(window.APP_META);
    say("화면 그리는 중…");
    boot();
  }).catch(fail);
})();
