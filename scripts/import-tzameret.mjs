// ייבוא מזונות ממאגר "צמרת" של משרד הבריאות (לבקשת המשתמש — הרחבה לאוכלי כל, לצמחונים ולמזון מעובד).
// שימוש: node scripts/import-tzameret.mjs <moh.json>   (הקובץ — טבלת המאגר מ-data.gov.il, מומרת ל-JSON: מערך שורות לפי כותרות העמודות)
// קורא את scripts/tzameret-picks.json (קוד, שם, יחידה, אלרגנים, "מעובד מאוד", נראות) וכותב src/foodsExtra.js.
// הערכים — ל-100 גרם, בסדר של F() ב-App.jsx. ערך חסר במאגר = 0, ונרשם ב-miss (כמו במזונות הקיימים).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = process.argv[2]; if (!src) { console.log("שימוש: node scripts/import-tzameret.mjs <moh.json>"); process.exit(1); }
const rows = JSON.parse(readFileSync(src, "utf8")); const byCode = new Map(rows.map(r => [String(r.Code), r]));
const picks = JSON.parse(readFileSync(path.join(root, "scripts/tzameret-picks.json"), "utf8"));
const n = v => (v === null || v === undefined || v === "" || v === "None") ? null : +v;
// מפתח באפליקציה ← עמודה במאגר (אומגה 3 = ALA + DHA + EPA + DPA; אומגה 6 = חומצה לינולאית; ויטמין A = RE; B9 = חומצה פולית)
const MAP = [["kcal","food_energy"],["protein","protein"],["carbs","carbohydrates"],["fat","total_fat"],["fiber","total_dietary_fiber"],["omega3",null],["omega6","linoleic"],["omega9","oleic"],
  ["vitA","vitamin_a_re"],["vitC","vitamin_c"],["vitD","vitamin_d"],["vitE","vitamin_e"],["vitK","vitamin_k"],["vitB1","thiamin"],["vitB2","riboflavin"],["vitB3","niacin"],["vitB6","vitamin_b6"],["vitB9","folate"],["vitB12","vitamin_b12"],
  ["calcium","calcium"],["iron","iron"],["zinc","zinc"],["magnesium","magnesium"],["potassium","potassium"],["selenium","selenium"],["iodine","iodine"],["choline","choline"],["copper","copper"],["manganese","manganese"],
  ["sodium","sodium"],["phosphorus","phosphorus"],["vitB5","pantothenic_acid"],["satFat","saturated_fat"],["cholesterol","cholesterol"]];
const r3 = v => Math.round(v * 1000) / 1000;
const foods = {}, units = {}; let missing = 0;
for (const p of picks) { const r = byCode.get(String(p.code)); if (!r) { missing++; console.log("✗ לא נמצא במאגר:", p.code, p.he); continue; }
  const per100 = {}, miss = [];
  for (const [k, col] of MAP) { let v;
    if (k === "omega3") { const parts = ["linolenic","docosahexanoic","eicosapentaenoic","docosapentaenoic"].map(c => n(r[c])); v = parts.every(x => x === null) ? null : parts.reduce((a, x) => a + (x || 0), 0); }
    else v = n(r[col]);
    if (v === null) { miss.push(k); v = 0; } per100[k] = r3(v); }
  foods[p.fk] = { he: p.he, en: p.en || p.he, emoji: p.emoji, cat: p.cat, logOnly: true, vis: p.vis, grp: p.g, ...(p.alg.length ? { alg: p.alg } : {}), ...(p.upf ? { upf: true } : {}), moh: p.code, ...(miss.length ? { miss } : {}), per100 };
  // יחידה בדידה (ביצה, פרוסה, שניצל, פילה…) — נספרת ומעוגלת ליחידות; יחידה של נפח או כמות (כף, כוס, גביע, מנה, קערה, חופן) — לפי משקל
  const discrete = !["כף","כוס","גביע","מנה","קערה","קערית","חופן","שקית קטנה","שורה"].includes(p.unit.he);
  units[p.fk] = { he: p.unit.he, hePl: p.unit.hePl, en: p.unit.en, enPl: p.unit.enPl, g: p.unit.g, ...(discrete ? { c: 1 } : {}) }; }
const head = `// נוצר אוטומטית ע"י scripts/import-tzameret.mjs — לא לערוך ידנית. מקור: מאגר "צמרת" של משרד הבריאות (גרסת אוגוסט 2026), ${Object.keys(foods).length} מזונות.
// logOnly = לא נכנס לתפריט האוטומטי (רק לבנייה עצמית וליומן). vis: meat = לאוכל/ת הכל, dairy = למי שאוכל/ת חלב וביצים, plant = לכולם.
// alg = אלרגנים (נכנסים לקבוצות הרגישות), upf = מעובד מאוד (NOVA 4, לבדיקת דיאטנית), moh = קוד המזון במאגר.\n`;
writeFileSync(path.join(root, "src/foodsExtra.js"), head + "export const FOODS_EXTRA=" + JSON.stringify(foods) + ";\nexport const FOODS_EXTRA_UNITS=" + JSON.stringify(units) + ";\n");
console.log(`✓ src/foodsExtra.js — ${Object.keys(foods).length} מזונות${missing ? `, ${missing} לא נמצאו` : ""}`);
