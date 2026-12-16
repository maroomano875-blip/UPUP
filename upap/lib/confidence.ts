// الثقة المعروضة هي ثقة «قراءة» المستند؛ إن وجد الكود أخطاء حسابية/تواريخ فيه نخفضها ونقول السبب (شفافية).
// السقف 70% عند أول خطأ، وينقص 10 نقاط لكل خطأ إضافي، بحدٍّ أدنى 30%.
export function adjustConfidence(conf: number, issues: number): number {
  if (!(issues > 0)) return conf;
  const cap = Math.max(30, 70 - 10 * (issues - 1));
  return Math.min(conf, cap);
}
