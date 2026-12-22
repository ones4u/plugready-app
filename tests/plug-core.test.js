/* PlugReady — unit tests. Run: node tests/plug-core.test.js  (no dependencies) */
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const core = require(path.join(__dirname, "..", "www", "js", "plug-core.js"));
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "www", "data", "countries.json"), "utf8"));
const plugTypes = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "www", "data", "plug-types.json"), "utf8"));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok - " + name); }
const C = (iso) => core.getCountry(data, iso);

/* ---------- 1. Dataset integrity ---------- */
test("dataset has 198 countries & territories, all ISO-2 unique", () => {
  assert.equal(data.countries.length, 198);
  assert.equal(data.meta.count, 198);
  const seen = new Set(data.countries.map(c => c.iso2));
  assert.equal(seen.size, 198);
  for (const c of data.countries) assert.match(c.iso2, /^[A-Z]{2}$/);
});
test("validateDataset passes (plugs A–O, voltage, freq, tz, tap water, emergency, sources, checked date)", () => {
  const v = core.validateDataset(data, plugTypes);
  assert.equal(v.ok, true, v.errors.slice(0, 10).join("; "));
  assert.equal(data.meta.checked, "2026-12-22");
  assert.equal(data.meta.reviewDue, "2027-06-22");
});
test("every country has ISO name, Korean name, region, 1+ voltage/frequency, valid IANA zone", () => {
  for (const c of data.countries) {
    assert.ok(c.name && c.nameKo, c.iso2);
    assert.ok(core.REGIONS.includes(c.region), c.iso2 + " " + c.region);
    assert.ok(c.voltage.length >= 1 && c.frequency.length >= 1, c.iso2);
    assert.ok(c.timezones.length >= 1 && c.timezones.every(t => core.isValidZone(t)), c.iso2);
    assert.ok(["safe", "advisory", "unsafe", "unknown"].includes(c.tapWater.status), c.iso2);
    assert.ok(c.sources.length >= 2, c.iso2);
    assert.equal(c.checked, "2026-12-22");
  }
});
test("all country plug types are among A–O and SVG 15 kinds exist (64×64, currentColor)", () => {
  const letters = "ABCDEFGHIJKLMNO".split("");
  for (const t of letters) {
    assert.ok(plugTypes.plugTypes[t], "type " + t);
    const svg = plugTypes.svg[t];
    assert.ok(svg && svg.includes('viewBox="0 0 64 64"') && svg.includes("currentColor"), "svg " + t);
  }
  assert.equal(Object.keys(plugTypes.svg).length, 15);
  assert.equal(new Set(Object.values(plugTypes.svg)).size, 15, "15 distinct SVGs");
  for (const c of data.countries) for (const p of c.plugs) assert.ok(plugTypes.plugTypes[p], c.iso2 + " " + p);
});
test("spot checks: KR, JP, US, GB, TH, BR, AU data", () => {
  const kr = C("KR");
  assert.deepEqual(kr.plugs, ["C", "F"]); assert.deepEqual(kr.voltage, [220]); assert.deepEqual(kr.frequency, [60]);
  assert.equal(kr.tapWater.status, "safe"); assert.equal(kr.emergency.police, "112"); assert.equal(kr.emergency.ambulance, "119");
  assert.deepEqual(kr.timezones, ["Asia/Seoul"]);
  const jp = C("JP");
  assert.deepEqual(jp.plugs, ["A", "B"]); assert.deepEqual(jp.voltage, [100]); assert.deepEqual(jp.frequency, [50, 60]);
  assert.equal(jp.emergency.police, "110"); assert.equal(jp.emergency.fire, "119");
  const th = C("TH");
  assert.ok(th.plugs.includes("O")); assert.deepEqual(th.voltage, [230]);
  assert.equal(C("US").tapWater.status, "safe"); assert.equal(C("US").emergency.general, "911");
  assert.equal(C("GB").plugs[0], "G");
  assert.deepEqual(C("BR").voltage, [127]); assert.ok(C("BR").plugNote.includes("220"));
  assert.deepEqual(C("AU").plugs, ["I"]); assert.equal(C("AU").emergency.general, "000");
  assert.ok(C("US").timezones.length >= 5, "US multi-timezone");
});
test("tap water confidence: at least 40 official, rest compiled; every record has note + confidence", () => {
  const official = data.countries.filter(c => c.tapWater.confidence === "official").length;
  const compiled = data.countries.filter(c => c.tapWater.confidence === "compiled").length;
  assert.ok(official >= 40, "official " + official);
  assert.equal(official + compiled, 198);
  for (const c of data.countries) assert.ok(c.tapWater.note.length > 10 && c.tapWater.confidence);
});
test("emergency numbers exist for every country; major numbers are correct", () => {
  for (const c of data.countries) {
    const e = c.emergency;
    assert.ok(e.general || e.police || e.ambulance || e.fire, c.iso2);
  }
  assert.equal(C("GB").emergency.general, "999");
  assert.equal(C("JP").emergency.ambulance, "119");
  assert.equal(C("FR").emergency.general, "112");
  assert.equal(C("DE").emergency.police, "110");
  assert.equal(C("AU").emergency.general, "000");
  assert.equal(C("IN").emergency.general, "112");
  assert.equal(C("BR").emergency.police, "190");
  assert.equal(C("AE").emergency.police, "999");
  assert.equal(C("SG").emergency.fire, "995");
});

