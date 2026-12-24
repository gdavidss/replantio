// Self-check for the scoring and growth engines. Run: node test/check.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { trap, daylength, slopeSolarFactor, monthlySlopeSolarFactors, monthlyFlatInsolation, maxSoilDepthCm, scorePerennialRain, SLOPE_FLAT_DEG, SLOPE_MAX_DEG, MAX_SLOPE_DRAIN_FACTOR, scoreSpecies, tiebreakScore, aggregateClimate, applyClimateDelta, grade, aridityClass, koppenGeigerClass, KOPPEN_DESCRIPTIONS, usdaTextureClass, faoTextureCategory, saxtonRawlsHydrology, aggregateSoilProfile, normalizeSearch, establishmentStrategy, seedReserveAdvantage, sowingWindow, windowLabel, csvEscape } from "../scoring.js";
import { CLASSES, height, dbhCm, co2eKgPerTree, crownDiameterM, crownDisplayM, standDisplay, maturityYears } from "../growth.js";

const species = JSON.parse(readFileSync(new URL("../data/species.json", import.meta.url)));
const by = sci => species.find(s => s.sci === sci);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}±${tol}`);

// --- trapezoid
assert.equal(trap(5, 0, 10, 20, 30), 0.5);
assert.equal(trap(15, 0, 10, 20, 30), 1);
assert.equal(trap(25, 0, 10, 20, 30), 0.5);
assert.equal(trap(-1, 0, 10, 20, 30), 0);
assert.equal(trap(30, 0, 10, 20, 30), 0);

// --- UNEP Aridity Index (AI = P / ET0) classification
assert.equal(aridityClass(0.02), "Hyper-arid");
assert.equal(aridityClass(0.12), "Arid");
assert.equal(aridityClass(0.32), "Semi-arid");
assert.equal(aridityClass(0.58), "Dry sub-humid");
assert.equal(aridityClass(0.85), "Humid");
assert.equal(aridityClass(1.5), "Humid");
assert.equal(aridityClass(null), null);
assert.equal(aridityClass(Infinity), null);

// --- daylength (verified anchors: equator/45N/70N, Forsythe p=0.8333)
close(daylength(0, 172), 12.121, 0.05, "equator Jun21");
close(daylength(45, 172), 15.618, 0.05, "45N Jun21");
close(daylength(45, 355), 8.763, 0.05, "45N Dec21");
assert.equal(daylength(70, 172), 24, "70N polar day");
assert.equal(daylength(70, 355), 0, "70N polar night");

// --- growth validation targets (research-verified anchors)
const euc = CLASSES.tropical_fast, oak = CLASSES.temperate_slow;
close(height(10, euc), 27.8, 0.3, "eucalyptus H(10)");
close(dbhCm(height(10, euc), euc), 19.9, 0.5, "eucalyptus DBH(10)");
close(height(10, oak), 4.6, 0.2, "oak H(10)");
const oakSp = { gclass: "temperate_slow", wood: "broadleaf" };
close(co2eKgPerTree(oakSp, 10), 21.5, 3, "oak CO2e(10) kg");
const eucSp = { gclass: "tropical_fast", wood: "broadleaf" };
const eucCo2 = co2eKgPerTree(eucSp, 10);
assert.ok(eucCo2 > 400 && eucCo2 < 800, `euc CO2e(10) plausible: ${eucCo2}`);
close(crownDiameterM(24, 19), 5.6, 0.4, "oak crown dia at D=24 H=19");
assert.ok(maturityYears(oak) > 60 && maturityYears(euc) < 25, "maturity ordering");

// --- climate aggregation
const days = { time: [], temperature_2m_mean: [], temperature_2m_min: [], precipitation_sum: [], et0_fao_evapotranspiration: [] };
for (const y of ["2020", "2021"]) for (let m = 1; m <= 12; m++) {
  days.time.push(`${y}-${String(m).padStart(2, "0")}-15`);
  days.temperature_2m_mean.push(10 + m);
  days.temperature_2m_min.push(5 + m);
  days.precipitation_sum.push(50);
  days.et0_fao_evapotranspiration.push(40);
}
const agg = aggregateClimate(days);
close(agg.tavg[0], 11, 0.01, "tavg Jan");
close(agg.prec[0], 50, 0.01, "prec Jan (per-year mean)");
close(agg.annualRain, 600, 0.1, "annual rain");
close(agg.annualET0, 480, 0.1, "annual ET0");
close(agg.waterBalance, 120, 0.1, "water balance");
close(agg.ai, 1.25, 0.01, "aridity index AI");
assert.equal(agg.aridity, "Humid");
assert.equal(agg.absMin, 6);

// missing ET0 array degrades gracefully without throwing
const noET0 = { time: days.time, temperature_2m_mean: days.temperature_2m_mean, temperature_2m_min: days.temperature_2m_min, precipitation_sum: days.precipitation_sum };
const aggNoET0 = aggregateClimate(noET0);
assert.equal(aggNoET0.et0, null);
assert.equal(aggNoET0.annualET0, null);
assert.equal(aggNoET0.waterBalance, null);
assert.equal(aggNoET0.ai, null);
assert.equal(aggNoET0.aridity, null);

// temp gaps must not swallow precipitation (audit #4)
const gappy = structuredClone(days);
gappy.time.push("2020-01-20"); gappy.temperature_2m_mean.push(null);
gappy.temperature_2m_min.push(null); gappy.precipitation_sum.push(40);
close(aggregateClimate(gappy).prec[0], 70, 0.01, "precip counted on null-temp day");

// a month with zero valid days must throw, not NaN-poison every score (audit #5)
const holey = { time: [], temperature_2m_mean: [], temperature_2m_min: [], precipitation_sum: [] };
for (let m = 1; m <= 12; m++) if (m !== 3) {
  holey.time.push(`2020-${String(m).padStart(2, "0")}-15`);
  holey.temperature_2m_mean.push(15); holey.temperature_2m_min.push(10); holey.precipitation_sum.push(50);
}
assert.throws(() => aggregateClimate(holey), /incomplete climate/, "missing month throws");

// --- suitability with fixture climates
const berlin = {
  lat: 52.5,
  tavg: [0.6, 1.5, 4.9, 9.4, 14.4, 17.5, 19.5, 19.2, 14.9, 10.2, 5.3, 1.7],
  tmin: [-2.5, -2.2, 0.9, 4.4, 9.0, 12.4, 14.5, 14.2, 10.7, 6.7, 2.5, -1.0],
  prec: [43, 37, 41, 36, 54, 69, 56, 58, 45, 44, 45, 55],
  ph: 6.0, absMin: -15,
};
const saoPaulo = {
  lat: -23.5,
  tavg: [22.1, 22.4, 21.7, 20.1, 17.6, 16.5, 16.1, 17.5, 18.4, 19.4, 20.4, 21.4],
  tmin: [18.0, 18.2, 17.6, 15.8, 13.0, 11.8, 11.3, 12.4, 13.5, 14.8, 15.9, 17.2],
  prec: [240, 215, 160, 75, 60, 50, 45, 40, 80, 125, 145, 200],
  ph: 5.3, absMin: 3,
};

const qr = by("Quercus robur"), eg = by("Eucalyptus grandis");
assert.ok(qr && eg, "key species present in dataset");
const qrBerlin = scoreSpecies(qr, berlin);
assert.ok(qrBerlin.score > 0.6, `oak in Berlin should be suitable: ${qrBerlin.score}`);
const egBerlin = scoreSpecies(eg, berlin);
assert.equal(egBerlin.score, 0, "E. grandis in Berlin killed by record low");
assert.equal(egBerlin.factors.frost, 0, "frost factor reports the kill");
const egSP = scoreSpecies(eg, saoPaulo);
assert.ok(egSP.score > 0.4, `E. grandis in Sao Paulo should rank: ${egSP.score}`);
assert.ok(qrBerlin.score > scoreSpecies(qr, saoPaulo).score, "oak prefers Berlin over Sao Paulo");

// missing soil -> ph factor null, not zero
const noSoil = scoreSpecies(qr, { ...berlin, ph: null });
assert.equal(noSoil.factors.ph, null);
assert.ok(noSoil.score > 0, "no-soil site still scores");

// audit #1: tropical species with NO cold data defaults to frost-tender
const at = by("Acacia tortilis");
assert.ok(at && at.ktmp == null && at.ktmpr == null, "A. tortilis has no cold data");
assert.equal(scoreSpecies(at, berlin).score, 0, "Sahel acacia must not rate in Berlin");
assert.ok(scoreSpecies(at, saoPaulo).factors.frost !== 0, "still fine where frost-free");

// audit #2: perennials must tolerate the annual regime, not just a summer window
const summerTourist = { temp: [12, 20, 30, 42], rain: [100, 200, 800, 1500], ph: null,
  ktmp: null, ktmpr: -60, photo: null, cycle: [90, 120], gclass: "tropical_fast", wood: "broadleaf" };
const st = scoreSpecies(summerTourist, berlin);
assert.equal(st.factors.annual, 0, "annual gate trips");
assert.equal(st.score, 0, "4-month window alone cannot qualify a tree in Berlin");

// audit #3: corrupt envelopes are excluded at build time
assert.equal(by("Faidherbia albida"), undefined, "inverted-envelope rows dropped");

// audit #9: unknown photoperiod reads as no-data, insensitive reads as pass
assert.equal(scoreSpecies(qr, berlin).factors.photo, null, "oak photoperiod unknown -> null");
const insensitive = species.find(s => Array.isArray(s.photo) && s.photo.length === 0);
assert.ok(insensitive, "known-insensitive species exist");
assert.equal(scoreSpecies(insensitive, saoPaulo).factors.photo, 1, "insensitive scores 1, not null");

// native-range layer (Kew WCVP)
const natives = JSON.parse(readFileSync(new URL("../data/natives.json", import.meta.url)));
const idOf = sci => String(species.find(s => s.sci === sci)?.id);
assert.ok(Object.keys(natives).length > 900, "native-range coverage");
assert.ok(natives[idOf("Eucalyptus grandis")].includes("AU"), "E. grandis native to AU");
assert.ok(!natives[idOf("Eucalyptus grandis")].includes("BR"), "E. grandis not native to BR");
assert.ok(natives[idOf("Quercus robur")].includes("DE"), "Q. robur native to DE");
const pear = natives[idOf("Pyrus pyrifolia")];
assert.ok(pear.includes("CN") && !pear.includes("BR"), "Chinese pear is Asian, not Brazilian");

// winter dormancy proxy: Chinese pear must fail in chill-free Cubatao-like climate
const pearSp = by("Pyrus pyrifolia");
assert.ok(pearSp?.decid, "pear is deciduous");
const cubatao = { ...saoPaulo, tavg: saoPaulo.tavg.map(v => v + 2.5), tmin: saoPaulo.tmin.map(v => v + 2.5), absMin: 8 };
assert.ok(scoreSpecies(pearSp, cubatao).score < 0.05, "no winter chill -> pear fails");
assert.ok(scoreSpecies(qr, berlin).factors.chill === 1, "oak in Berlin has real winter");

// display crowns widen with age (slenderness decline), biomass chain untouched
const cd20 = crownDisplayM(CLASSES.tropical_fast, 20);
const cd60 = crownDisplayM(CLASSES.tropical_fast, 60);
assert.ok(cd20 > 3.5 && cd20 < 5.5, `euc display crown at 20y plausible: ${cd20}`);
assert.ok(cd60 > 5 && cd60 < 8, `euc display crown at 60y plausible: ${cd60}`);
assert.ok(cd60 > cd20, "crowns keep widening with age");
close(co2eKgPerTree({ gclass: "temperate_slow", wood: "broadleaf" }, 10), 21.5, 3, "carbon anchor unmoved by crown fix");

// self-thinning display: density falls, surviving crowns widen, carbon untouched
const tm = CLASSES.tropical_medium;
const sd5 = standDisplay(tm, 5), sd30 = standDisplay(tm, 30), sd60 = standDisplay(tm, 60);
assert.ok(sd30.keep < sd5.keep && sd60.keep < sd30.keep, "stand keeps thinning with age");
const dens30 = sd30.keep * 1111;
assert.ok(dens30 > 100 && dens30 < 600, `30y density plausible: ${dens30.toFixed(0)}/ha`);
assert.ok(sd30.crown > crownDisplayM(tm, 30), "released crowns wider than plantation crowns");
assert.ok(sd30.crown > 8 && sd30.crown < 13, `30y display crown satellite-scale: ${sd30.crown.toFixed(1)} m`);
const cover30 = sd30.keep * 1111 * Math.PI * (sd30.crown / 2) ** 2 / 1e4;
assert.ok(cover30 > 0.8, `canopy stays closed after thinning: ${(cover30 * 100).toFixed(0)}%`);
close(co2eKgPerTree({ gclass: "temperate_slow", wood: "broadleaf" }, 10), 21.5, 3, "carbon anchor unmoved by thinning");

// habit expansion: non-tree species exist and are flagged
assert.ok(species.length > 2000, `all life forms present: ${species.length}`);
const okra = by("Abelmoschus esculentus");
assert.ok(okra && okra.tree === false && okra.porte === "herb", "okra is a flagged herb");
assert.ok(by("Quercus robur").tree === true, "oak stays a tree");

// agronomist regressions (field report, 2026-08): highland Bolivia and Bariloche
const cochabamba = { // ~2500 m semi-arid valley; ERA5 grid never records frost (absMin +1)
  lat: -17.39,
  tavg: [17, 16, 16, 16, 16, 15, 15, 16, 17, 19, 19, 17],
  tmin: [13, 12, 12, 11, 10, 9, 9, 9, 11, 12, 13, 13],
  prec: [190, 140, 95, 25, 6, 4, 4, 10, 20, 45, 90, 160],
  ph: null, absMin: 1,
};
const bariloche = {
  lat: -41.13,
  tavg: [16, 16, 13, 10, 6, 4, 3, 3, 5, 7, 11, 14],
  tmin: [10, 11, 9, 6, 4, 1, 0, 1, 1, 3, 6, 8],
  prec: [25, 25, 45, 90, 175, 190, 180, 140, 85, 55, 45, 35],
  ph: null, absMin: -8.9,
};
const jabo = by("Myrciaria cauliflora"), coca = by("Erythroxylum coca");
assert.ok(jabo && coca, "field-report species present");
const jaboCbba = scoreSpecies(jabo, cochabamba);
assert.equal(jaboCbba.factors.frost, 0.5, "grid frost margin penalizes jaboticaba at 2500 m");
assert.ok(jaboCbba.score <= 0.4, `jaboticaba must not rate suitable in highland Bolivia: ${jaboCbba.score}`);
assert.ok(scoreSpecies(coca, cochabamba).score <= 0.4, "coca stays marginal at best there");
assert.equal(scoreSpecies(jabo, bariloche).score, 0, "jaboticaba dead in Bariloche");
assert.equal(scoreSpecies(coca, bariloche).score, 0, "coca dead in Bariloche");
close(scoreSpecies(eg, saoPaulo).score, egSP.score, 0.001, "frost margin does not touch São Paulo eucalyptus");

// hardiness-vs-envelope contradictions (field report, Toronto 2026-08):
// EcoCrop's crop-oriented fields killed cold-hardy natives in their homeland
const toronto = {
  lat: 43.616,
  tavg: [-3.3, -3.1, 1.0, 6.3, 13.2, 18.9, 22.3, 21.7, 18.5, 11.9, 5.1, 0.5],
  tmin: [-6.8, -7.4, -3.0, 2.1, 8.7, 14.6, 17.9, 17.8, 14.6, 8.4, 1.8, -2.4],
  prec: [66, 59, 66, 99, 70, 93, 78, 70, 56, 83, 61, 72],
  ph: null, absMin: -26,
};
const winnipeg = {
  lat: 49.895,
  tavg: [-13.2, -13.9, -4.9, 3.1, 12.4, 18.8, 21.1, 19.9, 15.4, 6.5, -2.1, -10.0],
  tmin: [-17.5, -18.9, -10.0, -2.5, 6.3, 13.4, 16.1, 14.8, 10.9, 2.6, -5.5, -13.9],
  prec: [17, 16, 21, 45, 70, 83, 86, 76, 76, 48, 34, 29],
  ph: null, absMin: -38,
};
const maple = by("Acer saccharum"), sask = by("Aronia alnifolia");
assert.ok(maple && sask, "north-american natives present");
const NATIVE = { native: true };
assert.ok(scoreSpecies(maple, toronto, NATIVE).score >= 0.4, "sugar maple rates in Toronto with native evidence");
assert.equal(scoreSpecies(maple, toronto, NATIVE).factors.frost, 0.5, "hardiness contradiction demoted to half, not kill");
assert.ok(scoreSpecies(sask, winnipeg, NATIVE).score >= 0.6, "saskatoon rates in the town it is named after");
assert.ok(scoreSpecies(sask, winnipeg).score === 0, "without native evidence the annual gate still holds");
assert.ok(scoreSpecies(by("Erythroxylum coca"), winnipeg, NATIVE).score === 0, "evidence never revives a true climate kill");

// annual crops never meet the winter (Turkish field feedback, 2026-08):
// frost is tested on the growing window, not the year-round record low
const corn = by("Zea mays ssp. saccharata"); // 3-month cycle fits the frost-free window
const bean = by("Phaseolus vulgaris");
assert.ok(corn?.annual && bean?.annual, "sweet corn and bean carry the annual flag");
assert.equal(scoreSpecies(corn, winnipeg).factors.frost, 1, "sweet corn passes window frost in Winnipeg (absMin -38)");
assert.equal(scoreSpecies(bean, winnipeg).factors.frost, 1, "bean passes window frost too");
assert.ok(by("Solanum lycopersicum"), "tomato answers to its accepted name");

// wetland-on-a-hill (field report, 2026-08): obligate wetland species die on real slopes
const typha = by("Typha latifolia");
assert.ok(typha?.wet, "cattail is flagged obligate wetland");
const hill = { ...saoPaulo, terrain: { slope: 6, facing: "N" } };
const flat = { ...saoPaulo, terrain: { slope: 1, facing: null } };
assert.equal(scoreSpecies(typha, hill).score, 0, "cattail dies on a 6-degree hillside");
assert.equal(scoreSpecies(typha, hill).factors.drain, 0, "drainage factor reports the kill");
assert.equal(scoreSpecies(typha, flat).factors.drain, null, "flat ground leaves drainage unscored (water table unknowable)");
assert.ok(!by("Quercus robur").wet, "oak is not wetland-flagged");
close(scoreSpecies(qr, { ...berlin, terrain: { slope: 6 } }).score, qrBerlin.score, 0.001, "slope does not touch non-wetland species");

// country-native frost demote (Turkish field feedback, 2026-08): countries
// without a regional table had NO native evidence at all, so EcoCrop's junk
// KTMPR (-10) excluded hazelnut across Ordu, the world's hazelnut capital
const ordu = {
  lat: 40.9786,
  tavg: [6.9, 8, 9.2, 12.7, 16.3, 21.1, 23.3, 24.2, 21.3, 16.9, 12.8, 9.2],
  tmin: [3.6, 4.4, 5.6, 8.6, 12.6, 17.8, 20.1, 21.3, 18.1, 13.8, 9.4, 6.1],
  prec: [116, 76, 109, 62, 82, 84, 93, 88, 99, 133, 98, 100],
  ph: null, absMin: -10.2,
};
const malatya = { // apricot capital; 416 mm of rain, orchards run on irrigation
  lat: 38.4498,
  tavg: [1.7, 4.5, 8.8, 14.9, 19.8, 26.2, 29.5, 30, 25.3, 18.1, 10, 4],
  tmin: [-1.4, 0.8, 4.1, 9.4, 14, 19.8, 22.8, 23.5, 19.5, 13.4, 6.4, 1.2],
  prec: [72, 42, 80, 38, 47, 7, 0, 2, 4, 21, 48, 54],
  ph: null, absMin: -12.5,
};
const incesu = { // -20.6 C record low; a local rightly doubts Vitex here
  lat: 38.5954,
  tavg: [0, 2, 5.4, 11.1, 15.1, 19.5, 22.8, 23.7, 19.8, 13.9, 7.5, 2.9],
  tmin: [-3.9, -2.4, 0.5, 5.3, 9.5, 13.7, 15.8, 16.8, 13.7, 8.6, 2.9, -0.8],
  prec: [63, 42, 77, 48, 64, 41, 4, 7, 14, 21, 31, 48],
  ph: null, absMin: -20.6,
};
const hazel = by("Corylus avellana");
assert.ok(hazel, "hazelnut present");
assert.equal(scoreSpecies(hazel, ordu).score, 0, "without evidence the record low still kills hazelnut");
const hazelOrdu = scoreSpecies(hazel, ordu, { countryNative: true });
assert.equal(hazelOrdu.factors.frost, 0.5, "country-native evidence demotes the kill to half");
assert.ok(hazelOrdu.score >= 0.4, `hazelnut rates in Ordu with country evidence: ${hazelOrdu.score}`);
assert.equal(scoreSpecies(by("Aronia alnifolia"), winnipeg, { countryNative: true }).score, 0,
  "country-level evidence never waives the annual regime gate");
const vitexIncesu = scoreSpecies(by("Vitex agnus-castus"), incesu, { countryNative: true });
assert.equal(vitexIncesu.factors.frost, 0.5, "vitex keeps the frost-margin half penalty at -20.6 C");
assert.ok(vitexIncesu.score <= 0.5, `country evidence must not boost vitex past 0.5 at Incesu: ${vitexIncesu.score}`);
assert.equal(scoreSpecies(by("Prunus armeniaca"), malatya, { countryNative: true }).factors.rain, 0,
  "rainfed scoring keeps irrigated-orchard apricot at zero rain in Malatya");

// --- topographic slope solar radiation (Duffie-Beckman 2013 / Swift 1976)
assert.equal(slopeSolarFactor(45, 0, 180, 172), 1.0, "flat surface factor is 1.0");
assert.equal(slopeSolarFactor(45, null, null, 172), 1.0, "null terrain factor is 1.0");
// 45N in winter (Dec 21, DOY 355): 20 deg South slope gets ~75% more sun; North slope is shaded (~70% less sun)
close(slopeSolarFactor(45, 20, 180, 355), 1.75, 0.05, "45N winter 20° south slope boost");
close(slopeSolarFactor(45, 20, 0, 355), 0.31, 0.05, "45N winter 20° north slope shade");
// 45N in summer (Jun 21, DOY 172): high solar zenith, both slopes get high direct sun
close(slopeSolarFactor(45, 20, 180, 172), 0.97, 0.05, "45N summer south slope");
close(slopeSolarFactor(45, 20, 0, 172), 0.95, 0.05, "45N summer north slope");

// Monthly slope solar factors array length and bounds
const mFactors = monthlySlopeSolarFactors(45, 20, 180);
assert.equal(mFactors.length, 12, "12 monthly slope factors");
assert.ok(mFactors[11] > 1.5, "winter month has elevated solar incidence on south slope");
// beam-shaded slopes keep the diffuse sky + ground terms, never 0
close(slopeSolarFactor(50, 35, 0, 355), 0.29, 0.03, "beam-shaded 35° north slope keeps diffuse");
// Rb blowup near polar night is clamped; weighted annual mean stays sane
assert.ok(monthlySlopeSolarFactors(70, 10, 180).every(f => f <= 3), "polar-night Rb clamped");
{
  const w = monthlyFlatInsolation(70), f = monthlySlopeSolarFactors(70, 10, 180);
  const avg = f.reduce((a, x, i) => a + x * w[i], 0) / w.reduce((a, b) => a + b, 0);
  assert.ok(avg > 0.9 && avg < 1.3, `insolation-weighted annual factor sane at 70N: ${avg}`);
}

// --- topographic soil depth limits on slopes (slope-only depth-slope decay,
// Roering 1999 critical slope; recalibrated from the PR's 33 deg angle of
// repose, which killed hazelnut on the very Ordu slopes it is farmed on)
assert.equal(maxSoilDepthCm(0), 200, "flat ground depth is 200 cm");
assert.equal(maxSoilDepthCm(null), 200, "null slope depth is 200 cm");
assert.equal(maxSoilDepthCm(20), 181, "20 deg slope gives ~181 cm depth");
assert.equal(maxSoilDepthCm(30), 153, "30 deg slope gives ~153 cm depth");
assert.equal(maxSoilDepthCm(35), 131, "35 deg slope gives ~131 cm depth");
assert.equal(maxSoilDepthCm(50), 10, "past the critical slope regolith is skeletal");

// deep-rooted (walnut: depmin 150) vs shallow-tolerant (scots pine: depmin 20)
const walnut = by("Juglans regia");
const scotsPine = by("Pinus sylvestris");
assert.ok(walnut?.depmin === 150, "walnut requires 150 cm deep soil");
assert.ok(scotsPine?.depmin === 20, "scots pine tolerates 20 cm shallow soil");
const steepHill35 = { ...saoPaulo, terrain: { slope: 35, facing: "N" } };
const flatGround = { ...saoPaulo, terrain: { slope: 1, facing: null } };
assert.equal(scoreSpecies(walnut, steepHill35).factors.depth, 0.5, "walnut demoted, not killed, on a 35 deg slope");
assert.equal(scoreSpecies(walnut, flatGround).factors.depth, null, "flat ground leaves soil depth unconstrained");
assert.equal(scoreSpecies(scotsPine, steepHill35).factors.depth, null, "scots pine passes soil depth on 35 deg slope");
assert.equal(scoreSpecies(walnut, { ...saoPaulo, terrain: { slope: 55 } }).factors.depth, 0, "skeletal regolith past critical slope kills");
// regression guards: species farmed on steep ground must survive the gate
assert.ok(scoreSpecies(hazel, { ...ordu, terrain: { slope: 35 } }, { countryNative: true }).score > 0,
  "Ordu hazelnut survives the depth gate on the 30-45 deg slopes it is farmed on");
assert.ok(scoreSpecies(by("Larix decidua"), { ...berlin, terrain: { slope: 30 } }).factors.depth !== 0,
  "larch is not depth-killed on a 30 deg alpine slope");
// --- dual-stage frost semantics (KTMPR winter hardiness vs KTMP growing-season sensitivity)
const apple = by("Malus domestica");
assert.ok(apple?.ktmpr === -30 && apple?.ktmp === -2, "apple carries KTMPR -30 and KTMP -2");
const coldWinterMildSummer = {
  lat: 50,
  tavg: [-5, -3, 2, 8, 14, 18, 20, 19, 14, 8, 2, -3],
  tmin: [-8, -6, -1, 4, 8, 12, 14, 13, 9, 4, -1, -6],
  prec: [50, 45, 40, 50, 60, 70, 80, 70, 60, 50, 50, 50],
  absMin: -20, ph: 6.5
};
assert.equal(scoreSpecies(apple, coldWinterMildSummer).factors.frost, 1.0, "apple passes dormant winter -20 C (KTMPR -30)");
const lateSpringFreeze = {
  ...coldWinterMildSummer,
  tmin: [-8, -6, -3, -3, 8, 12, 14, 13, 9, 4, -1, -6] // early growing window has -3 C < -2 C KTMP
};
assert.equal(scoreSpecies(apple, lateSpringFreeze).factors.frost, 0.5, "apple demoted to 0.5 on late spring frost (KTMP -2)");

// --- hillslope drainage relief on the wet side (dormant-tree annual rain only)
const testEnv = [500, 800, 1400, 1800]; // rmin, ropmn, ropmx, rmax
assert.equal(scorePerennialRain(1000, testEnv, 0), 1.0, "optimal rain is 1.0 regardless of slope");
assert.equal(scorePerennialRain(1600, testEnv, 0), 0.5, "flat ground saturates towards rmax (1800)");
assert.equal(scorePerennialRain(1800, testEnv, 0), 0.0, "flat ground hits rmax at 1800");
// On 9 deg slope (halfway between 2 and 16 deg): effectiveRmax becomes 1400 + 400 * 1.5 = 2000
close(scorePerennialRain(1800, testEnv, 9), 0.333, 0.05, "9 deg slope drains excess rain (effective rmax = 2000)");
// On >=16 deg slope (full drainage benefit): effectiveRmax becomes 1400 + 400 * 2.0 = 2200
assert.equal(scorePerennialRain(1800, testEnv, 16), 0.5, "16 deg slope expands upper band by 100% (effective rmax = 2200)");
assert.equal(scorePerennialRain(2200, testEnv, 25), 0.0, "steep slope hits expanded rmax at 2200");
// monotonicity guard (#10 review): inside the wet-margin band the flat-site 0.5
// demote is a floor, so slope never scores BELOW flat; a dormant tree probe
// with KTMPR -12 exercises the full scoreSpecies path at both slopes
{
  const probe = { sci: "probe", temp: [5, 10, 24, 35], rain: testEnv, ph: null,
    ktmpr: -12, ktmp: -3, photo: null, cycle: [150, 210], gclass: "temperate_medium",
    wood: "broadleaf", tree: true };
  const wetSite = { lat: 41, tavg: [6, 7, 9, 12, 16, 20, 23, 24, 21, 16, 12, 8],
    tmin: [3, 4, 5, 8, 12, 17, 20, 21, 18, 13, 9, 6],
    prec: Array(12).fill(1850 / 12), ph: null, absMin: -5 };
  for (const s of [0, 4, 9, 16, 25]) {
    const r = scoreSpecies(probe, { ...wetSite, terrain: { slope: s } }).factors.rain;
    assert.ok(r >= 0.5, `wet-margin floor holds at slope ${s}: ${r}`);
  }
}
// flagship crops in their home regions (Turkish issue #5, 2026-08): the wet
// side of an EcoCrop rain envelope proxies disease/drainage, not survival,
// and Kew-recorded naturalization is establishment evidence for non-natives
const giresun = { // world hazelnut capital: 1437 mm/yr, 37 mm over the envelope ceiling
  lat: 40.85,
  tavg: [5.2, 6.1, 7.4, 11.1, 14.6, 19, 20.9, 21.8, 19, 14.7, 10.9, 7.4],
  tmin: [1.8, 2.4, 3.6, 6.9, 10.7, 15.8, 18, 19.1, 15.9, 11.6, 7.4, 4.3],
  prec: [127, 89, 124, 86, 121, 125, 125, 130, 134, 161, 107, 108],
  ph: null, absMin: -11.6,
};
const rize = { // Turkey's tea heartland: tea survives -9.7 C winters under snow
  lat: 40.975,
  tavg: [5.7, 6.6, 8.1, 11.8, 15.4, 19.9, 21.7, 22.6, 20.1, 15.9, 11.7, 8.1],
  tmin: [2.6, 3.2, 4.6, 7.8, 11.9, 17.2, 19.3, 20.6, 17.4, 13.1, 8.4, 5.1],
  prec: [173, 117, 159, 101, 133, 178, 226, 249, 267, 271, 181, 168],
  ph: null, absMin: -9.7,
};
const hazelGiresun = scoreSpecies(hazel, giresun, { countryNative: true });
assert.equal(hazelGiresun.factors.rain, 0.5, "37 mm over the rain ceiling demotes, not kills");
assert.ok(hazelGiresun.score >= 0.2, `hazelnut rates in Giresun: ${hazelGiresun.score}`);
// Black Sea hazelnut is farmed on 30-45 degree slopes: terrain must never
// score below the flat site (#10 review caught a 0.250 -> 0.219 regression)
assert.ok(scoreSpecies(hazel, { ...giresun, terrain: { slope: 25 } }, { countryNative: true }).score >= hazelGiresun.score,
  "sloped Giresun hazelnut scores at least the flat site");
const pist = by("Pistacia vera");
assert.equal(scoreSpecies(pist, saoPaulo).factors.rain, 0, "30% over the ceiling still kills (wet margin is 15%)");
const tea = by("Camellia sinensis");
const naturalized = JSON.parse(readFileSync(new URL("../data/naturalized.json", import.meta.url)));
assert.ok(naturalized[String(tea.id)].includes("TR"), "Kew records tea naturalized in Turkey");
assert.equal(scoreSpecies(tea, rize).score, 0, "without evidence EcoCrop hardiness kills tea in Rize");
const teaRize = scoreSpecies(tea, rize, { countryNaturalized: true });
assert.equal(teaRize.factors.frost, 0.5, "naturalization evidence demotes the frost kill");
assert.ok(teaRize.score > 0.25, `tea rates in Rize with naturalization evidence: ${teaRize.score}`);
assert.equal(scoreSpecies(by("Erythroxylum coca"), winnipeg, { countryNaturalized: true }).score, 0,
  "naturalization evidence never revives a true climate kill");

// dual-stage guards: dormancy is not active growth, and annuals stay KTMPR-first
const rhodiola = by("Rhodiola rosea");
assert.ok(rhodiola?.ktmpr <= -40, "rhodiola is an arctic perennial");
assert.equal(scoreSpecies(rhodiola, berlin).factors.frost, 1,
  "dormant midwinter months never count as active-shoot frost (stage 2 is tavg>=5 only)");
const barley = by("Hordeum vulgare");
assert.ok(barley?.annual, "barley is an annual");
assert.equal(scoreSpecies(barley, giresun).factors.frost, 1,
  "annual window test stays KTMPR-first; barley is grown in Giresun");

// annual-crop exemption from the annual-regime gate (#24): an annual crop
// lives inside its growing window, so the 12-month mean does not gate it.
// The #24 treeline branch for dormant perennials was NOT merged: it let
// country evidence lift the gate (oak #1 at Kiruna, figs revived at Murmansk).
const kiruna = {
  lat: 67.86,
  tavg: [-12.1, -11.5, -7.8, -2.1, 4.3, 10.5, 13.3, 11.2, 5.8, -0.4, -6.5, -10.1],
  tmin: [-15.2, -14.8, -11.5, -5.9, 0.2, 5.8, 8.9, 7.1, 2.3, -3.2, -9.4, -13.0],
  prec: [32, 27, 28, 29, 41, 62, 85, 74, 52, 45, 38, 36],
  ph: null, absMin: -36.8,
};
const murmansk = { // published normals, approx.
  lat: 68.97,
  tavg: [-10.1, -9.7, -6.0, -1.0, 4.0, 9.6, 13.1, 11.3, 7.0, 1.4, -4.1, -7.6],
  tmin: [-14.0, -13.6, -10.0, -4.7, 0.6, 5.7, 9.2, 7.9, 4.0, -1.2, -7.4, -11.4],
  prec: [30, 25, 25, 25, 35, 55, 65, 65, 50, 40, 35, 30],
  ph: null, absMin: -36,
};
assert.equal(scoreSpecies(barley, kiruna).factors.annual, 1, "annual barley escapes the 12-month mean in Kiruna");
const canola = by("Brassica napus");
assert.ok(canola?.annual, "canola is an annual crop");
assert.ok(scoreSpecies(canola, winnipeg).score > 0.4, "canola, a Manitoba staple, rates at Winnipeg once annuals skip the annual gate");
assert.equal(scoreSpecies(by("Quercus robur"), kiruna, { countryNative: true }).score, 0,
  "country evidence never lifts the annual gate: oak stays out of Kiruna (67.9 N)");
assert.equal(scoreSpecies(by("Ficus carica"), murmansk, { countryNative: true }).score, 0,
  "evidence never revives a true climate kill: fig at Murmansk stays 0");
assert.equal(scoreSpecies(by("Mangifera indica"), kiruna).score, 0, "tropical tree dead in Kiruna");

// user-declared irrigation waives the dry side only (Malatya field request):
// water lifts to the species' optimal minimum, never above what falls
const apricot = by("Prunus armeniaca");
assert.equal(scoreSpecies(apricot, malatya, { countryNative: true }).factors.rain, 0,
  "rainfed Malatya apricot stays rain-zero");
assert.equal(scoreSpecies(apricot, { ...malatya, irrigated: true }, { countryNative: true }).factors.rain, 1,
  "irrigation lifts apricot to its rain optimum in Malatya");
assert.equal(scoreSpecies(hazel, { ...giresun, irrigated: true }, { countryNative: true }).factors.rain, 0.5,
  "irrigation never fixes waterlogging: Giresun stays at the wet-margin demote");

// 2040s outlook site object inherits irrigation behavior:
const malatya2040 = { ...malatya, tavg: malatya.tavg.map(t => t + 1.8), prec: malatya.prec.map(p => p * 0.9) };
assert.equal(scoreSpecies(apricot, malatya2040, { countryNative: true }).factors.rain, 0,
  "rainfed 2040s Malatya apricot stays rain-zero");
assert.equal(scoreSpecies(apricot, { ...malatya2040, irrigated: true }, { countryNative: true }).factors.rain, 1,
  "irrigated 2040s Malatya apricot lifts to rain optimum");

// irrigation chip wiring canaries (app.js): the chip is the single source of
// truth — if any of these break, the 2040s outlook silently desyncs to rainfed
const appSrc = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert(!appSrc.includes("data-ov-irr"), "old irrigation checkbox must be fully removed");
assert(appSrc.includes("irrigated: current.site.irrigated"), "futureOutlook fsite must carry live irrigation state");
assert(appSrc.includes("current.fsite.irrigated = site.irrigated"), "rescore must re-sync fsite on irrigation toggle");
{
  const clearBlock = appSrc.match(/closest\("\[data-crit-clear\]"\)[\s\S]{0,400}/)?.[0] ?? "";
  assert(clearBlock.length > 0, "clear-criteria handler must exist");
  assert(!clearBlock.includes("irrigat"), "clear-criteria must leave irrigation on (site truth, not a view filter)");
}
{
  // pinned delegation order: data-f="irr" is site truth, not a view filter,
  // so its branch must return before the generic track("filter"). Do not
  // rename data-f="irr" (CSS + the refocus query depend on it).
  const clickStart = appSrc.indexOf('content.addEventListener("click"');
  assert(clickStart !== -1, "click delegation listener must exist");
  const tail = appSrc.slice(clickStart);
  const irrIdx = tail.indexOf('dataset.f === "irr"');
  const filterIdx = tail.indexOf('track("filter",'); // trailing comma: the real call, not the PINNED comment above
  assert(irrIdx !== -1 && filterIdx !== -1 && irrIdx < filterIdx,
    'irr branch must stay above track("filter") in the click listener');
  assert(tail.slice(irrIdx, filterIdx).includes("return;"),
    'irr branch must return before track("filter")');
}

// CSV export formula injection sanitization
{
  assert.equal(csvEscape("=1+1"), `"'=1+1"`);
  assert.equal(csvEscape("  @SUM(A1)"), `"'  @SUM(A1)"`);
  assert.equal(csvEscape("\t-10"), `"'	-10"`);
  assert.equal(csvEscape("+44"), ` "'+44"`.trim());
  assert.equal(csvEscape("%cmd%"), `"'%cmd%"`);
  assert.equal(csvEscape("|pipe"), `"'|pipe"`);
  assert.equal(csvEscape("\uFF1Dformula"), `"'\uFF1Dformula"`);
  assert.equal(csvEscape("Quercus"), `"Quercus"`);
  assert.equal(csvEscape(null), `""`);
  assert(appSrc.includes(".map(csvEscape)"), "csvExport must use shared csvEscape helper");
  assert(!appSrc.includes("const esc ="), "csvExport must not define a local esc copy");
}

// grading bands
assert.equal(grade(0.9), "Excellent");
assert.equal(grade(0.5), "Suitable");
assert.equal(grade(0), "Not suitable");

// --- hydrological fixtures & UNEP aridity benchmarks (ERA5 2015-2024 normals)
const konyaNormals = {
  prec: [49.4, 30.6, 52.9, 23.1, 42.8, 31.9, 2.9, 3.0, 10.3, 11.4, 25.4, 47.2],
  et0: [33.6, 48.7, 81.9, 125.3, 155.9, 175.4, 221.2, 199.3, 145.0, 94.4, 54.1, 32.5],
};
const konyaRain = konyaNormals.prec.reduce((a, b) => a + b, 0);
const konyaET0 = konyaNormals.et0.reduce((a, b) => a + b, 0);
const konyaAI = konyaRain / konyaET0;
close(konyaRain, 330.9, 0.5, "Konya annual rain");
close(konyaET0, 1367.3, 0.5, "Konya annual ET0");
close(konyaAI, 0.24, 0.02, "Konya AI ~ 0.24");
assert.equal(aridityClass(konyaAI), "Semi-arid", "Konya is semi-arid");

const sevilleNormals = {
  prec: [39.1, 31.3, 79.5, 51.7, 27.8, 9.7, 1.2, 2.5, 24.1, 87.2, 58.7, 59.9],
  et0: [47.9, 64.9, 97.6, 122.5, 174.5, 197.9, 226.0, 205.7, 142.6, 96.3, 55.9, 43.4],
};
const sevilleAI = sevilleNormals.prec.reduce((a, b) => a + b, 0) / sevilleNormals.et0.reduce((a, b) => a + b, 0);
close(sevilleAI, 0.32, 0.02, "Seville AI ~ 0.32");
assert.equal(aridityClass(sevilleAI), "Semi-arid", "Seville is semi-arid");

const hamburgNormals = {
  prec: [77.3, 70.0, 56.2, 50.6, 61.4, 70.2, 86.8, 72.0, 57.5, 75.5, 67.3, 69.2],
  et0: [13.7, 21.9, 41.4, 70.2, 102.2, 117.3, 113.0, 100.3, 67.3, 35.1, 15.7, 11.0],
};
const hamburgAI = hamburgNormals.prec.reduce((a, b) => a + b, 0) / hamburgNormals.et0.reduce((a, b) => a + b, 0);
close(hamburgAI, 1.15, 0.05, "Hamburg AI ~ 1.15");
assert.equal(aridityClass(hamburgAI), "Humid", "Hamburg is humid");

const rizeNormals = {
  prec: [168.8, 113.7, 152.6, 98.1, 123.4, 160.6, 183.1, 224.1, 252.7, 278.4, 179.8, 163.7],
  et0: [29.8, 37.5, 53.5, 77.3, 94.8, 102.5, 104.9, 92.9, 75.0, 53.3, 39.5, 27.8],
};
const rizeAI = rizeNormals.prec.reduce((a, b) => a + b, 0) / rizeNormals.et0.reduce((a, b) => a + b, 0);
close(rizeAI, 2.66, 0.05, "Rize AI ~ 2.66");
assert.equal(aridityClass(rizeAI), "Humid", "Rize is humid");

// --- soil properties soft scoring (EcoCrop edaphic envelopes)
const oakBerlinBase = scoreSpecies(qr, berlin);
assert.ok(oakBerlinBase.score > 0.9, "oak scores high in Berlin without soil constraint");

// Soft depth constraint: 130 cm soil for 150 cm depmin oak must apply a soft penalty (~0.933), NEVER 0.00 hard-kill!
const oakBerlin130cm = scoreSpecies(qr, { ...berlin, soil: { depth: 130 } });
assert.equal(oakBerlin130cm.factors.soilDepth, 0.5 + 0.5 * (130 / 150), "depth factor is soft linear penalty");
close(oakBerlin130cm.score, oakBerlinBase.score * (0.5 + 0.5 * (130 / 150)), 0.01, "oak in Berlin with 130cm depth retains >0.85 suitability");
assert.ok(oakBerlin130cm.score > 0.85, "oak is NOT hard-killed by 130cm soil depth");

// Texture matching & soft penalties:
// 1) Pinus sylvestris (Scots pine, text_opt: ['light', 'medium'], text_tol: ['heavy', 'light', 'medium'])
assert.ok(scotsPine.text_opt?.includes("light") && scotsPine.text_opt?.includes("medium"));
const pineLight = scoreSpecies(scotsPine, { ...berlin, soil: { texture: "light" } });
const pineMedium = scoreSpecies(scotsPine, { ...berlin, soil: { texture: "medium" } });
const pineHeavy = scoreSpecies(scotsPine, { ...berlin, soil: { texture: "heavy" } });
assert.equal(pineLight.factors.texture, 1.0, "optimal light texture receives 1.0");
assert.equal(pineMedium.factors.texture, 1.0, "optimal medium texture receives 1.0");
assert.equal(pineHeavy.factors.texture, 0.8, "tolerated heavy texture receives 0.8");

// 2) Acacia ancistrocarpa (text_opt: ['light'], text_tol: ['light', 'medium'])
const acaciaAnc = by("Acacia ancistrocarpa");
assert.deepEqual(acaciaAnc.text_opt, ["light"]);
const acLight = scoreSpecies(acaciaAnc, { ...berlin, soil: { texture: "light" } });
const acMedium = scoreSpecies(acaciaAnc, { ...berlin, soil: { texture: "medium" } });
const acHeavy = scoreSpecies(acaciaAnc, { ...berlin, soil: { texture: "heavy" } });
assert.equal(acLight.factors.texture, 1.0, "optimal texture receives 1.0");
assert.equal(acMedium.factors.texture, 0.8, "tolerated secondary texture receives 0.8");
assert.equal(acHeavy.factors.texture, 0.6, "suboptimal texture receives 0.6 soft penalty");

// Salinity caveat on alkaline/sodic soils
// pH is alkalinity, not salinity: a high-pH site must NOT trigger the
// salinity caveat (the pH trapezoid already scores alkalinity; the original
// conflation halved alkaline-tolerant species on user-measured pH 8.6)
const appleAlkaline = scoreSpecies(apple, { ...berlin, ph: 8.8 });
assert.equal(appleAlkaline.factors.salinity, null, "high pH alone never triggers the salinity factor");
const appleSaline = scoreSpecies(apple, { ...berlin, soil: { salinity: "high" } });
assert.equal(appleSaline.factors.salinity, 0.5, "measured high salinity demotes salt-sensitive species");
const noSalData = species.find(s => !s.sal_tol && s.ph);
assert.equal(scoreSpecies(noSalData, { ...berlin, soil: { salinity: "high" } }).factors.salinity, null,
  "species without SALR data are skipped, same policy as texture");

// --- USDA ternary simplex and FAO mapping
assert.equal(usdaTextureClass(92, 5, 3), "Sand", "USDA Sand centroid");
assert.equal(usdaTextureClass(40, 40, 20), "Loam", "USDA Loam centroid");
assert.equal(usdaTextureClass(20, 20, 60), "Clay", "USDA Clay centroid");
assert.equal(usdaTextureClass(50, 13, 37), "Sandy Clay", "USDA Sandy Clay starts at clay 35 (not 40)");
assert.equal(usdaTextureClass(20, 65, 15), "Silt Loam", "USDA Silt Loam");
assert.equal(usdaTextureClass(40, 40, 20, 25), "Organic", "SOM >= 20% is Organic");
assert.equal(faoTextureCategory("Sand"), "light");
assert.equal(faoTextureCategory("Loam"), "medium");
assert.equal(faoTextureCategory("Clay"), "heavy");
assert.equal(faoTextureCategory("Organic"), "organic");

// --- Saxton & Rawls (2006) pedotransfer physical monotonicity
const hydroLoam = saxtonRawlsHydrology(40, 20, 2.0, 1.35, 0, 100);
assert.ok(hydroLoam.thetaWp > 0 && hydroLoam.thetaWp < hydroLoam.thetaFc, "0 < thetaWp < thetaFc");
assert.ok(hydroLoam.thetaFc < hydroLoam.thetaSat && hydroLoam.thetaSat <= 1.0, "thetaFc < thetaSat <= 1.0");
assert.ok(hydroLoam.awcMm > 50 && hydroLoam.awcMm < 250, "Loam AWC is physically plausible (50-250 mm/m)");

// --- aggregateSoilProfile with mock SoilGrids layer response
const mockSoilLayers = [
  { name: "phh2o", unit_measure: { d_factor: 10 }, depths: [{ label: "0-5cm", values: { mean: 65 } }, { label: "5-15cm", values: { mean: 60 } }] },
  { name: "sand", unit_measure: { d_factor: 10 }, depths: [{ label: "0-5cm", values: { mean: 400 } }, { label: "5-15cm", values: { mean: 400 } }] },
  { name: "silt", unit_measure: { d_factor: 10 }, depths: [{ label: "0-5cm", values: { mean: 400 } }, { label: "5-15cm", values: { mean: 400 } }] },
  { name: "clay", unit_measure: { d_factor: 10 }, depths: [{ label: "0-5cm", values: { mean: 200 } }, { label: "5-15cm", values: { mean: 200 } }] },
];
const aggSoil = aggregateSoilProfile(mockSoilLayers, 100);
close(aggSoil.ph, 6.17, 0.05, "aggregated pH is weighted correctly");
assert.equal(aggSoil.usdaTexture, "Loam");
assert.equal(aggSoil.faoTexture, "medium");
assert.ok(aggSoil.hydrology.awcMm > 0);

// --- search normalization (de-accentuation and Turkish diacritics)
assert.equal(normalizeSearch("çam"), "cam");
assert.equal(normalizeSearch("ÇAM"), "cam");
assert.equal(normalizeSearch("ısırgan"), "isirgan");
assert.equal(normalizeSearch("ISIRGAN"), "isirgan");
assert.equal(normalizeSearch("İsırgan"), "isirgan");
assert.equal(normalizeSearch("şeker pancarı"), "seker pancari");
assert.equal(normalizeSearch("ŞEKER PANCARI"), "seker pancari");
assert.equal(normalizeSearch("göknar"), "goknar");
assert.equal(normalizeSearch("fındık"), "findik");
assert.equal(normalizeSearch("açúcar"), "acucar");
assert.equal(normalizeSearch("chêne"), "chene");
assert.equal(normalizeSearch("Quercus robur"), "quercus robur");
assert.equal(normalizeSearch(""), "");
assert.equal(normalizeSearch(null), "");
// decomposed forms and the non-Turkish regression guard (#17 review):
// toLocaleLowerCase('tr') must never be used here ("IPE" would become "ıpe")
assert.equal(normalizeSearch("İncir".normalize("NFD")), "incir");
assert.equal(normalizeSearch("i\u0307ncir"), "incir");
assert.equal(normalizeSearch("İNCİR"), "incir");
assert.equal(normalizeSearch("İSTANBUL"), "istanbul");
assert.equal(normalizeSearch("IPE"), "ipe");

// --- Köppen-Geiger climate classification (Peel et al. 2007)
assert.equal(koppenGeigerClass(berlin.tavg, berlin.prec), "Cfb", "Berlin is Cfb (Oceanic / Marine west coast)");
assert.equal(koppenGeigerClass(sevilleNormals.prec.map((_, i) => [11.0, 12.5, 15.6, 17.8, 21.8, 26.3, 28.5, 28.3, 24.6, 20.1, 14.8, 11.7][i]), sevilleNormals.prec), "Csa", "Seville is Csa (Hot-summer Mediterranean)");
assert.equal(koppenGeigerClass([0.2, 1.8, 6.2, 11.5, 16.4, 20.8, 24.2, 23.9, 19.2, 13.2, 6.8, 2.1], konyaNormals.prec), "BSk", "Konya is BSk (Cold semi-arid / steppe)");
assert.equal(koppenGeigerClass(giresun.tavg, giresun.prec), "Cfb", "Giresun slope fixture is Cfb (Oceanic / Marine Pontic)");
assert.equal(koppenGeigerClass(winnipeg.tavg, winnipeg.prec), "Dfb", "Winnipeg is Dfb (Warm-summer humid continental)");
assert.equal(koppenGeigerClass(saoPaulo.tavg, saoPaulo.prec), "Cfa", "São Paulo is Cfa/Cwa (Subtropical highland)");
assert.equal(koppenGeigerClass(null, null), null);
// Peel-fidelity guards (#18 review): summer is the WARMER half-year, so the
// Southern Hemisphere needs no latitude; the C/D boundary is Peel's 0 C, not
// Koppen's -3; and when both dry-summer and dry-winter hold, the wetter
// season decides (the paper's own Herberton example reads Cw, not Cs)
{
  const tavgS = [24, 24, 22, 18, 14, 10, 10, 12, 15, 18, 21, 23]; // southern: ONDJFM warm
  const precS = [200, 190, 160, 80, 60, 50, 45, 40, 70, 120, 150, 180];
  assert.equal(koppenGeigerClass(tavgS, precS), "Cfa", "S-hemisphere site classifies without any latitude input");
  const coldEdge = { tavg: [-1, 1, 5, 10, 15, 19, 22, 21, 17, 11, 5, 0], prec: Array(12).fill(70) };
  assert.ok(koppenGeigerClass(coldEdge.tavg, coldEdge.prec).startsWith("D"), "Tcold in (-3,0] is D per Peel, not C");
  const bothDry = {
    tavg: [10, 10, 11, 20, 24, 25, 25, 24, 20, 12, 10, 10],           // AMJJAS is the warm half
    prec: [90, 90, 3, 10, 200, 200, 200, 200, 200, 90, 90, 90],       // dry month in EACH half; summer wetter
  };
  assert.equal(koppenGeigerClass(bothDry.tavg, bothDry.prec), "Cwa", "both-dry tie-break goes to w when summer is wetter");
}
assert.equal(koppenGeigerClass([1, 2], [3, 4]), null);

// --- establishment strategy (direct seeding vs seedling planting) tests
// 1. Grass/herb species -> direct seeding
const grassStrat = establishmentStrategy({ porte: "grass" });
assert.equal(grassStrat.method, "direct_seeding");
assert.equal(grassStrat.directViable, true);
assert.equal(grassStrat.seedlingViable, true, "transplanting plugs is valid for herbs and grasses too");
assert.notEqual(grassStrat.confidence, "high", "a lifeform default is never high confidence");

const herbStrat = establishmentStrategy({ porte: "herb", annual: true });
assert.equal(herbStrat.method, "direct_seeding");
assert.equal(herbStrat.directViable, true);

// 2. Vine -> both direct and cuttings
const vineStrat = establishmentStrategy({ porte: "vine" });
assert.equal(vineStrat.method, "both");
assert.equal(vineStrat.directViable, true);
assert.equal(vineStrat.seedlingViable, true);

// 3. Tree: Fast-growing legume (Fabaceae / pioneer) on humid site (Hamburg AI=1.15) -> both viable (Muvuca).
// Pioneer status requires evidence: the fixture carries empirical orthodox
// storage like real Fabaceae records (data-free taxa resolve to seedlings).
const legumeSp = { porte: "tree", tree: true, family: "Fabaceae", gclass: "tropical_fast", storage: "orthodox", sw_1000g: 700.0 };
const humidLegumeStrat = establishmentStrategy(legumeSp, { ai: 1.15, annualRain: 1200 });
assert.equal(humidLegumeStrat.method, "both");
assert.equal(humidLegumeStrat.directViable, true);
assert.equal(humidLegumeStrat.seedlingViable, true);
assert.equal(humidLegumeStrat.labelKey, "Nursery seedlings · Direct seeding viable");

// 4. Tree: Same fast-growing legume on dry steppe (Konya AI=0.24, short wet window) -> conditional direct seeding with zaï micro-catchments
const aridLegumeStrat = establishmentStrategy(legumeSp, { ai: 0.24, annualRain: 320 });
assert.equal(aridLegumeStrat.method, "both");
assert.equal(aridLegumeStrat.directViable, true);
assert.equal(aridLegumeStrat.labelKey, "Nursery seedlings (preferred) · Direct seeding conditional");

// 5. Tree: Climax non-nut tree on dry steppe (Fraxinus / Oleaceae) -> nursery seedling standard
// (hardwood without pioneer/reserve adaptations requires container seedlings in drylands)
const aridAshStrat = establishmentStrategy({ porte: "tree", tree: true, family: "Oleaceae", gclass: "temperate_slow" }, { ai: 0.24, annualRain: 320 });
assert.equal(aridAshStrat.method, "seedling");
assert.equal(aridAshStrat.directViable, false);
assert.equal(aridAshStrat.labelKey, "Nursery seedlings (standard)");
assert.equal(aridAshStrat.confidence, "medium");
assert(!("dsfi" in aridAshStrat));

// 5b. Monotonicity invariant: irrigation must never degrade direct seeding viability
for (const testSp of [legumeSp, { porte: "tree", tree: true, family: "Oleaceae", gclass: "temperate_slow" }, { porte: "grass" }, { porte: "vine" }]) {
  const rainfed = establishmentStrategy(testSp, { ai: 0.24, annualRain: 320 });
  const irrigated = establishmentStrategy(testSp, { ai: 0.24, annualRain: 320, irrigated: true });
  assert.ok(!rainfed.directViable || irrigated.directViable, `Irrigation must not degrade direct viability for ${testSp.family || testSp.porte}`);
}

// 6. Tree: Large-seeded nut tree (Oak / Quercus / Fagaceae) -> both viable via buried acorn dibbling
const oakStrat = establishmentStrategy({ porte: "tree", tree: true, family: "Fagaceae", storage: "recalcitrant", sw_1000g: 3497.0 }, { ai: 1.15 });
assert.equal(oakStrat.method, "both");
assert.equal(oakStrat.directViable, true);
assert.equal(oakStrat.labelKey, "Nursery seedlings · Direct seeding viable (buried)");

// 7. Tree: Climax hardwood (Ash / Oleaceae) on humid site -> nursery seedling standard
const ashStrat = establishmentStrategy({ porte: "tree", tree: true, family: "Oleaceae", gclass: "temperate_slow" }, { ai: 1.15 });
assert.equal(ashStrat.method, "seedling");
assert.equal(ashStrat.directViable, false);
assert.equal(ashStrat.labelKey, "Nursery seedlings (standard)");

// 8. Tree: Micro-seeded species (Eucalyptus / Myrtaceae, 1.4g/1000 seeds) -> seedlings
// (smaller reserves establish worse from direct seeding; pelleting stays a directive)
const eucStrat = establishmentStrategy({ porte: "tree", tree: true, family: "Myrtaceae", storage: "orthodox", sw_1000g: 1.41 }, { ai: 1.15 });
assert.equal(eucStrat.method, "seedling");
assert.equal(eucStrat.directViable, false);
assert(eucStrat.directives.some(d => d.startsWith("Micro-seed directive")));
// 8b. Direct viability is monotone non-decreasing in seed mass within a guild
{
  let last = false;
  for (const g of [1, 3, 6, 7, 8, 20, 55, 200, 2000]) {
    const v = establishmentStrategy({ porte: "tree", tree: true, family: "Oleaceae", storage: "orthodox", sw_1000g: g }, { ai: 1.15 }).directViable;
    assert.ok(!last || v, `direct viability must not drop as seed mass rises (lost at ${g} g/1000)`);
    last = v;
  }
}
// 8c. Drier never makes direct seeding MORE viable (catalog-wide): semi-arid
// seasonal Seville vs humid Hamburg
{
  const seville = { ai: 0.32, prec: [39.1, 31.3, 79.5, 51.7, 27.8, 9.7, 1.2, 2.5, 24.1, 87.2, 58.7, 59.9], tavg: [11.0, 12.5, 15.6, 17.8, 21.8, 26.3, 28.5, 28.3, 24.6, 20.1, 14.8, 11.7] };
  const hamburg = { ai: 1.15, prec: Array(12).fill(65), tavg: [1, 2, 5, 9, 13, 16, 18, 18, 14, 10, 6, 3] };
  const inverted = species.filter(sp => establishmentStrategy(sp, seville).directViable && !establishmentStrategy(sp, hamburg).directViable).map(sp => sp.sci);
  assert.equal(inverted.length, 0, `direct seeding viable at Seville but not Hamburg: ${inverted.slice(0, 8).join(", ")}`);
}
// 8d. Vegetatively propagated crops are never told to direct-seed
for (const sci of ["Saccharum officinarum", "Musa acuminata", "Solanum tuberosum", "Allium sativum", "Ipomoea batatas"]) {
  const sp = by(sci); if (!sp) continue;
  const st = establishmentStrategy(sp, { ai: 1.15 });
  assert.equal(st.method, "vegetative", `${sci} is propagated vegetatively`);
  assert.equal(st.directViable, false);
}
// 8e. Chilling-sensitive seed is never told to cold-stratify
for (const sci of ["Litchi chinensis", "Dimocarpus longan", "Nephelium lappaceum"]) {
  const sp = by(sci); if (!sp) continue;
  const st = establishmentStrategy(sp, { ai: 1.15 });
  assert.ok(!st.directives.some(d => /cold moist stratification/i.test(d)), `${sci}: no cold stratification for tropical/recalcitrant seed`);
}

// 9. Phase-2: continuous seed-reserve advantage anchors (legacy gates land on round values)
close(seedReserveAdvantage(2), 0.10, 0.005, "advantage at 2 g/1000");
close(seedReserveAdvantage(1500), 0.90, 0.005, "advantage at 1500 g/1000");
assert.equal(seedReserveAdvantage(null), null);
assert.ok(seedReserveAdvantage(2) < seedReserveAdvantage(100) && seedReserveAdvantage(100) < seedReserveAdvantage(1500), "advantage is monotonic");
close(seedReserveAdvantage(55), 0.50, 0.01, "midpoint near 55 g/1000");

// 10. Phase-2: hydrothermal sowing window (Seville: Oct-Dec run, viable)
const sevilleWin = sowingWindow({ ai: 0.32, prec: [39.1, 31.3, 79.5, 51.7, 27.8, 9.7, 1.2, 2.5, 24.1, 87.2, 58.7, 59.9], tavg: [11.0, 12.5, 15.6, 17.8, 21.8, 26.3, 28.5, 28.3, 24.6, 20.1, 14.8, 11.7] });
assert.equal(sevilleWin.start, 9);
assert.equal(sevilleWin.length, 3);
assert.equal(sevilleWin.viable, true);
assert.equal(windowLabel(sevilleWin), "Oct–Dec");
// two soaking months are not enough for first-season establishment (duration rule)
const shortWin = sowingWindow({ ai: 0.5, prec: [0, 0, 0, 0, 0, 0, 0, 0, 0, 200, 200, 0], tavg: Array(12).fill(20) });
assert.equal(shortWin.viable, false);
// three marginal months fail the moisture-time rule with ET0 present
const marginalWin = sowingWindow({ ai: 0.4, prec: [60, 60, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0], tavg: Array(12).fill(20), et0: Array(12).fill(100) });
assert.equal(marginalWin.length, 3);
assert.equal(marginalWin.viable, false);
const strongWin = sowingWindow({ ai: 0.4, prec: [150, 150, 150, 0, 0, 0, 0, 0, 0, 0, 0, 0], tavg: Array(12).fill(20), et0: Array(12).fill(100) });
assert.equal(strongWin.viable, true);
// AI-only fallback mapping (UNEP-aligned)
assert.equal(sowingWindow({ ai: 0.24 }).length, 2);
assert.equal(sowingWindow({ ai: 0.24 }).viable, false);
assert.equal(sowingWindow({ ai: 0.8 }).viable, true);

// 11. Thin-evidence flag rule: identical numbers, different declared flags.
// Uncertain taxa never advise above low confidence, with no interval math.
const flagUncertain = { porte: "tree", tree: true, family: "Oleaceae", gclass: "temperate_slow", p_ds: 0.35, p_ds_lo: 0.30, p_ds_hi: 0.40, storage_confidence: "uncertain" };
const flagEmpirical = { porte: "tree", tree: true, family: "Oleaceae", gclass: "temperate_slow", p_ds: 0.35, p_ds_lo: 0.30, p_ds_hi: 0.40, storage_confidence: "empirical_species" };
assert.equal(establishmentStrategy(flagUncertain, { ai: 1.15 }).confidence, "low");
assert.equal(establishmentStrategy(flagEmpirical, { ai: 1.15 }).confidence, "medium");
const uncStrat = establishmentStrategy(flagUncertain, { ai: 1.15 });
assert(uncStrat.directives.some(d => d.includes("Uncertain seed storage physiology")));

// 12. Recalcitrant old-gate-vs-new-gate equivalence (catalog-wide): the
// interval-based rule (pDsLo >= 0.80) must agree with the legacy point rule
// ((pDs >= 0.80) || storage === "recalcitrant") for every catalog record.
// Any divergence fails loudly with the full list.
const recalcDiverg = species
  .filter(sp => ((sp.p_ds_lo >= 0.80) !== ((sp.p_ds >= 0.80) || sp.storage === "recalcitrant")))
  .map(sp => `${sp.sci} (storage=${sp.storage}, p_ds=${sp.p_ds}, p_ds_lo=${sp.p_ds_lo})`);
if (recalcDiverg.length) console.error("recalcitrant gate divergence:", recalcDiverg);
assert.equal(recalcDiverg.length, 0, `old/new recalcitrant gates diverge for ${recalcDiverg.length} species: ${recalcDiverg.join("; ")}`);


// --- Annual-vs-window rain consistency cap for G<12 perennials (#26, narrowed):
// rate-consistent (annual rain vs RMAX * 12/G), waived by exact-site native
// evidence, never for dormant trees, half never kill. The #26 draft compared
// annual rain to raw RMAX (#10's unit mismatch) and halved 99 species at Rize.
{
  const hanoi = {
    lat: 21.0278,
    tavg: [17.3, 18.5, 21.9, 24.9, 27.9, 29.7, 29.2, 28.5, 27.4, 24.8, 22.3, 17.7],
    tmin: [14.3, 15.5, 19.1, 21.7, 24.9, 26.7, 26.4, 25.9, 24.9, 21.9, 19.3, 14.6],
    prec: [65, 47, 76, 97, 212, 242, 302, 404, 348, 190, 59, 35],
    ph: null, absMin: 4.5,
  };
  const desertWattle = by("Acacia jensenii"); // G=4, desert tree, RMAX=500: 2078 mm > 500*12/4
  const dw = scoreSpecies(desertWattle, hanoi);
  assert.equal(dw.factors.raincap, true, "desert wattle hits the year-round rain cap in monsoon Hanoi");
  assert.ok(dw.factors.rain <= 0.5 && dw.score > 0, "capped to half, never killed");
  // wetland / poorly drained perennials are not "waterlogged" by wet sites
  for (const [sci, site] of [["Caltha palustris", rize], ["Phragmites communis", ordu], ["Alopecurus pratensis", rize], ["Agrostis stolonifera", rize]]) {
    const sp = by(sci); if (!sp) continue;
    assert.notEqual(scoreSpecies(sp, site).factors.raincap, true, `${sci} is not capped (rate-consistent threshold)`);
  }
  // exact-site native evidence waives the cap
  assert.notEqual(scoreSpecies(desertWattle, hanoi, { native: true }).factors.raincap, true, "native evidence waives the cap");
  // dormant trees already score annual rain: never capped
  for (const sp of species.filter(x => x.tree && (x.ktmpr ?? 99) <= -10).slice(0, 200))
    assert.notEqual(scoreSpecies(sp, rize).factors.raincap, true, `${sp.sci}: dormant trees are never capped`);
  // true annual crops are exempt
  assert.equal(scoreSpecies(barley, giresun).factors.rain, 1.0, "annual barley exempt in Giresun");
  // anchors untouched
  assert.ok(scoreSpecies(hazel, ordu, { countryNative: true }).score >= 0.4, "Ordu hazelnut retains suitability");
  assert.ok(scoreSpecies(tea, rize, { countryNaturalized: true }).score > 0.25, "Rize tea unaffected");
  // no cliff: a 1 mm change in annual rain cannot halve a species
  const boundarySp = by("Atriplex canescens"); // RMAX 600, G 4
  const flat = (mm) => ({ lat: 35, tavg: Array(12).fill(20), tmin: Array(12).fill(15), prec: [75, 75, 75, 75, ...Array(8).fill((mm - 300) / 8)], ph: 7, absMin: 10 });
  assert.equal(scoreSpecies(boundarySp, flat(600)).factors.rain, scoreSpecies(boundarySp, flat(601)).factors.rain, "no 1 mm cliff at RMAX");
}

// --- Evidence-Weighted Ranking & Tiebreak Architecture (#25)
// NOTE: the Ordu-coastal, Mumbai, Manaus and Curitiba-highland climates below
// are SYNTHETIC tuned fixtures (e.g. Ordu absMin -5.5 vs ERA5 -10.2, Curitiba
// absMin +0.5), testing the comparator, not the named real sites. Rank
// assertions are relational, not exact positions, so data growth can't flip them.
{
  const nativesL3 = JSON.parse(readFileSync(new URL("../data/natives_l3.json", import.meta.url)));

  // 1. Deterministic tiebreakScore priors and monotonicity
  const rowBase = { sp: { sci: "Exoticus vulgaris", uses: [] }, fit: 0.95, gbifCount: 0 };
  const ptsExotic = tiebreakScore(rowBase, null, {});
  const ptsNat = tiebreakScore(rowBase, null, { countryNaturalized: true });
  const ptsCountry = tiebreakScore(rowBase, null, { countryNative: true });
  const ptsExact = tiebreakScore(rowBase, null, { native: true, countryNative: true });
  assert.ok(ptsExact > ptsCountry && ptsCountry > ptsNat && ptsNat > ptsExotic,
    `native hierarchy: exact(${ptsExact}) > country(${ptsCountry}) > naturalized(${ptsNat}) > exotic(${ptsExotic})`);

  // GBIF nearby empirical presence boost (capped at +15)
  const ptsGbif10 = tiebreakScore({ ...rowBase, gbifCount: 10 }, null, {});
  const ptsGbif1000 = tiebreakScore({ ...rowBase, gbifCount: 1000 }, null, {});
  assert.ok(ptsGbif10 > ptsExotic && ptsGbif1000 > ptsGbif10 && ptsGbif1000 - ptsExotic <= 15.001,
    `GBIF log2 boost bounded at +15: ${ptsGbif1000 - ptsExotic}`);

  // Unresolved genus placeholder penalty (" sp.")
  const ptsGenus = tiebreakScore({ sp: { sci: "Chamaedorea sp.", uses: ["food"] }, fit: 1.0 }, null, {});
  assert.ok(ptsGenus < 0, `genus placeholder penalized below zero: ${ptsGenus}`);

  // NaN and malformed input resilience
  assert.ok(Number.isFinite(tiebreakScore({ sp: { sci: "Test sp." }, fit: NaN, gbifCount: null }, null, {})), "finite on NaN fit and null gbifCount");
  assert.ok(Number.isFinite(tiebreakScore({ sp: { sci: "Test sp." }, fit: undefined, gbifCount: -10 }, null, {})), "finite on undefined fit and negative gbifCount");

  // Helper: strict monotonicity guard (no lower-scoring species ever surpasses a higher-scoring one)
  const assertMonotonic = (list, name) => {
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i - 1].score >= list[i].score,
        `score monotonicity violated in ${name} at index ${i}: ${list[i - 1].score} < ${list[i].score}`);
    }
  };

  // 2. Ordu Hazelnut & Black Sea Benchmark (s001):
  // In an Ordu coastal orchard regime where Corylus avellana ties at 1.0, it must
  // rank in the top 10 (#1) rather than being buried under narrow-envelope exotics
  // (Lepidium meyenii, Atriplex canescens). At the s001 grid cell, native walnut
  // (Juglans regia) ranks #1 overall and hazelnut leads its score tier.
  const orduCoastal = {
    lat: 40.98,
    tavg: [6.9, 8.0, 9.2, 12.7, 16.3, 21.1, 23.3, 24.2, 21.3, 16.9, 12.8, 9.2],
    tmin: [3.6, 4.4, 5.6, 8.6, 12.6, 17.8, 20.1, 21.3, 18.1, 13.8, 9.4, 6.1],
    prec: [95, 70, 90, 62, 82, 84, 85, 80, 85, 100, 88, 90],
    ph: null, absMin: -5.5,
  };
  const orduRanked = species.map(sp => {
    const ev = {
      native: false,
      countryNative: !!(natives[sp.id]?.includes("TR")),
      countryNaturalized: !!(naturalized[sp.id]?.includes("TR")),
    };
    return { sp, ...scoreSpecies(sp, orduCoastal, ev) };
  }).sort((a, b) => (b.score - a.score) || (b.rankScore - a.rankScore));
  const hazelRank = orduRanked.findIndex(r => r.sp.sci === "Corylus avellana") + 1;
  assert.ok(hazelRank >= 1 && hazelRank <= 10, `Corylus avellana ranks in top 10 at Ordu coastal (${hazelRank})`);
  const macaRank = orduRanked.findIndex(r => r.sp.sci === "Lepidium meyenii") + 1;
  assert.ok(hazelRank < macaRank, `Corylus avellana (#${hazelRank}) outranks Andean maca (#${macaRank})`);
  assertMonotonic(orduRanked, "Ordu");

  // 3. Monsoon Rice & Genus-Placeholder Benchmark (s047):
  // Rice (Oryza sativa) must not be buried at #356 among 1.0 ties, and
  // Chamaedorea sp. must be demoted from #1 to the bottom of the 1.0 tier.
  const mumbai = {
    lat: 19.08,
    tavg: [24.2, 25.1, 27.1, 28.7, 29.7, 28.1, 26.5, 26.2, 26.6, 27.7, 26.8, 24.9],
    tmin: [18.7, 19.6, 22.1, 24.5, 26.4, 25.6, 24.6, 24.3, 24.2, 23.9, 21.9, 19.6],
    prec: [1, 1, 0, 0, 14, 502, 783, 535, 315, 91, 16, 8],
    ph: null, absMin: 13.0,
  };
  const mumbaiRanked = species.map(sp => {
    const ev = {
      native: false,
      countryNative: !!(natives[sp.id]?.includes("IN")),
      countryNaturalized: !!(naturalized[sp.id]?.includes("IN")),
    };
    return { sp, ...scoreSpecies(sp, mumbai, ev) };
  }).sort((a, b) => (b.score - a.score) || (b.rankScore - a.rankScore));
  const mumbaiOnes = mumbaiRanked.filter(r => r.score === 1).length;
  const riceRank = mumbaiRanked.findIndex(r => r.sp.sci === "Oryza sativa") + 1;
  const chamRank = mumbaiRanked.findIndex(r => r.sp.sci === "Chamaedorea sp.") + 1;
  assert.ok(riceRank < 320, `Oryza sativa elevated above #356 burial (#${riceRank})`);
  assert.ok(chamRank > 500 && chamRank >= mumbaiOnes - 5, `Chamaedorea sp. demoted from #1 to bottom of 1.0 ties (#${chamRank}/${mumbaiOnes})`);
  assertMonotonic(mumbaiRanked, "Mumbai");

  // 4. Amazon Agroforestry Cacao vs. Desert Colocynth Benchmark (s072):
  const manaus = {
    lat: -3.12,
    tavg: [26.5, 26.4, 26.5, 26.6, 26.8, 27.2, 27.6, 28.6, 28.9, 28.4, 27.6, 26.9],
    tmin: [24.2, 24.2, 24.3, 24.4, 24.5, 24.4, 24.3, 24.8, 25.1, 25.0, 24.7, 24.4],
    prec: [260, 255, 275, 260, 210, 95, 51, 43, 68, 112, 145, 190],
    ph: null, absMin: 20.5,
  };
  const manausRanked = species.map(sp => {
    const ev = {
      native: !!(nativesL3[sp.id]?.includes("BZN")),
      countryNative: !!(natives[sp.id]?.includes("BR")),
      countryNaturalized: !!(naturalized[sp.id]?.includes("BR")),
    };
    return { sp, ...scoreSpecies(sp, manaus, ev) };
  }).sort((a, b) => (b.score - a.score) || (b.rankScore - a.rankScore));
  const cacaoRank = manausRanked.findIndex(r => r.sp.sci === "Theobroma cacao") + 1;
  const colocynthRank = manausRanked.findIndex(r => r.sp.sci === "Citrullus colocynthis") + 1;
  assert.ok(cacaoRank < colocynthRank,
    `Theobroma cacao (#${cacaoRank}) ranks far above Citrullus colocynthis (#${colocynthRank})`);
  assertMonotonic(manausRanked, "Manaus");

  // 5. Curitiba Araucaria & Atlantic Forest Keystone Benchmark (s074):
  const curitibaHighland = {
    lat: -25.43,
    tavg: [21.5, 21.2, 20.5, 18.8, 16.5, 15.2, 14.8, 15.6, 17.5, 18.5, 19.3, 20.8],
    tmin: [16.5, 16.5, 15.5, 13.5, 11.0, 10.0, 9.7, 10.5, 12.0, 13.5, 14.5, 16.0],
    prec: [210, 175, 140, 95, 125, 120, 90, 105, 130, 175, 140, 180],
    ph: 5.5, absMin: 0.5,
  };
  const curitibaRanked = species.map(sp => {
    const ev = {
      native: !!(nativesL3[sp.id]?.includes("BZS")),
      countryNative: !!(natives[sp.id]?.includes("BR")),
      countryNaturalized: !!(naturalized[sp.id]?.includes("BR")),
    };
    return { sp, ...scoreSpecies(sp, curitibaHighland, ev) };
  }).sort((a, b) => (b.score - a.score) || (b.rankScore - a.rankScore));
  const araucariaRank = curitibaRanked.findIndex(r => r.sp.sci === "Araucaria angustifolia") + 1;
  {
    // every species ranked above Araucaria in its score tier is itself a regional native
    const ara = curitibaRanked[araucariaRank - 1];
    const ahead = curitibaRanked.slice(0, araucariaRank - 1).filter(r => r.score === ara.score);
    const nonNativeAhead = ahead.filter(r => !nativesL3[r.sp.id]?.includes("BZS")).map(r => r.sp.sci);
    assert.equal(nonNativeAhead.length, 0, `non-natives outrank native Araucaria in its tier: ${nonNativeAhead.join(", ")} (Araucaria #${araucariaRank})`);
  }
  assertMonotonic(curitibaRanked, "Curitiba");
}

