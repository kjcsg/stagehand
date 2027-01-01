import fs from 'node:fs';
import path from 'node:path';
import { serve } from './server.ts';
import page from '../../web/page.html';

declare const VERSION: string;
const files = path.join(__dirname, 'window');
const { server, look, close } = serve({ rooms: process.env.STAGEHAND_ROOMS || '/rooms', data: process.env.STAGEHAND_DATA || '/data', page, version: VERSION, files: fs.existsSync(files) ? files : undefined }), port = Number(process.env.STAGEHAND_PORT) || 57140;
server.listen(port, () => { console.log(`Stagehand for the web is on port ${port}.`); look(true).catch(() => {}); });
// What somebody just changed is saved before it stops. Docker gives it ten seconds.
for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, () => { server.close(); setTimeout(() => process.exit(0), 8000).unref(); void close().catch(() => {}).then(() => process.exit(0)); });
