// בדיקה אוטומטית לפני שחרור (npm run check): בונה את האפליקציה בלי דפדפן ומייצרת שבועות לכמה פרופילים.
// נכשלת (קוד יציאה 1) על קריסה, ערכים לא תקינים, ארוחה ריקה, פריט "0 יחידות" או ממוצע קלורי שבועי רחוק מהיעד;
// מדווחת אזהרות (לא נכשלת) על חריגים ביום בודד, מזון כפול בארוחה ופרי בשברים בביניים.
import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FULL = process.argv.includes("--quick") ? 0 : 2; // --quick: בלי הסגנון המלא (איטי)
const src = readFileSync(path.join(root, "src/App.jsx"), "utf8") +
  "\nexport const __t={generateSimpleWeekPlan,generateWeekPlan,FDB,TEMP_FDB,DEF_RECIPES,recipeToFdbEntry,resolveHealthProfile,getDRI,ingNut,calcTDEE,goalPctOf,displayUnit,displayQtyG,recipeCatOfFk,RECIPE_ONLY_FKS,omniPlanFill,omniNutsSeedsWeek,isBakeBreadFk,bakeUnitG,SENS_GROUPS,simpleAnimalSubsWeek,OMNI_MEALS,OMNI_GROUP,omniKosherConflict,setSeedsOn,isOmniCup,displayUnit};\n";
const out = buildSync({ stdin: { contents: src, loader: "jsx", resolveDir: path.join(root, "src") }, bundle: true, write: false, format: "cjs", platform: "node",
  external: ["react", "react-dom"], logLevel: "silent", define: { "import.meta.env": JSON.stringify({ VITE_VARIANT: process.env.VITE_VARIANT || "" }) } });
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.sessionStorage = globalThis.localStorage; globalThis.window = globalThis;
globalThis.document = { addEventListener() {}, createElement() { return {}; }, documentElement: { style: {} } };
const mod = { exports: {} }; new Function("module", "exports", "require", out.outputFiles[0].text)(mod, mod.exports, createRequire(path.join(root, "src/x.js")));
const T = mod.exports.__t; T.DEF_RECIPES.forEach(r => { T.TEMP_FDB[r.id] = T.recipeToFdbEntry(r); });

const PROFILES = [
  { n: "שאלון: F45 ירידה", sex: "female", age: 45, height: 163, weight: 78, activity: "medium", goal: "lose" },
  { n: "F55 יעד 1,200", sex: "female", age: 55, height: 160, weight: 69, activity: "sedentary", goal: "lose" },
  { n: "M45 ירידה", sex: "male", age: 45, height: 178, weight: 105, activity: "low", goal: "lose" },
  { n: "F67 ירידה", sex: "female", age: 67, height: 160, weight: 80, activity: "low", goal: "lose" },
  { n: "F30 שמירה", sex: "female", age: 30, height: 165, weight: 62, activity: "medium", goal: "maintain" },
  { n: "M30 עלייה", sex: "male", age: 30, height: 180, weight: 75, activity: "high", goal: "gain" },
];
const BASE = fk => { const h = (T.FDB[fk] || T.TEMP_FDB[fk] || {}).he || fk;
  return /תורמוס/.test(h) ? "lupin" : /טופו/.test(h) ? "tofu" : /יוגורט סויה/.test(h) ? "soyYog" : /משקה סויה/.test(h) ? "soyMilk" : fk; };
const MEALS = ["breakfast", "snack", "lunch", "dinner"];
let fails = 0, warns = 0;
const fail = m => { fails++; console.log("  ✗ " + m); }, warn = m => { warns++; if (process.argv.includes("-v")) console.log("  ! " + m); };

