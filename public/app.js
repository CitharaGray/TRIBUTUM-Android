const $ = (sel) => document.querySelector(sel);

const LANG_LOCALE = { de: "de-DE", en: "en-US", fr: "fr-FR", es: "es-ES", it: "it-IT", pt: "pt-PT", nl: "nl-NL", ru: "ru-RU", uk: "uk-UA", zh: "zh-CN", ar: "ar-SA", hi: "hi-IN", ja: "ja-JP", ko: "ko-KR", tr: "tr-TR", id: "id-ID", vi: "vi-VN", pl: "pl-PL" };

// Backend-Basis-URL (config.js); leer = gleiche Origin (Web/PWA)
const API_BASE = String(window.TRIBUTUM_API_BASE || "").replace(/\/+$/, "");

const isNative = () => Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const LocalNotifications = isNative() && window.Capacitor.registerPlugin ? Capacitor.registerPlugin("LocalNotifications") : null;
const TextToSpeech = isNative() && window.Capacitor.registerPlugin ? Capacitor.registerPlugin("TextToSpeech") : null;

const VOICE_PRESETS = {
  "weiblich-lieblich": { pitch: 1.6, rate: 0.95 },
  "weiblich-streng": { pitch: 1.0, rate: 1.15 },
  "maennlich-sanft": { pitch: 0.8, rate: 0.85 },
  "maennlich-streng": { pitch: 0.55, rate: 1.15 },
  altefrau: { pitch: 1.9, rate: 0.8 },
  altermann: { pitch: 0.4, rate: 0.75 },
};

const state = {
  settings: JSON.parse(localStorage.getItem("tributum-settings") || "null"),
  history: [],
  generated: JSON.parse(localStorage.getItem("tributum-generated") || "[]"),
};

const sched = { lastAlarm: "", lastHour: "", randomDate: "", randomTimes: [], randomFired: 0 };

function show(el) { el.hidden = false; }
function hide(el) { el.hidden = true; }

function profilePayload() {
  const s = state.settings;
  return { language: s.language, name: s.name, age: s.age, gender: s.gender, plan: s.plan || "gratis", salutation: s.salutation || "" };
}

function addMessage(role, text) {
  const log = $("#log");
  const div = document.createElement("div");
  div.className = "msg " + role;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

function playChime() {
  if (!state.settings || state.settings.soundOn === false) return;
  const a = new Audio("/assets/chime.mp3");
  a.volume = 0.6;
  a.play().catch(() => {});
}

async function speak(text) {
  if (!state.settings) return;
  const s = state.settings;
  const lang = LANG_LOCALE[s.language] || "de-DE";
  const preset = VOICE_PRESETS[s.voice] || { pitch: 1, rate: 1 };
  // Nativ (iOS/Android): Capacitor TextToSpeech
  if (TextToSpeech) {
    try {
      await TextToSpeech.speak({ text, lang, rate: preset.rate, pitch: preset.pitch, volume: 0.9 });
      return;
    } catch (e) { console.warn("TextToSpeech", e); }
  }
  // Web/PWA: Web Speech API
  if (!("speechSynthesis" in window)) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.pitch = preset.pitch;
  utter.rate = preset.rate;
  const voices = speechSynthesis.getVoices();
  const match =
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(s.language)) ||
    voices.find((v) => v.default) ||
    voices[0];
  if (match) utter.voice = match;
  speechSynthesis.cancel();
  speechSynthesis.speak(utter);
}

