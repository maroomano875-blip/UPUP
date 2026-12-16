// التكلفة النهائية لفاتورة بعملة أجنبية بعملة المستخدم: قيمة البضاعة × سعر الصرف + الشحن والجمارك والرسوم (بعملة المستخدم).
// الحساب كله بالكود، وسعر الصرف يُدخله المستخدم أو يُؤخذ من السعر الاسترشادي.
import { parseNum } from './numbers';

export type Landed = { goods: number; fees: number; landed: number; rate: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

// نص → رقم موجب أو null (الفارغ والسالب وغير الرقمي والملتبس = null)
export function posNum(x: unknown): number | null {
  if (x == null || String(x).trim() === '') return null;
  const p = parseNum(String(x).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)), 'en');
  return p.n != null && !p.ambiguous && p.n >= 0 ? p.n : null;
}

export function landedCost(total: number, rate: number | null, fees: (number | null)[]): Landed | null {
  if (!Number.isFinite(total) || total < 0 || rate == null || !(rate > 0)) return null;
  const goods = r2(total * rate);
  const f = r2(fees.reduce<number>((a, b) => a + (b ?? 0), 0));
  return { goods, fees: f, landed: r2(goods + f), rate };
}
