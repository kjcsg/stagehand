# Church Screens for Windows

Song lyrics, scripture, media and a stage display for church services, on Windows 10 and 11.

It is a separate Windows program based on [Churchfront Screens](https://github.com/Churchfront/churchfront-screens), rewritten in TypeScript and Electron because the Mac app's frameworks don't exist on Windows. It is not made or endorsed by Churchfront. Both are under the Apache License 2.0: see `../LICENSE` and `../NOTICE`.

It reads and writes the same library folder as the Mac app. Settings it doesn't use yet are left as they are in the files. Which display each screen goes to is kept on each computer, not in the library.

## What works

- Songs, services, arrangements, themes, looks, macros, timers, messages, overlays
- Full-screen outputs, a lower third and stage displays, one per connected display
- Pictures, video and music, copied into the library
- Import of ProPresenter 7 files, and the other formats in `src/core/import.ts`
- King James scripture, undo, daily backups

## Not here yet

NDI, DeckLink, streaming, cameras, MIDI, OSC and network control, click-by-click builds, edge-blended canvases, playlists of music, library syncing and the Claude connector. ProRes video and HEIC pictures don't play. HEVC depends on the computer's graphics.

## Building

Needs Node 22.18 or later.

    npm install
    npm test
    npm start
    npm run dist         # release/Church-Screens-<version>-windows.zip
    npm run installer    # on Windows only, or with Wine

`src/core` has the library format, live state and import, with no Electron in it. `src/main` owns the library and windows. `src/renderer` draws the operator window and the outputs.
