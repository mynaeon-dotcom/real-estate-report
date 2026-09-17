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

  function boot() {
    var s = document.createElement("script");
    s.src = "script.js";
    document.body.appendChild(s);
  }

  function fail(err) {
    console.error(err);
    say("");
    var box = document.createElement("div");
    box.style.cssText = "margin:24px;padding:16px;border:1px solid #DC2626;" +
                        "border-radius:8px;color:#DC2626;font:14px/1.7 sans-serif";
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
    say("");
    boot();
  }).catch(fail);
})();
