// المرحلة 3: بناء رسالة تحويل المحادثة إلى الدعم البشري (منطق صرف قابل للاختبار).
import type { Mail } from './mailer';
import type { ChatMsg } from './supportChat';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function buildEscalationMail(to: string, userEmail: string, lang: string, msgs: ChatMsg[], account: string): Mail {
  const convo = msgs.map((m) => (m.role === 'user' ? 'المستخدم: ' : 'البوت: ') + m.content).join('\n\n');
  const text = `طلب دعم بشري من مستخدم UPAP\nالبريد: ${userEmail}\nاللغة: ${lang}\n\n${account}\n\n— المحادثة —\n${convo}\n\nللرد: أجب على بريد المستخدم أعلاه مباشرة.`;
  const html = `<div dir="rtl" style="font-family:sans-serif;line-height:1.7"><h3>طلب دعم بشري من مستخدم UPAP</h3><p>البريد: <b>${esc(userEmail)}</b> · اللغة: ${esc(lang)}</p><pre style="white-space:pre-wrap">${esc(account)}</pre><h4>المحادثة</h4><pre style="white-space:pre-wrap">${esc(convo)}</pre><p>للرد: أجب على بريد المستخدم أعلاه مباشرة.</p></div>`;
  return { to, subject: `[UPAP دعم] ${userEmail}`.slice(0, 120), text, html };
}
