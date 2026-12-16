import { parseLooseJSON } from "../../lib/parseLooseJSON";

// ============================================================
// محرك الذكاء الاصطناعي: OpenRouter (مجاني، يُختار تلقائياً من النماذج المتاحة الآن) → Gemini
// - يجلب قائمة النماذج المجانية الحية ويخزنها ساعة (لا نعتمد على أسماء قد تُحذف)
// - مهلة لكل محاولة، ويجرّب عدة نماذج بالتتابع
// - الرد الفارغ يُعتبر فشلاً فيُجرَّب نموذج آخر
// ============================================================

export interface AIRequest {
  systemPrompt: string;
  userText: string;
  imageBase64?: string;
  temperature?: number;
  maxTokens?: number;
  avoidModels?: string[]; // نماذج جُرّبت وفشلت
  plainText?: boolean;    // رد نصي عادي (أسئلة المتابعة/المقارنة/المسودات) لا JSON
}

export interface AIResponse {
  text: string;
  provider: "openrouter" | "gemini";
  model: string;
  latency_ms: number;
}

const OR_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS ?? 30000);
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS ?? 50000);
const OR_MAX_ATTEMPTS = Number(process.env.AI_MAX_ATTEMPTS ?? 5);

type ORModel = {
  id: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  supported_parameters?: string[];
};

let cache: { at: number; models: ORModel[] } | null = null;
const badUntil = new Map<string, number>(); // نموذج معطّل مؤقتاً
const BAD_MS = 10 * 60 * 1000;