function checkWeek(label, p, mode) {
  p.medical = ["none"]; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
  const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee)));
  const t0 = Date.now(); let wk;
  try { wk = mode === "simple" ? T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: p.sex === "male" ? 1.6 : 1.1 })
    : T.generateWeekPlan(tgt, p.weight, hp, dri, T.DEF_RECIPES.map(r => r.id), new Set()); }
  catch (e) { fail(`${label}: קריסה — ${e.message}`); return; }
  const W = wk.week || wk, secs = ((Date.now() - t0) / 1000).toFixed(1); const days = Object.keys(W).filter(k => /^d\d$/.test(k)).sort();
  if (days.length !== 7) fail(`${label}: ${days.length} ימים במקום 7`);
  let sumK = 0, iss = { dup: 0, frac: 0, out: 0 };
  for (const d of days) { let k = 0;
    for (const mk of MEALS) { const arr = W[d][mk] || []; if (!arr.length) fail(`${label} ${d}.${mk}: ארוחה ריקה`); const seen = {};
      for (const it of arr) { const n = T.ingNut(it.fk, it.g, it.soaked); if (!it.fk || !(it.g > 0) || !Number.isFinite(n.kcal)) { fail(`${label} ${d}.${mk}: פריט לא תקין ${it.fk} ${it.g}`); continue; }
        k += n.kcal; const fd = T.FDB[it.fk] || T.TEMP_FDB[it.fk];
        if (fd && ["אגוזים", "זרעים"].includes(fd.cat) && it.g > 45) fail(`${label} ${d}.${mk}: ${fd.he} ${Math.round(it.g)} גר' (אגוזים/זרעים — עד מנה רגילה)`); const b = BASE(it.fk); if (mk !== "snack" && seen[b] && b !== it.fk) iss.dup++; seen[b] = 1;
        if (fd && !fd._isRecipe && fd.cat !== "תבלינים") { const su = T.displayUnit(it.fk, fd, "he"); if (su && !su.weightOnly && su.g) { const q = T.displayQtyG(it.fk, fd, it.g) / su.g * (su.count || 1);
          if (q < 0.125) fail(`${label} ${d}.${mk}: כמות זעירה ${fd.he} ${q.toFixed(2)}`);
          if (fd.cat === "פרי" && Math.abs(q - Math.round(q)) > 0.01) { iss.frac++; warn(`${label} ${d}.${mk}: פרי בשברים — ${fd.he} ${q.toFixed(2)}`); } } }
        if (/^(wholeWheatBread|ryeBread)$/.test(it.fk) && Math.abs(it.g / 32 - Math.round(it.g / 32)) > 0.05) { iss.bfrac = (iss.bfrac || 0) + 1; warn(`${label} ${d}.${mk}: לחם בשברים — ${(it.g / 32).toFixed(2)} פרוסות`); }
        if (it.fk === "wholePita" && ![30, 60, 120, 180].some(v => Math.abs(it.g - v) < 1.5)) { iss.bfrac = (iss.bfrac || 0) + 1; warn(`${label} ${d}.${mk}: פיתה בשברים — ${Math.round(it.g)} גר'`); } } }
    // כללים קולינריים (לבקשת המשתמש): טופו גולמי — רק בתוך מנה; לחם/פיתה — תמיד עם ממרח או יוגורט סויה
    for (const mk of MEALS) { const arr = W[d][mk] || []; const he = fk => (T.FDB[fk] || T.TEMP_FDB[fk] || {}).he || fk;
      arr.filter(it => !(T.TEMP_FDB[it.fk] || {})._isRecipe && /טופו/.test(he(it.fk))).forEach(it => { iss.tofu = (iss.tofu || 0) + 1; warn(`${label} ${d}.${mk}: טופו גולמי לבד (${Math.round(it.g)} גר')`); });
      arr.filter(it => T.RECIPE_ONLY_FKS.has(it.fk)).forEach(it => { iss.ronly = (iss.ronly || 0) + 1; warn(`${label} ${d}.${mk}: ${he(it.fk)} ${Math.round(it.g)} גר' — מותר רק בתוך מנה או סלט`); });
      // אגוזים/זרעים: פריט אחד בארוחה, זרע עד כף; יוגורט סויה + משקה סויה באותה ארוחה; מתכון ברבעי מנה
      const ns = arr.filter(it => ["אגוזים", "זרעים"].includes((T.FDB[it.fk] || {}).cat));
      if (ns.length > 1) { iss.ns = (iss.ns || 0) + 1; warn(`${label} ${d}.${mk}: ${ns.length} פריטי אגוזים/זרעים — ${ns.map(it => he(it.fk)).join(", ")}`); }
      ns.filter(it => T.FDB[it.fk].cat === "זרעים" && it.g > (it.fk === "chiaseeds" ? 12 : 10) + 0.5).forEach(it => { iss.ns = (iss.ns || 0) + 1; warn(`${label} ${d}.${mk}: ${he(it.fk)} ${it.g} גר' — יותר מכף`); });
      const sy = x => /soyYogurt/.test(x.fk) || ((T.TEMP_FDB[x.fk] || {})._ings || []).some(i => /soyYogurt/.test(i.fk)), sm = x => /^soymilk/.test(x.fk);
      if (arr.some(sy) && arr.some(sm)) { iss.soy = (iss.soy || 0) + 1; warn(`${label} ${d}.${mk}: יוגורט סויה ומשקה סויה באותה ארוחה`); }
      arr.filter(it => (T.TEMP_FDB[it.fk] || {})._isRecipe && T.TEMP_FDB[it.fk]._servingG && !it._omni && !T.isBakeBreadFk(it.fk)).forEach(it => { const q = it.g / T.TEMP_FDB[it.fk]._servingG * 2; if (Math.abs(q - Math.round(q)) > 0.05) { iss.rq = (iss.rq || 0) + 1; warn(`${label} ${d}.${mk}: ${he(it.fk)} ${(q / 2).toFixed(2)} מנות`); } });
      const bread = arr.filter(it => /^(wholePita|wholeWheatBread|ryeBread)$/.test(it.fk) || T.isBakeBreadFk(it.fk));
      arr.filter(it => T.isBakeBreadFk(it.fk)).forEach(it => { iss.bake = (iss.bake || 0) + 1; const q = it.g / T.bakeUnitG(it.fk); if (Math.abs(q - Math.round(q)) > 0.05) { iss.bfrac = (iss.bfrac || 0) + 1; warn(`${label} ${d}.${mk}: מאפה בשברים — ${he(it.fk)} ${q.toFixed(2)} יחידות`); } });
      const spread = arr.some(it => /soyYogurt|peanutButter|tahini|hummus|avocado/i.test(it.fk) || ((T.TEMP_FDB[it.fk] || {})._isRecipe && T.recipeCatOfFk(it.fk) === "ממרחים"));
      if (bread.length && !spread) { iss.bread = (iss.bread || 0) + 1; warn(`${label} ${d}.${mk}: לחם בלי ממרח — ${arr.map(it => he(it.fk) + " " + Math.round(it.g)).join(", ")}`); } }
    for (const mk of ["breakfast", "lunch", "dinner"]) { const km = (W[d][mk] || []).reduce((t, it) => t + (T.ingNut(it.fk, it.g, it.soaked).kcal || 0), 0); if (k > 0 && km / k > 0.45) { iss.share = (iss.share || 0) + 1; warn(`${label} ${d}.${mk}: ${Math.round(km / k * 100)}% מהיום`); } }
    { const all = MEALS.flatMap(mk => W[d][mk] || []); if (!all.some(it => it.fk === "flaxseed" || it.fk === "chiaseeds" || ((T.TEMP_FDB[it.fk] || {})._ings || []).some(i => i.fk === "flaxseed" || i.fk === "chiaseeds"))) { iss.seed = (iss.seed || 0) + 1; warn(`${label} ${d}: בלי פשתן או צ׳יה`); } }
    { const na = MEALS.flatMap(mk => W[d][mk] || []).reduce((a, it) => a + (T.ingNut(it.fk, it.g, it.soaked).sodium || 0), 0); if (na > hp.sodiumMax * 1.02) { iss.na = (iss.na || 0) + 1; warn(`${label} ${d}: נתרן ${Math.round(na)} מ״ג מעל התקרה ${hp.sodiumMax}`); } }
    sumK += k; const lim = tgt <= 1250 ? 0.1 : 0.08; if (Math.abs(k - tgt) > tgt * lim) { iss.out++; warn(`${label} ${d}: ${Math.round(k)} קק״ל מול ${tgt}`); } }
  { const cnt = {}; days.forEach(d => MEALS.forEach(mk => (W[d][mk] || []).forEach(it => { if ((T.TEMP_FDB[it.fk] || {})._isRecipe && T.recipeCatOfFk(it.fk) === "ממרחים") cnt[it.fk] = (cnt[it.fk] || 0) + 1; })));
    Object.entries(cnt).filter(([, n]) => n > 3).forEach(([fk, n]) => { iss.spr = (iss.spr || 0) + 1; warn(`${label}: ממרח ${T.TEMP_FDB[fk].he} ${n} פעמים בשבוע`); }); }
  const avg = sumK / days.length, lim = tgt <= 1250 ? 0.08 : 0.05;
  if (Math.abs(avg - tgt) > tgt * lim) fail(`${label}: ממוצע ${Math.round(avg)} קק״ל מול יעד ${tgt}`);
  warns += iss.dup + iss.frac + (iss.tofu || 0) + (iss.bread || 0) + (iss.ronly || 0) + (iss.bfrac || 0) + (iss.spr || 0) + (iss.ns || 0) + (iss.soy || 0) + (iss.rq || 0) + (iss.seed || 0) + (iss.na || 0);
  console.log(`  ${Math.abs(avg - tgt) <= tgt * lim ? "✓" : "✗"} ${label} — יעד ${tgt}, ממוצע ${Math.round(avg)} (${secs} ש׳)${iss.out ? ` · ימים חריגים ${iss.out}` : ""}${iss.dup ? ` · כפילות ${iss.dup}` : ""}${iss.tofu ? ` · טופו לבד ${iss.tofu}` : ""}${iss.bread ? ` · לחם בלי ממרח ${iss.bread}` : ""}${iss.ronly ? ` · רק-בתוך-מנה לבד ${iss.ronly}` : ""}${iss.bake ? ` · מאפים ${iss.bake}` : ""}${iss.bfrac ? ` · לחם בשברים ${iss.bfrac}` : ""}${iss.spr ? ` · ממרח חוזר ${iss.spr}` : ""}${iss.ns ? ` · אגוזים/זרעים ${iss.ns}` : ""}${iss.soy ? ` · סויה כפולה ${iss.soy}` : ""}${iss.rq ? ` · רבעי מנה ${iss.rq}` : ""}${iss.seed ? ` · בלי פשתן/צ׳יה ${iss.seed}` : ""}${iss.na ? ` · נתרן מעל התקרה ${iss.na}` : ""}${iss.frac ? ` · פרי בשברים ${iss.frac}` : ""}${iss.share ? ` · ארוחה מעל 45% ${iss.share}` : ""}`);
}
// בדיקת המאגר (דצמבר 2026): ערך האנרגיה של כל מזון מול נוסחת Atwater (פחמימות נטו ×4, חלבון ×4, שומן ×9, סיבים ×2 — או פחמימות כוללות),
// ומתכון חריג למנה (מעל 900 קק"ל או 800 מ"ג נתרן) — כדי שטעות חדשה במאגר תתגלה מיד
console.log("🔎 בדיקת מאגר המזון");
{ const NOFIB = new Set(["lentilSprouts"]); let badF = 0, badR = 0;
  for (const [k, fd] of Object.entries(T.FDB)) { const p = fd.per100; if (!p || !(p.kcal > 20) || NOFIB.has(k)) continue;
    const a = p.protein * 4 + p.carbs * 4 + p.fat * 9 + (p.fiber || 0) * 2, b = a - (p.fiber || 0) * 4, best = Math.abs(a - p.kcal) < Math.abs(b - p.kcal) ? a : b;
    if (Math.abs(best - p.kcal) / p.kcal > 0.15 && Math.abs(best - p.kcal) > 15 && !/^(יין|בירה|ערק)/.test(fd.he || "")) { /* משקה אלכוהולי — האלכוהול (7 קק"ל לגרם) מסביר את הפער; הקלוריות לפי המאגר נכונות */ badF++; warn(`מאגר: ${fd.he} — ${p.kcal} קק"ל מול ${Math.round(best)} לפי אבות המזון`); } }
  for (const r of T.DEF_RECIPES) { const e = T.TEMP_FDB[r.id]; const n = T.ingNut(r.id, e._servingG); if (n.kcal > 900 || (n.sodium || 0) > 800) { badR++; warn(`מתכון: ${r.name} — מנה ${Math.round(n.kcal)} קק"ל, ${Math.round(n.sodium || 0)} מ"ג נתרן`); } }
  warns += 0; console.log(`  ${badF || badR ? "!" : "✓"} מזונות: ${Object.keys(T.FDB).length}${badF ? ` · אנרגיה לא עקבית ${badF}` : ""} · מתכונים: ${T.DEF_RECIPES.length}${badR ? ` · מנה חריגה ${badR}` : ""}`); }