// --- Wet-side monotonicity across [(ROPMX+RMAX)/2, RMAX*1.15] & scored window regime alignment
{
  const orduSum = ordu.prec.reduce((a, b) => a + b, 0);
  const rainSteps = [1000, 1100, 1200, 1368, 1400, 1437, 1610, 1650].map(mm => {
    const s = { ...ordu, prec: ordu.prec.map(p => p * mm / orduSum) };
    return { mm, rain: scoreSpecies(hazel, s, { countryNative: true }).factors.rain };
  });
  for (let i = 1; i < rainSteps.length; i++) {
    assert.ok(rainSteps[i].rain <= rainSteps[i - 1].rain,
      `wet-side rain factor must be monotonically non-increasing: ${rainSteps[i - 1].mm}mm (${rainSteps[i - 1].rain}) -> ${rainSteps[i].mm}mm (${rainSteps[i].rain})`);
  }
  assert.equal(rainSteps.find(x => x.mm === 1368).rain, 0.5,
    "1368 mm holds the 0.5 wet-margin floor rather than dipping below RMAX+1");
  assert.equal(rainSteps.find(x => x.mm === 1650).rain, 0,
    "beyond 1.15 * RMAX wet margin still excludes");

  // Dormant trees score annualRain (not warm-window partial rain), and irrigated lifts to ROPMN
  const hazelScored = scoreSpecies(hazel, ordu, { countryNative: true });
  close(hazelScored.window.rain, orduSum, 0.1, "Ordu hazelnut window.rain matches annualRain");
  assert.ok(hazelScored.window.months < 12, "Ordu hazelnut temperature window is <12 months");
  const oakScored = scoreSpecies(qr, berlin);
  close(oakScored.window.rain, berlin.prec.reduce((a, b) => a + b, 0), 0.1,
    "Berlin oak window.rain matches annualRain");
  const apricot = by("Prunus armeniaca");
  const apricotIrr = scoreSpecies(apricot, { ...malatya, irrigated: true }, { countryNative: true });
  assert.equal(apricotIrr.window.rain, apricot.rain[1],
    "irrigated Malatya apricot window.rain lifts to ROPMN");

  // Short-cycle non-dormant annual keeps its G-month window rain sum
  const cornScored = scoreSpecies(corn, ordu);
  const gCorn = Math.max(1, Math.min(12, Math.round(((corn.cycle[0] + corn.cycle[1]) / 2) / 30)));
  let cornWinSum = 0;
  for (let k = 0; k < gCorn; k++) cornWinSum += ordu.prec[(cornScored.window.start + k) % 12];
  close(cornScored.window.rain, cornWinSum, 0.1,
    "non-dormant annual window.rain equals its G-month seasonal rain");
}

