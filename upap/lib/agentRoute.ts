// معالج موحّد لمسارات الوكلاء: التحقق من المدخلات، حد الحجم، رسائل خطأ عامة.
// أي إصلاح أمني يُكتب هنا مرة واحدة فيشمل كل الوكلاء.
import { NextRequest, NextResponse } from "next/server";
import { createAgent } from "../core/factory/createAgent";
import { readUpload, UnreadableFileError } from "./readUpload";
import type { AgentConfig } from "../core/types/agent";
import { recordAnalysis } from "./analysisHistory";
import { loadHint } from "./corrections";
import { consumeQuota, refundQuota, cleanTimeZone } from "./quota";

// معرّف العميل التجريبي الثابت. لا نقبل client_id من المتصفح (انتحال هوية)؛ يُستبدل بالمصادقة لاحقاً.
const DEMO_CLIENT_ID = "00000000-0000-0000-0000-000000000001";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function makeAgentRoute(config: AgentConfig, label: string) {
  return async function POST(req: NextRequest) {
    try {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "لم يتم إرفاق ملف" }, { status: 400 });
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json({ error: "حجم الملف كبير جداً (الحد 25 ميغابايت)." }, { status: 413 });
      }

      // تحقق من الشكل فقط: أي قيمة غير صالحة تُستبدل بالافتراضي
      const rawCountry = String(formData.get("country") ?? "");
      const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "US";
      const rawLang = String(formData.get("language") ?? "");
      const language = /^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(rawLang) ? rawLang : "en-US";
      const notes = String(formData.get("notes") ?? "").trim().slice(0, 4000);

      const buf = Buffer.from(await file.arrayBuffer());
      const read = await readUpload(buf, file.name, file.type);
      let extractedText = read.text;
      if (notes) extractedText += "\n\n[ملاحظات المستخدم]\n" + notes;

      // حصة التجربة: تُستهلك بعد قراءة الملف وقبل استدعاء الذكاء الاصطناعي وتُسترجع إن فشل. الهوية من ترويسات وضعها middleware بعد التحقق.
      const userId = req.headers.get("x-upap-uid");
      const quota = await consumeQuota({
        userId, email: req.headers.get("x-upap-email") ?? "", provider: req.headers.get("x-upap-provider") ?? "unknown",
        tz: cleanTimeZone(formData.get("tz")), agent: label,
      });
      if (!quota.ok) {
        return NextResponse.json({ error: quota.code, code: quota.code, next_at: quota.nextAt }, { status: quota.status });
      }

      // سوريا: حُذف صفران من الليرة في 2026-01-01. نخبر الوكيل ألا يعدّ الفرق خطأً ولا يحوّل بين القديمة والجديدة
      if (country === "SY") extractedText += "\n\n[سياق: الليرة السورية الجديدة (حُذف منها صفران في 2026-01-01) هي الشائعة الآن، والفواتير بها أو بالدولار. اذكر العملة كما وردت في المستند، ولا تحوّل بين القديمة والجديدة، ولا تعدّ اختلاف الحجم بينهما خطأً.]";
      // تصحيحات هذا المستخدم السابقة لهذا الوكيل (له وحده)؛ فشل تحميلها لا يمنع التحليل
      extractedText += await loadHint(userId, label);

      const agent = await createAgent(config);
      let result;
      try {
        result = await agent.run({
          clientId: DEMO_CLIENT_ID,
          country,
          language,
          extractedText,
          imageBase64: read.imageBase64,
          context: { file_name: file.name },
        });
      } catch (e) {
        await refundQuota(quota.eventId, userId, undefined, quota.kind);
        throw e;
      }
      if (result.status === "failed") await refundQuota(quota.eventId, userId, undefined, quota.kind);
      // سجل الملخصات (30 يوماً): الهوية من ترويسة وضعها middleware بعد التحقق، لا من العميل
      if (result.status !== "failed") await recordAnalysis({ userId, agentSlug: label, country, fileName: file.name, result });
      return NextResponse.json(result);
    } catch (err) {
      // رسائل قراءة الملف مكتوبة للمستخدم عمداً؛ أي خطأ آخر داخلي فلا يُكشف تفصيله
      if (err instanceof UnreadableFileError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      console.error("[" + label + " API]", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "تعذّر إكمال التحليل الآن. حاول مرة أخرى بعد قليل." }, { status: 500 });
    }
  };
}
