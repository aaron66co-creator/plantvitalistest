/*
 * PlantVitalis demo2 — כניסה עם שם וקוד אישי + יומן כניסות (Google Apps Script)
 * ============================================================================
 * הקמה חד-פעמית (כ-10 דקות):
 *  1. ב-Google Drive: חדש → Google Sheets. שם הגיליון: "PlantVitalis — כניסות להדגמה".
 *  2. בגיליון: הרחבות (Extensions) → Apps Script. למחוק את מה שכתוב שם ולהדביק את כל הקובץ הזה. לשמור (💾).
 *  3. בתפריט הפונקציות למעלה לבחור "setup" ← הפעלה (Run). לאשר את ההרשאות (חשבון Google שלך).
 *     נוצרות שתי לשוניות: "קודים" ו"כניסות".
 *  4. Deploy (פריסה) → New deployment → סוג: Web app.
 *     Execute as: Me.  Who has access: Anyone.  → Deploy. להעתיק את כתובת ה-Web app (מסתיימת ב-/exec)
 *     ולשלוח אותה ל-Claude — היא נכנסת לאפליקציה פעם אחת.
 *
 * שימוש יומיומי (בלי עדכון לאפליקציה):
 *  - קוד חדש: בתפריט הפונקציות לבחור "newCode" ← Run — נוספת שורה בלשונית "קודים" עם קוד אקראי.
 *    למלא את השם בעמודה B ולשלוח לאדם את הקוד. (אפשר גם להקליד קוד ידנית.)
 *  - ביטול גישה: בעמודה "פעיל" לכתוב "לא". תוקף: תאריך בעמודה "בתוקף עד" (אחריו הקוד לא נכנס).
 *  - מי נכנס ומתי: לשונית "כניסות".
 *  - שינוי בקובץ הזה דורש Deploy → Manage deployments → עריכה → Version: New version (הכתובת נשארת).
 */
const SHEET_CODES = "קודים", SHEET_LOG = "כניסות";

function setup() {
  const ss = SpreadsheetApp.getActive();
  let c = ss.getSheetByName(SHEET_CODES);
  if (!c) { c = ss.insertSheet(SHEET_CODES); c.appendRow(["קוד", "שם", "פעיל (כן/לא)", "בתוקף עד", "הערה"]); c.setFrozenRows(1); }
  let l = ss.getSheetByName(SHEET_LOG);
  if (!l) { l = ss.insertSheet(SHEET_LOG); l.appendRow(["תאריך ושעה", "שם שהוזן", "קוד", "תוצאה", "מכשיר"]); l.setFrozenRows(1); }
  ss.setSpreadsheetLocale("iw_IL"); ss.setSpreadsheetTimeZone("Asia/Jerusalem");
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
  const code = norm(q.code), name = String(q.name || "").trim().slice(0, 80), ua = String(q.ua || "").slice(0, 60);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActive(), log = ss.getSheetByName(SHEET_LOG);
    const write = r => log.appendRow([new Date(), name, code, r, ua]);
    if (!code || !name) { write("נדחה — חסר שם או קוד"); return out({ ok: false, reason: "missing" }); }
    const cache = CacheService.getScriptCache(), fk = "f_" + code, fails = +(cache.get(fk) || 0);
    if (fails >= 10) { write("נדחה — יותר מדי ניסיונות"); return out({ ok: false, reason: "locked" }); }
    const rows = ss.getSheetByName(SHEET_CODES).getDataRange().getValues().slice(1);
    const row = rows.find(r => norm(r[0]) === code);
    let reason = "";
    if (!row) reason = "unknown";
    else if (/^(לא|no|false|0)$/i.test(String(row[2]).trim())) reason = "inactive";
    else if (row[3] && new Date(row[3]).getTime() + 86400000 <= Date.now()) reason = "expired";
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
