/* PlugReady — UI controller (vanilla JS, offline PWA). */
(function () {
  "use strict";
  var core = window.PlugCore;
  var DATA = null;
  var PLUGS = null;

  /* ---------------- storage ---------------- */
  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v === null ? fb : JSON.parse(v); } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode / quota */ } }

  function defaultHome() { return "KR"; }
  function defaultCompare(home) { return home === "JP" ? ["KR", "JP"] : ["KR", "JP"]; }

  var state = {
    tab: "countries",
    lang: lsGet("pr_lang", (navigator.language || "").toLowerCase().indexOf("ko") === 0 ? "ko" : "en"),
    theme: lsGet("pr_theme", "system"),
    home: lsGet("pr_home", defaultHome()),
    query: "",
    region: "all",
    detailIso: null,
    detailFromSafety: false,
    compare: lsGet("pr_compare", null),
    recents: lsGet("pr_recents", []),
    saved: lsGet("pr_saved", []),
    kit: lsGet("pr_kit", null),
    detailViews: 0,
    lastInterstitial: 0,
    modal: null,
    fitInputs: { v: "", hz: "", w: "" }
  };
  if (!Array.isArray(state.recents)) state.recents = [];
  if (!Array.isArray(state.saved)) state.saved = [];
  if (!Array.isArray(state.compare)) state.compare = defaultCompare(state.home);
  if (!state.kit || typeof state.kit !== "object") state.kit = { dest: "", checks: {}, devices: [] };
  if (!state.kit.checks || typeof state.kit.checks !== "object") state.kit.checks = {};
  if (!Array.isArray(state.kit.devices)) state.kit.devices = [];
  if (!state.kit.dest) state.kit.dest = state.home === "JP" ? "KR" : "JP";

  /* ---------------- helpers ---------------- */
  function L(en, ko) { return state.lang === "ko" ? ko : en; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function countryName(c) { return state.lang === "ko" ? (c.nameKo || c.name) : c.name; }
  function C(iso) { return core.getCountry(DATA, iso); }
  function toast(msg) { var el = $("toast"); if (!el) return; el.textContent = msg; el.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove("show"); }, 1700); }
  function uid() { return "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------------- theme ---------------- */
  var mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function applyTheme() {
    var effective = state.theme;
    if (state.theme === "system") effective = (mql && mql.matches) ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", effective);
    var btn = $("themeBtn");
    if (btn) btn.textContent = state.theme === "system" ? (effective === "dark" ? "◐" : "☼") : (state.theme === "dark" ? "☾" : "☀");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", effective === "dark" ? "#0a1418" : "#0f766e");
  }
  if (mql) { var onScheme = function () { if (state.theme === "system") applyTheme(); }; if (mql.addEventListener) mql.addEventListener("change", onScheme); else if (mql.addListener) mql.addListener(onScheme); }

  /* ---------------- formatters ---------------- */
  function fmtDiff(mins) {
    var sign = mins > 0 ? "+" : (mins < 0 ? "−" : "");
    var a = Math.abs(mins), h = Math.floor(a / 60), m = a % 60;
    return sign + h + (m ? ":" + (m < 10 ? "0" : "") + m : "") + "h";
  }
  function homeCountry() { return C(state.home) || DATA.countries[0]; }
  function homeTz() { var h = homeCountry(); return h ? h.timezones[0] : "UTC"; }
  function tzShort(tz) { return tz.split("/").pop().replace(/_/g, " "); }
  function plugSvg(type) { return (PLUGS.svg && PLUGS.svg[type]) || ""; }
  function miniPlug(types) {
    var t = types && types[0];
    return '<span class="mini-plug" title="Type ' + esc((types || []).join("/")) + '">' + (t ? plugSvg(t) : "") + "</span>";
  }
  function voltLabel(c) { return c.voltage.join("/") + " V"; }
  function hzLabel(c) { return c.frequency.join("/") + " Hz"; }
  function tapBadge(c, short) {
    var t = core.tapInfo(c.tapWater.status);
    return '<span class="badge ' + t.cls + '">' + esc(L(t.en, t.ko)) + "</span>";
  }
  function tapLabel(c) { var t = core.tapInfo(c.tapWater.status); return L(t.en, t.ko); }
  function typeName(t) {
    var p = PLUGS.plugTypes[t];
    if (!p) return "Type " + t;
    return L("Type " + t + " · " + p.pins, "Type " + t + " · " + ({
      "2 flat parallel pins": "납작 평행 2핀", "2 flat parallel pins + round earth pin": "납작 평행 2핀 + 원형 접지",
      "2 round pins (Europlug, 4 mm)": "원형 2핀(유로플러그 4 mm)", "3 round pins in a triangle (5 A)": "삼각 배열 원형 3핀(5 A)",
      "2 round pins + round earth socket (French)": "원형 2핀 + 원형 접지 구멍(프랑스식)", "2 round pins + 2 side earth clips (Schuko)": "원형 2핀 + 양옆 접지 클립(슈코)",
      "3 rectangular pins (BS 1363)": "직사각 3핀(BS 1363)", "3 flat pins in a Y (distinct angle)": "Y자형 납작 3핀",
      "2 flat V-shaped pins + vertical earth pin": "V자 납작 2핀 + 수직 접지핀", "3 round pins (Swiss, hexagonal recess)": "원형 3핀(스위스 육각 홈)",
      "2 round pins + side earth clip (Danish)": "원형 2핀 + 옆면 접지 클립(덴마크식)", "3 round pins in line (Italian)": "일렬 원형 3핀(이탈리아식)",
      "3 large round pins in a triangle (15 A)": "삼각 배열 큰 원형 3핀(15 A)", "3 round pins in a triangle (IEC 60906-1, Brazilian)": "삼각 배열 원형 3핀(IEC 60906-1 브라질식)",
      "2 round pins + round earth pin (TIS 166-2549)": "원형 2핀 + 원형 접지핀(TIS 166-2549)"
    }[p.pins] || p.pins));
  }

  /* ---------------- shell ---------------- */
  function renderShell() {
    document.documentElement.lang = state.lang;
    $("appSubtitle").textContent = L("Plug · Voltage · Water · Safety", "플러그 · 전압 · 수돗물 · 안전");
    $("langBtn").textContent = state.lang === "ko" ? "EN" : "한";
    $("homeLabel").textContent = state.home;
    $("adTitle").textContent = L("Banner ad placement (test)", "배너 광고 자리 (테스트)");
    $("adSub").textContent = L("Fixed at the bottom · never covers results · no real ad requests", "하단 고정 · 결과를 가리지 않음 · 실제 광고 요청 없음");
    applyTheme();
    var tabs = [["countries", "🌍", L("Countries", "국가")], ["compare", "⇄", L("Compare", "비교")], ["kit", "🧳", L("Kit", "체크리스트")], ["saved", "★", L("Saved", "저장")]];
    $("bottomnav").innerHTML = tabs.map(function (t) {
      return '<button type="button" data-set="tab=' + t[0] + '" ' + (state.tab === t[0] ? 'aria-current="page"' : "") + '><span class="ico" aria-hidden="true">' + t[1] + "</span>" + t[2] + "</button>";
    }).join("");
  }

  /* ================================================================== *
   * COUNTRIES TAB
   * ================================================================== */
  function regionChipLabel(r) { return r === "all" ? L("All", "전체") : L(r, core.REGION_KO[r] || r); }
  function renderCountries() {
    if (state.detailIso) { renderDetail(); return; }
    var h = "";
    h += '<div class="search-row"><input id="searchInput" type="search" autocomplete="off" placeholder="' + esc(L("Search: Japan, 일본, JP…", "검색: 일본, Japan, JP…")) + '" value="' + esc(state.query) + '"></div>';
    h += '<div class="chips" role="tablist">' + ["all"].concat(core.REGIONS).map(function (r) {
      return '<button type="button" class="chip" data-set="region=' + esc(r) + '" aria-pressed="' + (state.region === r) + '">' + esc(regionChipLabel(r)) + "</button>";
    }).join("") + "</div>";

    var list = core.searchCountries(DATA, state.query, state.region);
    if (!state.query && state.region === "all" && state.recents.length) {
      var recs = state.recents.map(C).filter(Boolean);
      if (recs.length) {
        h += '<div class="row" style="margin:2px 0 10px"><span class="small muted" style="font-weight:700">' + L("Recent", "최근 본 국가") + "</span>" +
          recs.map(function (c) { return '<button type="button" class="chip small" data-act="open:' + c.iso2 + '">' + esc(countryName(c)) + "</button>"; }).join("") + "</div>";
      }
    }
    h += '<p class="small muted" style="margin:0 2px 8px">' + L(list.length + " countries & territories · tap water and emergency numbers shown", list.length + "개 국가·지역 · 수돗물·긴급번호 표시") + "</p>";
    h += '<div class="country-list" id="countryList">' + list.map(countryRowHtml).join("") + "</div>";
    if (!list.length) h += '<p class="muted">' + L("No country matches your search.", "검색 결과가 없습니다.") + "</p>";
    $("view").innerHTML = h;
  }
  function countryRowHtml(c) {
    var diff = core.timeDiffMinutes(new Date(), homeTz(), c.timezones[0]);
    var saved = state.saved.indexOf(c.iso2) !== -1;
    return '<div class="country-row" data-act="open:' + c.iso2 + '" role="button" tabindex="0">' +
      '<span class="code-badge">' + c.iso2 + '</span>' +
      '<span class="country-meta"><strong>' + esc(countryName(c)) + '</strong><span>Type ' + esc(c.plugs.join("/")) + " · " + esc(voltLabel(c)) + " · " + esc(tapLabel(c)) + "</span></span>" +
      '<span class="country-right">' + miniPlug(c.plugs) + '<span class="tz-mini">' + fmtDiff(diff) + "</span>" +
      '<button type="button" class="star-btn' + (saved ? " on" : "") + '" data-act="star:' + c.iso2 + '" aria-label="' + esc(L("Save country", "국가 저장")) + '">' + (saved ? "★" : "☆") + "</button></span></div>";
  }

  /* ---------------- country detail ---------------- */
  function fitVerdict(device, dest) {
    var f = core.deviceFit(device, dest);
    if (f.code === "switch") return { cls: "ok", en: "Adapter only — your 100–240 V switch-mode device works here", ko: "어댑터만 필요 — 100–240 V 스위치모드 기기는 그대로 사용", detailEn: "Check the plug type: " + (adapterBetweenHome(dest).needed ? "you need an adapter for " + dest.name + " (" + dest.plugs.join("/") + ")." : "your plug fits " + dest.name + " sockets."), detailKo: "플러그 확인: " + (adapterBetweenHome(dest).needed ? dest.nameKo + "(" + dest.plugs.join("/") + ")용 어댑터가 필요합니다." : "가지고 있는 플러그가 " + dest.nameKo + " 소켓에 맞습니다.") };
    if (f.code === "match") return { cls: "ok", en: "Adapter only (if the plug differs) — device voltage matches " + dest.name + " (" + dest.voltage.join("/") + " V)", ko: "어댑터만 필요(플러그가 다를 때) — 기기 전압이 " + dest.nameKo + "(" + dest.voltage.join("/") + " V)와 같음", detailEn: "No voltage converter needed.", detailKo: "전압 변환기는 필요 없습니다." };
    if (f.code === "converter") {
      var dirEn = f.direction === "stepdown" ? "step-down (" + dest.voltage.join("/") + " → " + device.voltage + " V) converter" : "step-up (" + dest.voltage.join("/") + " → " + device.voltage + " V) transformer";
      var dirKo = f.direction === "stepdown" ? "강압(" + dest.voltage.join("/") + " → " + device.voltage + " V) 변환기" : "승압(" + dest.voltage.join("/") + " → " + device.voltage + " V) 변압기";
      var hiEn = f.highPower ? " High-power device (≥1000 W): converters are bulky, hot and risky for hair dryers/heaters — consider a dual-voltage model or buying locally." : "";
      var hiKo = f.highPower ? " 고전력 기기(≥1000 W): 변환기는 크고 뜨거우며 드라이어·히터에는 위험 — 듀얼 전압 제품이나 현지 구매를 고려하세요." : "";
      return { cls: "bad", en: "Converter needed — " + dirEn, ko: "변환기 필요 — " + dirKo, detailEn: "Device " + esc(device.voltage) + " V ≠ " + dest.name + " " + dest.voltage.join("/") + " V." + hiEn, detailKo: "기기 " + esc(device.voltage) + " V ≠ " + dest.nameKo + " " + dest.voltage.join("/") + " V." + hiKo };
    }
    return null;
  }
  function adapterBetweenHome(dest) { return core.adapterBetween(homeCountry(), dest); }

  function renderDetail() {
    var c = C(state.detailIso);
    if (!c) { state.detailIso = null; renderCountries(); return; }
    var home = homeCountry();
    var ad = core.adapterBetween(home, c);
    var now = new Date();
    var diff = core.timeDiffMinutes(now, homeTz(), c.timezones[0]);
    var cw = core.goodCallWindow(now, homeTz(), c.timezones[0]);
    var saved = state.saved.indexOf(c.iso2) !== -1;
    var h = '<button type="button" class="back-btn" data-act="back">← ' + L("All countries", "국가 목록") + "</button>";

    /* header */
    h += '<div class="card"><div class="detail-head"><span class="code-badge">' + c.iso2 + '</span><div class="grow"><h2>' + esc(countryName(c)) + (c.nameLocal && state.lang === "en" ? ' <span class="muted small">' + esc(c.nameLocal) + "</span>" : (state.lang === "ko" && c.name !== c.nameKo ? ' <span class="muted small">' + esc(c.name) + "</span>" : "")) + '</h2><div class="sub">' + esc(L(c.region, core.REGION_KO[c.region] || c.region)) + " · " + c.iso2 + " · " + L("checked", "확인일") + " " + c.checked + '</div></div>' +
      '<button type="button" class="star-btn' + (saved ? " on" : "") + '" data-act="star:' + c.iso2 + '" aria-label="' + esc(L("Save country", "국가 저장")) + '">' + (saved ? "★" : "☆") + "</button></div>" +
      '<div class="row">' +
      '<button type="button" class="btn small primary" data-act="addcmp:' + c.iso2 + '">⇄ ' + L("Add to compare", "비교에 추가") + "</button>" +
      '<button type="button" class="btn small" data-act="safety:' + c.iso2 + '">🆘 ' + L("Emergency & safety card", "긴급·안전 카드") + "</button>" +
      '<button type="button" class="btn small" data-act="kitfor:' + c.iso2 + '">🧳 ' + L("Checklist for this trip", "이 여행 체크리스트") + "</button>" +
      "</div></div>";

    /* plug card */
    h += '<section class="card"><h2>' + L("Plug & socket", "플러그·소켓") + '</h2><div class="plug-grid">' + c.plugs.map(function (t) {
      var p = PLUGS.plugTypes[t] || {};
      return '<div class="plug-card"><div class="plug-big">' + plugSvg(t) + "</div><strong>" + esc(typeName(t)) + "</strong><span>" + (p.grounded ? L("Grounded", "접지 있음") : L("Not grounded", "접지 없음")) + " · " + L("max " + p.maxA + " A", "최대 " + p.maxA + " A") + "</span></div>";
    }).join("") + "</div>" +
      (c.plugNote ? '<p class="note">' + esc(c.plugNote) + "</p>" : "") +
      '<p class="note">' + (ad.needed
        ? L("Your " + home.name + " plug (Type " + ad.originTypes.join("/") + ") does not fit — bring a Type " + c.plugs.join("/") + " adapter.", home.nameKo + " 플러그(Type " + ad.originTypes.join("/") + ")는 맞지 않습니다 — Type " + c.plugs.join("/") + " 어댑터를 챙기세요.")
        : L("Your " + home.name + " plug (Type " + ad.compatible.join("/") + ") fits — no adapter needed.", home.nameKo + " 플러그(Type " + ad.compatible.join("/") + ")가 맞습니다 — 어댑터 불필요.")) + "</p></section>";

    /* voltage & frequency card */
    var vSame = home.voltage.join() === c.voltage.join();
    var fSame = home.frequency.join() === c.frequency.join();
    h += '<section class="card"><h2>' + L("Voltage & frequency", "전압·주파수") + '</h2><div class="kv-grid">' +
      '<div class="kv"><div class="k">' + L("Voltage", "전압") + '</div><div class="v">' + esc(voltLabel(c)) + "</div></div>" +
      '<div class="kv"><div class="k">' + L("Frequency", "주파수") + '</div><div class="v">' + esc(hzLabel(c)) + "</div></div>" +
      '<div class="kv"><div class="k">' + L("Home", "내 홈") + " · " + esc(state.lang === "ko" ? home.nameKo : home.name) + '</div><div class="v">' + esc(voltLabel(home)) + " <small>" + esc(hzLabel(home)) + "</small></div></div>" +
      '<div class="kv"><div class="k">' + L("Adapter", "어댑터") + '</div><div class="v" style="font-size:16px">' + (ad.needed ? '<span class="badge warn">' + L("Needed", "필요") + "</span>" : '<span class="badge ok">' + L("Not needed", "불필요") + "</span>") + "</div></div></div>" +
      '<div class="verdict ' + (vSame ? "ok" : "warn") + '">' + (vSame
        ? L("Voltage matches home — 100–240 V chargers need only the adapter (if any)", "전압이 홈과 같음 — 100–240 V 충전기는 어댑터만 있으면 OK")
        : L("Voltage differs from home (" + home.voltage.join("/") + " V → " + c.voltage.join("/") + " V): 100–240 V chargers are fine, single-voltage devices need a converter", "홈과 전압이 다름(" + home.voltage.join("/") + " V → " + c.voltage.join("/") + " V): 100–240 V 충전기는 괜찮지만 단일 전압 기기는 변환기가 필요")) + "</div>" +
      (!fSame ? '<p class="note">' + L("Frequency differs (" + home.frequency.join("/") + " Hz → " + c.frequency.join("/") + " Hz). Most chargers and electronics are unaffected; analog motors and mains clocks may run off-speed.", "주파수가 다름(" + home.frequency.join("/") + " Hz → " + c.frequency.join("/") + " Hz). 대부분의 충전기·전자기기는 영향 없음. 모터·전원시계는 속도가 달라질 수 있음.") + "</p>" : "") +
      '</section>';

    /* device fit tool */
    h += '<section class="card"><h2>' + L("Will my device work?", "내 기기 판정") + '</h2>' +
      '<p class="small muted" style="margin:0 0 8px">' + L("Read the label on your charger or appliance and type the voltage. 100–240 V (or 110–240 V) means switch-mode — adapter only.", "충전기·기기의 라벨을 보고 전압을 입력하세요. 100–240 V(또는 110–240 V)는 스위치모드 — 어댑터만 필요합니다.") + "</p>" +
      '<div class="grid3"><div class="field"><label>' + L("Voltage (V)", "전압 (V)") + '</label><input id="fitV" type="text" inputmode="decimal" placeholder="100-240" value="' + esc(state.fitInputs.v) + '"></div>' +
      '<div class="field"><label>' + L("Watts (W, optional)", "소비전력 W (선택)") + '</label><input id="fitW" type="text" inputmode="decimal" placeholder="1500" value="' + esc(state.fitInputs.w) + '"></div>' +
      '<div class="field"><label>' + L("Hz (optional)", "Hz (선택)") + '</label><input id="fitHz" type="text" inputmode="decimal" placeholder="60" value="' + esc(state.fitInputs.hz) + '"></div></div>' +
      '<div id="fitResult">' + fitResultHtml(c) + "</div></section>";

    /* tap water card */
    h += '<section class="card"><h2>' + L("Tap water", "수돗물") + "</h2>" +
      '<div class="row" style="margin-bottom:6px">' + tapBadge(c) + '<span class="small muted">' + L("Confidence", "신뢰 구분") + ": " + (c.tapWater.confidence === "official" ? L("official / health authority", "공식·보건기관") : L("compiled", "컴파일")) + "</span></div>" +
      '<p class="small" style="margin:4px 0">' + esc(c.tapWater.note) + "</p>" +
      '<p class="note">' + L("Source", "출처") + ": " + esc(c.tapWater.confidence === "official" ? DATA.meta.tapWaterSources.official.label : DATA.meta.tapWaterSources.compiled.label) + "</p></section>";

    /* emergency card */
    var ph = core.emergencyPhones(c.emergency);
    var phones = [["general", L("Emergency (all)", "통합 긴급")], ["police", L("Police", "경찰")], ["ambulance", L("Ambulance", "구급")], ["fire", L("Fire", "소방")]];
    h += '<section class="card"><h2>' + L("Emergency numbers", "긴급번호") + "</h2>" +
      '<div class="phone-grid">' + phones.map(function (p) {
        var n = ph[p[0]];
        if (!n) return "";
        return '<a class="phone-btn' + (p[0] === "general" ? " primary" : "") + '" href="tel:' + esc(String(n).split(" ")[0]) + '"><span class="k">' + esc(p[1]) + '</span><span class="v">' + esc(n) + "</span></a>";
      }).join("") + "</div>" +
      (ph.note ? '<p class="note">' + esc(ph.note) + "</p>" : "") +
      '<p class="note">' + L("Numbers can change or vary by region — confirm locally on arrival.", "번호는 변경되거나 지역별로 다를 수 있으니 도착 후 현지에서 확인하세요.") + "</p></section>";

    /* time difference card */
    h += '<section class="card"><h2>' + L("Time difference from home", "홈과의 시차") + "</h2>" +
      '<div class="time-row"><span class="place">' + esc(L("Home", "홈")) + " · " + esc(state.lang === "ko" ? home.nameKo : home.name) + " (" + esc(tzShort(homeTz())) + ')</span><span class="clock">' + core.formatTime(now, homeTz()) + "</span></div>" +
      c.timezones.map(function (tz, i) {
        var d = core.timeDiffMinutes(now, homeTz(), tz);
        return '<div class="time-row"><span class="place">' + esc((state.lang === "ko" ? c.nameKo : c.name) + (c.timezones.length > 1 ? " · " + tzShort(tz) : "") + " (" + tzShort(tz) + ')') + '</span><span class="clock">' + core.formatTime(now, tz) + ' <small class="muted" style="font-size:12px">' + fmtDiff(d) + "</small></span></div>";
      }).join("") +
      '<div class="verdict ' + (cw.level === "good" ? "ok" : (cw.level === "edge" ? "warn" : "bad")) + '">' + (cw.level === "good"
        ? L("Good time to call: it is daytime there (" + core.formatTime(now, c.timezones[0]) + ")", "통화하기 좋은 시간: 현지가 낮입니다 (" + core.formatTime(now, c.timezones[0]) + ")")
        : L("Off-hours there: it is " + core.formatTime(now, c.timezones[0]) + " local — consider messaging instead", "현지 기준 야간·이른 아침: " + core.formatTime(now, c.timezones[0]) + " — 메시지를 고려하세요")) + "<small>" + L("Time difference is calculated live from IANA time zones (DST included).", "시차는 IANA 시간대 기준으로 실시간 계산합니다(서머타임 반영).") + "</small></div></section>";

    /* sources + crosslinks */
    h += '<section class="card"><h2>' + L("Sources & links", "출처·링크") + '</h2>' +
      '<p class="note" style="margin-top:0">' + L("Data checked", "데이터 확인일") + " " + c.checked + " · " + L("Review due", "다음 점검") + " " + DATA.meta.reviewDue + "</p>" +
      '<div class="link-row">' + c.sources.map(function (s, i) { return '<a class="link-btn" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label.split("—")[0].split("(")[0].trim()) + "</a>"; }).join("") + "</div>" +
      '<div class="link-row">' +
      (c.iso2 === "KR" ? '<a class="link-btn" href="https://ones4u.github.io/korea-practical-guide/" target="_blank" rel="noopener">' + L("Korea practical guide →", "한국 실전 가이드 →") + "</a>" : "") +
      (c.iso2 === "JP" ? '<a class="link-btn" href="https://ones4u.github.io/japan-practical-guide/" target="_blank" rel="noopener">' + L("Japan practical guide →", "일본 실전 가이드 →") + "</a>" : "") +
      (c.iso2 === "TH" ? '<a class="link-btn" href="https://ones4u.github.io/thailand-practical-guide/" target="_blank" rel="noopener">' + L("Thailand practical guide →", "태국 실전 가이드 →") + "</a>" : "") +
      (c.region === "Europe" ? '<a class="link-btn" href="https://eurorailnotes.com/" target="_blank" rel="noopener">' + L("Europe rail guides →", "유럽 기차 가이드 →") + "</a>" : "") +
      '<a class="link-btn" href="https://ones4u.github.io/practical-travel-guide-app/" target="_blank" rel="noopener">Practical Travel Guide</a>' +
      '<a class="link-btn" href="https://ones4u.github.io/bagfit-app/" target="_blank" rel="noopener">BagFit</a>' +
      '<a class="link-btn" href="mailto:frise4u@gmail.com?subject=PlugReady%20data%20correction">' + L("Report a correction", "오류 신고") + "</a></div>" +
      '<p class="note">' + esc(L(DATA.meta.disclaimer.en, DATA.meta.disclaimer.ko)) + "</p></section>";

    $("view").innerHTML = h;
  }
  function fitResultHtml(c) {
    var inp = state.fitInputs;
    if (!String(inp.v || "").trim()) return '<p class="small muted">' + L("Type a voltage to see whether you need an adapter or a converter.", "전압을 입력하면 어댑터만으로 되는지 변환기가 필요한지 바로 판정합니다.") + "</p>";
    var r = fitVerdict({ voltage: inp.v, hz: inp.hz, watts: inp.w }, c);
    if (!r) return '<p class="badge bad">' + L("Enter a voltage like 120 or 100-240", "120 또는 100-240처럼 전압을 입력하세요") + "</p>";
    return '<div class="verdict ' + r.cls + '">' + esc(L(r.en, r.ko)) + "<small>" + esc(L(r.detailEn, r.detailKo)) + "</small></div>";
  }
  function updateFitResult() { var el = $("fitResult"); if (el) el.innerHTML = fitResultHtml(C(state.detailIso)); }

  /* ================================================================== *
   * COMPARE TAB
   * ================================================================== */
  function renderCompare() {
    var list = state.compare.map(C).filter(Boolean);
    var home = homeCountry();
    var now = new Date();
    var h = '<section class="card"><h2>' + L("Compare up to 4 countries", "최대 4개국 비교") + "</h2>";
    h += '<p class="small muted" style="margin:0 0 8px">' + L("Plugs, voltage, tap water, emergency numbers and time difference from your home country side by side. 2 countries are free — add up to 4 for multi-country trips.", "홈 국가와 플러그·전압·수돗물·긴급번호·시차를 나란히 비교합니다. 2개국은 무료, 최대 4개국까지 추가해 여러 나라 여행을 한눈에.") + "</p>";
    if (!list.length) {
      h += '<p class="muted">' + L("No countries yet — add one below.", "아직 국가가 없습니다 — 아래에서 추가하세요.") + "</p>";
    } else {
      h += '<div class="cmp-wrap"><table class="cmp-table"><thead><tr><th class="rowhead"></th>' + list.map(function (c) {
        return "<th>" + esc(countryName(c)) + (c.iso2 === state.home ? ' <span class="badge info">' + L("Home", "홈") + "</span>" : "") + ' <button type="button" class="cmp-remove" data-act="rmcmp:' + c.iso2 + '" aria-label="' + esc(L("Remove", "제거")) + '">×</button></th>';
      }).join("") + "</tr></thead><tbody>" +
        "<tr><th class=\"rowhead\">" + L("Plug", "플러그") + "</th>" + list.map(function (c) { return "<td>" + miniPlug(c.plugs) + " Type " + esc(c.plugs.join("/")) + "</td>"; }).join("") + "</tr>" +
        "<tr><th class=\"rowhead\">" + L("Voltage", "전압") + "</th>" + list.map(function (c) { return "<td>" + esc(voltLabel(c)) + " · " + esc(hzLabel(c)) + "</td>"; }).join("") + "</tr>" +
        "<tr><th class=\"rowhead\">" + L("Tap water", "수돗물") + "</th>" + list.map(function (c) { return "<td>" + tapBadge(c) + "</td>"; }).join("") + "</tr>" +
        "<tr><th class=\"rowhead\">" + L("Emergency", "긴급번호") + "</th>" + list.map(function (c) { var p = c.emergency; return "<td>" + esc(p.general || p.police || "—") + (p.police && p.police !== p.general ? ' <span class="muted tiny">P ' + esc(p.police) + "</span>" : "") + (p.ambulance && p.ambulance !== p.general ? ' <span class="muted tiny">A ' + esc(p.ambulance) + "</span>" : "") + "</td>"; }).join("") + "</tr>" +
        "<tr><th class=\"rowhead\">" + L("Time vs home", "홈 대비 시차") + "</th>" + list.map(function (c) { var d = core.timeDiffMinutes(now, homeTz(), c.timezones[0]); return "<td>" + fmtDiff(d) + ' <span class="muted tiny">' + core.formatTime(now, c.timezones[0]) + "</span></td>"; }).join("") + "</tr>" +
        "<tr><th class=\"rowhead\">" + L("Open", "상세") + "</th>" + list.map(function (c) { return '<td><button type="button" class="btn small" data-act="open:' + c.iso2 + '">' + L("Details", "보기") + "</button></td>"; }).join("") + "</tr>" +
        "</tbody></table></div>";
    }
    var remaining = DATA.countries.filter(function (c) { return state.compare.indexOf(c.iso2) === -1; });
    h += '<div class="add-cmp"><select id="cmpAdd" aria-label="' + esc(L("Add country", "국가 추가")) + '">' + remaining.map(function (c) {
      return '<option value="' + c.iso2 + '">' + esc(countryName(c)) + " (" + c.iso2 + ")</option>";
    }).join("") + '</select><button type="button" class="btn primary" data-act="addcmpSel"' + (state.compare.length >= 4 ? " disabled" : "") + ">＋ " + L("Add", "추가") + "</button></div>";
    if (state.compare.length >= 4) h += '<p class="note">' + L("Maximum 4 countries — remove one to add another.", "최대 4개국 — 다른 국가를 추가하려면 하나를 제거하세요.") + "</p>";
    h += "</section>";
    $("view").innerHTML = h;
  }
  function addCompare(iso) {
    if (!iso || !C(iso)) return;
    if (state.compare.indexOf(iso) !== -1) { toast(L("Already in the comparison", "이미 비교에 있습니다")); return; }
    if (state.compare.length >= 4) { toast(L("Maximum 4 countries", "최대 4개국까지 비교할 수 있습니다")); return; }
    state.compare.push(iso);
    lsSet("pr_compare", state.compare);
    toast(L(countryName(C(iso)) + " added to compare", countryName(C(iso)) + " 비교에 추가"));
  }

  /* ================================================================== *
   * KIT TAB
   * ================================================================== */
  function kitDest() { return C(state.kit.dest) || C(state.home === "JP" ? "KR" : "JP"); }
  function renderKit() {
    var home = homeCountry(), dest = kitDest();
    if (!dest) { $("view").innerHTML = '<p class="muted">No destination</p>'; return; }
    var items = core.buildChecklist(home, dest);
    var checks = state.kit.checks[dest.iso2] || {};
    var done = items.filter(function (it) { return checks[it.id]; }).length;
    var h = '<section class="card"><h2>' + L("Trip checklist", "여행 테크 체크리스트") + "</h2>" +
      '<div class="grid2"><div class="field"><label>' + L("From (home)", "출발지 (홈)") + '</label><select data-bind="kitHome">' + DATA.countries.map(function (c) { return '<option value="' + c.iso2 + '"' + (c.iso2 === state.home ? " selected" : "") + ">" + esc(countryName(c)) + "</option>"; }).join("") + "</select></div>" +
      '<div class="field"><label>' + L("To (destination)", "목적지") + '</label><select data-bind="kitDest">' + DATA.countries.map(function (c) { return '<option value="' + c.iso2 + '"' + (c.iso2 === dest.iso2 ? " selected" : "") + ">" + esc(countryName(c)) + "</option>"; }).join("") + "</select></div></div>" +
      '<div class="small muted">' + L("Checked", "체크") + " " + done + " / " + items.length + "</div>" +
      '<div class="progress"><i style="width:' + Math.round(items.length ? (done / items.length) * 100 : 0) + '%"></i></div>' +
      '<div>' + items.map(function (it) {
        var on = !!checks[it.id];
        return '<label class="check-item' + (on ? " done" : "") + '"><input type="checkbox" data-check="' + esc(it.id) + '"' + (on ? " checked" : "") + '><span class="ico" aria-hidden="true">' + it.icon + '</span><span class="txt">' + esc(L(it.en, it.ko)) + "</span></label>";
      }).join("") + "</div>" +
      '<p class="note">' + L("Generated automatically from the plug, voltage, tap water and emergency data for this route. Saved on this device only.", "이 경로의 플러그·전압·수돗물·긴급번호 데이터로 자동 생성됩니다. 이 기기에만 저장됩니다.") + "</p></section>";

    /* devices */
    h += '<section class="card"><h2>' + L("My devices (saved on this device)", "내 기기 (이 기기에 저장)") + "</h2>" +
      '<p class="small muted" style="margin:0 0 8px">' + L("Save the voltage from your device labels once. For ", "기기 라벨의 전압을 한 번 저장해 두세요. ") + esc(countryName(dest)) + L(" verdicts update instantly.", " 판정이 바로 바뀝니다.") + "</p>";
    if (state.kit.devices.length) {
      h += state.kit.devices.map(function (d) {
        var r = fitVerdict(d, dest);
        var cls = r ? r.cls : "warn";
        var label = r ? L(r.en, r.ko) : L("Check voltage", "전압 확인");
        return '<div class="device-card"><div class="meta"><strong>' + esc(d.name) + '</strong><span>' + esc(String(d.voltage) + " V" + (d.watts ? " · " + d.watts + " W" : "") + (d.hz ? " · " + d.hz + " Hz" : "")) + '</span><span><span class="badge ' + cls + '">' + esc(label) + '</span></span></div><button type="button" class="btn small danger" data-act="deldev:' + d.id + '">' + L("Delete", "삭제") + "</button></div>";
      }).join("");
    } else {
      h += '<p class="small muted">' + L("No devices yet — add your phone charger, hair dryer, laptop…", "저장된 기기가 없습니다 — 휴대폰 충전기, 드라이어, 노트북 등 추가") + "</p>";
    }
    h += '<div class="grid3"><div class="field"><label>' + L("Name", "이름") + '</label><input id="devName" type="text" maxlength="30" placeholder="' + esc(L("Hair dryer", "드라이어")) + '"></div>' +
      '<div class="field"><label>' + L("Voltage (V)", "전압 (V)") + '</label><input id="devV" type="text" inputmode="decimal" placeholder="120"></div>' +
      '<div class="field"><label>' + L("Watts (W)", "W") + '</label><input id="devW" type="text" inputmode="decimal" placeholder="1600"></div></div>' +
      '<button type="button" class="btn primary block" data-act="adddev">＋ ' + L("Save device", "기기 저장") + "</button></section>";

    h += '<p class="note" style="padding:0 4px">' + esc(L(DATA.meta.disclaimer.en, DATA.meta.disclaimer.ko)) + "</p>";
    $("view").innerHTML = h;
  }

  /* ================================================================== *
   * SAVED TAB
   * ================================================================== */
  function renderSaved() {
    var savedList = state.saved.map(C).filter(Boolean);
    var h = '<section class="card"><h2>' + L("Saved countries", "저장한 국가") + "</h2>";
    if (!savedList.length) h += '<p class="small muted">' + L("Tap ☆ on a country to save it here for quick access before your trip.", "국가 옆 ☆을 누르면 여기에 저장되어 출발 전 빠르게 볼 수 있습니다.") + "</p>";
    h += savedList.map(function (c) {
      var ad = core.adapterBetween(homeCountry(), c);
      return '<div class="country-row" data-act="open:' + c.iso2 + '" role="button" tabindex="0"><span class="code-badge">' + c.iso2 + '</span><span class="country-meta"><strong>' + esc(countryName(c)) + '</strong><span>Type ' + esc(c.plugs.join("/")) + " · " + esc(voltLabel(c)) + " · " + (ad.needed ? L("adapter needed", "어댑터 필요") : L("no adapter", "어댑터 불필요")) + "</span></span>" + miniPlug(c.plugs) + '<button type="button" class="star-btn on" data-act="star:' + c.iso2 + '" aria-label="' + esc(L("Remove", "해제")) + '">★</button></div>';
    }).join("") + "</section>";

    h += '<section class="card"><h2>' + L("About & privacy", "정보·개인정보") + "</h2>" +
      '<p class="small">' + L("All saved countries, checklists, devices and preferences stay in this browser (localStorage). No account, no server, no analytics. This web test edition shows ad placement previews only — the Android app will use Google AdMob (banner, limited interstitial, adult-only) and may process a device advertising ID as described in the privacy policy.",
        "저장한 국가·체크리스트·기기·설정은 이 브라우저(localStorage)에만 저장됩니다. 계정·서버·분석 도구 없음. 이 웹 테스트판은 광고 자리 미리보기만 있으며, Android 앱에서는 Google AdMob(배너·제한적 전면)을 사용하고 개인정보처리방침에 명시된 대로 기기 광고 ID를 처리할 수 있습니다.") + "</p>" +
      '<div class="link-row"><a class="link-btn" href="privacy.html">' + L("Privacy policy", "개인정보처리방침") + '</a><a class="link-btn" href="https://ones4u.github.io/bagfit-app/">BagFit</a><a class="link-btn" href="https://ones4u.github.io/practical-travel-guide-app/">Practical Travel Guide</a><a class="link-btn" href="https://ones4u.github.io/sizeswitch-app/">SizeSwitch</a><a class="link-btn" href="https://ones4u.github.io/global-calc-pro/">Global Calc Pro</a><a class="link-btn" href="https://eurorailnotes.com/">Euro Rail Notes</a></div>' +
      '<p class="note">' + L("Sources", "출처") + ': <a href="' + esc(DATA.meta.sources[0].url) + '" target="_blank" rel="noopener">IEC World Plugs</a> · <a href="' + esc(DATA.meta.sources[1].url) + '" target="_blank" rel="noopener">WorldStandards.eu</a> · <a href="' + esc(DATA.meta.sources[2].url) + '" target="_blank" rel="noopener">PlugVerdict (CC BY 4.0)</a> · <a href="' + esc(DATA.meta.tapWaterSources.official.url) + '" target="_blank" rel="noopener">CDC Yellow Book</a> · <a href="' + esc(DATA.meta.emergencySources[0].url) + '" target="_blank" rel="noopener">EmergencyNumbersAPI</a> · ' + L("checked", "확인일") + " " + DATA.meta.checked + "</p>" +
      '<p class="note">' + esc(L(DATA.meta.disclaimer.en, DATA.meta.disclaimer.ko)) + "</p>" +
      '<div class="row"><button type="button" class="btn danger small" data-act="reset:all">' + L("Reset saved data", "저장 데이터 초기화") + '</button><span class="tiny muted">PlugReady web test v1.0.0 · ' + DATA.countries.length + L(" countries", "개국") + "</span></div></section>";
    $("view").innerHTML = h;
  }

  /* ================================================================== *
   * MODALS (interstitial ad simulation, safety card, home picker)
   * ================================================================== */
  function renderModal() {
    var root = $("modalRoot");
    if (!state.modal) { root.innerHTML = ""; return; }
    var m = state.modal, h = "";
    if (m.type === "interstitial") {
      h = '<div class="modal-overlay" role="dialog" aria-modal="true" aria-label="' + esc(L("Interstitial ad (test placement)", "전면 광고 (테스트 자리)")) + '"><div class="modal-card">' +
        '<span class="modal-tag">AD · ' + L("TEST PLACEMENT", "테스트 자리") + "</span>" +
        '<h2>' + L("Interstitial ad preview", "전면 광고 미리보기") + "</h2>" +
        '<div class="modal-ad"><strong>' + L("Full-screen interstitial would show here", "여기에 전면 광고가 표시됩니다") + "</strong><span>" + L("Simulated: 5th country detail view · every 5 views · 180 s cooldown · once per session. Never shown over emergency or safety cards.", "시뮬레이션: 국가 상세 5번째 열람 · 5회마다 · 180초 쿨다운 · 세션당 1회. 긴급·안전 카드 위에는 절대 표시하지 않습니다.") + "</span><span>" + L("No real ad request is made in this web test edition.", "웹 테스트판에서는 실제 광고 요청을 하지 않습니다.") + "</span></div>" +
        '<button type="button" class="btn primary block" data-act="modalClose">' + L("Close and continue", "닫고 계속") + "</button></div></div>";
    } else if (m.type === "safety") {
      var c = C(m.iso); if (!c) { state.modal = null; root.innerHTML = ""; return; }
      var ph = core.emergencyPhones(c.emergency);
      var rows = [["general", L("Emergency (all)", "통합 긴급")], ["police", L("Police", "경찰")], ["ambulance", L("Ambulance", "구급")], ["fire", L("Fire", "소방")]];
      h = '<div class="modal-overlay" role="dialog" aria-modal="true" aria-label="' + esc(L("Emergency & safety card", "긴급·안전 카드")) + '"><div class="modal-card sheet">' +
        '<span class="modal-tag">' + L("SAFETY CARD · NO ADS", "안전 카드 · 광고 없음") + "</span>" +
        '<h2>🆘 ' + esc(countryName(c)) + " — " + L("Emergency & safety", "긴급·안전") + "</h2>" +
        '<div class="phone-grid">' + rows.map(function (p) { var n = ph[p[0]]; if (!n) return ""; return '<a class="phone-btn' + (p[0] === "general" ? " primary" : "") + '" href="tel:' + esc(String(n).split(" ")[0]) + '"><span class="k">' + esc(p[1]) + '</span><span class="v">' + esc(n) + "</span></a>"; }).join("") + "</div>" +
        (ph.note ? '<p class="note">' + esc(ph.note) + "</p>" : "") +
        '<p class="note">' + tapLabel(c) + " · " + esc(voltLabel(c)) + " · Type " + esc(c.plugs.join("/")) + " · " + L("This safety card never shows an ad.", "이 안전 카드에는 어떤 광고도 표시되지 않습니다.") + "</p>" +
        '<button type="button" class="btn primary block" data-act="modalClose">' + L("Close", "닫기") + "</button></div></div>";
    } else if (m.type === "home") {
      h = '<div class="modal-overlay" role="dialog" aria-modal="true" aria-label="' + esc(L("Choose home country", "홈 국가 선택")) + '"><div class="modal-card">' +
        '<h2>🏠 ' + L("Home country", "홈 국가") + "</h2>" +
        '<p>' + L("Used as the starting point for adapter, voltage and time-difference comparisons.", "어댑터·전압·시차 비교의 기준 국가입니다.") + "</p>" +
        '<div class="field"><select id="homeSelect">' + DATA.countries.map(function (c) { return '<option value="' + c.iso2 + '"' + (c.iso2 === state.home ? " selected" : "") + ">" + esc(countryName(c)) + " (" + c.iso2 + ")</option>"; }).join("") + "</select></div>" +
        '<div class="row"><button type="button" class="btn primary grow" data-act="saveHome">' + L("Save", "저장") + '</button><button type="button" class="btn" data-act="modalClose">' + L("Cancel", "취소") + "</button></div></div></div>";
    }
    root.innerHTML = h;
  }

  /* ---------------- data mutations ---------------- */
  function addRecent(iso) {
    state.recents = state.recents.filter(function (x) { return x !== iso; });
    state.recents.unshift(iso);
    state.recents = state.recents.slice(0, 5);
    lsSet("pr_recents", state.recents);
  }
  function toggleStar(iso) {
    var i = state.saved.indexOf(iso);
    if (i === -1) { state.saved.unshift(iso); toast(L("Saved " + countryName(C(iso)), countryName(C(iso)) + " 저장됨")); }
    else { state.saved.splice(i, 1); toast(L("Removed from saved", "저장 해제")); }
    lsSet("pr_saved", state.saved);
    render();
  }
  function openDetail(iso, opts) {
    if (!C(iso)) return;
    opts = opts || {};
    state.tab = "countries";
    state.detailIso = iso;
    addRecent(iso);
    if (!opts.safety) {
      state.detailViews += 1;
      // limited interstitial: 5th detail view, every 5 views, 180 s minimum interval, never over safety
      if (state.detailViews % 5 === 0 && Date.now() - state.lastInterstitial >= 180000) {
        state.lastInterstitial = Date.now();
        state.modal = { type: "interstitial" };
      }
    }
    render();
  }
  function openSafety(iso) {
    if (!C(iso)) return;
    state.modal = { type: "safety", iso: iso };
    renderModal();
  }

  /* ---------------- render ---------------- */
  function render() {
    renderShell();
    if (state.tab === "countries") renderCountries();
    else if (state.tab === "compare") renderCompare();
    else if (state.tab === "kit") renderKit();
    else renderSaved();
    renderModal();
    window.scrollTo(0, 0);
  }
  function refreshCurrent() {
    if (state.tab === "countries" && state.detailIso) renderDetail();
    else if (state.tab === "kit") renderKit();
  }

  /* ---------------- events ---------------- */
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-act],[data-set]");
    if (!el) return;
    var act = el.getAttribute("data-act");
    if (act) {
      if (act === "back") { state.detailIso = null; state.fitInputs = { v: "", hz: "", w: "" }; render(); return; }
      if (act === "modalClose") { state.modal = null; renderModal(); return; }
      if (act === "saveHome") {
        var sel = $("homeSelect"); if (sel && C(sel.value)) { state.home = sel.value; lsSet("pr_home", state.home); }
        state.modal = null; render(); toast(L("Home country set to " + countryName(homeCountry()), "홈 국가를 " + countryName(homeCountry()) + "(으)로 설정")); return;
      }
      if (act.indexOf("open:") === 0) { openDetail(act.split(":")[1]); return; }
      if (act.indexOf("star:") === 0) { toggleStar(act.split(":")[1]); return; }
      if (act.indexOf("safety:") === 0) { openSafety(act.split(":")[1]); return; }
      if (act.indexOf("kitfor:") === 0) {
        state.kit.dest = act.split(":")[1]; lsSet("pr_kit", state.kit); state.tab = "kit"; state.detailIso = null; render(); return;
      }
      if (act.indexOf("addcmp:") === 0) { addCompare(act.split(":")[1]); render(); return; }
      if (act === "addcmpSel") { var s = $("cmpAdd"); if (s) { addCompare(s.value); } render(); return; }
      if (act.indexOf("rmcmp:") === 0) { var iso = act.split(":")[1]; state.compare = state.compare.filter(function (x) { return x !== iso; }); lsSet("pr_compare", state.compare); render(); return; }
      if (act === "adddev") {
        var name = ($("devName").value || "").trim() || L("My device", "내 기기");
        var v = ($("devV").value || "").trim();
        if (!v) { toast(L("Enter the voltage from the label (e.g. 120 or 100-240)", "라벨의 전압을 입력하세요 (예: 120 또는 100-240)")); return; }
        state.kit.devices.push({ id: uid(), name: name, voltage: v, watts: ($("devW").value || "").trim(), hz: "" });
        lsSet("pr_kit", state.kit);
        toast(L("Device saved on this device", "기기를 이 기기에 저장했습니다")); render(); return;
      }
      if (act.indexOf("deldev:") === 0) { var id = act.split(":")[1]; state.kit.devices = state.kit.devices.filter(function (d) { return d.id !== id; }); lsSet("pr_kit", state.kit); render(); return; }
      if (act === "reset:all") {
        if (window.confirm(L("Delete all saved countries, checklists, devices and recents from this device?", "이 기기에서 저장한 국가·체크리스트·기기·최근 기록을 모두 삭제할까요?"))) {
          state.saved = []; state.recents = []; state.compare = defaultCompare(state.home);
          state.kit = { dest: state.home === "JP" ? "KR" : "JP", checks: {}, devices: [] };
          lsSet("pr_saved", state.saved); lsSet("pr_recents", state.recents); lsSet("pr_compare", state.compare); lsSet("pr_kit", state.kit);
          toast(L("Saved data cleared", "저장 데이터를 지웠습니다")); render();
        }
        return;
      }
    }
    var set = el.getAttribute("data-set");
    if (set) {
      var kv = set.split("="), key = kv[0], val = kv.slice(1).join("=");
      if (key === "tab") { state.tab = val; state.detailIso = null; }
      else if (key === "region") state.region = val;
      render();
    }
  });

  document.addEventListener("input", function (ev) {
    var el = ev.target;
    if (el.id === "searchInput") { state.query = el.value; var pos = el.selectionStart; renderCountries(); var inp = $("searchInput"); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (e) {} } return; }
    if (el.id === "fitV") { state.fitInputs.v = el.value; updateFitResult(); return; }
    if (el.id === "fitW") { state.fitInputs.w = el.value; updateFitResult(); return; }
    if (el.id === "fitHz") { state.fitInputs.hz = el.value; updateFitResult(); return; }
  });
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    if (el.getAttribute && el.getAttribute("data-bind") === "kitHome") { state.home = el.value; lsSet("pr_home", state.home); render(); return; }
    if (el.getAttribute && el.getAttribute("data-bind") === "kitDest") { state.kit.dest = el.value; lsSet("pr_kit", state.kit); render(); return; }
    var chk = el.getAttribute && el.getAttribute("data-check");
    if (chk) {
      var dest = kitDest().iso2;
      if (!state.kit.checks[dest]) state.kit.checks[dest] = {};
      if (el.checked) state.kit.checks[dest][chk] = true; else delete state.kit.checks[dest][chk];
      lsSet("pr_kit", state.kit);
      renderKit(); return;
    }
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" && ev.target && ev.target.id === "searchInput") { ev.preventDefault(); }
    if (ev.key === "Enter" && ev.target && ev.target.classList && ev.target.classList.contains("country-row")) { ev.preventDefault(); }
  });

  $("langBtn").addEventListener("click", function () { state.lang = state.lang === "ko" ? "en" : "ko"; lsSet("pr_lang", state.lang); render(); });
  $("themeBtn").addEventListener("click", function () {
    state.theme = state.theme === "system" ? "light" : (state.theme === "light" ? "dark" : "system");
    lsSet("pr_theme", state.theme); applyTheme(); toast(L("Theme: " + state.theme, "테마: " + ({ system: "시스템", light: "밝게", dark: "어둡게" })[state.theme]));
  });
  $("homeBtn").addEventListener("click", function () { state.modal = { type: "home" }; renderModal(); });

  /* ---------------- boot ---------------- */
  function boot(countries, plugs) {
    DATA = countries; PLUGS = plugs;
    if (state.compare.length > 4) state.compare = state.compare.slice(0, 4);
    state.compare = state.compare.filter(function (x) { return !!C(x); });
    if (!state.compare.length) state.compare = defaultCompare(state.home);
    if (!C(state.home)) state.home = "KR";
    if (!C(state.kit.dest)) state.kit.dest = state.home === "JP" ? "KR" : "JP";
    window.__plugReadyReady = true;
    render();
  }
  function loadData() {
    if (window.__PLUG_DETAILS_DATA__) { boot(window.__PLUG_DETAILS_DATA__.countries, window.__PLUG_DETAILS_DATA__.plugTypes); return; }
    Promise.all([
      fetch("data/countries.json").then(function (r) { return r.json(); }),
      fetch("data/plug-types.json").then(function (r) { return r.json(); })
    ]).then(function (arr) { boot(arr[0], arr[1]); }).catch(function () {
      $("view").innerHTML = '<section class="card"><h2>PlugReady</h2><p class="muted">' + L("Could not load the bundled country data.", "번들 국가 데이터를 불러오지 못했습니다.") + "</p></section>";
    });
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* offline cache optional */ }); });
  }
  loadData();
})();