console.log("🔎 בדיקת תפריטים — סגנון פשוט");
// ימים עם מנות מן החי ("אוכל/ת הכל", 3 ימים בשבוע): פריט אגוז/זרע אחד לכל היותר בארוחה, אגוזי מלך ולא שקדים;
// צ'יה ופשתן (לבקשת המשתמש, דצמבר 2026): כף יומית קבועה — רק בטבעוני; אצל אוכל/ת הכל וצמחוני/ת — מוצעת רק כשה-ALA של היום חסר
{ const OWN = new Set([0, 2, 4]); let bad = 0, seedDays = 0, suggested = 0; T.setSeedsOn(false);
  for (const p0 of PROFILES.slice(0, 3)) { const p = { ...p0, medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
    const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee)));
    const W = T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: p.sex === "male" ? 1.6 : 1.1 });
    const w1 = Object.fromEntries(Object.entries(W).map(([k, d]) => [k, OWN.has(+k.slice(1)) ? { breakfast: [], snack: [], lunch: [], dinner: [] } : d]));
    const w2 = T.omniNutsSeedsWeek(T.omniPlanFill(w1, d => OWN.has(d), tgt, new Set(), false, true), fk => !!T.FDB[fk]);
    for (const [k, d] of Object.entries(w2)) { if (!/^d\d$/.test(k)) continue; const all = MEALS.flatMap(mk => d[mk] || []);
      { const seeds = all.filter(i => (i.fk === "flaxseed" || i.fk === "chiaseeds") && !i._omni); if (seeds.length) { const ala = all.reduce((s, i) => s + (T.ingNut(i.fk, i.g, i.soaked).omega3 || 0), 0), alaS = seeds.reduce((s, i) => s + (T.ingNut(i.fk, i.g).omega3 || 0), 0), alaMin = p.sex === "male" ? 1.6 : 1.1;
        if (ala - alaS >= alaMin) { seedDays++; bad++; warn(`${p.n} ${k} (לא טבעוני): צ׳יה/פשתן בלי צורך (ALA בלעדיהם ${(ala - alaS).toFixed(2)})`); } else suggested++; } }
      if (OWN.has(+k.slice(1)) && all.some(i => i.fk === "almonds")) { bad++; warn(`${p.n} ${k} (מן החי): שקדים במקום אגוזי מלך`); }
      MEALS.forEach(mk => { const ns = (d[mk] || []).filter(i => ["אגוזים", "זרעים"].includes((T.FDB[i.fk] || {}).cat)); if (ns.length > 1) { bad++; warn(`${p.n} ${k}.${mk}: ${ns.length} פריטי אגוזים/זרעים`); } }); } }
  T.setSeedsOn(true); if (seedDays) fail(`צ׳יה/פשתן בלי צורך אצל לא טבעוני/ת ב-${seedDays} ימים`);
  console.log(`  ${bad ? "!" : "✓"} לא טבעוני/ת (צמחי + מן החי): בלי כף צ׳יה/פשתן קבועה (הוצעה רק כשחסר ALA — ${suggested} ימים), אגוז/זרע אחד בארוחה, אגוזי מלך${bad ? ` · ${bad} חריגות` : ""}`); }