async function postJson(url, payload) {
  const res = await fetch(API_BASE + url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fehler (${res.status})`);
  return data;
}

async function deliverCompliment(kind) {
  try {
    const data = await postJson("/api/compliment", profilePayload());
    addMessage("assistant", (kind ? kind + " — " : "💌 ") + data.text);
    playChime();
    speak(data.text);
  } catch (err) {
    addMessage("system", "⚠️ " + err.message);
  }
}

async function sendChat() {
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  addMessage("user", text);
  state.history.push({ role: "user", content: text });
  const typing = addMessage("assistant", "…");
  try {
    const data = await postJson("/api/chat", { ...profilePayload(), messages: state.history.slice(-12) });
    typing.textContent = data.reply;
    state.history.push({ role: "assistant", content: data.reply });
  } catch (err) {
    typing.textContent = "⚠️ " + err.message;
  }
  $("#log").scrollTop = $("#log").scrollHeight;
}

async function generateBatch() {
  const btn = $("#generate-btn");
  btn.disabled = true;
  btn.textContent = "✨ generiere …";
  try {
    const data = await postJson("/api/compliments/batch", { ...profilePayload(), count: 25 });
    state.generated.push(...data.items);
    localStorage.setItem("tributum-generated", JSON.stringify(state.generated));
    renderLibrary();
    addMessage("assistant", `✨ ${data.items.length} neue Huldigungen wurden von Mistral generiert und in der Bibliothek gespeichert.`);
  } catch (err) {
    addMessage("system", "⚠️ " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "✨ 25 neue generieren";
  }
}

function renderLibrary() {
  $("#lib-count").textContent = String(state.generated.length);
  const ul = $("#lib-list");
  ul.innerHTML = "";
  for (const item of state.generated.slice(-200).reverse()) {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  }
}

function fillForm(s) {
  $("#f-language").value = s.language;
  $("#f-name").value = s.name;
  $("#f-age").value = s.age;
  $("#f-gender").value = s.gender;
  $("#f-voice").value = s.voice;
  $("#f-alarm-on").checked = Boolean(s.alarm);
  $("#f-alarm").value = s.alarm || "07:30";
  $("#f-alarm").disabled = !s.alarm;
  $("#f-onuse").checked = s.onUse;
  $("#f-hourly-on").checked = Boolean(s.hourlyFrom !== "" && s.hourlyTo !== "");
  $("#f-hourly-from").value = s.hourlyFrom === "" ? 8 : s.hourlyFrom;
  $("#f-hourly-to").value = s.hourlyTo === "" ? 22 : s.hourlyTo;
  $("#f-hourly-from").disabled = !($("#f-hourly-on").checked);
  $("#f-hourly-to").disabled = !($("#f-hourly-on").checked);
  $("#f-random-on").checked = s.randomCount > 0;
  $("#f-random-count").value = s.randomCount > 0 ? s.randomCount : 3;
  $("#f-random-count").disabled = !(s.randomCount > 0);
  $("#f-sound").checked = s.soundOn !== false;
  $("#f-plan").value = s.plan === "premium" ? "premium" : "gratis";
  $("#f-salutation").value = s.salutation || "";
  $("#f-salutation").disabled = $("#f-plan").value !== "premium";
}

function readForm() {
  const alarmOn = $("#f-alarm-on").checked;
  const hourlyOn = $("#f-hourly-on").checked;
  const randomOn = $("#f-random-on").checked;
  return {
    language: $("#f-language").value,
    name: $("#f-name").value.trim(),
    age: parseInt($("#f-age").value, 10),
    gender: $("#f-gender").value,
    voice: $("#f-voice").value,
    alarm: alarmOn ? $("#f-alarm").value : "",
    onUse: $("#f-onuse").checked,
    hourlyFrom: hourlyOn ? String(parseInt($("#f-hourly-from").value, 10) || 0) : "",
    hourlyTo: hourlyOn ? String(parseInt($("#f-hourly-to").value, 10) || 0) : "",
    randomCount: randomOn ? Math.max(1, Math.min(24, parseInt($("#f-random-count").value, 10) || 1)) : 0,
    soundOn: $("#f-sound").checked,
    plan: $("#f-plan").value === "premium" ? "premium" : "gratis",
    salutation: $("#f-plan").value === "premium" ? $("#f-salutation").value.trim().slice(0, 60) : "",
  };
}

function showApp() {
  hide($("#onboarding"));
  hide($("#abort"));
  show($("#app"));
  renderLibrary();
  if ($("#log").children.length === 0) {
    addMessage("assistant", `✨ Hallo ${state.settings.name}! Willkommen bei TRIBUTUM. Schreib mir etwas – oder hol dir eine Huldigung.`);
  }
  if (state.settings.onUse) deliverCompliment("📱 Bei Verwendung der App");
  scheduleNativeNotifications();
  setupNotificationTap();
}

async function scheduleNativeNotifications() {
  if (!LocalNotifications) return;
  try {
    const s = state.settings;
    if (!s) return;
    await LocalNotifications.requestPermissions?.();
    try { await LocalNotifications.cancelAll?.(); } catch { /* ältere Version */ }
    const notes = [];
    let id = 1;
    if (s.alarm) {
      const [h, m] = s.alarm.split(":").map(Number);
      notes.push({ id: id++, title: "TRIBUTUM ⏰ Weckdienst", body: "Zeit für deine Huldigung 🌸", schedule: { on: { hour: h, minute: m }, repeats: true } });
    }
    if (s.hourlyFrom !== "" && s.hourlyTo !== "") {
      for (let h = parseInt(s.hourlyFrom, 10); h <= parseInt(s.hourlyTo, 10); h++) {
        notes.push({ id: id++, title: "TRIBUTUM ⏱️ Stündlich", body: "Deine stündliche Huldigung 🌸", schedule: { on: { hour: h, minute: 0 }, repeats: true } });
      }
    }
    if (s.randomCount > 0) {
      for (let i = 0; i < s.randomCount; i++) {
        notes.push({
          id: id++, title: "TRIBUTUM 🎲 Zufällig", body: "Eine Überraschungs-Huldigung 🌸",
          schedule: { on: { hour: Math.floor(Math.random() * 24), minute: Math.floor(Math.random() * 60) }, repeats: true },
        });
      }
    }
    if (notes.length) await LocalNotifications.schedule({ notifications: notes });
  } catch (e) { console.warn("LocalNotifications", e); }
}

function setupNotificationTap() {
  if (!LocalNotifications || !LocalNotifications.addListener) return;
  try {
    LocalNotifications.addListener("localNotificationReceived", (n) => {
      deliverCompliment("🔔 " + (n.title || "TRIBUTUM"));
    });
  } catch (e) { console.warn("LocalNotifications listener", e); }
}

function showOnboarding() {
  hide($("#abort"));
  hide($("#app"));
  if (state.settings) fillForm(state.settings);
  show($("#onboarding"));
}

$("#onboarding-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const s = readForm();
  if (!s.name || !Number.isFinite(s.age)) return;
  if (s.age < 18) {
    localStorage.removeItem("tributum-settings");
    state.settings = null;
    hide($("#onboarding"));
    show($("#abort"));
    return;
  }
  state.settings = s;
  state.history = [];
  localStorage.setItem("tributum-settings", JSON.stringify(s));
  showApp();
});

$("#f-alarm-on").addEventListener("change", (e) => { $("#f-alarm").disabled = !e.target.checked; });
$("#f-hourly-on").addEventListener("change", (e) => {
  $("#f-hourly-from").disabled = !e.target.checked;
  $("#f-hourly-to").disabled = !e.target.checked;
});
$("#f-random-on").addEventListener("change", (e) => { $("#f-random-count").disabled = !e.target.checked; });
$("#f-plan").addEventListener("change", (e) => { $("#f-salutation").disabled = e.target.value !== "premium"; });

$("#reset-btn").addEventListener("click", () => {
  localStorage.removeItem("tributum-settings");
  state.settings = null;
  state.history = [];
  showOnboarding();
});

$("#settings-btn").addEventListener("click", () => showOnboarding());
$("#compliment-btn").addEventListener("click", () => deliverCompliment());
$("#generate-btn").addEventListener("click", () => generateBatch());
$("#chat-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat(); });

function tick() {
  const s = state.settings;
  if (!s || $("#app").hidden) return;
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  const today = now.toDateString();

  if (s.alarm && sched.lastAlarm !== today + "|" + s.alarm && hhmm === s.alarm) {
    sched.lastAlarm = today + "|" + s.alarm;
    deliverCompliment("⏰ Weckdienst");
  }

  if (s.hourlyFrom !== "" && s.hourlyTo !== "") {
    const from = parseInt(s.hourlyFrom, 10);
    const to = parseInt(s.hourlyTo, 10);
    const h = now.getHours();
    if (h >= from && h <= to && sched.lastHour !== today + "|" + h) {
      sched.lastHour = today + "|" + h;
      deliverCompliment("⏱️ Stündliche Huldigung");
    }
  }

  if (s.randomCount > 0) {
    if (sched.randomDate !== today) {
      sched.randomDate = today;
      sched.randomFired = 0;
      sched.randomTimes = Array.from({ length: s.randomCount }, () => {
        const hh = String(Math.floor(Math.random() * 24)).padStart(2, "0");
        const mm = String(Math.floor(Math.random() * 60)).padStart(2, "0");
        return hh + ":" + mm;
      }).sort();
    }
    if (sched.randomFired < sched.randomTimes.length && sched.randomTimes[sched.randomFired] === hhmm) {
      sched.randomFired++;
      deliverCompliment("🎲 Zufällige Huldigung");
    }
  }
}

async function checkHealth() {
  const el = $("#status");
  try {
    const res = await fetch(API_BASE + "/api/health");
    const data = await res.json();
    el.textContent = data.keyConfigured ? `online · ${data.model}` : "online · ohne API-Key";
    el.className = data.keyConfigured ? "ok" : "err";
  } catch {
    el.textContent = "offline";
    el.className = "err";
  }
}

if (state.settings) showApp();
else showOnboarding();

if (!isNative()) setInterval(tick, 30_000); // Web/PWA: In-App-Timer; nativ: LocalNotifications
checkHealth();
