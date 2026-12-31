// Asks web services for things. Nothing here runs by itself: each call follows from something the operator did.
import { net } from 'electron';

// Tests stand in for the services with one local server, which gets the real host as the start of the path.
const stand = process.env.SCREENS_TEST === '1' ? process.env.SCREENS_TEST_NET : undefined;
export const real = (url: string) => (stand ? url.replace(/^https:\/\//, stand + '/') : url);

export async function ask(service: string, url: string, headers: Record<string, string> = {}, wait = 15_000): Promise<any> {
  let r: Response;
  try { r = await net.fetch(real(url), { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(wait) }); }
  catch (e) { throw new Error((e as Error).name === 'TimeoutError' ? `${service} took too long to answer.` : `${service} couldn't be reached. Check the internet connection.`); }
  if (r.status === 401 || r.status === 403) throw new Error(`${service} didn't accept the key, or the key isn't allowed to use this.`);
  if (r.status === 404) throw new Error(`${service} doesn't have that.`);
  if (r.status === 429) throw new Error(`${service} has been asked too often. Wait a minute and try again.`);
  if (!r.ok) throw new Error(`${service} answered with an error (${r.status}).`);
  try { return await r.json(); } catch { throw new Error(`${service} sent something this app can't read.`); }
}
