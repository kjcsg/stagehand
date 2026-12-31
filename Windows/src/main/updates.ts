// Asks GitHub whether a newer version has been published. It only looks: nothing is downloaded or installed by itself.
import { app, net } from 'electron';
import type { UpdateNews } from '../core/api.ts';
import { newer } from '../core/version.ts';

/** owner/name of the public repository whose releases are this app's versions. Empty until there is one. */
export const REPOSITORY = process.env.SCREENS_UPDATES ?? '';

export async function checkUpdates(beta: boolean): Promise<UpdateNews> {
  if (!REPOSITORY) return { state: 'nowhere' };
  try {
    const r = await net.fetch(`${process.env.SCREENS_UPDATES_API ?? 'https://api.github.com'}/repos/${REPOSITORY}/releases?per_page=20`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Church-Screens' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return { state: 'none' };
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const all = (await r.json() as { tag_name: string; draft: boolean; prerelease: boolean; html_url: string; body?: string; published_at?: string }[]).filter(x => !x.draft && (beta || !x.prerelease));
    const best = all.sort((a, b) => (newer(a.tag_name, b.tag_name) ? -1 : 1))[0];
    if (!best) return { state: 'none' };
    return { state: newer(best.tag_name, app.getVersion()) ? 'newer' : 'current', version: best.tag_name.replace(/^v/i, ''), notes: (best.body ?? '').slice(0, 5000), page: best.html_url, date: best.published_at };
  } catch (e) { return { state: 'failed', why: (e as Error).message }; }
}
/** Only this app's own release pages are opened. */
export const releasePage = (url: string) => (REPOSITORY && url.startsWith(`https://github.com/${REPOSITORY}/releases/`) ? url : undefined);