// --- CMIP6 2040s delta-change bias correction (Ramirez-Villegas & Jarvis 2010; Maraun 2016)
{
  const era5 = { ...ordu, meanTemp: ordu.tavg.reduce((a, b) => a + b, 0) / 12, annualRain: ordu.prec.reduce((a, b) => a + b, 0) };
  // 1. Identity under zero GCM change despite systematic GCM cold/wet grid bias
  const biasedGcmBase = {
    tavg: era5.tavg.map(t => t - 3.0),
    tmin: era5.tmin.map(t => t - 3.0),
    prec: era5.prec.map(p => p + 25),
    absMin: era5.absMin - 3.0,
  };
  const zeroChange = applyClimateDelta(era5, biasedGcmBase, biasedGcmBase);
  assert.deepEqual(zeroChange.tavg, era5.tavg, "zero GCM anomaly preserves ERA5 tavg exactly");
  assert.deepEqual(zeroChange.tmin, era5.tmin, "zero GCM anomaly preserves ERA5 tmin exactly");
  assert.deepEqual(zeroChange.prec, era5.prec, "zero GCM anomaly preserves ERA5 prec exactly");
  assert.equal(zeroChange.absMin, era5.absMin, "zero GCM anomaly preserves ERA5 absMin");
  assert.equal(
    scoreSpecies(hazel, zeroChange, { countryNative: true }).score,
    scoreSpecies(hazel, era5, { countryNative: true }).score,
    "identity invariance keeps suitability score unchanged when GCM shows zero delta"
  );

  // 2. Unbiased GCM equivalence (when gcmBase matches ERA5, delta matches gcmFuture)
  const gcmFutUnbiased = {
    tavg: era5.tavg.map(t => t + 1.2),
    tmin: era5.tmin.map(t => t + 1.1),
    prec: era5.prec.map(p => p * 0.9),
    absMin: era5.absMin + 1.5,
  };
  const equiv = applyClimateDelta(era5, era5, gcmFutUnbiased);
  for (let m = 0; m < 12; m++) {
    close(equiv.tavg[m], gcmFutUnbiased.tavg[m], 1e-6, `unbiased month ${m} tavg`);
    close(equiv.prec[m], gcmFutUnbiased.prec[m], 1e-6, `unbiased month ${m} prec`);
  }
  close(equiv.absMin, gcmFutUnbiased.absMin, 1e-6, "unbiased absMin");

  // 3. Ordu real-world wet-bias removal: raw MRI-AGCM3-2-S reads ~1420 mm/yr (>1400 mm hazel RMAX),
  // while its own 2015-2024 baseline reads 1426 mm/yr (-0.4% change) over ERA5 1140 mm/yr.
  const scaleTo = (arr, targetSum) => {
    const s = arr.reduce((a, b) => a + b, 0);
    return arr.map(v => v * targetSum / s);
  };
  const mriBaseOrdu = {
    tavg: era5.tavg.map(t => t - 0.9),
    tmin: era5.tmin.map(t => t - 0.9),
    prec: scaleTo(era5.prec, 1426),
    absMin: -7.8,
  };
  const mriFutOrdu = {
    tavg: era5.tavg.map(t => t - 0.1),
    tmin: era5.tmin.map(t => t - 0.1),
    prec: scaleTo(era5.prec, 1420),
    absMin: -6.4,
  };
  const ordu2040 = applyClimateDelta(era5, mriBaseOrdu, mriFutOrdu);
  close(ordu2040.meanTemp, era5.meanTemp + 0.8, 0.05, "Ordu 2040s applies +0.8 C warming to ERA5 baseline");
  close(ordu2040.annualRain, 1135.2, 1.0, "Ordu 2040s avoids raw 1420 mm GCM wet bias");
  assert.equal(scoreSpecies(hazel, mriFutOrdu, { countryNative: true }).factors.rain, 0.5,
    "raw biased GCM falsely pushes Ordu hazelnut past 1400 mm RMAX");
  assert.ok(scoreSpecies(hazel, ordu2040, { countryNative: true }).factors.rain > 0.85,
    "delta correction prevents spurious 2040s rain exceedance on Ordu hazelnut");

  // 4. Dry-month ratio clamp ([0.25x, 3.0x] with 1 mm floor) & missing-baseline fallback
  const dryGcmBase = { tavg: Array(12).fill(20), tmin: Array(12).fill(15), prec: [2, 0.2, ...Array(10).fill(50)], absMin: 5 };
  const dryGcmFut = { tavg: Array(12).fill(21), tmin: Array(12).fill(16), prec: [0, 15, ...Array(10).fill(50)], absMin: 6 };
  const dryEra5 = { ...era5, prec: [10, 10, ...Array(10).fill(50)] };
  const clamped = applyClimateDelta(dryEra5, dryGcmBase, dryGcmFut);
  assert.equal(clamped.prec[0], 5, "1/(2) ratio yields 0.5x cleanly (bounded >= 0.25x)");
  assert.equal(clamped.prec[1], 30, "15/1 extreme wet jump capped at 3.0x");
  assert.ok(clamped.prec.every(Number.isFinite) && clamped.koppen != null, "bounded prec & valid koppen");
  const fallback = applyClimateDelta(era5, null, mriFutOrdu);
  assert.deepEqual(fallback.tavg, mriFutOrdu.tavg, "null gcmBase degrades gracefully to gcmFuture");
}

