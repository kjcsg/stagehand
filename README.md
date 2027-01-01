<p align="center"><img src="Windows/assets/icon.png" width="96" alt=""></p>
<h1 align="center">Stagehand</h1>
<p align="center">Free worship presentation software for Windows and Mac.<br>Lyrics, scripture, media, LED walls, stage displays and timers for church services.</p>

<p align="center"><img src="docs/screenshots/operator.webp" width="900" alt="The main window: the service at the left, the slides of Amazing Grace in the middle, and what is on the screen at the right"></p>

## What it does

**Songs and slides**
- Services, arrangements, themes and folders, with a slide editor, a words tab and a chords tab
- Layers you name and order, with words and media on any of them
- Undo and redo in every editor, and a backup each day

**Every screen its own way**
- Projectors, LED walls of any shape, a lower third, key and fill, and NDI with transparency
- Looks that choose which layers and which theme each screen shows
- Displays side by side are drawn as one window, so they stay on the same frame
- Corner pin, color and delay for each output

**For the band and the operator**
- Stage displays you lay out yourself: current and next words, clocks, timers, messages and chords
- A multiview of every output, in its own shape
- Timers that change color at times you set

**Media**
- Pictures, video and music with trims, loops, markers and transitions
- Cameras, capture cards and NDI as live inputs on any layer

**Scripture**
- The King James Version is built in. Download free Bibles, or use the ESV and API.Bible with your own key

**Works with what you have**
- Brings over songs, services, themes, stage layouts, macros and media from ProPresenter 7
- Services from Planning Center, and lyrics you paste, drop in, or download from SongSelect or MultiTracks with your own account
- A remote for phones and tablets, MIDI and OSC, and Obsidian Onyx lighting as a plugin
- Syncing between computers through a shared folder, with a separate library for each room
- Plugins that add more, such as turning projectors on and off. [Add one or make your own](plugins)
- An optional AI window that finds, writes and edits songs, slides and services

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage.webp" alt="The stage display editor with current words, next words, a clock, a countdown and a message"><br><sub>Lay out the stage display</sub></td>
<td width="50%"><img src="docs/screenshots/multiview.webp" alt="A multiview with three projectors and two LED walls"><br><sub>See every output at once</sub></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/themes.webp" width="700" alt="The theme editor, with layers at the left and text settings at the right"><br><sub>Design themes, with a place of their own for screens of another shape</sub></p>

## Getting it

**[Download the newest version](https://github.com/kjcsg/stagehand/releases/latest)** for Windows or Mac. The page says which file to choose and what to do about the warning the first time it opens.

To build it yourself, you need [Node.js](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/kjcsg/stagehand.git
cd stagehand/Windows
npm install
npm start
```

`npm run dist` makes a Windows zip, and `npm run dist:mac` makes the Mac app on a Mac. [More about building, outputs and the Mac](Windows/README.md).

Stagehand is new and changes quickly. Try it with your own screens and equipment well before a service, and keep what you use now at hand. What is missing is listed in [Not here yet](Windows/README.md#not-here-yet).

## The code

Both systems are built from the same source in [`Windows`](Windows), with Electron, TypeScript and React. New work lands on the `windows` branch, and `macos` is where the Mac version is built and tested.

## Where it comes from

Stagehand is based on [Churchfront Screens](https://github.com/Churchfront/churchfront-screens), a native Mac app by Churchfront LLC, and has been changed a great deal from it. The original source is still here, outside the `Windows` folder, with [its own readme](README-Churchfront-Screens.md). Stagehand is not made or endorsed by Churchfront.

Both are under the Apache License 2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE). ProPresenter, NDI, Planning Center and other product names belong to their owners, who have no part in this project.
