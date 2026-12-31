/** Whether version a comes after b. "1.2.0-beta.1" comes before "1.2.0". */
export function newer(a: string, b: string): boolean {
  const parts = (v: string) => { const [n, pre] = v.trim().replace(/^v/i, '').split('-', 2); return { n: n.split('.').map(x => parseInt(x, 10) || 0), pre: pre?.split('.') }; };
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.n.length, y.n.length); i++) { const d = (x.n[i] ?? 0) - (y.n[i] ?? 0); if (d) return d > 0; }
  if (!x.pre || !y.pre) return !x.pre && !!y.pre;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === q) continue;
    if (p === undefined || q === undefined) return q === undefined;
    const m = Number(p), n = Number(q);
    return Number.isFinite(m) && Number.isFinite(n) ? m > n : p > q;
  }
  return false;
}
