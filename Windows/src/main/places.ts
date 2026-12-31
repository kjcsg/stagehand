// Where the app's own folders are. It was called Church Screens before, and what it made then is found and used as it is.
import path from 'node:path';

export const NAME = 'Stagehand', BEFORE = 'Church Screens';
type Is = (file: string) => boolean;
/** The settings folder. An earlier one stays in use where it is: its keys can only be read there, and going back to an older version still works. */
export const settingsIn = (appData: string, is: Is) => { const now = path.join(appData, NAME), then = path.join(appData, BEFORE); return !is(path.join(now, 'settings.json')) && is(path.join(then, 'settings.json')) ? then : now; };
/** The library when none was chosen: one that is there under any name this app or the Mac app has had, or a new one. */
export const libraryIn = (docs: string, is: Is) => [NAME, 'CueScreens', 'Churchfront Screens', BEFORE].map(n => path.join(docs, n)).find(d => is(path.join(d, 'show.json'))) ?? path.join(docs, NAME);
/** A folder of its own inside the chosen one, or the one that is already there. */
export const ownFolder = (chosen: string, what: string, is: Is) => { const names = [`${NAME} ${what}`, `${BEFORE} ${what}`]; return names.includes(path.basename(chosen)) ? chosen : names.map(n => path.join(chosen, n)).find(is) ?? path.join(chosen, names[0]); };
