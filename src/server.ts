import http from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Mistral } from "@mistralai/mistralai";
import { GENERAL_PHRASES, FEMALE_PHRASES, MALE_PHRASES } from "./phrases.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
const MODEL = "mistral-small-latest";

loadEnv(path.join(PROJECT_ROOT, ".env"));

function loadEnv(file: string): void {
  try {
    const raw = readFileSync(file, "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m && m[1] && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // .env ist optional
  }
}

const client = process.env.MISTRAL_API_KEY ? new Mistral({ apiKey: process.env.MISTRAL_API_KEY }) : null;

interface Profile {
  language: string;
  name: string;
  age: number;
  gender: string;
  plan: string;
  salutation: string;
}

const LANGUAGES = ["de", "en", "fr", "es", "it", "pt", "nl", "ru", "uk", "zh", "ar", "hi", "ja", "ko", "tr", "id", "vi", "pl"];
const LANG_NAMES: Record<string, string> = {
  de: "Deutsch", en: "English", fr: "Français", es: "Español",
  it: "Italiano", pt: "Português", nl: "Nederlands",
  ru: "Russisch", uk: "Ukrainisch", zh: "Chinesisch (简体中文)",
  ar: "Arabisch", hi: "Hindi", ja: "Japanisch", ko: "Koreanisch",
  tr: "Türkisch", id: "Indonesisch", vi: "Vietnamesisch", pl: "Polnisch",
};
const GENDER_NAMES: Record<string, string> = { weiblich: "weiblich", maennlich: "männlich", divers: "divers" };

function toneForAge(age: number): string {
  if (age <= 25) return "jugendlich, locker und energiegeladen";
  if (age <= 59) return "erwachsen, klar und respektvoll";
  return "humorvoll, warm und lebenserfahren";
}

function systemPrompt(p: Profile): string {
  const lang = LANG_NAMES[p.language] ?? "Deutsch";
  const gender = GENDER_NAMES[p.gender] ?? p.gender;
  return (
    `Du bist TRIBUTUM, ein herzlicher digitaler Begleiter, der Menschen huldigt und ihr Ego stärkt. ` +
    `Antworte ausschließlich auf ${lang}. Sprich ${p.name} beim Namen an. ` +
    `Geschlecht: ${gender} – passe die Formulierungen entsprechend an. ` +
    `Alter: ${p.age} Jahre – wähle einen ${toneForAge(p.age)} Ton. ` +
    `Sei schmeichelnd, ermutigend und wertschätzend. Halte Antworten kurz (1–3 Sätze).` +
    (p.plan === "premium" && p.salutation ? ` Beginne jede Antwort mit der Anrede „${p.salutation},“.` : "")
  );
}

function withSalutation(text: string, p: Profile): string {
  if (p.plan !== "premium" || !p.salutation) return text;
  const s = p.salutation.replace(/[.,!?\s]+$/, "");
  return s ? `${s}, ${text}` : text;
}

function parseProfile(body: any): Profile {
  const language = LANGUAGES.includes(body?.language) ? body.language : "de";
  const gender = ["weiblich", "maennlich", "divers"].includes(body?.gender) ? body.gender : "divers";
  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 60) : "du";
  const age = Number.isFinite(body?.age) ? Math.max(0, Math.min(120, Math.floor(body.age))) : 30;
  const plan = body?.plan === "premium" ? "premium" : "gratis";
  const salutation = typeof body?.salutation === "string" ? body.salutation.trim().slice(0, 60) : "";
  return { language, name, age, gender, plan, salutation };
}

function contentToString(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((chunk) => (chunk && typeof chunk === "object" && "text" in chunk ? String((chunk as any).text) : ""))
      .join("");
  }
  return "";
}

function pickLocal(p: Profile): string {
  const pool = [...GENERAL_PHRASES];
  if (p.gender === "weiblich") pool.push(...FEMALE_PHRASES);
  else if (p.gender === "maennlich") pool.push(...MALE_PHRASES);
  else pool.push(...FEMALE_PHRASES, ...MALE_PHRASES);
  return pool[Math.floor(Math.random() * pool.length)] ?? GENERAL_PHRASES[0]!;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
} as const;

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS });
  res.end(JSON.stringify(data));
}

