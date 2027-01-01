// Which published file fits this computer, and what its notes say. Nothing here reads or writes anything.
export interface Asset { name: string; size: number; digest?: string; browser_download_url: string }
/** How this copy of the app was put on the computer: by its installer, by unpacking a zip, or as a Mac app. */
export type Put = 'installer' | 'folder' | 'mac';

export const fileFor = (put: Put, version: string, platform: string, arch: string) => (put === 'installer' ? `Stagehand-Setup-${version}.exe` : put === 'mac' ? `Stagehand-${version}-mac-${arch}.dmg` : `Stagehand-${version}-${platform === 'win32' ? 'windows' : platform}.zip`);
/** The file to download, only from the release's own address and only with a fingerprint to check it by. */
export function assetFor(assets: Asset[], name: string, from: string): { url: string; size: number; sha256: string } | undefined {
  const a = assets.find(x => x.name === name), sha256 = /^sha256:([0-9a-f]{64})$/i.exec(a?.digest ?? '')?.[1].toLowerCase();
  return a && sha256 && a.size > 0 && a.browser_download_url.startsWith(from) ? { url: a.browser_download_url, size: a.size, sha256 } : undefined;
}
/** What is new, without the part about which file to download. */
export const newsOnly = (notes: string) => notes.replace(/\r/g, '').split(/^## Which file/m)[0].trim();
