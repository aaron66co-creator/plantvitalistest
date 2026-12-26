import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

// 📲 הוספה למסך הבית (לבקשת המשתמש): שומרים את אירוע ההתקנה של כרום/אנדרואיד כדי שכפתור באפליקציה יפתח אותו
window.__pvInstallEvt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__pvInstallEvt = e; window.dispatchEvent(new Event("pv-install-ready")); });
window.addEventListener("appinstalled", () => { window.__pvInstallEvt = null; });
// מסך הצוות במחקר (?staff=1): האייקון במסך הבית נפתח בכתובת הראשית, בלי הפרמטר — זוכרים אותו במכשיר ומחזירים אותו
// כשהאפליקציה נפתחת כמותקנת. ?staff=0 — מבטל
try {
  const sp = new URLSearchParams(window.location.search);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (sp.get("staff") === "0") localStorage.removeItem("pv_staff_mode");
  else if (sp.has("staff")) localStorage.setItem("pv_staff_mode", "1");
  else if (standalone && localStorage.getItem("pv_staff_mode") === "1") { const u = new URL(window.location.href); u.searchParams.set("staff", "1"); window.history.replaceState(null, "", u.toString()); }
} catch (e) {}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// תיקון (לבקשת המשתמש: "שתי הבעיות נמשכות") — הניקוי-העצמי-של-sw.js תלוי בכך שהדפדפן-הפגוע יבדוק-עדכון-ל-SW
// בעצמו, וזה עלול להתעכב או לא לקרות בפועל (במיוחד אם "האתר לא עולה כלל" מונע מהדף להגיע עד לשלב הזה). נוסף
// ניקוי-ישיר-בקוד-הדף עצמו: אם הבאנדל-החדש-הזה בכלל מצליח להיטען (בזכות כותרות-no-cache שנוספו ל-sw.js/
// index.html ב-vercel.json), הוא מבטל ישירות כל רישום-SW קיים ומנקה את כל המטמון - בלי להמתין למחזור-החיים
// העצמי של ה-SW הישן. שתי שכבות-ניקוי מקבילות, לא תלויות זו-בזו
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => reg.unregister());
  }).catch(() => {});
}
if ("caches" in window) {
  caches.keys().then((names) => {
    names.forEach((n) => caches.delete(n));
  }).catch(() => {});
}
// touch: force fresh deployment 1789444266