async function listFreeModels(): Promise<ORModel[]> {
  if (cache && Date.now() - cache.at < 3600_000) return cache.models;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch("https://openrouter.ai/api/v1/models", { signal: ctl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { data?: ORModel[] };
    const free = (data.data ?? []).filter(
      (m) =>
        m.id &&
        Number(m.pricing?.prompt ?? "1") === 0 &&
        Number(m.pricing?.completion ?? "1") === 0 &&
        (m.architecture?.output_modalities ?? ["text"]).includes("text") &&
        (m.context_length ?? 0) >= 16000
    );
    cache = { at: Date.now(), models: free };
    return free;
  } catch {
    return cache?.models ?? [];
  }
}

// تفضيل نماذج قوية بالعربية واتباع التعليمات
function score(m: ORModel): number {
  const id = m.id.toLowerCase();
  let s = 0;
  const prefs: [string, number][] = [
    ["qwen", 30], ["llama-3.3-70b", 28], ["gpt-oss", 26], ["deepseek", 24], ["gemma-3", 22],
    ["mistral", 14], ["llama-3.1-405b", 25], ["hermes", 10], ["gemini", 27],
  ];
  for (const [k, v] of prefs) if (id.includes(k)) s = Math.max(s, v);
  if (/(7b|8b|3b|1b|4b|mini)/.test(id)) s -= 15; // نماذج صغيرة ضعيفة بالعربية
  if (/(70b|72b|120b|235b|405b|large)/.test(id)) s += 6;
  if (/(thinking|reason|r1)/.test(id)) s -= 8; // بطيئة
  s += Math.min((m.context_length ?? 0) / 100000, 3);
  return s;
}

async function pickModels(vision: boolean, avoid: string[] = []): Promise<string[]> {
  const envList = (vision ? process.env.OPENROUTER_VISION_MODEL : process.env.OPENROUTER_MODEL)
    ?.split(",").map((x) => x.trim()).filter(Boolean) ?? [];
  const live = await listFreeModels();
  const now = Date.now();
  const pool = live.filter((m) => {
    if ((badUntil.get(m.id) ?? 0) > now) return false;
    const outs = m.architecture?.output_modalities ?? ["text"];
    if (outs.length !== 1 || outs[0] !== "text") return false; // لا صوت/صورة
    if (!m.id.endsWith(":free")) return false;                 // المجاني الرسمي فقط
    const sz = m.id.match(/(\d+(?:\.\d+)?)b(?![a-z])/i);
    if (sz && Number(sz[1]) < 20) return false;               // النماذج الصغيرة ضعيفة بالعربية
    if (vision) return (m.architecture?.input_modalities ?? []).includes("image");
    return !/(-vl|vision|guard|moderation|embed|audio|tts|image|safety|nemotron|lyria|clip|music|laguna|inkling)/i.test(m.id);
  });
  const ranked = pool.sort((a, b) => score(b) - score(a)).map((m) => m.id);
  const BAD = /(-vl|vision|guard|moderation|embed|audio|tts|image|safety|lyria|clip|music|laguna|inkling)/i;
  const out = [...envList.filter((x) => (badUntil.get(x) ?? 0) <= now && (vision || !BAD.test(x))), ...ranked, "openrouter/free"];
  const uniq = Array.from(new Set(out));
  const fresh = uniq.filter((x) => !avoid.includes(x));
  return fresh.length ? fresh : uniq;
}

async function callOneModel(model: string, req: AIRequest): Promise<AIResponse> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY مفقود في المتغيرات البيئية");

  const userContent: unknown[] = [{ type: "text", text: req.userText }];
  if (req.imageBase64) {
    userContent.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${req.imageBase64}` } });
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), OR_TIMEOUT_MS);
  const start = Date.now();
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: req.imageBase64 ? userContent : req.userText },
        ],
        temperature: req.temperature ?? 0.1,
        max_tokens: req.maxTokens ?? 3000,
      }),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => res.statusText);
      throw new Error(`OpenRouter ${res.status} (${model}): ${err.slice(0, 200)}`);
    }
    const data = await res.json();
    const text: string = data.choices?.[0]?.message?.content ?? "";
    if (!text || !text.trim()) throw new Error(`رد فارغ من ${model}`);
    return { text, provider: "openrouter", model: String(data.model ?? model), latency_ms: Date.now() - start };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error(`انتهت المهلة (${OR_TIMEOUT_MS}ms) للنموذج ${model}`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouter(req: AIRequest): Promise<AIResponse> {
  const models = (await pickModels(Boolean(req.imageBase64), req.avoidModels ?? [])).slice(0, OR_MAX_ATTEMPTS);
  const errors: string[] = [];
  for (const m of models) {
    try {
      return await callOneModel(m, req);
    } catch (e) {
      const msg = (e as Error).message;
      badUntil.set(m, Date.now() + BAD_MS);
      errors.push(`${m}: ${msg.replace(/\s+/g, " ").slice(0, 90)}`);
      console.warn("[AI] فشل", msg);
    }
  }
  throw new Error(`فشلت ${errors.length} محاولات | ` + errors.join(" ; "));
}

// ── Groq (احتياطي مجاني وسريع، نص فقط) ──
async function callGroq(req: AIRequest): Promise<AIResponse> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY مفقود");
  if (req.imageBase64) throw new Error("Groq لا يدعم الصور هنا");
  const model = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  const start = Date.now();
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: req.userText },
        ],
        temperature: req.temperature ?? 0.1,
        max_tokens: req.maxTokens ?? 3000,
      }),
    });
    if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const data = await res.json();
    const text: string = data.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) throw new Error("رد فارغ من Groq");
    return { text, provider: "openrouter", model: `groq/${model}`, latency_ms: Date.now() - start };
  } finally {
    clearTimeout(timer);
  }
}

// ── Google Gemini: يكتشف أحدث نموذج flash متاح لمفتاحك تلقائياً ──
let gcache: { at: number; ids: string[] } | null = null;

async function geminiModels(key: string): Promise<string[]> {
  if (gcache && Date.now() - gcache.at < 3600_000) return gcache.ids;
  let found: string[] = [];
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${key}`, { signal: ctl.signal });
    clearTimeout(t);
    if (res.ok) {
      const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      found = (data.models ?? [])
        .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?(-\d+)?$/.test(n))
        .sort((x, y) => parseFloat(y.match(/gemini-(\d+(?:\.\d+)?)/)![1]) - parseFloat(x.match(/gemini-(\d+(?:\.\d+)?)/)![1]));
    }
  } catch {
    /* نكمل بالقائمة الاحتياطية */
  }
  const ids = Array.from(new Set([...found, "gemini-flash-latest", "gemini-flash-lite-latest", ...(process.env.GEMINI_MODEL && !/2\.5/.test(process.env.GEMINI_MODEL) ? [process.env.GEMINI_MODEL] : [])]));
  gcache = { at: Date.now(), ids };
  return ids;
}