// אלרגיות ורגישויות (אחרי שיחה עם דיאטנית): אף מזון מהקבוצה — לא כפריט, לא כרכיב במתכון, לא במנה מן החי
{ let bad = 0; const p = { ...PROFILES[0], medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
  const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee))); const OWN = new Set([0, 2, 4]);
  for (const k of ["milkProtein", "eggs", "celery", "fava", "lactose"]) { const ex = new Set(T.SENS_GROUPS[k].fks);
    const W = T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, ex, { alaMin: 1.1 });
    const w1 = Object.fromEntries(Object.entries(W).map(([d, v]) => [d, OWN.has(+d.slice(1)) ? { breakfast: [], snack: [], lunch: [], dinner: [] } : v]));
    const w2 = T.omniPlanFill(w1, d => OWN.has(d), tgt, ex, false, true);
    for (const [d, day] of Object.entries(w2)) { if (!/^d\d$/.test(d)) continue; for (const mk of MEALS) for (const it of [...((day.__fx || {})[mk] || []), ...(day[mk] || [])]) {
      const hit = ex.has(it.fk) ? it.fk : ((T.TEMP_FDB[it.fk] || {})._ings || []).map(i => i.fk).find(f => ex.has(f));
      if (hit) { bad++; fail(`רגישות ${T.SENS_GROUPS[k].he}: ${d}.${mk} — ${(T.FDB[hit] || {}).he || hit}${hit !== it.fk ? ` (בתוך ${(T.TEMP_FDB[it.fk] || {}).he || it.fk})` : ""}`); } } } }
  console.log(`  ${bad ? "✗" : "✓"} אלרגיות ורגישויות — חלבון החלב, ביצים, סלרי, פול, לקטוז: ${bad ? bad + " חריגות" : "אין מזון מוחרג בתפריט"}`); }
