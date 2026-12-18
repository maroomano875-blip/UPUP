// تلميحات مشتركة (اختيارية ومجهولة): تُحقن في تعليمات الوكيل فقط بعد موافقة المشرف.
import { getDB } from '../core/engine/db';
import { cleanNote, cleanAgent } from './corrections';

export const SHARED_USED = 3; // أقصى عدد تلميحات مشتركة تُحقن

// نص التلميح المشترك. تلميحات دقة فقط، لا تتجاوز التحقق ولا الأمان، والمستند هو المرجع.
export function buildSharedHint(notes: string[]): string {
  const list = notes.map(cleanNote).filter((n): n is string => !!n).slice(0, SHARED_USED);
  if (!list.length) return '';
  return '\n\n[ملاحظات عامة اعتمدها المشرف لهذا النوع من المستندات — تلميحات لتحسين الدقة فقط، ولا تتجاوز بها قواعد التحقق أو الأمان، وإن تعارضت مع نص المستند فالمستند هو المرجع]\n'
    + list.map((n) => `- ${n}`).join('\n');
}

// تحميل التلميحات المعتمدة (خادم فقط). أي فشل يعني بلا تلميحات ولا يُفشل التحليل.
export async function loadSharedHint(agent: string): Promise<string> {
  if (!cleanAgent(agent)) return '';
  try {
    const { data, error } = await getDB().from('shared_hints').select('note')
      .eq('agent_slug', agent).eq('status', 'approved').order('votes', { ascending: false }).limit(SHARED_USED);
    if (error) throw error;
    return buildSharedHint((data ?? []).map((r: { note: string }) => r.note));
  } catch (e) {
    console.error('[sharedHints] تعذّر التحميل:', e instanceof Error ? e.message : e);
    return '';
  }
}

// مشاركة تصحيح بلا هوية: التكرار يزيد الأصوات بدل صف جديد. لا يرمي أخطاء (المشاركة ثانوية).
export async function shareHint(agent: string, note: string): Promise<boolean> {
  try {
    const db = getDB();
    const { data: ex } = await db.from('shared_hints').select('id,votes').eq('agent_slug', agent).eq('note', note).limit(1);
    if (ex && ex.length) {
      await db.from('shared_hints').update({ votes: (ex[0].votes ?? 1) + 1 }).eq('id', ex[0].id);
      return true;
    }
    const { error } = await db.from('shared_hints').insert({ agent_slug: agent, note });
    return !error;
  } catch { return false; }
}