/* ---------- 2. Search ---------- */
test("search matches English, Korean and ISO code; region filter works", () => {
  assert.equal(core.searchCountries(data, "Japan", "all").some(c => c.iso2 === "JP"), true);
  assert.equal(core.searchCountries(data, "일본", "all")[0].iso2, "JP");
  assert.equal(core.searchCountries(data, "jp", "all")[0].iso2, "JP");
  assert.equal(core.searchCountries(data, "", "Europe").every(c => c.region === "Europe"), true);
  assert.ok(core.searchCountries(data, "", "Europe").length >= 40);
  assert.equal(core.searchCountries(data, "zzzzzz", "all").length, 0);
});

/* ---------- 3. Plug compatibility / adapter ---------- */
test("socketAccepts: same type, Europlug C into E/F/K/L/J/N/O, A/B into O, A into B", () => {
  assert.equal(core.socketAccepts("G", "G"), true);
  assert.equal(core.socketAccepts("G", "C"), false);
  for (const s of "EFKLJNO".split("")) assert.equal(core.socketAccepts(s, "C"), true, "C in " + s);
  assert.equal(core.socketAccepts("O", "A"), true);
  assert.equal(core.socketAccepts("O", "B"), true);
  assert.equal(core.socketAccepts("B", "A"), true);
  assert.equal(core.socketAccepts("A", "B"), false);
});
test("adapterBetween: KR→JP needs adapter; KR→DE none; US→JP none; US→TH none (Type O); KR→GB needed", () => {
  const krjp = core.adapterBetween(C("KR"), C("JP"));
  assert.equal(krjp.needed, true);
  assert.deepEqual(krjp.needsAdapter, ["C", "F"]);
  const krde = core.adapterBetween(C("KR"), C("DE"));
  assert.equal(krde.needed, false);
  assert.deepEqual(krde.compatible, ["C", "F"]);
  assert.equal(core.adapterBetween(C("US"), C("JP")).needed, false);
  assert.equal(core.adapterBetween(C("US"), C("TH")).needed, false);
  assert.equal(core.adapterBetween(C("KR"), C("GB")).needed, true);
  assert.equal(core.adapterBetween(C("AU"), C("CN")).needed, false);
  assert.equal(core.adapterBetween(C("GB"), C("FR")).needed, true);
  assert.equal(core.adapterBetween(C("US"), C("CA")).needed, false);
});