// מנות מן החי: כל פריט במאגר, אות ארוחה תקינה, מנה בינונית 150–900 קק"ל (ביניים בלבד — מ-80); מנות ההרחבה (x…) — בלי ערבוב בשר וחלב (כשרות)
{ let bad = 0; for (const x of T.OMNI_MEALS) { const miss = x.items.filter(([fk]) => !T.FDB[fk] && !T.TEMP_FDB[fk]).map(([fk]) => fk);
    if (miss.length) { bad++; fail(`מנה ${x.he}: פריט לא קיים — ${miss.join(", ")}`); continue; }
    if (!/^[blsd]+$/.test(x.m || "")) { bad++; fail(`מנה ${x.he}: אות ארוחה לא תקינה "${x.m}"`); }
    const k = x.items.reduce((a, [fk, g]) => a + (T.ingNut(fk, g).kcal || 0), 0); if (k < (x.m === "s" ? 80 : 150) || k > 900) { bad++; warn(`מנה ${x.he}: ${Math.round(k)} קק"ל`); } /* מנת ביניים בלבד — מ-80 */
    if (/^x[A-Z]/.test(x.id) && T.omniKosherConflict(x.items)) { bad++; fail(`מנה ${x.he}: בשר וחלב באותה מנה`); } }
  console.log(`  ${bad ? "!" : "✓"} מנות מן החי: ${T.OMNI_MEALS.length} (בוקר ${T.OMNI_MEALS.filter(x => x.m.includes("b")).length}, ביניים ${T.OMNI_MEALS.filter(x => x.m.includes("s")).length}, צהריים ${T.OMNI_MEALS.filter(x => x.m.includes("l")).length}, ערב ${T.OMNI_MEALS.filter(x => x.m.includes("d")).length})${bad ? ` · ${bad} בעיות` : ""}`); }
// אוכל/ת הכל — שבוע שכולו מן החי ("🍖 כל הארוחות מן החי", לבקשת הדיאטנית המחוזית — 28 ארוחות), 3 פרופילים × 2 שבועות.
// טיפוסי (ברירת המחדל): כמו שנוהג לאכול — כשל רק על קלוריות (±5%) ומגוון (מנה עד פעמיים; ים-תיכוני — עד 3); נתרן, שומן רווי, כולסטרול, בשר אדום, מעובד ודג — מידע (הפערים).
// ים-תיכוני: מחמיר — נתרן עד התקרה, שומן רווי פחות מ-10%, כולסטרול עד 300, בשר אדום עד 300 גר׳ נא, דג לפחות פעם, בלי מעובד
// 🌿🍖 מפחיתן/ית (ברירת המחדל: בוקר וערב צמחיים, ים-תיכוני) — קלוריות ביעד, מנה מן החי בכל ארוחה שאינה צמחית, הארוחות הצמחיות צמחיות
function flexiWeek() { let days = 0, kc = 0, tg = 0, bad = 0;
  for (const p0 of PROFILES.slice(0, 3)) for (let r = 0; r < 2; r++) { const p = { ...p0, medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
    const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee))); const own = (d, mk) => !["breakfast", "dinner"].includes(mk);
    const W = T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: p.sex === "male" ? 1.6 : 1.1 });
    const w1 = Object.fromEntries(Object.entries(W).map(([k, d]) => [k, /^d\d$/.test(k) ? Object.fromEntries(MEALS.map(mk => [mk, own(+k.slice(1), mk) ? [] : d[mk] || []])) : d]));
    const w2 = T.omniNutsSeedsWeek(T.omniPlanFill(w1, own, tgt, new Set(), false, true), fk => !!T.FDB[fk], true);
    for (const [k, d] of Object.entries(w2)) { if (!/^d\d$/.test(k)) continue; days++; tg += tgt;
      for (const mk of MEALS) { const a = d[mk] || []; const om = a.some(it => it._omni); if (own(0, mk) !== om) { bad++; fail(`מפחיתן/ית ${p.n} ${k} ${mk}: ${om ? "מנה מן החי בארוחה צמחית" : "אין מנה מן החי"}`); }
        kc += a.reduce((t, it) => t + (T.ingNut(it.fk, it.g, it.soaked).kcal || 0), 0); } } }
  const pct = kc / tg * 100; if (Math.abs(pct - 100) > 5) fail(`מפחיתן/ית: קלוריות ${Math.round(pct)}%`);
  console.log(`  ${bad || Math.abs(pct - 100) > 5 ? "✗" : "✓"} מפחיתן/ית — בוקר וערב צמחיים, ים-תיכוני (${days} ימים): ${Math.round(pct)}% מהיעד`); }