async function callOneGemini(model: string, key: string, req: AIRequest): Promise<AIResponse> {
  const parts: unknown[] = [{ text: `${req.systemPrompt}\n\n${req.userText}` }];
  if (req.imageBase64) parts.push({ inline_data: { mime_type: "image/jpeg", data: req.imageBase64 } });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  const start = Date.now();
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: req.temperature ?? 0.1, ...(req.plainText ? {} : { responseMimeType: "application/json" }) },
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status} (${model}): ${(await res.text().catch(() => "")).slice(0, 140)}`);
    const data = await res.json();
    const text: string = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!text.trim()) throw new Error(`رد فارغ من Gemini (${model})`);
    return { text, provider: "gemini", model: `gemini/${model}`, latency_ms: Date.now() - start };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error(`انتهت مهلة Gemini (${model})`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(req: AIRequest): Promise<AIResponse> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY مفقود");
  const avoid = req.avoidModels ?? [];
  const now = Date.now();
  const all = await geminiModels(key);
  let ids = all.filter((m) => !avoid.includes(`gemini/${m}`) && (badUntil.get(`gemini/${m}`) ?? 0) <= now);
  if (ids.length === 0) ids = all;
  ids = [...ids].sort((x, y) => Number(y.includes("lite")) - Number(x.includes("lite"))); // لا نترك القائمة فارغة أبداً
  const errors: string[] = [];
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const g0 = Date.now();
  for (const m of ids.slice(0, 4)) {
    if (Date.now() - g0 > 28000) break;
    for (let k = 0; k < 2; k++) {
      try {
        return await callOneGemini(m, key, req);
      } catch (e) {
        const msg = (e as Error).message;
        const busy = /Gemini (503|500)/.test(msg);
        if (!busy) badUntil.set(`gemini/${m}`, Date.now() + (/Gemini 429/.test(msg) ? 180_000 : BAD_MS)); // 404/400: نموذج غير صالح
        if (busy && k < 1) { await sleep(1500 * (k + 1)); continue; } // ازدحام مؤقت: نعيد المحاولة
        errors.push(msg.replace(/\s+/g, " ").slice(0, 120));
        break;
      }
    }
  }
  if (errors.length && errors.every((x) => /Gemini 429/.test(x))) throw new Error("حصة Gemini المجانية استُنفدت لكل النماذج (تتجدد منتصف الليل بتوقيت المحيط الهادئ).");
  throw new Error(errors.join(" ; ") || "لا نموذج Gemini متاح");
}

// ── Cloudflare Workers AI (مجاني 10,000 وحدة/يوم، يدعم الصور) ──
async function callCloudflare(req: AIRequest): Promise<AIResponse> {
  const acc = process.env.CLOUDFLARE_ACCOUNT_ID;
  const tok = process.env.CLOUDFLARE_API_TOKEN;
  if (!acc || !tok) throw new Error("مفاتيح Cloudflare مفقودة");
  const model = process.env.CLOUDFLARE_MODEL ?? "@cf/meta/llama-4-scout-17b-16e-instruct";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  const start = Date.now();
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/v1/chat/completions`, {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: req.imageBase64 ? [{ type: "text", text: req.userText }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${req.imageBase64}` } }] : req.userText },
        ],
        temperature: req.temperature ?? 0.1,
        max_tokens: req.maxTokens ?? 3000,
      }),
    });
    if (!res.ok) throw new Error(`Cloudflare ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const data = await res.json();
    const text: string = data.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) throw new Error("رد فارغ من Cloudflare");
    return { text, provider: "openrouter", model: `cloudflare/${model}`, latency_ms: Date.now() - start };
  } finally {
    clearTimeout(timer);
  }
}