/* ---------- 4. Device fit ---------- */
test("parseVoltageRange handles single and ranges (dash, en dash, spaces)", () => {
  assert.deepEqual(core.parseVoltageRange("120"), { min: 120, max: 120, isRange: false, single: 120 });
  assert.deepEqual(core.parseVoltageRange("100-240"), { min: 100, max: 240, isRange: true, single: null });
  assert.deepEqual(core.parseVoltageRange("110 – 240 V").min, 110);
  assert.equal(core.parseVoltageRange(""), null);
  assert.equal(core.parseVoltageRange("abc"), null);
});
test("deviceFit: 100–240 V switch-mode → adapter only in any country", () => {
  assert.equal(core.deviceFit({ voltage: "100-240" }, C("JP")).code, "switch");
  assert.equal(core.deviceFit({ voltage: "110-240" }, C("US")).code, "switch");
  assert.equal(core.deviceFit({ voltage: "100–240" }, C("KR")).code, "switch");
  assert.equal(core.deviceFit({ voltage: "220-240" }, C("JP")).code, "converter");
});
test("deviceFit: single-voltage 120 V matches US/CA 120 V, needs a step-up transformer in 100 V Japan", () => {
  assert.equal(core.deviceFit({ voltage: "120" }, C("US")).code, "match");
  assert.equal(core.deviceFit({ voltage: "120" }, C("CA")).code, "match");
  const jp = core.deviceFit({ voltage: "120" }, C("JP"));
  assert.equal(jp.code, "converter"); assert.equal(jp.direction, "stepup");
});
test("deviceFit: 120 V device in 220/230 V country needs a step-down converter", () => {
  const kr = core.deviceFit({ voltage: "120" }, C("KR"));
  assert.equal(kr.code, "converter"); assert.equal(kr.direction, "stepdown");
  const de = core.deviceFit({ voltage: "120" }, C("DE"));
  assert.equal(de.code, "converter"); assert.equal(de.direction, "stepdown");
});
test("deviceFit: 230 V device in 120 V country needs a step-up transformer", () => {
  const us = core.deviceFit({ voltage: "230" }, C("US"));
  assert.equal(us.code, "converter"); assert.equal(us.direction, "stepup");
});
test("deviceFit: high-power (≥1000 W) flagged; 900 W not flagged", () => {
  assert.equal(core.deviceFit({ voltage: "120", watts: "1600" }, C("KR")).highPower, true);
  assert.equal(core.deviceFit({ voltage: "120", watts: "900" }, C("KR")).highPower, false);
  assert.equal(core.deviceFit({ voltage: "100-240", watts: "2000" }, C("KR")).highPower, true);
});
test("deviceFit: frequency mismatch flagged (50 Hz device in 60 Hz Korea)", () => {
  const r = core.deviceFit({ voltage: "100-240", hz: "50" }, C("KR"));
  assert.equal(r.frequencyMismatch, true);
  const r2 = core.deviceFit({ voltage: "220", hz: "60" }, C("DE"));
  assert.equal(r2.frequencyMismatch, true);
  const r3 = core.deviceFit({ voltage: "220", hz: "60" }, C("KR"));
  assert.equal(r3.frequencyMismatch, false);
});
test("deviceFit: missing/invalid input → unknown", () => {
  assert.equal(core.deviceFit({}, C("KR")).code, "unknown");
  assert.equal(core.deviceFit({ voltage: "x" }, C("KR")).code, "unknown");
  assert.equal(core.deviceFit({ voltage: "120" }, null).code, "unknown");
});

