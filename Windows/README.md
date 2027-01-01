# Stagehand for Windows and Mac

Song lyrics, scripture, media and a stage display for church services, on Windows 10 and 11 and on a Mac. Both are built from this one source: what differs is in `src/core/platform.ts` and `src/main/mac.ts`.

It is a separate program based on [Churchfront Screens](https://github.com/Churchfront/churchfront-screens), rewritten in TypeScript and Electron because the Mac app's frameworks don't exist on Windows. It is not made or endorsed by Churchfront. Both are under the Apache License 2.0: see `../LICENSE` and `../NOTICE`.

It reads and writes the same library folder as the original Mac app. Settings it doesn't use yet are left as they are in the files. Which display each screen goes to is kept on each computer, not in the library.

The original Mac app leaves out what it doesn't know when it saves. So whatever only this version has (your own layers, folders, media effects, markers and so on) is also kept in the library's `Kept (Windows)` folder, and put back the next time this version opens it. What was changed or deleted on the Mac stays that way. The Mac app itself doesn't show those parts.

Before version 0.8.0 it was called Church Screens. Settings, libraries, shared folders and copies made under that name are found and used where they are.

## What works

- Songs, services, arrangements, themes, looks, macros, timers, messages, overlays, folders for all of them that need it
- Layers you name and order, media and words on any layer from one slide, a slide editor, a words tab and a chords tab
- Outputs: displays, key and fill on two displays, NDI (with transparency), and test windows. One output can be split into several screens
- Transitions with previews and favorites: the usual ones under the slides, and each song's or slide's own
- Video trimmed to the frame, with loops by count or time, soft loops, a delay, cropping and a choice of what follows the end
- Pictures, video and music with trims, speed, effects and markers
- A lower third and stage displays
- Names of your own for displays, a check before the service, and putting back what was live after a crash
- Words with a look of their own within a box, and words that wait for Next
- Import of ProPresenter 7 songs, and of a whole ProPresenter folder or its `.proPlaylist`, `.proTheme` and `.probundle` exports: services, themes, stage layouts, timers, messages, props, macros, colors and media (`src/core/propresenter.ts`, `src/main/pro.ts`). Importing again can add text sizing to what an early version brought; and the other formats in `src/core/import.ts`
- A settings window with test pictures, a copyright line, section colors and keys, slide labels, missing and unused media, media used from outside the library, and a copy of the whole library
- Bibles: King James inside, free ones to download, and ESV and API.Bible with your own key
- Songs pasted or dropped in as a lyrics sheet, and services from Planning Center with your own token
- Slide pictures made ready ahead of time, with their progress, and a clear mark on slides and songs whose media is missing (`src/renderer/ready.ts`)
- SongSelect and MultiTracks in a window of their own: what you download there by hand goes straight into the library
- A remote for phones and tablets, MIDI and OSC. All off until turned on in Settings
- Cameras, capture cards and NDI as inputs, playlists of music, sound routing and delay, and corner pin and color for each output
- Rooms: one computer can hold several, each with its own library, shared folder and outputs, and take a room that another computer shares (`src/main/rooms.ts`)
- A web page for phones and tablets that changes the services of shared rooms, run on the server they are on (`web/README.md`)
- Syncing between computers through a shared folder. When two change the same thing, both are kept
- Words that shrink, grow or stay as set, or a box that takes their height; margins, line height and paragraph spacing; lines joined or split; letters filled with a picture or video, cut out, or showing what is behind them reversed or blurred
- Timers that change color at times you set, and stop at zero or keep counting
- An AI window that finds, writes and changes songs, slides, services, macros, timers and more, answers questions about the app, and runs the screens when it is allowed to. Full control, off until someone turns it on, lets it change any setting, see and use the window, and work with files and commands on the computer. It uses the Claude Code installed on the computer, Claude with a key, or another model at an OpenAI-style address. The app works the same without it (`src/core/aitools.ts`, `src/core/fulltools.ts`, `src/main/ai`)
- Plugins that other people make, each shut in and able to reach only what it was allowed to. How to make one: [plugins](../plugins/README.md) (`src/main/plugins.ts`)
- Boxes that turn in every editor, and places of their own for screens of another shape, such as an LED wall
- Lists sorted by name, newest or oldest, and a stage layout changed live from the Outputs menu
- Slides dragged, copied and pasted between presentations, one or several at a time
- Undo and redo in every editor, daily backups and restore

## Outputs and timing

Displays that sit side by side at the same scale in Windows, with no gap and away from the operator's display, are drawn as one window, so they are always the same frame. A fill and its key are the same pixels in that window. If displays can't share a window, the Screens window says so. Each output can also be delayed to line up with a slower one. Two connectors on an ordinary graphics card still refresh on their own clocks: only a keying card or a card with a sync input locks the cables themselves.

Where one window covers several displays, each frame of a video is copied to all of them at the refresh it is due, so that all frames stay up equally long. NDI feeds are paced by NDI itself.

On Windows the main display's refresh rate sets the pace of every output. Give it 120 Hz, or the same rate as the outputs: at 59.95 Hz, outputs of 30 or 60 Hz miss a frame now and then. The Outputs window says so when they don't fit.

NDI needs the free NDI Tools installed on the computer. Sound can be sent with it.

## On a Mac

Shortcuts use Command where Windows uses Ctrl, and Option copies what is dragged. F1 to F6 need the fn key held on most Mac keyboards.

A Mac is set at first to give each display a Space of its own, and then no window can cross from one display to another. Each display gets its own window, and key and fill can be a frame apart. To lock them together, turn off "Displays have separate Spaces" in System Settings, Desktop & Dock, and log out and in. The Outputs window says so when it matters.

macOS asks the first time the app uses the camera, the microphone (for a capture card's sound), the local network or the Documents folder. The app has no paid Apple signature yet, so the first time it is opened macOS refuses it: open System Settings, Privacy & Security, and choose Open Anyway. It may ask again about those permissions, and about the saved keys, after each new version.

File names that Windows can't hold are changed as media is added or synced from a Mac, so every computer gets every file. Fonts are not synced: a font that isn't on the other computer is drawn in Figtree there.

## Not here yet

DeckLink cards, streaming from the app itself, click-by-click builds and edge-blended canvases. HEIC pictures don't show. ProRes RAW video doesn't play; other ProRes, Animation and PNG MOVs do, through a copy the app makes (`src/main/turn.ts`). HEVC depends on the computer's graphics. SongSelect and MultiTracks have no open way in for other programs, so their songs can't be searched from inside the library: their site opens in a window instead (`src/main/songsites.ts`).

## Building

Needs Node 22.18 or later.

    npm install
    npm test
    npm start
    npm run dist         # release/Stagehand-<version>-windows.zip
    npm run installer    # on Windows only, or with Wine
    npm run dist:mac     # on a Mac only: release/Stagehand-<version>-mac-arm64.dmg and -x64.dmg
    npm run test:app     # opens the built app on throwaway libraries and uses it a little, then changes libraries and rooms, and adds plugins
    npm run web          # dist-web: the web page for phones, for a server

To build for both kinds of Mac on one, first run `npm i --no-save --force @koromix/koffi-darwin-arm64@3.6.0 @koromix/koffi-darwin-x64@3.6.0`.

`src/core` has the library format, live state and import, with no Electron in it. `src/main` owns the library and windows. `src/renderer` draws the operator window and the outputs. `src/plugin` is what a plugin is given, and runs in the plugin's own page.
