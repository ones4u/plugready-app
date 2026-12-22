/* PlugReady — core engine (no dependencies; works in browser + Node)
 * Data: www/data/countries.json (198 countries, checked 2026-12-22) + plug-types.json (15 types + SVG).
 * Time differences are computed at runtime from IANA time zones via Intl (DST aware, no stored offsets).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PlugCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var REGIONS = ["Europe", "Asia", "Middle East", "Africa", "N. America", "S. America", "Oceania"];
  var REGION_KO = {
    "Europe": "유럽", "Asia": "아시아", "Middle East": "중동", "Africa": "아프리카",
    "N. America": "북·중미", "S. America": "남미", "Oceania": "오세아니아"
  };
  var TAP_LABEL = {
    safe: { en: "Safe to drink", ko: "음용 가능", cls: "ok" },
    advisory: { en: "Use caution", ko: "주의", cls: "warn" },
    unsafe: { en: "Not for drinking", ko: "음용 불가", cls: "bad" },
    unknown: { en: "Check locally", ko: "확인 필요", cls: "info" }
  };

  /* ---------------- lookups ---------------- */
  function indexCountries(data) {
    var map = {};
    var list = (data && data.countries) || [];
    for (var i = 0; i < list.length; i++) map[list[i].iso2] = list[i];
    return map;
  }
  function getCountry(data, iso) {
    if (!data || !iso) return null;
    var code = String(iso).toUpperCase();
    var list = data.countries || [];
    for (var i = 0; i < list.length; i++) if (list[i].iso2 === code) return list[i];
    return null;
  }
  function searchCountries(data, query, region) {
    var q = String(query == null ? "" : query).trim().toLowerCase();
    var out = [];
    var list = (data && data.countries) || [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (region && region !== "all" && c.region !== region) continue;
      if (!q) { out.push(c); continue; }
      var hay = [c.name, c.nameKo, c.iso2, c.nameLocal || "", c.region, (c.plugs || []).join("")].join(" ").toLowerCase();
      if (hay.indexOf(q) !== -1) out.push(c);
    }
    return out;
  }

  /* ---------------- plug compatibility ---------------- */
  /* Does a socket of `socketType` physically accept a plug of `plugType`?
   * Strict subset: same type, plus well-known mating pairs (Europlug C into E/F/K/L/J/N/O, A/B into O). */
  function socketAccepts(socketType, plugType) {
    if (!socketType || !plugType) return false;
    if (socketType === plugType) return true;
    if (plugType === "C" && /^[EFKLJNO]$/.test(socketType)) return true; // 4 mm Europlug fits these sockets
    if ((plugType === "A" || plugType === "B") && socketType === "O") return true; // Thai hybrid socket
    if (plugType === "A" && socketType === "B") return true; // Type A plug fits Type B socket
    return false;
  }
  function adapterBetween(origin, dest) {
    if (!origin || !dest) return null;
    var originPlugs = origin.plugs || [], destSockets = dest.plugs || [];
    var compatible = [], needsAdapter = [];
    for (var i = 0; i < originPlugs.length; i++) {
      var p = originPlugs[i], ok = false;
      for (var j = 0; j < destSockets.length; j++) if (socketAccepts(destSockets[j], p)) { ok = true; break; }
      if (ok) compatible.push(p); else needsAdapter.push(p);
    }
    return {
      needed: needsAdapter.length > 0,
      compatible: compatible,
      needsAdapter: needsAdapter,
      destTypes: destSockets.slice(),
      originTypes: originPlugs.slice()
    };
  }

  /* ---------------- voltage / frequency device fit ---------------- */
  function parseVoltageRange(v) {
    if (v == null) return null;
    var s = String(v).trim().replace(/[–—~]/g, "-").replace(/\s+/g, "");
    if (!s) return null;
    var m = s.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
    if (m) {
      var a = parseFloat(m[1]), b = parseFloat(m[2]);
      return { min: Math.min(a, b), max: Math.max(a, b), isRange: true, single: null };
    }
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return { min: n, max: n, isRange: false, single: n };
  }
  /* input: {voltage: "100-240" | "120", hz: 60 (optional), watts: 1500 (optional)}, dest country record */
  function deviceFit(device, dest) {
    device = device || {};
    var range = parseVoltageRange(device.voltage);
    var res = { code: "unknown", highPower: false, frequencyMismatch: false, detail: null, voltage: null };
    if (!dest || !range) return res;
    var destV = dest.voltage || [];
    var destHz = dest.frequency || [];
    var volts = destV.length ? destV : [230];
    var lo = Math.min.apply(null, volts), hi = Math.max.apply(null, volts);
    var watts = parseFloat(device.watts);
    res.highPower = isFinite(watts) && watts >= 1000;
    if (device.hz != null && String(device.hz).trim() !== "" && destHz.length) {
      var hz = parseFloat(device.hz);
      if (isFinite(hz) && destHz.indexOf(hz) === -1) res.frequencyMismatch = true;
    }
    res.voltage = { min: range.min, max: range.max, destMin: lo, destMax: hi };

    if (range.min >= 100 && range.max >= 220 && range.min <= 130) {
      res.code = "switch"; // 100–240 V switch-mode power supply
      return res;
    }
    // Single-voltage or narrow-range device: does the destination supply fall inside its range (±5 %)?
    var tol = 0.05;
    var destFits = range.max * (1 + tol) >= lo && range.min * (1 - tol) <= hi;
    if (destFits) { res.code = "match"; return res; }
    res.code = "converter";
    res.direction = hi > range.max ? "stepdown" : "stepup"; // dest higher than device → step-down converter (230→110)
    return res;
  }

  /* ---------------- IANA time zones (Intl) ---------------- */
  function isValidZone(tz) {
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date()); return true; } catch (e) { return false; }
  }
  function tzParts(date, tz) {
    var dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    });
    var parts = dtf.formatToParts(date), o = {};
    for (var i = 0; i < parts.length; i++) if (parts[i].type !== "literal") o[parts[i].type] = parts[i].value;
    return {
      year: parseInt(o.year, 10), month: parseInt(o.month, 10), day: parseInt(o.day, 10),
      hour: parseInt(o.hour, 10) % 24, minute: parseInt(o.minute, 10), second: parseInt(o.second, 10)
    };
  }
  function getOffsetMinutes(date, tz) {
    var p = tzParts(date, tz);
    var asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    var base = Math.floor(date.getTime() / 1000) * 1000;
    return Math.round((asUTC - base) / 60000);
  }
  function timeDiffMinutes(date, homeTz, destTz) {
    return getOffsetMinutes(date, destTz) - getOffsetMinutes(date, homeTz);
  }
  function formatOffset(mins) {
    var sign = mins >= 0 ? "+" : "-";
    var a = Math.abs(mins);
    var h = Math.floor(a / 60), m = a % 60;
    return sign + h + (m ? ":" + (m < 10 ? "0" : "") + m : "");
  }
  function formatTime(date, tz) {
    var p = tzParts(date, tz);
    return (p.hour < 10 ? "0" : "") + p.hour + ":" + (p.minute < 10 ? "0" : "") + p.minute;
  }
  function formatDate(date, tz, lang) {
    try {
      return new Intl.DateTimeFormat(lang === "ko" ? "ko-KR" : "en-GB", { timeZone: tz, month: "short", day: "numeric", weekday: "short" }).format(date);
    } catch (e) { return ""; }
  }
  function goodCallWindow(date, homeTz, destTz) {
    var p = tzParts(date, destTz);
    var h = p.hour + p.minute / 60;
    var level = (h >= 8 && h < 22) ? "good" : (h >= 7 && h < 23 ? "edge" : "late");
    return { level: level, destHour: p.hour };
  }

  /* ---------------- tap water / emergency ---------------- */
  function tapInfo(status) { return TAP_LABEL[status] || TAP_LABEL.unknown; }
  function emergencyList(emergency) {
    var e = emergency || {};
    var rows = [];
    if (e.general) rows.push({ kind: "general", number: String(e.general) });
    if (e.police) rows.push({ kind: "police", number: String(e.police) });
    if (e.ambulance) rows.push({ kind: "ambulance", number: String(e.ambulance) });
    if (e.fire) rows.push({ kind: "fire", number: String(e.fire) });
    return rows;
  }
  function emergencyPhones(emergency) {
    var e = emergency || {};
    return {
      police: e.police || null, ambulance: e.ambulance || null,
      fire: e.fire || null, general: e.general || null, note: e.note || null
    };
  }

  /* ---------------- checklist generator ---------------- */
  function buildChecklist(origin, dest) {
    if (!origin || !dest) return [];
    var items = [];
    var ad = adapterBetween(origin, dest);
    var fit = deviceFit({ voltage: "100-240" }, dest); // switch-mode baseline
    if (ad.needed) {
      items.push({
        id: "adapter",
        icon: "🔌",
        en: "Bring a travel adapter: " + origin.name + " plug (" + ad.originTypes.join("/") + ") → " + dest.name + " socket (" + ad.destTypes.join("/") + ")",
        ko: "여행용 어댑터 챙기기: " + origin.nameKo + " 플러그(" + ad.originTypes.join("/") + ") → " + dest.nameKo + " 소켓(" + ad.destTypes.join("/") + ")"
      });
    } else {
      items.push({
        id: "adapter",
        icon: "🔌",
        en: "No plug adapter needed — " + dest.name + " sockets accept your " + origin.name + " plug (" + ad.compatible.join("/") + ")",
        ko: "어댑터 불필요 — " + dest.nameKo + " 소켓이 " + origin.nameKo + " 플러그(" + ad.compatible.join("/") + ")를 받습니다"
      });
    }
    var vDiff = true;
    for (var i = 0; i < origin.voltage.length; i++) if (dest.voltage.indexOf(origin.voltage[i]) !== -1) vDiff = false;
    if (vDiff || origin.frequency.join() !== dest.frequency.join()) {
      items.push({
        id: "voltage",
        icon: "⚡",
        en: "Check device labels: 100–240 V chargers only need the adapter; single-voltage hair dryers, irons and heaters may need a converter (or buy locally)",
        ko: "기기 라벨 확인: 100–240 V 충전기는 어댑터만으로 OK, 단일 전압 드라이어·다리미·히터는 변환기가 필요할 수 있음(현지 구매도 고려)"
      });
    } else {
      items.push({
        id: "voltage",
        icon: "⚡",
        en: "Voltage is the same as at home (" + dest.voltage.join("/") + " V) — 100–240 V chargers need only the adapter",
        ko: "전압이 집과 같음(" + dest.voltage.join("/") + " V) — 100–240 V 충전기는 어댑터만 있으면 됩니다"
      });
    }
    if (dest.tapWater.status === "unsafe") {
      items.push({ id: "water", icon: "💧", en: "Tap water is not for drinking — buy bottled water or bring a filter bottle (also for ice and brushing teeth)", ko: "수돗물 음용 불가 — 생수 구매 또는 필터 물병 준비(얼음·양치도 생수)" });
    } else if (dest.tapWater.status === "advisory") {
      items.push({ id: "water", icon: "💧", en: "Tap water: use bottled or filtered water outside main cities", ko: "수돗물: 주요 도시 밖에서는 생수·정수 물을 권장" });
    } else if (dest.tapWater.status === "safe") {
      items.push({ id: "water", icon: "💧", en: "Tap water is generally safe — take a refillable bottle", ko: "수돗물 음용 가능 — 재사용 물병 챙기기" });
    } else {
      items.push({ id: "water", icon: "💧", en: "Tap water guidance is uncertain — bottled water is the safe default", ko: "수돗물 정보 불확실 — 생수를 기본으로 준비" });
    }
    items.push({ id: "powerbank", icon: "🔋", en: "Power bank in carry-on only (≤100 Wh, max 2 per person)", ko: "보조배터리는 기내 반입만(100 Wh 이하, 1인 2개)" });
    items.push({ id: "liquids", icon: "🧴", en: "Carry-on liquids: containers ≤100 ml in a 1 L clear bag", ko: "기내 액체류: 100 ml 이하 용기, 1 L 투명 지퍼백" });
    var gen = dest.emergency.general || dest.emergency.police || dest.emergency.ambulance || dest.emergency.fire;
    items.push({ id: "emergency", icon: "🆘", en: "Save the emergency number: " + (gen || "check locally"), ko: "긴급번호 저장: " + (gen || "현지 확인") });
    items.push({ id: "docs", icon: "🛂", en: "Offline copies of passport, visa, bookings and insurance", ko: "여권·비자·예약·보험 오프라인 사본" });
    items.push({ id: "esim", icon: "📶", en: "Plan data: eSIM or roaming before you fly", ko: "통신 준비: 출발 전 eSIM 또는 로밍 확인" });
    return items;
  }

  /* ---------------- dataset validation (used by tests) ---------------- */
  function validateDataset(data, plugTypesFile) {
    var errors = [];
    if (!data || !data.countries) return { ok: false, errors: ["missing countries"] };
    var seen = {};
    var types = (plugTypesFile && plugTypesFile.plugTypes) || {};
    for (var i = 0; i < data.countries.length; i++) {
      var c = data.countries[i];
      if (!c.iso2 || !/^[A-Z]{2}$/.test(c.iso2)) errors.push("bad iso2: " + c.iso2);
      if (seen[c.iso2]) errors.push("duplicate iso2: " + c.iso2);
      seen[c.iso2] = true;
      if (!c.name || !c.nameKo) errors.push(c.iso2 + ": missing name");
      if (REGIONS.indexOf(c.region) === -1) errors.push(c.iso2 + ": bad region " + c.region);
      if (!c.plugs || !c.plugs.length) errors.push(c.iso2 + ": no plugs");
      for (var j = 0; j < (c.plugs || []).length; j++) if (!types[c.plugs[j]]) errors.push(c.iso2 + ": unknown plug " + c.plugs[j]);
      if (!c.voltage || !c.voltage.length) errors.push(c.iso2 + ": no voltage");
      if (!c.frequency || !c.frequency.length) errors.push(c.iso2 + ": no frequency");
      if (!c.timezones || !c.timezones.length) errors.push(c.iso2 + ": no timezone");
      for (var k = 0; k < (c.timezones || []).length; k++) if (!isValidZone(c.timezones[k])) errors.push(c.iso2 + ": invalid tz " + c.timezones[k]);
      if (!c.tapWater || !c.tapWater.status) errors.push(c.iso2 + ": no tapWater");
      if (!c.emergency || !(c.emergency.general || c.emergency.police || c.emergency.ambulance || c.emergency.fire)) errors.push(c.iso2 + ": no emergency number");
      if (c.checked !== "2026-12-22") errors.push(c.iso2 + ": checked date");
      if (!c.sources || c.sources.length < 2) errors.push(c.iso2 + ": sources");
    }
    var svgs = (plugTypesFile && plugTypesFile.svg) || {};
    for (var t = 0; t < 15; t++) {
      var letter = "ABCDEFGHIJKLMNO".charAt(t);
      if (!types[letter]) errors.push("missing plug type " + letter);
      if (!svgs[letter]) errors.push("missing SVG " + letter);
      else if (svgs[letter].indexOf('viewBox="0 0 64 64"') === -1 || svgs[letter].indexOf("currentColor") === -1) errors.push("bad SVG " + letter);
    }
    return { ok: errors.length === 0, errors: errors };
  }

  return {
    REGIONS: REGIONS,
    REGION_KO: REGION_KO,
    TAP_LABEL: TAP_LABEL,
    indexCountries: indexCountries,
    getCountry: getCountry,
    searchCountries: searchCountries,
    socketAccepts: socketAccepts,
    adapterBetween: adapterBetween,
    parseVoltageRange: parseVoltageRange,
    deviceFit: deviceFit,
    isValidZone: isValidZone,
    getOffsetMinutes: getOffsetMinutes,
    timeDiffMinutes: timeDiffMinutes,
    formatOffset: formatOffset,
    formatTime: formatTime,
    formatDate: formatDate,
    goodCallWindow: goodCallWindow,
    tapInfo: tapInfo,
    emergencyList: emergencyList,
    emergencyPhones: emergencyPhones,
    buildChecklist: buildChecklist,
    validateDataset: validateDataset
  };
});