function omniHeavy(med) { let days = 0; const qs = { salad: 0, carb: 0, cup: 0, na: 0, treat: 0, drink: 0, upfK: 0, kc: 0, coffee: 0, sugar: 0, fri: 0, hamin: 0, wkd: 0 }; const sum = { kcal: 0, na: 0, sf: 0, ch: 0, pr: 0, tgt: 0, cap: 0 }; const wk = [];
  for (const p0 of PROFILES.slice(0, 3)) for (let r = 0; r < 2; r++) { const p = { ...p0, medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
    const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee))); const own = () => true;
    const W = T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: p.sex === "male" ? 1.6 : 1.1 });
    const w1 = Object.fromEntries(Object.entries(W).map(([k, d]) => [k, /^d\d$/.test(k) ? Object.fromEntries(MEALS.map(mk => [mk, own(+k.slice(1), mk) ? [] : d[mk] || []])) : d]));
    const w2 = T.omniNutsSeedsWeek(T.omniPlanFill(w1, own, tgt, new Set(), false, med), fk => !!T.FDB[fk], med);
    const w = { red: 0, proc: 0, fish: 0, ids: {} }; const ST = /^om(WhiteRice|Pasta|Mashed|RoastPotato|Fries|Couscous)$|^(bulgur|quinoa|brownRice|couscous)/;
    for (const [k, d] of Object.entries(w2)) { if (!/^d\d$/.test(k)) continue; days++; sum.tgt += tgt; sum.cap += hp.sodiumMax;
      if (MEALS.reduce((n, mk) => n + (d[mk] || []).filter(it => it.fk === "omIsraeliSalad").length, 0) > 2) { qs.salad++; warn(`מן החי ${med ? "ים-תיכוני" : "טיפוסי"} ${p.n} ${k}: סלט ישראלי יותר מפעמיים ביום`); }
      for (const mk of MEALS) { const a = d[mk] || []; const id = (a.find(it => it._omni) || {})._omni;
        if (!id) fail(`כל הארוחות מן החי (${med ? "ים-תיכוני" : "טיפוסי"}) ${p.n} ${k} ${mk}: אין מנה מן החי`);
        { const pr = a.filter(it => { const g = T.OMNI_GROUP[it.fk]; return g && g[1] >= 0.9 && ["fish", "poultry", "red"].includes(g[0]); }).reduce((t, it) => t + it.g, 0), st = a.filter(it => ST.test(it.fk)).reduce((t, it) => t + it.g, 0);
          if (pr > 0 && st > pr * 2.5) { qs.carb++; warn(`מן החי ${p.n} ${k} ${mk}: פחמימה ${Math.round(st)} גר׳ ליד ${Math.round(pr)} גר׳ חלבון`); } }
        if (k === "d5" && mk === "dinner") { qs.wkd++; if (String(id || "").startsWith("xFridayDinner")) qs.fri++; } if (k === "d6" && mk === "lunch" && String(id || "").startsWith("hamin")) qs.hamin++;
        a.forEach(it => { if (it.fk === "omCoffee") qs.coffee++; if (it.fk === "mz4500") qs.sugar++; });
        a.forEach(it => { const n = T.ingNut(it.fk, it.g, it.soaked).kcal || 0; qs.kc += n; if (T.FDB[it.fk]?.upf) qs.upfK += n; if (T.FDB[it.fk]?.grp === "drinks") qs.drink++; });
        if (mk === "snack" && /^(t[A-Z]|bamba|cookies|cakeSlice|iceCream|chocoMilk)/.test(String(id || "").split(":")[0])) qs.treat++;
        if (!med) { const mna = a.reduce((t, it) => t + (T.ingNut(it.fk, it.g, it.soaked).sodium || 0), 0); if (mna > 2000 * 1.05) { qs.na++; fail(`מן החי טיפוסי ${p.n} ${k} ${mk}: ארוחה עם ${Math.round(mna)} מ״ג נתרן (מעל 2,000)`); } }
        a.forEach(it => { if (T.isOmniCup(it.fk)) { const u = T.displayUnit(it.fk, T.FDB[it.fk], "he"); if (u && u.g && Math.abs(it.g / u.g - Math.round(it.g / u.g)) > 0.01) { qs.cup++; warn(`מן החי ${p.n} ${k}: ${T.FDB[it.fk].he} ${it.g} גר׳ (לא גביע שלם)`); } } }); if (id) { const did = String(id).split(":")[0]; w.ids[did] = (w.ids[did] || 0) + 1; }
        const gs = new Set(); a.forEach(it => { const g = T.OMNI_GROUP[it.fk]; if (!g) return; gs.add(g[0]); if (g[0] === "red") w.red += (it.g || 0) * g[1] / 0.7; }); if (gs.has("processed")) w.proc++; if (gs.has("fish")) w.fish++; }
      const t = MEALS.flatMap(mk => d[mk] || []).reduce((a, it) => { const n = T.ingNut(it.fk, it.g, it.soaked); a.kcal += n.kcal || 0; a.na += n.sodium || 0; a.sf += n.satFat || 0; a.ch += n.cholesterol || 0; a.pr += n.protein || 0; return a; }, { kcal: 0, na: 0, sf: 0, ch: 0, pr: 0 });
      ["kcal", "na", "sf", "ch", "pr"].forEach(x => sum[x] += t[x]); }
    wk.push(w); }
  const avg = x => sum[x] / days, sfPct = sum.sf * 9 / sum.kcal * 100, kPct = sum.kcal / sum.tgt * 100, naCap = sum.cap / days;
  const maxRed = Math.max(...wk.map(w => w.red)), maxProc = Math.max(...wk.map(w => w.proc)), minFish = Math.min(...wk.map(w => w.fish)), maxRep = Math.max(...wk.flatMap(w => Object.values(w.ids)));
  const errs = []; if (Math.abs(kPct - 100) > 5) errs.push(`קלוריות ${Math.round(kPct)}%`); if (maxRep > (med ? 3 : 2)) errs.push(`מנה חוזרת ${maxRep} פעמים`); /* ים-תיכוני — מאגר מצומצם יותר (בלי מעובד, בשר אדום מוגבל): עד 3 */
  if (med) { if (avg("na") > naCap) errs.push(`נתרן ${Math.round(avg("na"))} מעל ${Math.round(naCap)}`); if (sfPct >= 10) errs.push(`שומן רווי ${sfPct.toFixed(1)}%`); if (avg("ch") > 300) errs.push(`כולסטרול ${Math.round(avg("ch"))}`);
    if (maxRed > 300 * 1.1) errs.push(`בשר אדום עד ${Math.round(maxRed)} גר׳ נא בשבוע`); if (maxProc > 0) errs.push(`${maxProc} מנות מעובדות בשבוע`); if (minFish < 1) errs.push(`רק ${minFish} מנות דג בשבוע`); }
  const lbl = med ? "ים-תיכוני" : "טיפוסי"; errs.forEach(e => fail(`כל הארוחות מן החי (${lbl}): ${e}`));
  console.log(`  ${errs.length ? "✗" : "✓"} כל הארוחות מן החי — ${lbl} (${days} ימים): ${Math.round(kPct)}% מהיעד, חלבון ${Math.round(avg("pr"))} גר׳, נתרן ${Math.round(avg("na"))} (תקרה ${Math.round(naCap)}), שומן רווי ${sfPct.toFixed(1)}%, כולסטרול ${Math.round(avg("ch"))} · בשר אדום עד ${Math.round(maxRed)} גר׳ נא, מעובד עד ${maxProc}, דג לפחות ${minFish}, חזרה מרבית ${maxRep} · סלט ישראלי 3+ ביום ${qs.salad} · פחמימה מעל פי 2.5 מהחלבון ${qs.carb} · חצי גביע ${qs.cup}${med ? "" : ` · ארוחה מעל 2,000 מ״ג נתרן ${qs.na} · חטיף/ממתק ${(qs.treat / wk.length).toFixed(1)} בשבוע · שתייה ממותקת ${(qs.drink / wk.length).toFixed(1)} · מעובד מאוד ${Math.round(qs.upfK / qs.kc * 100)}% · קפה ${(qs.coffee / wk.length).toFixed(1)} בשבוע (סוכר ${(qs.sugar / wk.length).toFixed(1)}) · ארוחת שישי ${qs.fri}/${qs.wkd} · חמין בשבת ${qs.hamin}/${wk.length}`}`);
  if (!med) { if (qs.coffee / wk.length < 5) warn(`טיפוסי: קפה רק ${(qs.coffee / wk.length).toFixed(1)} בשבוע`); if (qs.fri < qs.wkd) warn(`טיפוסי: ארוחת שישי ${qs.fri}/${qs.wkd}`); }
  if (med && (qs.coffee || qs.sugar || qs.fri)) fail(`ים-תיכוני: קפה/סוכר/ארוחת שישי הופיעו (${qs.coffee}/${qs.sugar}/${qs.fri})`);
  if (!med) { const tw = qs.treat / wk.length, dw = qs.drink / wk.length; if (tw < 3 || tw > 6) warn(`טיפוסי: חטיף/ממתק ${tw.toFixed(1)} בשבוע (צפוי 3–6)`); if (dw < 2 || dw > 4) warn(`טיפוסי: שתייה ממותקת ${dw.toFixed(1)} בשבוע (צפוי 2–4)`); }
  if (med && (qs.treat || qs.drink)) fail(`ים-תיכוני: חטיפים/ממתקים ${qs.treat}, שתייה ממותקת ${qs.drink}`); }
