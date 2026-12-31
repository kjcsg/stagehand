/** "New Display (3)", when the highest there already is 2. */
export const nextName = (base: string, taken: string[]) => `${base} (${1 + Math.max(0, ...taken.map(t => (t.startsWith(`${base} (`) && /^\d+\)$/.test(t.slice(base.length + 2)) ? parseInt(t.slice(base.length + 2), 10) : 0)))})`;