// --- Verified symbiotic nitrogen fixation (Sprent 2009; Pawlowski & Sirrenberg 2008)
{
  const positives = [
    "Alnus rubra",
    "Casuarina equisetifolia",
    "Elaeagnus angustifolia",
    "Hippophae rhamnoides",
    "Acacia tortilis",
    "Trifolium repens",
    "Chamaecrista nictitans",
    "Falcataria falcata",
  ];
  for (const sci of positives) {
    const sp = by(sci);
    assert.ok(sp && sp.nfix === true, `${sci} must carry nfix: true`);
  }

  // Negative controls: non-nodulating legumes (Caesalpinioideae / Detarioideae / Cercidoideae) + oak
  const negatives = [
    "Ceratonia siliqua",
    "Gleditsia triacanthos",
    "Tamarindus indica",
    "Bauhinia variegata",
    "Hymenaea courbaril",
    "Senna spectabilis",
    "Delonix regia",
    "Parkinsonia aculeata",
    "Schizolobium parahybum",
    "Parkia biglobosa", // conflicting nodulation reports: not tagged until resolved
    "Adenanthera pavonina",
    "Quercus robur",
  ];
  for (const sci of negatives) {
    const sp = by(sci);
    assert.ok(sp, `${sci} present in catalog`);
    assert.equal(sp.nfix, undefined, `${sci} must not be marked nfix`);
  }

  // Every Fabaceae/Leguminosae species in species.json must have its genus curated
  const nodCsv = readFileSync(new URL("../data/nodulation_traits.csv", import.meta.url), "utf8");
  const curatedGenera = new Set(nodCsv.trim().split(/\r?\n/).slice(1).map(l => l.split(",")[0].trim()));
  const uncurated = species
    .filter(s => s.family === "Fabaceae" || s.family === "Leguminosae")
    .filter(s => !curatedGenera.has(s.sci.split(" ")[0]))
    .map(s => s.sci);
  assert.deepEqual(uncurated, [], "all Fabaceae/Leguminosae genera in species.json are curated");

  // Every nfix species carries a real family: EcoCrop FAMNAME is empty for 69
  // legumes and holds "Cycadopsida" for Acacia nilotica (GBIF family overrides).
  const nfixWithoutFamily = species.filter(s => s.nfix && !s.family).map(s => s.sci);
  assert.deepEqual(nfixWithoutFamily, [], "all nitrogen-fixing species have a family");
  const uncuratedNfix = species.filter(s => s.nfix).filter(s => !curatedGenera.has(s.sci.split(" ")[0])).map(s => s.sci);
  assert.deepEqual(uncuratedNfix, [], "all nfix genera are curated in nodulation_traits.csv");
  const classAsFamily = species.filter(s => /opsida$/.test(s.family || "")).map(s => s.sci);
  assert.deepEqual(classAsFamily, [], "no species uses a botanical class as its family");
  for (const [sci, family] of [["Acacia nilotica", "Leguminosae"], ["Aronia alnifolia", "Rosaceae"], ["Donaldsonia stenopetala", "Moringaceae"]]) {
    assert.equal(by(sci).family, family, `${sci} family`);
  }
}