omniHeavy(false); omniHeavy(true); flexiWeek();
// צמחוני/ת עם "יותר חלב וביצים": מוצר חלב או ביצה ברוב הארוחות העיקריות (בוקר, צהריים, ערב; הביניים — פרי) (6 שבועות, לפחות 65%; ב-24 שבועות: 68%–100%, חציון 79%; בלי האפשרות — כ-43%), קלוריות ביעד
{ let meals = 0, withA = 0, kOut = 0; for (const p0 of PROFILES.slice(0, 3)) { const p = { ...p0, medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax;
  const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee)));
  for (let r = 0; r < 2; r++) { const W = T.simpleAnimalSubsWeek(T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: 1.1 }), new Set(), null, false, true);
    for (const [k, d] of Object.entries(W)) { if (!/^d\d$/.test(k)) continue; let kc = 0; for (const mk of MEALS) { const a = d[mk] || []; if (mk !== "snack") { meals++; if (a.some(it => (T.FDB[it.fk] || {}).cat === "מן החי")) withA++; } /* ביניים — פרי או פרי ועוגייה (לבקשת המשתמש), לא נספר */ kc += a.reduce((t, it) => t + (T.ingNut(it.fk, it.g, it.soaked).kcal || 0), 0); }
      if (Math.abs(kc - tgt) > tgt * 0.08) { kOut++; warn(`יותר חלב וביצים ${p.n} ${k}: ${Math.round(kc)} קק״ל מול ${tgt}`); } } } }
  const share = withA / meals; if (share < 0.65) fail(`יותר חלב וביצים: רק ${Math.round(share * 100)}% מהארוחות עם חלב או ביצים`);
  console.log(`  ${share >= 0.65 && !kOut ? "✓" : "!"} יותר חלב וביצים: ${Math.round(share * 100)}% מהארוחות עם חלב או ביצים${kOut ? ` · ימים מחוץ ליעד ${kOut}` : ""}`); }
