/*
 * PlantVitalis demo2 — כניסה עם שם וקוד אישי + יומן כניסות + דוח ביקורים (Google Apps Script)
 * ============================================================================
 * הקמה חד-פעמית (כ-10 דקות):
 *  1. ב-Google Drive: חדש → Google Sheets. שם הגיליון: "PlantVitalis — כניסות להדגמה".
 *  2. בגיליון: הרחבות (Extensions) → Apps Script. למחוק את מה שכתוב שם ולהדביק את כל הקובץ הזה. לשמור (💾).
 *  3. בתפריט הפונקציות למעלה לבחור "setup" ← הפעלה (Run). לאשר את ההרשאות (חשבון Google שלך).
 *     נוצרות הלשוניות "קודים", "כניסות", "ביקורים" ו"דוח", תפריט "📊 PlantVitalis" ורענון אוטומטי של הדוח כל שעה.
 *  4. Deploy (פריסה) → New deployment → סוג: Web app.
 *     Execute as: Me.  Who has access: Anyone.  → Deploy. להעתיק את כתובת ה-Web app (מסתיימת ב-/exec)
 *     ולשלוח אותה ל-Claude — היא נכנסת לאפליקציה פעם אחת.
 *
 * שימוש יומיומי (בלי עדכון לאפליקציה):
 *  - קוד חדש: בתפריט הפונקציות לבחור "newCode" ← Run — נוספת שורה בלשונית "קודים" עם קוד אקראי.
 *    למלא את השם בעמודה B ולשלוח לאדם את הקוד. (אפשר גם להקליד קוד ידנית.)
 *  - ביטול גישה: בעמודה "פעיל" לכתוב "לא". תוקף: תאריך בעמודה "בתוקף עד" (אחריו הקוד לא נכנס).
 *  - מי נכנס ומתי: לשונית "כניסות" (כל ניסיון כניסה).
 *  - דוח ביקורים (לבקשת המשתמש): לשונית "דוח" — שורה לכל אדם: כניסה ראשונה ואחרונה, מספר ביקורים, ימים פעילים,
 *    דקות שימוש, מכשירים, לשוניות ותפריטים שנבנו. מתעדכן כל שעה, או מיד מהתפריט "📊 PlantVitalis ← רענון דוח".
 *    הפירוט — בלשונית "ביקורים" (שורה לכל פתיחה של האפליקציה). נאסף רק שימוש — לא מידע תזונתי.
 *  - שינוי בקובץ הזה דורש Deploy → Manage deployments → עריכה → Version: New version (הכתובת נשארת).
 */
const SHEET_CODES = "קודים", SHEET_LOG = "כניסות", SHEET_VISITS = "ביקורים", SHEET_REPORT = "דוח";
const VISIT_HEAD = ["התחלה", "שם", "קוד", "מכשיר", "נראה לאחרונה", "דקות פעילות", "לשוניות", "תפריטים שנבנו", "מזהה ביקור"];

function setup() {
  const ss = SpreadsheetApp.getActive();
  let c = ss.getSheetByName(SHEET_CODES);
  if (!c) { c = ss.insertSheet(SHEET_CODES); c.appendRow(["קוד", "שם", "פעיל (כן/לא)", "בתוקף עד", "הערה"]); c.setFrozenRows(1); }
  let l = ss.getSheetByName(SHEET_LOG);
  if (!l) { l = ss.insertSheet(SHEET_LOG); l.appendRow(["תאריך ושעה", "שם שהוזן", "קוד", "תוצאה", "מכשיר"]); l.setFrozenRows(1); }
  let v = ss.getSheetByName(SHEET_VISITS);
  if (!v) { v = ss.insertSheet(SHEET_VISITS); v.appendRow(VISIT_HEAD); v.setFrozenRows(1); }
  if (!ss.getSheetByName(SHEET_REPORT)) ss.insertSheet(SHEET_REPORT, 0);
  ss.setSpreadsheetLocale("iw_IL"); ss.setSpreadsheetTimeZone("Asia/Jerusalem");
  // רענון הדוח כל שעה (פעם אחת — בלי כפילויות)
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === "refreshReport")) ScriptApp.newTrigger("refreshReport").timeBased().everyHours(1).create();
  refreshReport();
}

function onOpen() { SpreadsheetApp.getUi().createMenu("📊 PlantVitalis").addItem("רענון דוח", "refreshReport").addItem("קוד חדש", "newCode").addToUi(); }

// בודק קוד מול לשונית "קודים": "" תקין, אחרת סיבת דחייה
function codeReason(ss, code) {
  const row = ss.getSheetByName(SHEET_CODES).getDataRange().getValues().slice(1).find(r => norm(r[0]) === code);
  if (!row) return { reason: "unknown" };
  if (/^(לא|no|false|0)$/i.test(String(row[2]).trim())) return { reason: "inactive" };
  if (row[3] && new Date(row[3]).getTime() + 86400000 <= Date.now()) return { reason: "expired" };
  return { reason: "", row };
}

