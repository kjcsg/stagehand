// Asks Planning Center for its plans, with the access token the church makes there.
import type { PlanType, PlanInfo, PlanResult } from '../core/api.ts';
import { plan, type Answer, type PlanService } from '../core/planning.ts';
import { ask } from './net.ts';
import { secret } from './secrets.ts';
import type { Store } from './store.ts';

const get = (path: string): Promise<any> => {
  const id = secret('pcoID'), key = secret('pcoSecret');
  if (!id || !key) throw new Error('Put in both parts of your Planning Center token first, in Settings, Integrations.');
  return ask('Planning Center', `https://api.planningcenteronline.com/services/v2${path}`, { authorization: 'Basic ' + Buffer.from(`${id}:${key}`).toString('base64') });
};
const safe = (id: string) => { if (!/^\d+$/.test(id)) throw new Error('Not allowed'); return id; };
const rows = (x: any): { id: string; attributes: Record<string, any> }[] => (Array.isArray(x?.data) ? x.data.filter((r: any) => typeof r?.id === 'string').map((r: any) => ({ id: r.id, attributes: r.attributes ?? {} })) : []);

export const planTypes = async (): Promise<PlanType[]> => rows(await get('/service_types?per_page=100')).map(r => ({ id: r.id, name: String(r.attributes.name ?? 'Service') }));
export const plans = async (type: string): Promise<PlanInfo[]> => rows(await get(`/service_types/${safe(type)}/plans?filter=future&order=sort_date&per_page=12`)).map(r => ({ id: r.id, title: String(r.attributes.title ?? ''), dates: String(r.attributes.dates ?? ''), date: typeof r.attributes.sort_date === 'string' ? r.attributes.sort_date : undefined }));

export async function bringPlan(store: Store, type: PlanType, info: PlanInfo): Promise<PlanResult> {
  if (store.readOnly) throw new Error("This library was opened without saving, so nothing can be added to it.");
  const base = `/service_types/${safe(type.id)}/plans/${safe(info.id)}/items?include=song,arrangement,key&per_page=100`, all: Answer = { data: [], included: [] };
  for (let at = 0; at < 1000; at += 100) { const x: Answer = await get(`${base}&offset=${at}`); all.data!.push(...(x.data ?? [])); all.included!.push(...(x.included ?? [])); if ((x.data ?? []).length < 100) break; }
  if (!all.data!.length) throw new Error('That plan has nothing in it yet.');
  const lists = store.show.playlists as PlanService[], old = lists.find(p => p.plan === info.id), date = info.date ? info.date.replace(/\.\d+Z$/, 'Z') : undefined;
  const r = plan(all, { id: info.id, name: [type.name, info.dates || info.title].filter(Boolean).join(' · '), date }, store.presentations, old);
  store.addAll(r.songs, { playlists: old ? lists.map(p => (p === old ? r.service : p)) : [...lists, r.service] });
  return { playlist: r.service.id, name: r.service.name, again: !!old, notes: r.notes };
}
