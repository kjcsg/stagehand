import { serve } from './server.ts';
import page from '../../web/page.html';

const { server, look } = serve({ rooms: process.env.STAGEHAND_ROOMS || '/rooms', data: process.env.STAGEHAND_DATA || '/data', page }), port = Number(process.env.STAGEHAND_PORT) || 57140;
server.listen(port, () => { console.log(`Stagehand for the web is on port ${port}.`); look(true).catch(() => {}); });
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
