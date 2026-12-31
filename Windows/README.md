# Church Screens for Windows

Song lyrics, scripture, media and a stage display for church services, on Windows 10 and 11.

It is a separate Windows program based on [Churchfront Screens](https://github.com/Churchfront/churchfront-screens), rewritten in TypeScript and Electron because the Mac app's frameworks don't exist on Windows. It is not made or endorsed by Churchfront. Both are under the Apache License 2.0: see `../LICENSE` and `../NOTICE`.

It reads and writes the same library folder as the Mac app. Settings it doesn't use yet are left as they are in the files. Which display each screen goes to is kept on each computer, not in the library.

A library that uses the parts only this version has (your own layers, screens on one slide, folders, media effects and markers) may lose them, or show differently, if the Mac app opens and saves it. Keep a backup before sharing one library between the two.

## What works

- Songs, services, arrangements, themes, looks, macros, timers, messages, overlays, folders for all of them that need it
- Layers you name and order, media and words on any layer from one slide, a slide editor, a words tab and a chords tab
- Outputs: displays, key and fill on two displays, NDI (with transparency), and test windows. One output can be split into several screens
- Transitions with previews and favorites: the usual ones under the slides, and each song's or slide's own
- Video trimmed to the frame, with loops by count or time, soft loops, a delay, cropping and a choice of what follows the end
- Pictures, video and music with trims, speed, effects and markers
- A lower third and stage displays
- Import of ProPresenter 7 songs, and of a whole ProPresenter folder or its `.proPlaylist`, `.proTheme` and `.probundle` exports: services, themes, stage layouts, timers, messages, props, macros, colors and media (`src/core/propresenter.ts`, `src/main/pro.ts`); and the other formats in `src/core/import.ts`
- A settings window with test pictures, a copyright line, section colors and keys, slide labels, missing and unused media, and a copy of the whole library
- King James scripture, undo, daily backups and restore

## Outputs and timing

Displays that sit side by side at the same scale in Windows, with no gap and away from the operator's display, are drawn as one window, so they are always the same frame. A fill and its key are the same pixels in that window. If displays can't share a window, the Screens window says so. Each output can also be delayed to line up with a slower one. Two connectors on an ordinary graphics card still refresh on their own clocks: only a keying card or a card with a sync input locks the cables themselves.

NDI needs the free NDI Tools installed on the computer. It carries no sound yet.

## Not here yet

DeckLink, streaming, cameras, MIDI, OSC and network control, click-by-click builds, edge-blended canvases, playlists of music, library syncing and the Claude connector. ProRes video and HEIC pictures don't play. HEVC depends on the computer's graphics.

## Building

Needs Node 22.18 or later.

    npm install
    npm test
    npm start
    npm run dist         # release/Church-Screens-<version>-windows.zip
    npm run installer    # on Windows only, or with Wine

`src/core` has the library format, live state and import, with no Electron in it. `src/main` owns the library and windows. `src/renderer` draws the operator window and the outputs.
