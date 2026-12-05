// بوت الدعم (المرحلة 1): يجيب من قاعدة معرفة ثابتة فقط. لا يستهلك حصة التحليل، وله حدود يومية مستقلة.
import { NextRequest, NextResponse } from 'next/server';
import { generateResponse } from '../../../core/engine/ai';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit, clientIp } from '../../../lib/rateLimit';
import { buildSupportPrompt, cleanSupportLang, fallbackAnswer } from '../../../lib/supportKnowledge';
import { isExempt } from '../../../lib/quota';
import { loadAccount, formatAccount } from '../../../lib/supportAccount';
import { cleanMessages, transcript } from '../../../lib/supportChat';

const DAY = 24 * 3600 * 1000;
const USER_PER_DAY = Number(process.env.SUPPORT_USER_DAY ?? 30);
const GUEST_PER_DAY = Number(process.env.SUPPORT_GUEST_DAY ?? 8);

export async function POST(req: NextRequest) {
  let body: { messages?: unknown; lang?: unknown } = {};
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const lang = cleanSupportLang(body.lang);
  const msgs = cleanMessages(body.messages);
  if (!msgs.length) return NextResponse.json({ error: 'bad_request' }, { status: 400 });

  // هوية اختيارية: المسجَّل يحصل على حدّ أكبر من الزائر
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  const id = user ? `u:${user.id}` : `ip:${clientIp(req)}`;

  if (!hit(`support:min:${id}`, 6, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (!hit(`support:day:${id}`, user ? USER_PER_DAY : GUEST_PER_DAY, DAY)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  try {
    const account = user ? formatAccount(await loadAccount(user.id, isExempt(user.email)), lang) : undefined;
    const r = await generateResponse({ systemPrompt: buildSupportPrompt(lang, account), userText: transcript(msgs), temperature: 0.2, maxTokens: 400 });
    const answer = r.text.replace(/^\s*ASSISTANT:\s*/i, '').trim().slice(0, 1200);
    return NextResponse.json(answer ? { answer } : { answer: fallbackAnswer(lang), fallback: true });
  } catch {
    return NextResponse.json({ answer: fallbackAnswer(lang), fallback: true });
  }
}