// צמחוני/ת, תפריט פשוט (בדיקה באתר כצמחוני): אחרי ההחלפות לחלב וביצים — נתרן יומי בתקרה (כשל); מתכון פעמיים ביום, תורמוס
// מבושל ביותר מ-3 ימים, חלב ליד משקה, ירק לבד מעל 150 גר' (אזהרה)
{ T.setSeedsOn(false); let naBad = 0, dup = 0, lupBad = 0, milkDr = 0, bigV = 0, n = 0; const isR = fk => T.TEMP_FDB[fk]?._isRecipe;
  for (const p0 of PROFILES.slice(0, 3)) { const p = { ...p0, medical: ["none"] }; const hp = T.resolveHealthProfile(p); const dri = T.getDRI(p.age, p.sex, false); dri._naCap = hp.sodiumMax; const cap = hp.sodiumMax || 2300;
    const tdee = T.calcTDEE(p.height, p.weight, p.age, p.sex, p.activity); const tgt = Math.round(tdee * (1 + T.goalPctOf(p, tdee)));
    for (let r = 0; r < 2; r++) { const W = T.simpleAnimalSubsWeek(T.generateSimpleWeekPlan(tgt, T.DEF_RECIPES, dri, p.weight, hp, new Set(), { alaMin: p.sex === "male" ? 1.6 : 1.1 }), new Set(), null, false, false, hp.sodiumMax); let lupD = 0;
      for (const [k, d] of Object.entries(W)) { if (!/^d\d$/.test(k)) continue; n++; let na = 0; const rc = {}; let lup = false;
        for (const mk of MEALS) { const a = d[mk] || []; for (const it of a) { na += T.ingNut(it.fk, it.g, it.soaked).sodium || 0; if (isR(it.fk)) rc[it.fk] = (rc[it.fk] || 0) + 1; if (it.fk === "lupinBeansCooked") lup = true;
            if (["greenBeans", "carrot", "tomato", "redPepper", "cucumber", "mushroom"].includes(it.fk) && it.g > 150.5) { bigV++; warn(`צמחוני ${p.n} ${k}: ${it.fk} ${it.g} גר׳`); } }
          const dr = a.filter(x => /^soymilk|^milk|^oatMilk/.test(x.fk) || (isR(x.fk) && T.recipeCatOfFk(x.fk) === "משקאות")); if (dr.length > 1 && dr.some(x => isR(x.fk) || /^milk/.test(x.fk))) { milkDr++; warn(`צמחוני ${p.n} ${k} ${mk}: משקה כפול (שייק/חלב)`); } }
        if (lup) lupD++; if (na > cap * 1.02) { naBad++; fail(`צמחוני ${p.n} ${k}: נתרן ${Math.round(na)} מעל ${cap}`); }
        Object.entries(rc).forEach(([fk, c]) => { if (c > 1) { dup++; warn(`צמחוני ${p.n} ${k}: ${T.TEMP_FDB[fk].he} פעמיים ביום`); } }); }
      if (lupD > 3) { lupBad++; warn(`צמחוני ${p.n}: תורמוס מבושל ב-${lupD} ימים`); } } }
  T.setSeedsOn(true);
  console.log(`  ${naBad ? "✗" : dup || lupBad || milkDr || bigV ? "!" : "✓"} צמחוני, תפריט פשוט (${n} ימים): נתרן מעל התקרה ${naBad} · מתכון פעמיים ביום ${dup} · שבועות עם תורמוס ביותר מ-3 ימים ${lupBad} · משקה כפול ${milkDr} · ירק לבד מעל 150 גר׳ ${bigV}`); }
PROFILES.forEach(p => checkWeek(p.n, { ...p }, "simple"));
if (FULL) { console.log("🔎 סגנון מלא"); PROFILES.slice(0, FULL).forEach(p => checkWeek(p.n, { ...p }, "full")); }
console.log(fails ? `\n❌ ${fails} כשלים, ${warns} אזהרות` : `\n✅ הכל תקין (${warns} אזהרות${warns && !process.argv.includes("-v") ? " — פירוט: -v" : ""})`);
process.exit(fails ? 1 : 0);