// ביקור: visit יוצר שורה, ping מעדכן אותה (מיקום השורה נשמר במטמון הסקריפט לפי מזהה הביקור)
function trackVisit(q) {
  const ss = SpreadsheetApp.getActive(), v = ss.getSheetByName(SHEET_VISITS); if (!v) return out({ ok: false, reason: "setup" });
  const sid = String(q.sid || "").replace(/[^a-z0-9]/gi, "").slice(0, 24); if (!sid) return out({ ok: false });
  const cache = CacheService.getScriptCache(), ck = "v_" + sid;
  const tabs = String(q.tabs || "").slice(0, 120), menus = Math.max(0, Math.min(999, +q.menus || 0)), mins = Math.max(0, Math.min(1440, Math.round((+q.sec || 0) / 6) / 10));
  let rowN = +(cache.get(ck) || 0);
  if (q.type === "visit" || !rowN) {
    const code = norm(q.code); const c = codeReason(ss, code); if (c.reason) return out({ ok: false, reason: c.reason });
    v.appendRow([new Date(), String(c.row[1] || q.name || "").slice(0, 80), code, String(q.ua || "").slice(0, 60), new Date(), mins, tabs, menus, sid]);
    rowN = v.getLastRow(); cache.put(ck, String(rowN), 21600); return out({ ok: true });
  }
  v.getRange(rowN, 5, 1, 4).setValues([[new Date(), mins, tabs, menus]]);
  return out({ ok: true });
}

// דוח לפי אדם (לפי קוד) — מהלשונית "ביקורים"
function refreshReport() {
  const ss = SpreadsheetApp.getActive(), v = ss.getSheetByName(SHEET_VISITS); if (!v) return;
  const rows = v.getDataRange().getValues().slice(1), by = {};
  const tz = ss.getSpreadsheetTimeZone(), day = d => Utilities.formatDate(new Date(d), tz, "yyyy-MM-dd");
  rows.forEach(r => { const code = norm(r[2]); if (!code) return; const p = by[code] = by[code] || { name: r[1], first: r[0], last: r[4] || r[0], n: 0, days: {}, min: 0, dev: {}, tabs: {}, menus: 0 };
    p.n++; p.name = r[1] || p.name; if (r[0] < p.first) p.first = r[0]; if ((r[4] || r[0]) > p.last) p.last = r[4] || r[0];
    p.days[day(r[0])] = 1; p.min += +r[5] || 0; if (r[3]) p.dev[String(r[3]).split(/[;)]/)[0].replace(/^\(/, "").slice(0, 30)] = 1;
    String(r[6] || "").split(",").filter(Boolean).forEach(t => { const [k, c] = t.split(":"); p.tabs[k] = (p.tabs[k] || 0) + (+c || 1); }); p.menus += +r[7] || 0; });
  const TAB = { meals: "ארוחות", micro: "תזונה", macros: "תזונה", log: "יומן", recipes: "מתכונים" };
  const out2 = Object.entries(by).sort((a, b) => b[1].last - a[1].last).map(([code, p]) => [p.name, code, p.first, p.last, p.n, Object.keys(p.days).length, Math.round(p.min), p.n ? Math.round(p.min / p.n * 10) / 10 : 0,
    Object.keys(p.dev).join(" · "), Object.entries(p.tabs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => (TAB[k] || k) + " " + c).join(" · "), p.menus]);
  let rep = ss.getSheetByName(SHEET_REPORT); if (!rep) rep = ss.insertSheet(SHEET_REPORT, 0); rep.clear();
  const head = ["שם", "קוד", "כניסה ראשונה", "כניסה אחרונה", "ביקורים", "ימים פעילים", "דקות שימוש", "דקות לביקור", "מכשירים", "לשוניות (כניסות)", "תפריטים שנבנו"];
  rep.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold"); rep.setFrozenRows(1);
  if (out2.length) { rep.getRange(2, 1, out2.length, head.length).setValues(out2); rep.getRange(2, 3, out2.length, 2).setNumberFormat("dd/MM/yyyy HH:mm"); }
  rep.getRange(out2.length + 3, 1).setValue("עודכן: " + Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm"));
}

function newCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = "";
  for (let i = 0; i < 8; i++) s += A[Math.floor(Math.random() * A.length)];
  SpreadsheetApp.getActive().getSheetByName(SHEET_CODES).appendRow([s, "", "כן", "", ""]);
  return s;
}

const norm = s => String(s || "").replace(/\s+/g, "").toUpperCase();
const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function doPost(e) {
  let q = {}; try { q = JSON.parse(e.postData.contents || "{}"); } catch (x) {}
  if (q.type === "visit" || q.type === "ping") { const lk = LockService.getScriptLock(); lk.waitLock(10000); try { return trackVisit(q); } finally { lk.releaseLock(); } }
  const code = norm(q.code), name = String(q.name || "").trim().slice(0, 80), ua = String(q.ua || "").slice(0, 60);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActive(), log = ss.getSheetByName(SHEET_LOG);
    const write = r => log.appendRow([new Date(), name, code, r, ua]);
    if (!code || !name) { write("נדחה — חסר שם או קוד"); return out({ ok: false, reason: "missing" }); }
    const cache = CacheService.getScriptCache(), fk = "f_" + code, fails = +(cache.get(fk) || 0);
    if (fails >= 10) { write("נדחה — יותר מדי ניסיונות"); return out({ ok: false, reason: "locked" }); }
    const { reason, row } = codeReason(ss, code);
    if (reason) {
      cache.put(fk, String(fails + 1), 86400);
      write("נדחה — " + ({ unknown: "קוד לא קיים", inactive: "קוד לא פעיל", expired: "פג תוקף" })[reason]);
      return out({ ok: false, reason });
    }
    write("אושר");
    return out({ ok: true, name: String(row[1] || name) });
  } finally { lock.releaseLock(); }
}

function doGet() { return out({ ok: true, service: "PlantVitalis demo access" }); }