function readBody(req: http.IncomingMessage, limit = 100_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk: Buffer) => {
      data += chunk.toString("utf8");
      if (data.length > limit) {
        reject(new Error("Body zu groß"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

async function parseJson(req: http.IncomingMessage): Promise<any> {
  const raw = await readBody(req);
  return raw ? JSON.parse(raw) : {};
}

async function handleChat(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await parseJson(req);
  const profile = parseProfile(body);
  if (profile.age < 18) {
    sendJson(res, 403, { error: "TRIBUTUM ist für Personen unter 18 Jahren nicht vorgesehen." });
    return;
  }
  if (!client) {
    sendJson(res, 503, { error: "MISTRAL_API_KEY ist auf dem Server nicht konfiguriert." });
    return;
  }
  const incoming = Array.isArray(body.messages) ? body.messages : [];
  const history = incoming
    .slice(-12)
    .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 2000) }));
  const messages = [{ role: "system" as const, content: systemPrompt(profile) }, ...history];
  const completion = await client.chat.complete({ model: MODEL, messages, temperature: 0.8, maxTokens: 300 });
  sendJson(res, 200, { reply: contentToString(completion.choices?.[0]?.message?.content) });
}

async function handleCompliment(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await parseJson(req);
  const profile = parseProfile(body);
  if (profile.age < 18) {
    sendJson(res, 403, { error: "TRIBUTUM ist für Personen unter 18 Jahren nicht vorgesehen." });
    return;
  }
  if (!client) {
    if (profile.language !== "de") {
      sendJson(res, 503, { error: "Ohne MISTRAL_API_KEY sind nur deutsche Huldigungen aus der integrierten Sammlung verfügbar." });
      return;
    }
    sendJson(res, 200, { text: withSalutation(pickLocal(profile), profile), source: "pool" });
    return;
  }
  const messages = [
    { role: "system" as const, content: systemPrompt(profile) + " Formuliere genau eine einzelne, individuelle Huldigung (1–2 Sätze)." },
    { role: "user" as const, content: `Erstelle jetzt eine neue Huldigung für ${profile.name}.` },
  ];
  const completion = await client.chat.complete({ model: MODEL, messages, temperature: 1.0, maxTokens: 120 });
  const raw = contentToString(completion.choices?.[0]?.message?.content);
  sendJson(res, 200, { text: withSalutation(raw, profile), source: "mistral" });
}

async function handleBatch(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await parseJson(req);
  const profile = parseProfile(body);
  if (profile.age < 18) {
    sendJson(res, 403, { error: "TRIBUTUM ist für Personen unter 18 Jahren nicht vorgesehen." });
    return;
  }
  if (!client) {
    sendJson(res, 503, { error: "MISTRAL_API_KEY ist auf dem Server nicht konfiguriert." });
    return;
  }
  const count = Math.max(1, Math.min(50, Number(body?.count) || 10));
  const messages = [
    {
      role: "system" as const,
      content:
        systemPrompt(profile) +
        ` Erstelle jetzt ${count} neue, individuelle Huldigungen (jede 1–2 Sätze, abwechslungsreich, ohne Wiederholungen). ` +
        `Gib sie als reine Liste aus, genau eine Huldigung pro Zeile, ohne Aufzählungszeichen und ohne Nummerierung.`,
    },
    { role: "user" as const, content: `Erstelle ${count} neue Huldigungen für ${profile.name}.` },
  ];
  const completion = await client.chat.complete({ model: MODEL, messages, temperature: 1.0, maxTokens: 1500 });
  const items = contentToString(completion.choices?.[0]?.message?.content)
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length > 3)
    .slice(0, count);
  sendJson(res, 200, { items, source: "mistral" });
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
};

async function serveStatic(pathname: string, res: http.ServerResponse): Promise<void> {
  let rel = decodeURIComponent(pathname);
  if (rel === "/") rel = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Verboten" });
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: "Nicht gefunden" });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (req.method === "POST" && url.pathname === "/api/chat") return await handleChat(req, res);
    if (req.method === "POST" && url.pathname === "/api/compliment") return await handleCompliment(req, res);
    if (req.method === "POST" && url.pathname === "/api/compliments/batch") return await handleBatch(req, res);
    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, model: MODEL, keyConfigured: client !== null });
    }
    if (req.method === "GET") return await serveStatic(url.pathname, res);
    sendJson(res, 405, { error: "Method not allowed" });
  } catch {
    sendJson(res, 500, { error: "Interner Serverfehler" });
  }
});

server.listen(PORT, () => {
  console.log(`TRIBUTUM läuft auf http://localhost:${PORT} (Modell: ${MODEL}, API-Key konfiguriert: ${client !== null})`);
});