/* ---------- 5. Time zones / DST ---------- */
const dWinter = new Date("2026-01-15T12:00:00Z");
const dSummer = new Date("2026-07-15T12:00:00Z");
test("offsets: Seoul +540 always; London 0 in winter / +60 in summer; New York −300 / −240", () => {
  assert.equal(core.getOffsetMinutes(dWinter, "Asia/Seoul"), 540);
  assert.equal(core.getOffsetMinutes(dSummer, "Asia/Seoul"), 540);
  assert.equal(core.getOffsetMinutes(dWinter, "Europe/London"), 0);
  assert.equal(core.getOffsetMinutes(dSummer, "Europe/London"), 60);
  assert.equal(core.getOffsetMinutes(dWinter, "America/New_York"), -300);
  assert.equal(core.getOffsetMinutes(dSummer, "America/New_York"), -240);
});
test("time difference Seoul↔London changes with DST (+9h winter, +8h summer)", () => {
  assert.equal(core.timeDiffMinutes(dWinter, "Asia/Seoul", "Europe/London"), -540);
  assert.equal(core.timeDiffMinutes(dSummer, "Asia/Seoul", "Europe/London"), -480);
  assert.equal(core.timeDiffMinutes(dWinter, "Asia/Seoul", "Asia/Tokyo"), 0);
  assert.equal(core.timeDiffMinutes(dWinter, "Asia/Seoul", "America/New_York"), -840);
  assert.equal(core.timeDiffMinutes(dSummer, "Asia/Seoul", "America/New_York"), -780);
  assert.equal(core.formatOffset(-540), "-9");
  assert.equal(core.formatOffset(330), "+5:30");
  assert.equal(core.formatOffset(0), "+0");
});
test("Sydney DST (southern hemisphere): +120 in January, +60 in July vs Seoul", () => {
  assert.equal(core.timeDiffMinutes(dWinter, "Asia/Seoul", "Australia/Sydney"), 120);
  assert.equal(core.timeDiffMinutes(dSummer, "Asia/Seoul", "Australia/Sydney"), 60);
});
test("formatTime & goodCallWindow for a known UTC instant", () => {
  assert.equal(core.formatTime(new Date("2026-01-15T03:05:00Z"), "Asia/Seoul"), "12:05");
  assert.equal(core.formatTime(new Date("2026-01-15T03:05:00Z"), "Europe/London"), "03:05");
  const w = core.goodCallWindow(new Date("2026-01-15T03:05:00Z"), "Asia/Seoul", "Europe/London"); // 03:05 London
  assert.equal(w.level, "late");
  const g = core.goodCallWindow(new Date("2026-01-15T05:30:00Z"), "Asia/Seoul", "Europe/London"); // 05:30 → late; 14:30 Seoul vs 05:30 London
  assert.equal(g.level, "late");
  const ok = core.goodCallWindow(new Date("2026-01-15T09:00:00Z"), "Asia/Seoul", "Europe/London"); // 09:00 London
  assert.equal(ok.level, "good");
});
test("multi-timezone countries: US includes New York and Honolulu with 5h/6h spread", () => {
  const ny = core.getOffsetMinutes(dWinter, "America/New_York");
  const hi = core.getOffsetMinutes(dWinter, "Pacific/Honolulu");
  assert.equal(ny - hi, 300);
  assert.ok(C("US").timezones.includes("America/Los_Angeles"));
  assert.ok(C("RU").timezones.length >= 8);
});

/* ---------- 6. Tap water / emergency helpers ---------- */
test("tapInfo returns label + class for all 4 statuses", () => {
  assert.equal(core.tapInfo("safe").cls, "ok");
  assert.equal(core.tapInfo("advisory").cls, "warn");
  assert.equal(core.tapInfo("unsafe").cls, "bad");
  assert.equal(core.tapInfo("unknown").cls, "info");
  assert.equal(core.tapInfo("nonsense").cls, "info");
});
test("emergencyPhones / emergencyList shape", () => {
  const p = core.emergencyPhones(C("KR").emergency);
  assert.equal(p.police, "112"); assert.equal(p.ambulance, "119"); assert.equal(p.fire, "119");
  const list = core.emergencyList(C("KR").emergency);
  assert.equal(list.find(x => x.kind === "general").number, "112");
  assert.equal(list.find(x => x.kind === "police").number, "112");
});

/* ---------- 7. Checklist generator ---------- */
test("buildChecklist KR→JP: adapter item (Type A/B), voltage, water, power bank, emergency 110", () => {
  const items = core.buildChecklist(C("KR"), C("JP"));
  const byId = Object.fromEntries(items.map(i => [i.id, i]));
  assert.ok(/adapter/i.test(byId.adapter.en) && /A\/B/.test(byId.adapter.en));
  assert.ok(byId.adapter.ko.includes("어댑터"));
  assert.ok(byId.voltage.en.includes("100–240"));
  assert.ok(/safe/i.test(byId.water.en));
  assert.ok(/100 Wh/.test(byId.powerbank.en));
  assert.ok(byId.emergency.en.includes("110"));
  assert.ok(items.every(i => i.id && i.icon && i.en && i.ko));
});
test("buildChecklist KR→DE: no adapter needed; KR→TH: bottled water item", () => {
  const de = Object.fromEntries(core.buildChecklist(C("KR"), C("DE")).map(i => [i.id, i]));
  assert.ok(/No plug adapter needed/i.test(de.adapter.en));
  const th = Object.fromEntries(core.buildChecklist(C("KR"), C("TH")).map(i => [i.id, i]));
  assert.ok(/bottled/i.test(th.water.en));
});
test("buildChecklist with missing country returns []", () => {
  assert.deepEqual(core.buildChecklist(null, C("JP")), []);
});

console.log("\nPlugReady core: " + passed + " tests passed");
