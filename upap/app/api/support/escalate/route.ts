// المرحلة 3: يرسل ملخص المحادثة وحالة الحساب إلى بريد الدعم. للمسجَّلين فقط (لنعرف بريد الرد) وبحدّ يومي صغير.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../../lib/authGate';
import { hit } from '../../../../lib/rateLimit';
import { isExempt } from '../../../../lib/quota';
import { sendMail } from '../../../../lib/mailer';
import { contactEmail } from '../../../../lib/legal';
import { cleanSupportLang } from '../../../../lib/supportKnowledge';
import { cleanMessages } from '../../../../lib/supportChat';
import { loadAccount, formatAccount } from '../../../../lib/supportAccount';
import { buildEscalationMail } from '../../../../lib/supportEscalate';

export async function POST(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!user || !user.email) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  let body: { messages?: unknown; lang?: unknown } = {};
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const lang = cleanSupportLang(body.lang);
  const msgs = cleanMessages(body.messages);
  if (!msgs.length) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (!hit(`escalate:${user.id}`, 3, 24 * 3600 * 1000)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  const account = formatAccount(await loadAccount(user.id, isExempt(user.email)), 'ar');
  const res = await sendMail(buildEscalationMail(contactEmail(), user.email, lang, msgs, account));
  console.log('[support-escalate]', user.id, res);
  if (res !== 'sent') return NextResponse.json({ error: 'mail_failed' }, { status: 502 });
  return NextResponse.json({ ok: true });
}
