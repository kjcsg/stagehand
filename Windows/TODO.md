# To fix and to build

## Mac and Windows

- [x] The same app on a Mac, built and tried on GitHub's Macs (`.github/workflows/mac.yml`, `npm run test:app`)
- [ ] On a Mac with real displays: one window each, key and fill, Spaces on and off, over the menu bar and the Dock
- [ ] On a real Mac: NDI with NDI Tools, a camera and its sound, MIDI, Claude Code's sign-in, syncing with a Windows computer
- [x] Nothing is lost when the library is synced, or saved by the original Mac app (`src/core/merge.ts`, `src/core/keep.ts` and their tests). Any new key goes in the list in `keep.ts`.

## Next

- [ ] Plugins that draw on the screens, and that add songs
- [x] Formatting for part of the words in a box: bold, color, raised and lowered
- [ ] ProPresenter text margins and line options: which side or choice each number means isn't known yet
- [ ] Reversed and blurred letters appear only once a fade has ended
- [x] Click-by-click builds
- [x] Services changed from a phone or tablet (`web/README.md`)
- [x] The whole of Stagehand's window in a browser, for a shared room: slides, themes, stage layouts, looks, media, and the outputs of a room's computer that allows it
- [ ] In that window: Bibles other than the King James, backups, Planning Center and ProPresenter import, which are done on a room's computer
- [x] Undoing a move of the slide that is live shows the slide that takes its place, not the one that went back
- [ ] Turned boxes from ProPresenter, and theme backgrounds past the 16:9 area on other shapes
- [ ] ProPresenter import: looks (made as copies for now), chord charts on the stage
- [ ] DeckLink, edge-blended canvases (streaming isn't needed: the video switcher does it)
- [ ] Signing in and downloading from the real SongSelect and MultiTracks in the song window
- [ ] Choosing hardware or software decoding for one video: the player gives no such choice

## To check on real equipment and accounts

- [ ] Plugins: one added from the list on GitHub, and projectors turned on and off with it
- [ ] Rooms on a real shared folder: several, each from its own computer, and one opened from another computer. Restarting into another room on Windows and on a Mac
- [ ] The web page on a real server: its container, an iPhone and an iPad in Safari, an Android phone, and large videos sent to it
- [ ] Key and fill on a real switcher, frame for frame
- [ ] The upper third on the left and right LED walls, spread to their shape
- [ ] LED wall: one 2304 x 960 NDI feed split into left and right, and NDI sound
- [ ] Center and stage displays over HDMI
- [ ] Sound on looping videos with several outputs on
- [ ] Planning Center, ESV and API.Bible with real keys
- [ ] Syncing over a real shared folder with two computers
- [ ] Small copies of pictures and videos in the slide lists, with a library whose media is on a real share
- [ ] MIDI devices, Onyx, a camera or capture card
- [ ] The AI window with a real Claude Code sign-in on Windows
- [ ] The phone remote (Windows Firewall asks the first time)