// ── الواجهة العامة: OpenRouter أولاً ثم Gemini ──
const LANG_NAMES: Record<string, string> = { ar: "العربية", en: "English", fr: "Français", tr: "Türkçe", es: "Español", de: "Deutsch", it: "Italiano", pt: "Português", ru: "Русский", fa: "فارسی", ur: "اردو" };
function langDirective(prompt: string): string {
  const m = prompt.match(/اللغة\s*:\s*([A-Za-z]{2,3})(?:[-_][A-Za-z]{2,4})?/);
  if (!m) return "";
  const name = LANG_NAMES[m[1].toLowerCase()] ?? m[0].split(":")[1].trim();
  return `\n\nتعليمة إلزامية للّغة: اكتب كل القيم النصية في JSON (أسماء البنود، الشروح، التوصيات، الملخصات، التحذيرات) بلغة «${name}» فقط. أبقِ مفاتيح JSON وقيم المستويات (low/medium/high/critical) بالإنجليزية كما هي. لا تخلط لغتين.`;
}

export async function generateResponse(req: AIRequest): Promise<AIResponse> {
  req = { ...req, systemPrompt: req.systemPrompt + langDirective(req.systemPrompt) };
  const t0 = Date.now();
  const errors: string[] = [];
  const avoid = req.avoidModels ?? [];

  // 1) Groq (نص فقط، إن وُجد مفتاحه)
  if (process.env.GROQ_API_KEY && !req.imageBase64 && !avoid.some((x) => x.startsWith("groq/"))) {
    try {
      return await callGroq(req);
    } catch (e) {
      errors.push("Groq: " + (e as Error).message.slice(0, 150));
      console.warn("[AI] Groq فشل:", (e as Error).message);
    }
  }
  // 2) Gemini (يدعم الصور، ويكتشف النموذج المتاح)
  if (process.env.GEMINI_API_KEY) {
    try {
      return await callGemini(req);
    } catch (e) {
      errors.push("Gemini: " + (e as Error).message.replace(/\s+/g," ").slice(0, 110));
      console.warn("[AI] Gemini فشل:", (e as Error).message);
    }
  }
  // 2.7) Cloudflare Workers AI (احتياط مجاني، نص وصور)
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN && !avoid.some((x) => x.startsWith("cloudflare/"))) {
    try {
      return await callCloudflare(req);
    } catch (e) {
      errors.push("Cloudflare: " + (e as Error).message.slice(0, 160));
      console.warn("[AI] Cloudflare فشل:", (e as Error).message);
    }
  }
  if (!(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN)) errors.push("Cloudflare: المتغيران غير مضبوطين على الخادم");
  else if (avoid.some((x) => x.startsWith("cloudflare/"))) errors.push("Cloudflare: متجنَّب بعد محاولة سابقة");
  if (Date.now() - t0 > 55000) throw new Error("انتهى الوقت المسموح قبل الوصول لنموذج. " + errors.join(" | "));
  // 3) OpenRouter (مجاني، متقلب)
  try {
    return await callOpenRouter(req);
  } catch (e) {
    errors.push("OpenRouter: " + (e as Error).message.slice(0, 300));
  }
  throw new Error("تعذّر الوصول لأي نموذج. " + errors.join(" | "));
}

// استخراج JSON متسامح (يتعامل مع Markdown وكلام حول الـJSON)
export function extractJSON(raw: string): unknown {
  return parseLooseJSON(raw);
}
