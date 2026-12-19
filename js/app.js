(() => {
  const KEY = "neuxp.planner.v1";
  const WEEK_FA = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
  const WEEK_SHORT = ["ی", "د", "س", "چ", "پ", "ج", "ش"];
  const JMONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
  const GMONTHS = ["ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"];
  const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  const TAG_COLORS = ["#3f5348", "#8a5a44", "#3d4a6b", "#6b5a3e", "#8f4a42", "#4a6670"];
  const ACCENTS = [
    { id: "olive", color: "#3f5348", name: "زیتونی" },
    { id: "ink", color: "#2f3a44", name: "مرکب" },
    { id: "clay", color: "#8a5a44", name: "خاک رس" },
    { id: "indigo", color: "#3d4a6b", name: "نیلی" },
    { id: "tea", color: "#6b5a3e", name: "چای" }
  ];
  const MOODS = ["😔", "😕", "😐", "🙂", "😊"];

  const $ = (sel, el = document) => el.querySelector(sel);
  const app = $("#app");
  const tabsEl = $("#tabs");
  const sheet = $("#sheet");
  const sheetBg = $("#sheet-backdrop");
  const modalBg = $("#modal-backdrop");
  const toastEl = $("#toast");

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const addDays = (s, n) => {
    const d = parseISO(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  const weekday = (s) => parseISO(s).getDay();
  const todayISO = () => iso();

  function defaultState() {
    return {
      version: 1,
      settings: {
        calendar: "jalali",
        theme: "system",
        accent: "olive",
        digits: "fa",
        paperTexture: true,
        pomodoroAsStudy: true,
        sound: true,
        chime: "soft",
        features: {
          priorities: false,
          tags: false,
          journal: false,
          habits: false,
          pomodoro: false,
          mood: false,
          weekView: false,
          carryOver: false,
          dragReorder: false,
          backup: false,
          study: false,
          quotes: false,
          eodSummary: false,
          planTomorrow: false,
          streaks: false
        }
      },
      tasks: [],
      series: [],
      seriesDone: {},
      seriesSkip: {},
      tags: [
        { id: "t1", name: "شخصی", color: TAG_COLORS[0] },
        { id: "t2", name: "کار", color: TAG_COLORS[2] },
        { id: "t3", name: "خانه", color: TAG_COLORS[1] }
      ],
      journals: {},
      moods: {},
      habits: [],
      habitLogs: {},
      studySubjects: [],
      studySessions: [],
      studyTimer: { running: false, startedAt: 0, accumulatedMs: 0, subjectId: null },
      pomodoro: { mode: "focus", remaining: 25 * 60, running: false, endsAt: 0, cycles: 0, subjectId: null },
      firedReminders: {},
      lastCarryDate: null,
      dismissedTomorrow: null
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...data,
        settings: {
          ...base.settings,
          ...(data.settings || {}),
          features: { ...base.settings.features, ...((data.settings && data.settings.features) || {}) }
        },
        studyTimer: { ...base.studyTimer, ...(data.studyTimer || {}) },
        pomodoro: { ...base.pomodoro, ...(data.pomodoro || {}) }
      };
    } catch {
      return defaultState();
    }
  }

  let state = load();
  let view = "day";
  let currentDate = todayISO();
  let calCursor = currentDate;
  let sheetMode = null;
  let editing = null;
  let toastTimer = 0;
  let reminderTimer = 0;
  let tickTimer = 0;
  let dragId = null;
  let deferredInstall = null;
  const DRAFT_KEY = "neuxp.planner.draft";
  let draft = loadDraft();
  let audioCtx = null;
  let saveHintTimer = 0;

  function loadDraft() {
    try {
      return { text: "", day: "current", time: null, freq: "", weekdays: [], reminder: false, ...(JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}")) };
    } catch {
      return { text: "", day: "current", time: null, freq: "", weekdays: [], reminder: false };
    }
  }
  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch {}
  }

  function markSaved() {
    const hint = document.querySelector(".saved-hint");
    if (!hint) return;
    hint.textContent = "ذخیره شد";
    clearTimeout(saveHintTimer);
    saveHintTimer = setTimeout(() => { if (hint) hint.textContent = ""; }, 1600);
  }

  function save() {
    const raw = JSON.stringify(state);
    try {
      localStorage.setItem(KEY, raw);
      if (localStorage.getItem(KEY) !== raw) throw new Error("verify");
      markSaved();
    } catch {
      toast("ذخیره روی این گوشی انجام نشد");
    }
  }
  const feat = (k) => !!state.settings.features[k];

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isIOSSafari() {
    return isIOS() && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(navigator.userAgent);
  }
  function showInstallButton() {
    return !isStandalone();
  }

  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }
  function tone(ctx, freq, start, dur, gainValue, type) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }
  function playChime() {
    if (!state.settings.sound) return;
    const ctx = unlockAudio();
    if (!ctx) return;
    const t = ctx.currentTime;
    const kind = state.settings.chime || "soft";
    if (kind === "bell") {
      tone(ctx, 784, t, 0.9, 0.07, "sine");
      tone(ctx, 1175, t + 0.02, 0.7, 0.035, "triangle");
      tone(ctx, 1568, t + 0.04, 0.45, 0.02, "sine");
    } else if (kind === "drop") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.45);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    } else {
      tone(ctx, 523.25, t, 0.55, 0.06, "sine");
      tone(ctx, 659.25, t + 0.16, 0.7, 0.05, "sine");
    }
  }
  function playTick() {
    if (!state.settings.sound) return;
    const ctx = unlockAudio();
    if (!ctx) return;
    tone(ctx, 920, ctx.currentTime, 0.09, 0.035, "sine");
  }

  function toFaDigits(s) {
    return String(s).replace(/\d/g, (d) => FA_DIGITS[d]);
  }
  function toEnDigits(s) {
    return String(s).replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  }
  function n(v) {
    const s = String(v);
    return state.settings.digits === "fa" ? toFaDigits(s) : s;
  }
  function formatTime(hhmm) {
    if (!hhmm) return "";
    return n(hhmm);
  }

  function jalaliOf(isoDate) {
    const d = parseISO(isoDate);
    return Jalali.toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function isoFromJalali(jy, jm, jd) {
    const g = Jalali.toGregorian(jy, jm, jd);
    return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
  }

  function formatLong(isoDate) {
    const d = parseISO(isoDate);
    const wd = WEEK_FA[d.getDay()];
    if (state.settings.calendar === "jalali") {
      const j = jalaliOf(isoDate);
      return { weekday: wd, title: `${n(j.jd)} ${JMONTHS[j.jm - 1]} ${n(j.jy)}` };
    }
    return { weekday: wd, title: `${n(d.getDate())} ${GMONTHS[d.getMonth()]} ${n(d.getFullYear())}` };
  }
  function formatShortDay(isoDate) {
    if (state.settings.calendar === "jalali") return n(jalaliOf(isoDate).jd);
    return n(parseISO(isoDate).getDate());
  }

  function weekStart(isoDate) {
    const d = parseISO(isoDate);
    const delta = (d.getDay() + 1) % 7; // Saturday start
    d.setDate(d.getDate() - delta);
    return iso(d);
  }
  function weekDays(isoDate) {
    const start = weekStart(isoDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }

  function applyChrome() {
    const themePref = state.settings.theme;
    const dark = themePref === "dark" || (themePref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.accent = state.settings.accent || "olive";
    document.body.classList.toggle("paper", !!state.settings.paperTexture);
    document.body.classList.toggle("can-drag", feat("dragReorder"));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#141210" : "#f4f0e8");
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function haptic() {
    if (navigator.vibrate) navigator.vibrate(12);
  }

  /* ---------- occurrences ---------- */
  function seriesOccurs(series, date) {
    if (date < series.startDate) return false;
    if (series.endDate && date > series.endDate) return false;
    if (state.seriesSkip[series.id] && state.seriesSkip[series.id][date]) return false;
    if (series.freq === "daily") return true;
    return (series.weekdays || []).includes(weekday(date));
  }

  function dayItems(date) {
    const ones = state.tasks.filter((t) => t.date === date).map((t) => ({ ...t, kind: "task" }));
    const rec = state.series.filter((s) => seriesOccurs(s, date)).map((s) => ({
      ...s,
      kind: "series",
      date,
      done: !!(state.seriesDone[s.id] && state.seriesDone[s.id][date])
    }));
    const items = [...ones, ...rec];
    items.sort((a, b) => {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
      if (a.time && !b.time) return -1;
      if (!a.time && b.time) return 1;
      return (a.order || 0) - (b.order || 0);
    });
    return items;
  }

  function carryOverIfNeeded() {
    if (!feat("carryOver")) return;
    const today = todayISO();
    if (state.lastCarryDate === today) return;
    let moved = 0;
    state.tasks.forEach((t) => {
      if (!t.done && t.date < today) {
        t.date = today;
        moved++;
      }
    });
    state.lastCarryDate = today;
    save();
    if (moved) toast(`${n(moved)} کار ناتمام به امروز آمد`);
  }

  /* ---------- parser ---------- */
  function parseQuickAdd(raw) {
    let text = toEnDigits(raw).trim();
    const result = { title: text, date: currentDate, time: null, freq: null, weekdays: [] };
    if (!text) return result;

    const dayMap = {
      "یکشنبه": 0, "یک‌شنبه": 0, "دوشنبه": 1, "دو‌شنبه": 1, "سه شنبه": 2, "سه‌شنبه": 2, "سهشنبه": 2,
      "چهارشنبه": 3, "چهار‌شنبه": 3, "پنجشنبه": 4, "پنج‌شنبه": 4, "جمعه": 5, "شنبه": 6
    };

    if (/هر\s*روز/.test(text)) {
      result.freq = "daily";
      text = text.replace(/هر\s*روز/, " ");
    } else if (/هر\s+/.test(text)) {
      const found = [];
      Object.keys(dayMap).sort((a, b) => b.length - a.length).forEach((name) => {
        const re = new RegExp("هر\\s*" + name, "g");
        if (re.test(text)) {
          found.push(dayMap[name]);
          text = text.replace(new RegExp("هر\\s*" + name, "g"), " ");
        }
      });
      if (found.length) {
        result.freq = "weekly";
        result.weekdays = [...new Set(found)];
      }
    }

    const today = todayISO();
    if (/پس\s*فردا|پس‌فردا/.test(text)) {
      result.date = addDays(today, 2);
      text = text.replace(/پس\s*فردا|پس‌فردا/, " ");
    } else if (/فردا/.test(text)) {
      result.date = addDays(today, 1);
      text = text.replace(/فردا/, " ");
    } else if (/امروز/.test(text)) {
      result.date = today;
      text = text.replace(/امروز/, " ");
    } else {
      for (const [name, wd] of Object.entries(dayMap).sort((a, b) => b[0].length - a[0].length)) {
        if (text.includes(name) && !result.freq) {
          let d = today;
          for (let i = 0; i < 7; i++) {
            if (weekday(d) === wd) { result.date = d; break; }
            d = addDays(d, 1);
          }
          text = text.replace(name, " ");
          break;
        }
      }
    }

    const timeMatch = text.match(/ساعت\s*(\d{1,2})(?:[:٫.](\d{1,2}))?\s*(صبح|ظهر|عصر|شب)?/)
      || text.match(/\b(\d{1,2})[:٫.](\d{2})\b/);
    if (timeMatch) {
      let h = Number(timeMatch[1]);
      let m = Number(timeMatch[2] || 0);
      const part = timeMatch[3];
      if (part === "شب" || part === "عصر") { if (h < 12) h += 12; }
      if (part === "صبح" && h === 12) h = 0;
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) result.time = `${pad(h)}:${pad(m)}`;
      text = text.replace(timeMatch[0], " ");
    }

    const leftover = text.replace(/\s+/g, " ").trim();
    const parsedSomething = leftover !== toEnDigits(raw).trim();
    result.title = leftover || (parsedSomething ? "کار" : raw.trim());
    return result;
  }

  /* ---------- reminders & ics ---------- */
  function reminderStamp(item, date) {
    const time = item.time || "09:00";
    const before = (item.reminder && item.reminder.minutesBefore) || 0;
    const d = parseISO(date);
    const [h, m] = time.split(":").map(Number);
    d.setHours(h, m - before, 0, 0);
    return d.getTime();
  }

  async function ensureNotify() {
    if (!("Notification" in window)) {
      toast("این مرورگر اعلان ندارد");
      return false;
    }
    if (Notification.permission === "granted") return true;
    const p = await Notification.requestPermission();
    return p === "granted";
  }

  function fireReminder(title, body, key) {
    if (state.firedReminders[key]) return;
    state.firedReminders[key] = true;
    save();
    playChime();
    if ("Notification" in window && Notification.permission === "granted") {
      try { new Notification(title, { body, icon: "/icons/icon-192.png", lang: "fa", dir: "rtl" }); } catch {}
    }
    toast(title);
  }

  function checkReminders() {
    const now = Date.now();
    const horizon = [todayISO(), addDays(todayISO(), 1)];
    horizon.forEach((date) => {
      dayItems(date).forEach((item) => {
        if (!item.reminder || item.done) return;
        const at = reminderStamp(item, date);
        if (now >= at && now - at < 15 * 60 * 1000) {
          fireReminder(item.title, item.time ? `ساعت ${formatTime(item.time)}` : "یادآوری کار", `${item.id}:${date}`);
        }
      });
    });
  }

  function icsEscape(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }
  function downloadICS(item, date) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const uidVal = `${item.id}-${date}@neuxp.xyz`;
    let dtStart, dtEnd, alarm;
    if (item.time) {
      const [h, m] = item.time.split(":");
      const start = `${date.replace(/-/g, "")}T${h}${m}00`;
      const endDate = parseISO(date);
      endDate.setHours(Number(h), Number(m) + 30, 0, 0);
      const end = `${iso(endDate).replace(/-/g, "")}T${pad(endDate.getHours())}${pad(endDate.getMinutes())}00`;
      dtStart = `DTSTART:${start}`;
      dtEnd = `DTEND:${end}`;
      alarm = "BEGIN:VALARM\nTRIGGER:-PT0M\nACTION:DISPLAY\nDESCRIPTION:" + icsEscape(item.title) + "\nEND:VALARM";
    } else {
      dtStart = `DTSTART;VALUE=DATE:${date.replace(/-/g, "")}`;
      dtEnd = `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, "")}`;
      alarm = "BEGIN:VALARM\nTRIGGER:PT9H\nACTION:DISPLAY\nDESCRIPTION:" + icsEscape(item.title) + "\nEND:VALARM";
    }
    let rrule = "";
    if (item.kind === "series" || item.freq) {
      if (item.freq === "daily") rrule = "RRULE:FREQ=DAILY";
      else {
        const map = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
        rrule = "RRULE:FREQ=WEEKLY;BYDAY=" + (item.weekdays || []).map((d) => map[d]).join(",");
      }
    }
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//neuxp planner//FA",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${uidVal}`,
      `DTSTAMP:${stamp}`,
      dtStart,
      dtEnd,
      `SUMMARY:${icsEscape(item.title)}`,
      item.notes ? `DESCRIPTION:${icsEscape(item.notes)}` : "",
      rrule,
      alarm,
      "END:VEVENT",
      "END:VCALENDAR"
    ].filter(Boolean).join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${item.title || "task"}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("فایل تقویم آماده شد");
  }

  /* ---------- study / pomodoro ---------- */
  function studyMsNow() {
    const t = state.studyTimer;
    if (!t.running) return t.accumulatedMs || 0;
    return (t.accumulatedMs || 0) + (Date.now() - t.startedAt);
  }
  function logStudy(minutes, subjectId, source, date = todayISO()) {
    const mins = Math.max(1, Math.round(minutes));
    state.studySessions.push({
      id: uid(),
      date,
      minutes: mins,
      subjectId: subjectId || null,
      source: source || "manual",
      createdAt: Date.now()
    });
    save();
  }
  function studyMinutesOn(date) {
    return state.studySessions.filter((s) => s.date === date).reduce((a, s) => a + s.minutes, 0);
  }
  function subjectName(id) {
    const s = state.studySubjects.find((x) => x.id === id);
    return s ? s.name : "بدون درس";
  }
  function streakStudy() {
    let d = todayISO();
    if (studyMinutesOn(d) === 0) d = addDays(d, -1);
    let nDays = 0;
    while (studyMinutesOn(d) > 0) {
      nDays++;
      d = addDays(d, -1);
    }
    return nDays;
  }
  function habitDone(habitId, date) {
    return !!(state.habitLogs[habitId] && state.habitLogs[habitId][date]);
  }
  function streakHabit(habitId) {
    let d = todayISO();
    if (!habitDone(habitId, d)) d = addDays(d, -1);
    let nDays = 0;
    while (habitDone(habitId, d)) {
      nDays++;
      d = addDays(d, -1);
    }
    return nDays;
  }

  function pomoDurations() {
    return { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
  }
  function syncPomodoro() {
    const p = state.pomodoro;
    if (p.running && p.endsAt) {
      p.remaining = Math.max(0, Math.round((p.endsAt - Date.now()) / 1000));
      if (p.remaining <= 0) completePomodoro();
    }
  }
  function completePomodoro() {
    const p = state.pomodoro;
    p.running = false;
    p.endsAt = 0;
    if (p.mode === "focus") {
      p.cycles = (p.cycles || 0) + 1;
      if (feat("study") && state.settings.pomodoroAsStudy) {
        logStudy(25, p.subjectId, "pomodoro");
        toast("۲۵ دقیقه مطالعه ثبت شد");
      } else {
        toast("جلسه تمرکز تمام شد");
      }
      p.mode = p.cycles % 4 === 0 ? "long" : "short";
    } else {
      toast("استراحت تمام شد");
      p.mode = "focus";
    }
    p.remaining = pomoDurations()[p.mode];
    save();
    if ("Notification" in window && Notification.permission === "granted") {
      try { new Notification("برنامه‌ریز", { body: "زمان‌سنج تمرکز به پایان رسید", icon: "/icons/icon-192.png" }); } catch {}
    }
  }

  /* ---------- render helpers ---------- */
  function svgCheck() {
    return `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>`;
  }
  function icon(name) {
    const paths = {
      cal: '<rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8h14M7 3v3M13 3v3"/>',
      gear: '<circle cx="10" cy="10" r="2.4"/><path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.1 5.1l1.1 1.1M13.8 13.8l1.1 1.1M14.9 5.1l-1.1 1.1M6.2 13.8l-1.1 1.1"/>',
      plus: '<path d="M10 4v12M4 10h12"/>',
      chevR: '<path d="M8 4l6 6-6 6"/>',
      chevL: '<path d="M12 4l-6 6 6 6"/>'
    };
    return `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${paths[name]}</svg>`;
  }

  function tagById(id) { return state.tags.find((t) => t.id === id); }

  function quoteFor(date) {
    const list = window.PLANNER_QUOTES || [];
    if (!list.length) return null;
    const nDay = Math.abs(parseISO(date).getTime() / 86400000) | 0;
    return list[nDay % list.length];
  }

  function renderTabs() {
    const items = [{ id: "day", label: "روز" }];
    if (feat("weekView")) items.push({ id: "week", label: "هفته" });
    if (feat("study")) items.push({ id: "study", label: "مطالعه" });
    if (feat("pomodoro")) items.push({ id: "focus", label: "تمرکز" });
    items.push({ id: "settings", label: "تنظیمات" });
    if (!items.some((i) => i.id === view)) view = "day";
    tabsEl.innerHTML = items.map((i) => `<button data-view="${i.id}" class="${view === i.id ? "on" : ""}">${i.label}</button>`).join("");
  }

  function taskHTML(item) {
    const tag = item.tagId ? tagById(item.tagId) : null;
    const meta = [];
    if (item.time) meta.push(formatTime(item.time));
    if (item.kind === "series") meta.push(item.freq === "daily" ? "هر روز" : "تکرارشونده");
    if (feat("priorities") && item.priority) meta.push(`<span class="prio">${["", "کم", "متوسط", "زیاد"][item.priority]}</span>`);
    if (feat("tags") && tag) meta.push(`<span><i class="dot" style="background:${tag.color}"></i>${tag.name}</span>`);
    if (item.reminder) meta.push("یادآوری");
    return `<article class="task ${item.done ? "done" : ""}" data-id="${item.id}" data-kind="${item.kind}">
      ${feat("dragReorder") ? `<span class="handle" data-drag="${item.id}">⋮⋮</span>` : ""}
      <button class="check" data-toggle="${item.id}" data-kind="${item.kind}" aria-label="انجام شد">${svgCheck()}</button>
      <button class="task-main" data-edit="${item.id}" data-kind="${item.kind}">
        <span class="task-title">${escapeHtml(item.title)}</span>
        ${meta.length ? `<span class="task-meta">${meta.join(" · ")}</span>` : ""}
      </button>
      <button class="more-btn" data-edit="${item.id}" data-kind="${item.kind}" aria-label="ویرایش">ویرایش</button>
    </article>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderDay() {
    const info = formatLong(currentDate);
    const items = dayItems(currentDate);
    const days = weekDays(currentDate);
    const q = feat("quotes") ? quoteFor(currentDate) : null;
    const hour = new Date().getHours();
    const showTomorrow = feat("planTomorrow") && currentDate === todayISO() && hour >= 18
      && state.dismissedTomorrow !== todayISO()
      && dayItems(addDays(todayISO(), 1)).length === 0;
    const doneCount = items.filter((i) => i.done).length;
    const showEod = feat("eodSummary") && currentDate === todayISO() && (hour >= 17 || items.length > 0);

    let extras = "";
    if (showTomorrow) {
      extras += `<div class="banner">
        <p>عصر است. فردا را بچینیم؟</p>
        <div class="row">
          <button class="btn" data-go-tomorrow>برنامه فردا</button>
          <button class="btn ghost" data-dismiss-tomorrow>بعداً</button>
        </div>
      </div>`;
    }

    extras += `<div class="section-label"><span>کارها</span><span>${n(doneCount)} از ${n(items.length)}</span></div>`;
    extras += items.length
      ? `<div class="task-list" id="task-list">${items.map(taskHTML).join("")}</div>`
      : `<div class="empty"><h2>امروز هنوز کاری ندارید</h2><p>پایین صفحه بنویسید و «افزودن» را بزنید.</p></div>`;

    if (feat("habits")) {
      extras += `<div class="card"><h3>عادت‌ها</h3>${
        state.habits.length
          ? state.habits.map((h) => {
              const done = habitDone(h.id, currentDate);
              const st = feat("streaks") ? streakHabit(h.id) : 0;
              return `<div class="habit ${done ? "done" : ""}">
                <button class="check" data-habit="${h.id}">${svgCheck()}</button>
                <div class="habit-name">${escapeHtml(h.name)}${st ? `<div class="streak">${n(st)} روز پیاپی</div>` : ""}</div>
                <button class="more-btn" data-del-habit="${h.id}">×</button>
              </div>`;
            }).join("")
          : `<p class="muted small">هنوز عادتی نیست.</p>`
      }<div class="row" style="margin-top:10px"><input class="field grow" id="habit-name" placeholder="عادت تازه"><button class="btn" data-add-habit>افزودن</button></div></div>`;
    }

    if (feat("mood")) {
      const mood = state.moods[currentDate] || {};
      extras += `<div class="card"><h3>حال امروز</h3><div class="moods">${
        MOODS.map((m, i) => `<button data-mood="${i + 1}" class="${mood.score === i + 1 ? "on" : ""}">${m}</button>`).join("")
      }</div><textarea class="journal" id="mood-note" placeholder="یک خط درباره روز">${escapeHtml(mood.note || "")}</textarea></div>`;
    }

    if (feat("journal")) {
      extras += `<div class="card"><h3>یادداشت روز</h3><textarea class="journal" id="journal" placeholder="هر چه می‌خواهید بنویسید">${escapeHtml(state.journals[currentDate] || "")}</textarea></div>`;
    }

    if (feat("study")) {
      const mins = studyMinutesOn(currentDate);
      extras += `<div class="card"><h3>زمان مطالعه</h3><p class="muted small">امروز ${n(mins)} دقیقه${feat("streaks") ? ` · رشته ${n(streakStudy())} روز` : ""}</p>
        <button class="btn ghost" data-view="study">رفتن به مطالعه</button></div>`;
    }

    if (showEod) {
      extras += `<div class="card"><h3>جمع‌بندی روز</h3><div class="summary-grid">
        <div class="stat"><b>${n(doneCount)}</b><span>کار انجام‌شده</span></div>
        <div class="stat"><b>${n(items.length - doneCount)}</b><span>مانده</span></div>
        <div class="stat"><b>${n(feat("study") ? studyMinutesOn(currentDate) : (feat("habits") ? state.habits.filter((h) => habitDone(h.id, currentDate)).length : 0))}</b><span>${feat("study") ? "دقیقه مطالعه" : "عادت"}</span></div>
      </div></div>`;
    }

    app.innerHTML = `
      <header class="topbar">
        <div>
          <p class="kicker">${info.weekday}${currentDate === todayISO() ? " · امروز" : ""}</p>
          <h1 class="date-title">${info.title}</h1>
          ${q ? `<p class="quote">${q.text} <span>— ${q.from}</span></p>` : ""}
        </div>
        <div class="icon-row">
          <button class="text-btn" data-open-cal>تقویم</button>
          <button class="text-btn" data-view="settings">تنظیمات</button>
        </div>
      </header>
      ${showInstallButton() ? `<div class="install-card">
        <div><b>نصب روی گوشی</b><p>مثل یک برنامه، همیشه دم دست</p></div>
        <button class="btn" data-install>نصب روی گوشی</button>
      </div>` : ""}
      <div class="weekstrip">
        ${days.map((d) => `<button class="daychip ${d === currentDate ? "on" : ""} ${d === todayISO() ? "today" : ""}" data-date="${d}">
          <small>${WEEK_SHORT[weekday(d)]}</small><b>${formatShortDay(d)}</b>
        </button>`).join("")}
      </div>
      ${extras}
      <form class="composer" id="quick-form">
        <div class="composer-chips">
          <button type="button" class="chip ${draft.day === "today" || (draft.day === "current" && currentDate === todayISO()) ? "on" : ""}" data-draft-day="today">امروز</button>
          <button type="button" class="chip ${draft.day === "tomorrow" ? "on" : ""}" data-draft-day="tomorrow">فردا</button>
          <button type="button" class="chip ${draft.time ? "on" : ""}" data-draft-time>${draft.time ? "ساعت " + formatTime(draft.time) : "ساعت"}</button>
          <button type="button" class="chip ${draft.freq ? "on" : ""}" data-draft-repeat>${draft.freq === "daily" ? "هر روز" : draft.freq === "weekly" ? "تکرار" : "تکرار"}</button>
          <button type="button" class="chip ${draft.reminder ? "on" : ""}" data-draft-remind>یادآوری</button>
        </div>
        ${draft.time !== null && draft.pickingTime ? `<input class="field" id="draft-time" type="time" value="${draft.time || "08:00"}" style="margin-bottom:8px">` : ""}
        <div class="composer-bar">
          <input id="quick-input" name="q" autocomplete="off" enterkeyhint="done" placeholder="کار تازه بنویسید" value="${escapeHtml(draft.text || "")}">
          <button class="add-btn" type="submit">افزودن</button>
        </div>
        <p class="saved-hint" aria-live="polite"></p>
      </form>
    `;
  }

  function renderWeek() {
    const days = weekDays(currentDate);
    app.innerHTML = `
      <header class="topbar">
        <div>
          <p class="kicker">نمای هفته</p>
          <h1 class="date-title">${formatLong(days[0]).title}</h1>
        </div>
        <div class="icon-row">
          <button class="icon-btn" data-shift-week="-7">${icon("chevR")}</button>
          <button class="icon-btn" data-shift-week="7">${icon("chevL")}</button>
        </div>
      </header>
      <div class="week-board">
        ${days.map((d) => {
          const info = formatLong(d);
          const items = dayItems(d);
          return `<section class="week-col">
            <h3>${info.weekday} ${formatShortDay(d)}</h3>
            <div class="task-list">${items.length ? items.map(taskHTML).join("") : `<p class="muted small">خالی</p>`}</div>
          </section>`;
        }).join("")}
      </div>
    `;
  }

  function renderStudy() {
    const t = state.studyTimer;
    const elapsed = studyMsNow();
    const mm = Math.floor(elapsed / 60000);
    const ss = Math.floor((elapsed % 60000) / 1000);
    const today = todayISO();
    const days = weekDays(today);
    const max = Math.max(30, ...days.map(studyMinutesOn));
    const sessions = state.studySessions.filter((s) => s.date === currentDate).slice().reverse();
    app.innerHTML = `
      <header class="topbar">
        <div>
          <p class="kicker">زمان مطالعه</p>
          <h1 class="date-title">${n(studyMinutesOn(today))} دقیقه امروز</h1>
          ${feat("streaks") ? `<p class="quote">رشته مطالعه: ${n(streakStudy())} روز</p>` : ""}
        </div>
      </header>
      <div class="card">
        <div class="timer-face"><div class="time">${n(pad(mm))}:${n(pad(ss))}</div></div>
        <div class="chips" style="justify-content:center;margin-bottom:12px">
          <button class="chip ${!t.subjectId ? "on" : ""}" data-study-subject="">بدون درس</button>
          ${state.studySubjects.map((s) => `<button class="chip ${t.subjectId === s.id ? "on" : ""}" data-study-subject="${s.id}">${escapeHtml(s.name)}</button>`).join("")}
        </div>
        <div class="row">
          <button class="btn grow" data-study-toggle>${t.running ? "توقف موقت" : (elapsed ? "ادامه" : "شروع")}</button>
          <button class="btn ghost" data-study-stop ${elapsed ? "" : "disabled"}>ثبت</button>
        </div>
      </div>
      <div class="card">
        <h3>ثبت دستی</h3>
        <div class="row">
          <input class="field grow" id="manual-mins" inputmode="numeric" placeholder="دقیقه">
          <button class="btn" data-manual-study>ثبت</button>
        </div>
      </div>
      <div class="card">
        <h3>درس‌ها</h3>
        <div class="row"><input class="field grow" id="subject-name" placeholder="نام درس"><button class="btn" data-add-subject>افزودن</button></div>
      </div>
      <div class="card">
        <h3>این هفته</h3>
        <div class="chart">
          ${days.map((d) => {
            const m = studyMinutesOn(d);
            const h = Math.round((m / max) * 100);
            return `<div class="bar"><i style="height:${h}%"></i><small>${WEEK_SHORT[weekday(d)]}</small></div>`;
          }).join("")}
        </div>
      </div>
      <div class="card">
        <h3>جلسه‌های ${formatLong(currentDate).title}</h3>
        ${sessions.length ? sessions.map((s) => `<div class="session"><div class="session-main">${n(s.minutes)} دقیقه · ${escapeHtml(subjectName(s.subjectId))}<div class="muted small">${s.source === "pomodoro" ? "از تمرکز" : s.source === "timer" ? "زمان‌سنج" : "دستی"}</div></div><button class="more-btn" data-del-session="${s.id}">×</button></div>`).join("") : `<p class="muted small">جلسه‌ای ثبت نشده.</p>`}
      </div>
    `;
  }

  function renderFocus() {
    syncPomodoro();
    const p = state.pomodoro;
    const total = pomoDurations()[p.mode];
    const remain = p.remaining;
    const circ = 2 * Math.PI * 52;
    const offset = circ * (1 - remain / total);
    const mm = Math.floor(remain / 60);
    const ss = remain % 60;
    const labels = { focus: "تمرکز", short: "استراحت کوتاه", long: "استراحت بلند" };
    app.innerHTML = `
      <header class="topbar">
        <div>
          <p class="kicker">تمرکز</p>
          <h1 class="date-title">${labels[p.mode]}</h1>
        </div>
      </header>
      <div class="card">
        <svg class="ring" viewBox="0 0 120 120">
          <circle class="track" cx="60" cy="60" r="52"></circle>
          <circle class="prog" cx="60" cy="60" r="52" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"></circle>
        </svg>
        <div class="timer-face"><div class="time">${n(pad(mm))}:${n(pad(ss))}</div></div>
        ${feat("study") ? `<div class="chips" style="justify-content:center;margin-bottom:12px">
          <button class="chip ${!p.subjectId ? "on" : ""}" data-pomo-subject="">بدون درس</button>
          ${state.studySubjects.map((s) => `<button class="chip ${p.subjectId === s.id ? "on" : ""}" data-pomo-subject="${s.id}">${escapeHtml(s.name)}</button>`).join("")}
        </div>` : ""}
        <div class="row">
          <button class="btn grow" data-pomo-toggle>${p.running ? "توقف" : "شروع"}</button>
          <button class="btn ghost" data-pomo-reset>بازنشانی</button>
        </div>
        ${feat("study") ? `<p class="hint">با پایان هر جلسه تمرکز، اگر زمان مطالعه روشن باشد، ۲۵ دقیقه ثبت می‌شود.</p>` : ""}
      </div>
    `;
  }

  function switchBtn(on, attr) {
    return `<button class="switch ${on ? "on" : ""}" ${attr} aria-pressed="${on}"></button>`;
  }

  function renderSettings() {
    const f = state.settings.features;
    const featureRows = [
      ["priorities", "اولویت", "کم، متوسط یا زیاد برای هر کار"],
      ["tags", "برچسب رنگی", "دسته‌بندی کارها با رنگ"],
      ["journal", "یادداشت روز", "دفتر کوتاه برای هر روز"],
      ["habits", "عادت‌ها", "پیگیری کارهای تکراری روزانه"],
      ["pomodoro", "تمرکز", "زمان‌سنج پومودورو"],
      ["mood", "حال و تأمل", "ثبت حال روزانه"],
      ["weekView", "نمای هفته", "دیدن هفت روز کنار هم"],
      ["carryOver", "انتقال کار ناتمام", "کارهای انجام‌نشده به امروز می‌آیند"],
      ["dragReorder", "جابه‌جایی با کشیدن", "ترتیب کارها را عوض کنید"],
      ["backup", "پشتیبان", "خروجی و ورود فایل JSON"],
      ["study", "زمان مطالعه", "زمان‌سنج، ثبت دستی و آمار"],
      ["quotes", "بیت روز", "یک مصرع کوتاه در سربرگ روز"],
      ["eodSummary", "جمع‌بندی روز", "کارهای انجام‌شده و دقیقه مطالعه"],
      ["planTomorrow", "یادآوری عصر", "پیشنهاد چیدن برنامه فردا"],
      ["streaks", "رشته روزها", "روزهای پیاپی عادت و مطالعه"],
      ["paperTexture", "بافت کاغذ", "زمینه کمی شبیه کاغذ"]
    ];
    app.innerHTML = `
      <header class="topbar">
        <div>
          <p class="kicker">ترجیحات</p>
          <h1 class="date-title">تنظیمات</h1>
        </div>
      </header>
      <div class="card">
        <h3>ظاهر</h3>
        <div class="set-row"><div><p>حالت نمایش</p></div></div>
        <div class="seg" style="margin-bottom:12px">
          ${[["system", "سیستم"], ["light", "روشن"], ["dark", "تیره"]].map(([id, label]) =>
            `<button data-theme="${id}" class="${state.settings.theme === id ? "on" : ""}">${label}</button>`).join("")}
        </div>
        <p class="field-label">رنگ تأکید</p>
        <div class="accent-picks">
          ${ACCENTS.map((a) => `<button data-accent="${a.id}" class="${state.settings.accent === a.id ? "on" : ""}" style="background:${a.color}" title="${a.name}" aria-label="${a.name}"></button>`).join("")}
        </div>
      </div>
      <div class="card">
        <h3>تقویم و رقم</h3>
        <div class="seg" style="margin-bottom:10px">
          <button data-cal="jalali" class="${state.settings.calendar === "jalali" ? "on" : ""}">شمسی</button>
          <button data-cal="gregorian" class="${state.settings.calendar === "gregorian" ? "on" : ""}">میلادی</button>
        </div>
        <div class="seg">
          <button data-digits="fa" class="${state.settings.digits === "fa" ? "on" : ""}">رقم فارسی</button>
          <button data-digits="en" class="${state.settings.digits === "en" ? "on" : ""}">رقم لاتین</button>
        </div>
      </div>
      <div class="card">
        <h3>یادآوری و صدا</h3>
        <p class="hint">یادآوری‌ها فقط وقتی برنامه باز باشد کار می‌کنند. گیت‌هاب پیجز سرور ندارد و اعلان پس‌زمینه واقعی ممکن نیست. برای هشدار مطمئن در آیفون، کار را به تقویم اضافه کنید تا خود تقویم خبرتان کند.</p>
        <p class="hint">اگر برنامه باز باشد، زنگ نرم داخل برنامه پخش می‌شود. اعلان خود آیفون صدای سفارشی ندارد و از صدای سیستم استفاده می‌کند.</p>
        <div class="switch-row"><div><p>صدا</p><p class="hint">زنگ یادآوری و صدای تیک انجام کار</p></div>${switchBtn(state.settings.sound !== false, "data-sound")}</div>
        <div class="seg" style="margin-top:10px">
          ${[["soft", "نرم"], ["bell", "زنگ"], ["drop", "قطره"]].map(([id, label]) =>
            `<button data-chime="${id}" class="${(state.settings.chime || "soft") === id ? "on" : ""}">${label}</button>`).join("")}
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn" data-ask-notify>اجازه اعلان</button>
          <button class="btn ghost" data-preview-chime>شنیدن زنگ</button>
        </div>
      </div>
      <div class="card">
        <h3>امکانات اختیاری</h3>
        ${featureRows.map(([key, title, hint]) => {
          const on = key === "paperTexture" ? state.settings.paperTexture : f[key];
          return `<div class="switch-row"><div><p>${title}</p><p class="hint">${hint}</p></div>${switchBtn(on, `data-feat="${key}"`)}</div>`;
        }).join("")}
        ${f.study && f.pomodoro ? `<div class="switch-row"><div><p>تمرکز = مطالعه</p><p class="hint">جلسه‌های پومودورو در زمان مطالعه ثبت شوند</p></div>${switchBtn(state.settings.pomodoroAsStudy, `data-pomo-study`)}</div>` : ""}
      </div>
      ${f.tags ? `<div class="card"><h3>برچسب‌ها</h3>${state.tags.map((t) => `<div class="set-row"><p><i class="dot" style="background:${t.color}"></i>${escapeHtml(t.name)}</p><button class="more-btn" data-del-tag="${t.id}">×</button></div>`).join("")}
        <div class="row" style="margin-top:10px"><input class="field grow" id="tag-name" placeholder="برچسب تازه"><button class="btn" data-add-tag>افزودن</button></div></div>` : ""}
      ${f.backup ? `<div class="card"><h3>پشتیبان</h3>
        <div class="row"><button class="btn" data-export>خروجی JSON</button><button class="btn ghost" data-import>ورود JSON</button></div>
        <input type="file" id="import-file" accept="application/json" class="hidden">
      </div>` : ""}
      <div class="card">
        <h3>نصب روی گوشی</h3>
        <p class="hint">${isStandalone() ? "برنامه روی این گوشی نصب شده است." : "از صفحه روز هم می‌توانید نصب را شروع کنید."}</p>
        ${showInstallButton() ? `<div class="row" style="margin-top:12px"><button class="btn" data-install>نصب روی گوشی</button></div>` : ""}
      </div>
    `;
  }

  function render() {
    applyChrome();
    renderTabs();
    document.body.classList.toggle("has-quick", view === "day");
    if (view === "week") renderWeek();
    else if (view === "study") renderStudy();
    else if (view === "focus") renderFocus();
    else if (view === "settings") renderSettings();
    else renderDay();
  }

  /* ---------- sheets ---------- */
  function openSheet(html, mode) {
    sheetMode = mode;
    sheet.innerHTML = `<div class="grab"></div>` + html;
    sheet.classList.add("show");
    sheetBg.classList.add("show");
  }
  function closeSheet() {
    if (sheetMode === "task") autosaveEdit();
    sheet.classList.remove("show");
    sheetBg.classList.remove("show");
    sheetMode = null;
    editing = null;
  }

  function taskForm(item) {
    const data = item;
    const week = [6, 0, 1, 2, 3, 4, 5];
    openSheet(`
      <h2>ویرایش کار</h2>
      <p class="edit-status" id="edit-status">تغییرها خودشان ذخیره می‌شوند</p>
      <label class="field-label">عنوان</label>
      <input class="field" id="f-title" value="${escapeHtml(data.title || "")}">
      <label class="field-label">روز</label>
      <input class="field" id="f-date" type="date" value="${data.date || currentDate}">
      <p class="field-label">جزئیات اختیاری</p>
      <div class="chips" style="margin-bottom:10px">
        <button class="chip ${data.time ? "on" : ""}" id="f-time-on">${data.time ? "ساعت " + formatTime(data.time) : "ساعت"}</button>
        <button class="chip ${data.reminder ? "on" : ""}" id="f-remind">یادآوری</button>
        <button class="chip ${data.freq ? "on" : ""}" data-freq-toggle>تکرار</button>
      </div>
      <input class="field ${data.time ? "" : "hidden"}" id="f-time" type="time" value="${data.time || "08:00"}">
      <div class="seg ${data.freq ? "" : "hidden"}" id="f-freq" style="margin-top:8px">
        <button data-freq="" class="${!data.freq ? "on" : ""}">بدون تکرار</button>
        <button data-freq="daily" class="${data.freq === "daily" ? "on" : ""}">هر روز</button>
        <button data-freq="weekly" class="${data.freq === "weekly" ? "on" : ""}">روزهای هفته</button>
      </div>
      <div class="chips ${data.freq === "weekly" ? "" : "hidden"}" id="f-days" style="margin-top:8px">
        ${week.map((d) => `<button class="chip ${(data.weekdays || []).includes(d) ? "on" : ""}" data-wd="${d}">${WEEK_FA[d]}</button>`).join("")}
      </div>
      ${feat("priorities") ? `<label class="field-label">اولویت</label>
        <div class="seg" id="f-prio">${[0, 1, 2, 3].map((p) => `<button data-prio="${p}" class="${(data.priority || 0) === p ? "on" : ""}">${["عادی", "کم", "متوسط", "زیاد"][p]}</button>`).join("")}</div>` : ""}
      ${feat("tags") ? `<label class="field-label">برچسب</label>
        <div class="chips" id="f-tags"><button class="chip ${!data.tagId ? "on" : ""}" data-tag="">بدون برچسب</button>${state.tags.map((t) => `<button class="chip ${data.tagId === t.id ? "on" : ""}" data-tag="${t.id}">${escapeHtml(t.name)}</button>`).join("")}</div>` : ""}
      <label class="field-label">یادداشت</label>
      <textarea class="field" id="f-notes">${escapeHtml(data.notes || "")}</textarea>
      <div class="row" style="margin-top:16px">
        <button class="btn ghost grow" id="f-ics">افزودن به تقویم آیفون</button>
      </div>
      ${data.kind === "series"
        ? `<div class="row" style="margin-top:8px"><button class="btn danger grow" id="f-del-day">فقط همین روز</button><button class="btn danger grow" id="f-del-all">حذف همه تکرارها</button></div>`
        : `<div class="row" style="margin-top:8px"><button class="btn danger grow" id="f-del">حذف این کار</button></div>`}
    `, "task");
    editing = item;
  }

  function openCalendar() {
    calCursor = currentDate;
    drawCalendar();
  }
  function drawCalendar() {
    const selected = currentDate;
    let html = "";
    if (state.settings.calendar === "jalali") {
      const j = jalaliOf(calCursor);
      const firstISO = isoFromJalali(j.jy, j.jm, 1);
      const startPad = (weekday(firstISO) + 1) % 7;
      const len = Jalali.monthLength(j.jy, j.jm);
      html = `<div class="cal-nav"><button class="icon-btn" data-cal-shift="-1">${icon("chevR")}</button><b>${JMONTHS[j.jm - 1]} ${n(j.jy)}</b><button class="icon-btn" data-cal-shift="1">${icon("chevL")}</button></div>
        <div class="cal-grid">${["ش", "ی", "د", "س", "چ", "پ", "ج"].map((x) => `<span class="mute">${x}</span>`).join("")}
        ${Array.from({ length: startPad }, () => `<span></span>`).join("")}
        ${Array.from({ length: len }, (_, i) => {
          const isoD = isoFromJalali(j.jy, j.jm, i + 1);
          return `<button data-pick="${isoD}" class="${isoD === selected ? "on" : ""}">${n(i + 1)}</button>`;
        }).join("")}</div>`;
    } else {
      const d = parseISO(calCursor);
      const y = d.getFullYear(), m = d.getMonth();
      const first = new Date(y, m, 1);
      const startPad = (first.getDay() + 1) % 7;
      const len = new Date(y, m + 1, 0).getDate();
      html = `<div class="cal-nav"><button class="icon-btn" data-cal-shift="-1">${icon("chevR")}</button><b>${GMONTHS[m]} ${n(y)}</b><button class="icon-btn" data-cal-shift="1">${icon("chevL")}</button></div>
        <div class="cal-grid">${["ش", "ی", "د", "س", "چ", "پ", "ج"].map((x) => `<span class="mute">${x}</span>`).join("")}
        ${Array.from({ length: startPad }, () => `<span></span>`).join("")}
        ${Array.from({ length: len }, (_, i) => {
          const isoD = `${y}-${pad(m + 1)}-${pad(i + 1)}`;
          return `<button data-pick="${isoD}" class="${isoD === selected ? "on" : ""}">${n(i + 1)}</button>`;
        }).join("")}</div>`;
    }
    openSheet(`<h2>انتخاب روز</h2>${html}<div class="row" style="margin-top:14px"><button class="btn ghost grow" data-pick="${todayISO()}">امروز</button></div>`, "cal");
  }

  function readForm() {
    const title = $("#f-title").value.trim();
    const date = $("#f-date").value || currentDate;
    const timeOn = $("#f-time-on").classList.contains("on");
    const time = timeOn ? $("#f-time").value : null;
    const freqBtn = $("#f-freq .on");
    const freq = freqBtn ? freqBtn.dataset.freq : "";
    const weekdays = [...sheet.querySelectorAll("#f-days .chip.on")].map((b) => Number(b.dataset.wd));
    const reminder = $("#f-remind").classList.contains("on") ? { minutesBefore: 0 } : null;
    const prioBtn = $("#f-prio .on");
    const tagBtn = $("#f-tags .on");
    return {
      title,
      date,
      time,
      freq,
      weekdays,
      reminder,
      priority: prioBtn ? Number(prioBtn.dataset.prio) : 0,
      tagId: tagBtn ? tagBtn.dataset.tag || null : null,
      notes: $("#f-notes").value.trim()
    };
  }

  function autosaveEdit() {
    if (!editing || !$("#f-title")) return;
    const data = readForm();
    if (!data.title) return;
    if (editing.kind === "series") {
      const s = state.series.find((x) => x.id === editing.id);
      if (!s) return;
      Object.assign(s, {
        title: data.title, time: data.time, reminder: data.reminder, priority: data.priority,
        tagId: data.tagId, notes: data.notes, freq: data.freq || s.freq || "weekly",
        weekdays: (data.freq || s.freq) === "daily" ? [0, 1, 2, 3, 4, 5, 6] : (data.weekdays.length ? data.weekdays : s.weekdays)
      });
    } else {
      const t = state.tasks.find((x) => x.id === editing.id);
      if (!t) return;
      Object.assign(t, {
        title: data.title, date: data.date, time: data.time, reminder: data.reminder,
        priority: data.priority, tagId: data.tagId, notes: data.notes
      });
      if (data.freq) {
        state.tasks = state.tasks.filter((x) => x.id !== t.id);
        state.series.push({
          id: uid(), title: data.title, time: data.time, reminder: data.reminder, priority: data.priority,
          tagId: data.tagId, notes: data.notes, freq: data.freq,
          weekdays: data.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : data.weekdays,
          startDate: data.date, createdAt: Date.now()
        });
        editing = null;
      }
    }
    if (data.reminder) ensureNotify();
    save();
    const status = $("#edit-status");
    if (status) status.textContent = "ذخیره شد";
  }

  function saveForm() {
    const data = readForm();
    if (!data.title) { toast("عنوان را بنویسید"); return; }
    if (data.freq === "weekly" && !data.weekdays.length) { toast("دست‌کم یک روز هفته را انتخاب کنید"); return; }
    if (editing && editing.kind === "series") {
      const s = state.series.find((x) => x.id === editing.id);
      Object.assign(s, {
        title: data.title, time: data.time, reminder: data.reminder, priority: data.priority,
        tagId: data.tagId, notes: data.notes, freq: data.freq || "weekly",
        weekdays: data.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : data.weekdays
      });
    } else if (editing && editing.kind === "task" && !data.freq) {
      const t = state.tasks.find((x) => x.id === editing.id);
      Object.assign(t, data);
    } else if (data.freq) {
      if (editing && editing.kind === "task") state.tasks = state.tasks.filter((t) => t.id !== editing.id);
      state.series.push({
        id: uid(),
        title: data.title,
        time: data.time,
        reminder: data.reminder,
        priority: data.priority,
        tagId: data.tagId,
        notes: data.notes,
        freq: data.freq,
        weekdays: data.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : data.weekdays,
        startDate: data.date,
        createdAt: Date.now()
      });
    } else {
      state.tasks.push({
        id: uid(),
        ...data,
        done: false,
        order: state.tasks.length,
        createdAt: Date.now()
      });
    }
    if (data.reminder) ensureNotify();
    save();
    currentDate = data.date;
    closeSheet();
    render();
  }

  function deleteEditing(allSeries) {
    if (!editing) return;
    if (editing.kind === "series") {
      const date = editing.date || currentDate;
      if (!state.seriesSkip[editing.id]) state.seriesSkip[editing.id] = {};
      if (allSeries) state.series = state.series.filter((s) => s.id !== editing.id);
      else state.seriesSkip[editing.id][date] = true;
    } else {
      state.tasks = state.tasks.filter((t) => t.id !== editing.id);
    }
    save();
    editing = null;
    sheetMode = null;
    sheet.classList.remove("show");
    sheetBg.classList.remove("show");
    render();
  }

  function toggleItem(id, kind, btn) {
    if (kind === "series") {
      if (!state.seriesDone[id]) state.seriesDone[id] = {};
      state.seriesDone[id][currentDate] = !state.seriesDone[id][currentDate];
    } else {
      const t = state.tasks.find((x) => x.id === id);
      if (t) t.done = !t.done;
    }
    save();
    haptic();
    playTick();
    if (btn) btn.classList.add("pop");
    render();
  }

  function addFromParsed(parsed) {
    if (!parsed.title) return;
    if (draft.day === "today") parsed.date = todayISO();
    if (draft.day === "tomorrow") parsed.date = addDays(todayISO(), 1);
    if (draft.time) parsed.time = draft.time;
    if (draft.freq) {
      parsed.freq = draft.freq;
      parsed.weekdays = draft.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : draft.weekdays;
    }
    const reminder = draft.reminder ? { minutesBefore: 0 } : null;
    if (parsed.freq) {
      state.series.push({
        id: uid(),
        title: parsed.title,
        time: parsed.time,
        reminder,
        priority: 0,
        tagId: null,
        notes: "",
        freq: parsed.freq,
        weekdays: parsed.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : parsed.weekdays,
        startDate: parsed.date,
        createdAt: Date.now()
      });
    } else {
      state.tasks.push({
        id: uid(),
        title: parsed.title,
        date: parsed.date,
        time: parsed.time,
        done: false,
        priority: 0,
        tagId: null,
        notes: "",
        reminder,
        order: state.tasks.length,
        createdAt: Date.now()
      });
    }
    currentDate = parsed.date;
    if (reminder) ensureNotify();
    draft = { text: "", day: "current", time: null, freq: "", weekdays: [], reminder: false };
    saveDraft();
    save();
  }

  /* ---------- events ---------- */
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button, [data-view], [data-date], [data-feat]");
    if (!t) return;

    if (t.dataset.view) { view = t.dataset.view; render(); return; }
    if (t.dataset.date) { currentDate = t.dataset.date; view = "day"; render(); return; }
    if (t.dataset.toggle) { toggleItem(t.dataset.toggle, t.dataset.kind, t); return; }
    if (t.dataset.edit) {
      const kind = t.dataset.kind;
      const item = kind === "series"
        ? { ...state.series.find((s) => s.id === t.dataset.edit), kind: "series", date: currentDate }
        : { ...state.tasks.find((s) => s.id === t.dataset.edit), kind: "task" };
      if (item && item.id) taskForm(item);
      return;
    }
    if (t.hasAttribute("data-open-cal")) { openCalendar(); return; }
    if (t.dataset.calShift) {
      if (state.settings.calendar === "jalali") {
        const j = jalaliOf(calCursor);
        let jm = j.jm + Number(t.dataset.calShift);
        let jy = j.jy;
        if (jm < 1) { jm = 12; jy--; }
        if (jm > 12) { jm = 1; jy++; }
        calCursor = isoFromJalali(jy, jm, 1);
      } else {
        const d = parseISO(calCursor);
        d.setMonth(d.getMonth() + Number(t.dataset.calShift));
        calCursor = iso(d);
      }
      drawCalendar();
      return;
    }
    if (t.dataset.pick) { currentDate = t.dataset.pick; view = "day"; closeSheet(); render(); return; }
    if (t.dataset.shiftWeek) { currentDate = addDays(currentDate, Number(t.dataset.shiftWeek)); render(); return; }
    if (t.hasAttribute("data-go-tomorrow")) { currentDate = addDays(todayISO(), 1); render(); return; }
    if (t.hasAttribute("data-dismiss-tomorrow")) { state.dismissedTomorrow = todayISO(); save(); render(); return; }
    if (t.dataset.theme) { state.settings.theme = t.dataset.theme; save(); render(); return; }
    if (t.dataset.accent) { state.settings.accent = t.dataset.accent; save(); render(); return; }
    if (t.dataset.cal) { state.settings.calendar = t.dataset.cal; save(); render(); return; }
    if (t.dataset.digits) { state.settings.digits = t.dataset.digits; save(); render(); return; }
    if (t.dataset.feat) {
      const key = t.dataset.feat;
      if (key === "paperTexture") state.settings.paperTexture = !state.settings.paperTexture;
      else state.settings.features[key] = !state.settings.features[key];
      save();
      render();
      return;
    }
    if (t.hasAttribute("data-pomo-study")) { state.settings.pomodoroAsStudy = !state.settings.pomodoroAsStudy; save(); render(); return; }
    if (t.hasAttribute("data-ask-notify")) { const ok = await ensureNotify(); toast(ok ? "اعلان فعال شد" : "اجازه داده نشد"); return; }
    if (t.dataset.mood) {
      const cur = state.moods[currentDate] || {};
      state.moods[currentDate] = { ...cur, score: Number(t.dataset.mood) };
      save(); render(); return;
    }
    if (t.dataset.habit) {
      const id = t.dataset.habit;
      if (!state.habitLogs[id]) state.habitLogs[id] = {};
      state.habitLogs[id][currentDate] = !state.habitLogs[id][currentDate];
      save(); haptic(); render(); return;
    }
    if (t.hasAttribute("data-add-habit")) {
      const name = ($("#habit-name") || {}).value?.trim();
      if (name) { state.habits.push({ id: uid(), name, createdAt: Date.now() }); save(); render(); }
      return;
    }
    if (t.dataset.delHabit) { state.habits = state.habits.filter((h) => h.id !== t.dataset.delHabit); save(); render(); return; }
    if (t.hasAttribute("data-add-tag")) {
      const name = ($("#tag-name") || {}).value?.trim();
      if (name) { state.tags.push({ id: uid(), name, color: TAG_COLORS[state.tags.length % TAG_COLORS.length] }); save(); render(); }
      return;
    }
    if (t.dataset.delTag) { state.tags = state.tags.filter((x) => x.id !== t.dataset.delTag); save(); render(); return; }
    if (t.hasAttribute("data-export")) {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `planner-backup-${todayISO()}.json`;
      a.click();
      return;
    }
    if (t.hasAttribute("data-import")) { $("#import-file").click(); return; }
    if (t.dataset.studySubject !== undefined) { state.studyTimer.subjectId = t.dataset.studySubject || null; save(); render(); return; }
    if (t.hasAttribute("data-study-toggle")) {
      const st = state.studyTimer;
      if (st.running) {
        st.accumulatedMs = studyMsNow();
        st.running = false;
      } else {
        st.running = true;
        st.startedAt = Date.now();
      }
      save(); render(); return;
    }
    if (t.hasAttribute("data-study-stop")) {
      const ms = studyMsNow();
      if (ms >= 30000) logStudy(ms / 60000, state.studyTimer.subjectId, "timer");
      state.studyTimer = { running: false, startedAt: 0, accumulatedMs: 0, subjectId: state.studyTimer.subjectId };
      save(); render(); toast("زمان مطالعه ثبت شد"); return;
    }
    if (t.hasAttribute("data-manual-study")) {
      const mins = Number(toEnDigits(($("#manual-mins") || {}).value || "0"));
      if (mins > 0) { logStudy(mins, state.studyTimer.subjectId, "manual", currentDate); render(); }
      return;
    }
    if (t.hasAttribute("data-add-subject")) {
      const name = ($("#subject-name") || {}).value?.trim();
      if (name) { state.studySubjects.push({ id: uid(), name }); save(); render(); }
      return;
    }
    if (t.dataset.delSession) { state.studySessions = state.studySessions.filter((s) => s.id !== t.dataset.delSession); save(); render(); return; }
    if (t.dataset.pomoSubject !== undefined) { state.pomodoro.subjectId = t.dataset.pomoSubject || null; save(); render(); return; }
    if (t.hasAttribute("data-pomo-toggle")) {
      const p = state.pomodoro;
      if (p.running) { syncPomodoro(); p.running = false; p.endsAt = 0; }
      else { p.running = true; p.endsAt = Date.now() + p.remaining * 1000; ensureNotify(); }
      save(); render(); return;
    }
    if (t.hasAttribute("data-pomo-reset")) {
      state.pomodoro.running = false;
      state.pomodoro.endsAt = 0;
      state.pomodoro.remaining = pomoDurations()[state.pomodoro.mode];
      save(); render(); return;
    }

    if (t.hasAttribute("data-install")) { openInstallGuide(); return; }
    if (t.hasAttribute("data-sound")) {
      state.settings.sound = state.settings.sound === false;
      save(); render(); return;
    }
    if (t.dataset.chime) {
      state.settings.chime = t.dataset.chime;
      save();
      playChime();
      render();
      return;
    }
    if (t.hasAttribute("data-preview-chime")) { playChime(); return; }
    if (t.dataset.draftDay) {
      const input = $("#quick-input");
      if (input) draft.text = input.value;
      draft.day = t.dataset.draftDay;
      saveDraft();
      render();
      return;
    }
    if (t.hasAttribute("data-draft-time")) {
      const input = $("#quick-input");
      if (input) draft.text = input.value;
      draft.pickingTime = !draft.pickingTime;
      if (!draft.pickingTime && !draft.time) draft.time = null;
      if (draft.pickingTime && !draft.time) draft.time = "08:00";
      saveDraft();
      render();
      return;
    }
    if (t.hasAttribute("data-draft-repeat")) {
      const input = $("#quick-input");
      if (input) draft.text = input.value;
      draft.freq = draft.freq ? "" : "daily";
      draft.weekdays = draft.freq === "daily" ? [0, 1, 2, 3, 4, 5, 6] : [];
      saveDraft();
      render();
      return;
    }
    if (t.hasAttribute("data-draft-remind")) {
      const input = $("#quick-input");
      if (input) draft.text = input.value;
      draft.reminder = !draft.reminder;
      saveDraft();
      render();
      return;
    }
    if (t.hasAttribute("data-freq-toggle")) {
      const seg = $("#f-freq");
      seg.classList.toggle("hidden");
      if (!seg.classList.contains("hidden") && !$("#f-freq .on")) {
        const daily = seg.querySelector('[data-freq="daily"]');
        if (daily) daily.classList.add("on");
      }
      autosaveEdit();
      return;
    }
    if (t.id === "f-time-on" || t.id === "f-remind") {
      t.classList.toggle("on");
      if (t.id === "f-time-on") $("#f-time").classList.toggle("hidden", !t.classList.contains("on"));
      autosaveEdit();
      return;
    }
    if (t.dataset.freq !== undefined && t.parentElement.id === "f-freq") {
      [...t.parentElement.children].forEach((b) => b.classList.toggle("on", b === t));
      $("#f-days").classList.toggle("hidden", t.dataset.freq !== "weekly");
      autosaveEdit();
      return;
    }
    if (t.dataset.wd) { t.classList.toggle("on"); autosaveEdit(); return; }
    if (t.dataset.prio) { [...t.parentElement.children].forEach((b) => b.classList.toggle("on", b === t)); autosaveEdit(); return; }
    if (t.dataset.tag !== undefined && t.parentElement.id === "f-tags") {
      [...t.parentElement.children].forEach((b) => b.classList.toggle("on", b === t));
      autosaveEdit();
      return;
    }
    if (t.id === "f-save") { saveForm(); return; }
    if (t.id === "f-del") { deleteEditing(false); return; }
    if (t.id === "f-del-day") { deleteEditing(false); return; }
    if (t.id === "f-del-all") { deleteEditing(true); return; }
    if (t.id === "f-ics") {
      const data = readForm();
      downloadICS({ ...data, kind: data.freq ? "series" : "task", id: editing ? editing.id : "new" }, data.date);
      return;
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id === "quick-form") {
      e.preventDefault();
      const input = $("#quick-input");
      draft.text = input.value;
      const parsed = parseQuickAdd(input.value);
      if (!parsed.title) return;
      addFromParsed(parsed);
      render();
      const again = $("#quick-input");
      if (again) again.focus();
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "journal") {
      state.journals[currentDate] = e.target.value;
      save();
    }
    if (e.target.id === "mood-note") {
      const cur = state.moods[currentDate] || {};
      state.moods[currentDate] = { ...cur, note: e.target.value };
      save();
    }
    if (e.target.id === "quick-input") {
      draft.text = e.target.value;
      saveDraft();
    }
    if (e.target.id === "f-title" || e.target.id === "f-notes") autosaveEdit();
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "f-date" || e.target.id === "f-time") autosaveEdit();
    if (e.target.id === "draft-time") {
      draft.time = e.target.value || null;
      draft.pickingTime = false;
      saveDraft();
      render();
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "import-file" && e.target.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          localStorage.setItem(KEY, JSON.stringify(data));
          state = load();
          toast("پشتیبان وارد شد");
          render();
        } catch {
          toast("فایل خوانده نشد");
        }
      };
      reader.readAsText(e.target.files[0]);
    }
  });

  sheetBg.addEventListener("click", closeSheet);
  modalBg.addEventListener("click", closeSheet);

  /* drag reorder */
  let dragStartY = 0;
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest("[data-drag]");
    if (!h || !feat("dragReorder")) return;
    dragId = h.dataset.drag;
    dragStartY = e.clientY;
    h.setPointerCapture(e.pointerId);
  });
  document.addEventListener("pointerup", (e) => {
    if (!dragId) return;
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const target = over && over.closest(".task");
    const list = dayItems(currentDate).filter((i) => i.kind === "task");
    const idx = list.findIndex((i) => i.id === dragId);
    let swapWith = idx;
    if (target && target.dataset.kind === "task") {
      swapWith = list.findIndex((i) => i.id === target.dataset.id);
    } else {
      const dy = e.clientY - dragStartY;
      swapWith = dy > 24 ? idx + 1 : dy < -24 ? idx - 1 : idx;
    }
    if (idx >= 0 && swapWith >= 0 && swapWith < list.length && swapWith !== idx) {
      const reordered = list.map((i) => i.id);
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapWith, 0, moved);
      reordered.forEach((id, order) => {
        const task = state.tasks.find((t) => t.id === id);
        if (task) task.order = order;
      });
      save();
    }
    dragId = null;
    render();
  });

  function startLoops() {
    clearInterval(reminderTimer);
    clearInterval(tickTimer);
    reminderTimer = setInterval(checkReminders, 15000);
    tickTimer = setInterval(() => {
      if (view === "study" && state.studyTimer.running) renderStudy();
      if (view === "focus") {
        syncPomodoro();
        if (state.pomodoro.running) renderFocus();
      }
    }, 500);
    checkReminders();
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    });
  }

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.settings.theme === "system") applyChrome();
  });

  function openInstallGuide() {
    if (!isIOS() && deferredInstall) {
      deferredInstall.prompt();
      deferredInstall.userChoice.finally(() => { deferredInstall = null; render(); });
      return;
    }
    const iosOther = isIOS() && !isIOSSafari();
    openSheet(`
      <h2>نصب روی گوشی</h2>
      ${iosOther ? `<p class="hint">این صفحه را در سافاری باز کنید. نصب روی آیفون فقط از سافاری انجام می‌شود.</p>` : ""}
      <div class="phone-mock">
        <p class="small muted" style="margin:0 0 8px">پایین صفحه سافاری</p>
        <div class="phone-bar"><span>‹</span><span>›</span><b>هم‌رسانی</b><span>□</span><span>⧉</span></div>
      </div>
      <div class="guide-step"><div class="guide-num">۱</div><div><b>دکمه هم‌رسانی را بزنید</b><p class="hint">مربع با فلش رو به بالا، پایین یا بالای سافاری</p></div></div>
      <div class="guide-step"><div class="guide-num">۲</div><div><b>افزودن به صفحه اصلی</b><p class="hint">در فهرست پایین بروید تا این گزینه را ببینید</p></div></div>
      <div class="guide-step"><div class="guide-num">۳</div><div><b>افزودن را تأیید کنید</b><p class="hint">بعد از آن برنامه‌ریز مثل یک برنامه باز می‌شود</p></div></div>
    `, "install");
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (view === "day") render();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    render();
  });
  function flushDraftFromInput() {
    const input = document.querySelector("#quick-input");
    if (input) draft.text = input.value;
    saveDraft();
  }
  window.addEventListener("pagehide", () => { save(); flushDraftFromInput(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { save(); flushDraftFromInput(); }
  });
  document.addEventListener("pointerdown", () => unlockAudio(), { once: true });

  carryOverIfNeeded();
  render();
  startLoops();
})();
