// بوابة المشرف: التحقق من رمز الجلسة ثم مطابقة البريد مع ADMIN_EMAILS (الخادم وحده يقرر).
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from './authGate';
import { isAdminEmail } from './reports';

export async function requireAdmin(req: NextRequest): Promise<{ user: { id: string; email: string } } | { err: NextResponse }> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const u = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!u) return { err: NextResponse.json({ error: 'auth_required' }, { status: 401 }) };
  if (!isAdminEmail(u.email, process.env.ADMIN_EMAILS)) return { err: NextResponse.json({ error: 'forbidden' }, { status: 403 }) };
  return { user: { id: u.id, email: u.email } };
}

// هل صاحب الطلب مشرف؟ يعيد true/false فقط (لا يكشف القائمة ولا يرمي 403) — لإظهار زر اللوحة لصاحبها وحده.
export async function isAdminRequest(req: NextRequest): Promise<boolean> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const u = base && anon && token ? await verifyAccessUser(base, anon, token).catch(() => null) : null;
  return !!u && isAdminEmail(u.email, process.env.ADMIN_EMAILS);
}