console.log("all checks passed");
console.log(`  oak@Berlin ${qrBerlin.score.toFixed(2)} | euc@Berlin ${egBerlin.score.toFixed(2)} | euc@SP ${egSP.score.toFixed(2)}`);
console.log(`  euc CO2e(10y) ${eucCo2.toFixed(0)} kg | oak CO2e(10y) ${co2eKgPerTree(oakSp, 10).toFixed(1)} kg`);
console.log(`  AI: Konya ${konyaAI.toFixed(2)} (${aridityClass(konyaAI)}) | Seville ${sevilleAI.toFixed(2)} (${aridityClass(sevilleAI)}) | Hamburg ${hamburgAI.toFixed(2)} (${aridityClass(hamburgAI)}) | Rize ${rizeAI.toFixed(2)} (${aridityClass(rizeAI)})`);
console.log(`  Köppen: Berlin ${koppenGeigerClass(berlin.tavg, berlin.prec)} | Seville ${koppenGeigerClass([11.0, 12.5, 15.6, 17.8, 21.8, 26.3, 28.5, 28.3, 24.6, 20.1, 14.8, 11.7], sevilleNormals.prec)} | Konya ${koppenGeigerClass([0.2, 1.8, 6.2, 11.5, 16.4, 20.8, 24.2, 23.9, 19.2, 13.2, 6.8, 2.1], konyaNormals.prec)} | Winnipeg ${koppenGeigerClass(winnipeg.tavg, winnipeg.prec)}`);
