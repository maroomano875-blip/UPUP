// فواتير ذهبية: حالات صعبة من دول وعملات مختلفة. كل حالة تحدد الأكواد المتوقعة من التحقق بالكود (verifyInvoice).
// أي تعديل لاحق يجب ألا يغيّر هذه النتائج دون قرار واعٍ. أضف حالة جديدة كلما ظهر خطأ حقيقي في الميدان.
export type Golden = { id: string; country: string; note: string; doc: Record<string, unknown>; expect: string[] };

const base = { invoice_date: '2026-11-20', due_date: '2026-12-20' };
const L = (q: number | string, u: number | string, t: number | string, extra: Record<string, unknown> = {}) => ({ description: 'x', quantity: q, unit_price: u, total: t, ...extra });

export const GOLDEN: Golden[] = [
  // ── سليمة: يجب ألا تُتَّهم أبداً ──
  { id: 'ok-us-tax', country: 'US', note: 'ضريبة مبيعات 8%', doc: { ...base, currency: 'USD', line_items: [L(2, 50, 100), L(1, 25, 25)], subtotal: 125, tax: 10, total: 135 }, expect: [] },
  { id: 'ok-sy-discount-new', country: 'SY', note: 'ليرة جديدة مع خصم', doc: { ...base, currency: 'SYP', line_items: [L(1, 10000, 10000)], subtotal: 10000, discount: 500, tax: 0, total: 9500 }, expect: [] },
  { id: 'ok-sy-usd-shipping', country: 'SY', note: 'فاتورة بالدولار لسوريا مع شحن', doc: { ...base, currency: 'USD', subtotal: 950, shipping: 50, tax: 0, total: 1000 }, expect: [] },
  { id: 'ok-cn-customs', country: 'CN', note: 'يوان مع شحن وجمارك', doc: { ...base, currency: 'CNY', subtotal: 2000, shipping: 150, other_charges: 50, tax: 0, total: 2200 }, expect: [] },
  { id: 'ok-sa-tax-included', country: 'SA', note: 'الضريبة مشمولة في المجموع الفرعي', doc: { ...base, currency: 'SAR', subtotal: 1150, tax: 150, total: 1150 }, expect: [] },
  { id: 'ok-eg-vat14', country: 'EG', note: 'ضريبة 14%', doc: { ...base, currency: 'EGP', subtotal: 1000, tax: 140, total: 1140 }, expect: [] },
  { id: 'ok-ae-vat5', country: 'AE', note: 'ضريبة 5%', doc: { ...base, currency: 'AED', line_items: [L(4, 250, 1000)], subtotal: 1000, tax: 50, total: 1050 }, expect: [] },
  { id: 'ok-tr-kdv', country: 'TR', note: 'KDV 20%', doc: { ...base, currency: 'TRY', subtotal: 500, tax: 100, total: 600 }, expect: [] },
  { id: 'ok-in-gst', country: 'IN', note: 'GST 18% بأرقام نصية', doc: { ...base, currency: 'INR', subtotal: '10,000.00', tax: '1,800.00', total: '11,800.00' }, expect: [] },
  { id: 'ok-de-eu-format', country: 'DE', note: 'صيغة أوروبية 1.234,56', doc: { ...base, currency: 'EUR', subtotal: '1.234,56', tax: '234,57', total: '1.469,13' }, expect: [] },
  { id: 'ok-fr-comma-lines', country: 'FR', note: 'أسعار بفاصلة عشرية', doc: { ...base, currency: 'EUR', line_items: [L('2', '12,50', '25,00'), L('1', '7,25', '7,25')], subtotal: '32,25', tax: '6,45', total: '38,70' }, expect: [] },
  { id: 'ok-ar-indic-digits', country: 'SY', note: 'أرقام هندية', doc: { ...base, currency: 'SYP', subtotal: '٥٠٠٠٠', tax: '٠', total: '٥٠٠٠٠' }, expect: [] },
  { id: 'ok-rounding', country: 'US', note: '3 × 33.33 = 99.99 والإجمالي 100.00', doc: { ...base, currency: 'USD', line_items: [L(3, 33.33, 99.99)], subtotal: 99.99, tax: 0, total: 100 }, expect: [] },
  { id: 'ok-line-discount', country: 'GB', note: 'خصم على البند', doc: { ...base, currency: 'GBP', line_items: [L(2, 100, 180, { discount: 20 })], subtotal: 180, tax: 36, total: 216 }, expect: [] },
  { id: 'ok-all-adjustments', country: 'US', note: 'خصم وشحن وضريبة معاً', doc: { ...base, currency: 'USD', subtotal: 1000, discount: 100, tax: 90, shipping: 25, other_charges: 5, total: 1020 }, expect: [] },
  { id: 'ok-net-subtotal-discount-info', country: 'SY', note: 'المجموع الفرعي صافٍ والخصم للعلم', doc: { ...base, currency: 'SYP', subtotal: 95000, discount: 5000, tax: 0, total: 95000 }, expect: [] },
  { id: 'ok-thousands-ambiguous', country: 'US', note: '1,234 ملتبسة بين ألف ومئتين وواحد فاصلة', doc: { ...base, currency: 'USD', line_items: [L(1, '1,234', '1,234')], subtotal: '1,234', tax: 0, total: '1,234' }, expect: [] },
  { id: 'ok-empty', country: 'US', note: 'مستند فارغ', doc: {}, expect: [] },
  { id: 'ok-total-only', country: 'SY', note: 'الإجمالي فقط', doc: { total: 5000, currency: 'SYP' }, expect: [] },
  { id: 'ok-missing-total', country: 'US', note: 'بلا إجمالي', doc: { ...base, subtotal: 100, tax: 10 }, expect: [] },
  { id: 'ok-slash-dates', country: 'SY', note: 'تواريخ بصيغة 2026/11/20 سليمة', doc: { invoice_date: '2026/11/20', due_date: '2026/12/20', total: 10, subtotal: 10, tax: 0 }, expect: [] },

  // ── فيها أخطاء حقيقية: يجب أن تُكتشف ──
  { id: 'bad-sy-original', country: 'SY', note: 'فاتورة اختبارنا السورية: بند خاطئ + إجمالي خاطئ + استحقاق قبل الإصدار', doc: { invoice_date: '2026/11/20', due_date: '2026/10/20', currency: 'SYP', line_items: [L(3, 250000, 700000), L(20, 45000, 900000), L(5, 80000, 400000)], subtotal: 2000000, tax: 100000, total: 2200000 }, expect: ['line', 'total', 'due'] },
  { id: 'bad-us-total', country: 'US', note: 'الإجمالي لا يساوي الفرعي + الضريبة', doc: { ...base, currency: 'USD', subtotal: 100, tax: 10, total: 150 }, expect: ['total'] },
  { id: 'bad-items-sum', country: 'GB', note: 'مجموع البنود لا يطابق المجموع الفرعي', doc: { ...base, currency: 'GBP', line_items: [L(1, 100, 100), L(1, 50, 50)], subtotal: 200, tax: 0, total: 200 }, expect: ['itemsSum'] },
  { id: 'bad-due-before', country: 'AE', note: 'الاستحقاق قبل الإصدار', doc: { invoice_date: '2026-11-20', due_date: '2026-11-01', currency: 'AED', subtotal: 10, tax: 0, total: 10 }, expect: ['due'] },
  { id: 'bad-line-math', country: 'EG', note: 'الكمية × السعر ≠ إجمالي البند', doc: { ...base, currency: 'EGP', line_items: [L(5, 20, 90)], subtotal: 90, tax: 0, total: 90 }, expect: ['line'] },
  { id: 'bad-eu-total', country: 'DE', note: 'صيغة أوروبية وإجمالي خاطئ', doc: { ...base, currency: 'EUR', subtotal: '1.000,00', tax: '190,00', total: '1.390,00' }, expect: ['total'] },
  { id: 'bad-cn-total', country: 'CN', note: 'إجمالي لا يطابق مع الشحن', doc: { ...base, currency: 'CNY', subtotal: 2000, shipping: 150, tax: 0, total: 2500 }, expect: ['total'] },
  { id: 'bad-discount-twice', country: 'US', note: 'الخصم مُطبَّق مرتين', doc: { ...base, currency: 'USD', subtotal: 1000, discount: 50, tax: 0, total: 900 }, expect: ['total'] },
  { id: 'bad-line-with-discount', country: 'GB', note: 'خصم البند لا يفسّر الفرق', doc: { ...base, currency: 'GBP', line_items: [L(2, 100, 150, { discount: 20 })], subtotal: 150, tax: 0, total: 150 }, expect: ['line'] },
  { id: 'bad-sy-new-currency-typo', country: 'SY', note: 'ليرة جديدة: إجمالي بصفر زائد', doc: { ...base, currency: 'SYP', subtotal: 10000, tax: 0, total: 100000 }, expect: ['total'] },
];
