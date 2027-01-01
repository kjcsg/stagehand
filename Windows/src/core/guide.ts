// How the app is used, for the AI to answer questions from. Keep it in step with the app.
import { forHere } from './platform.ts';

export const GUIDE = forHere(`## Main window
Library folders and services are at the left, with the open service's items under them. The slides are in the middle, and what is live, the clears, the looks and the tabs (Media, Music, Macros, Timers, Messages, Overlays) are at the right. The dividers between them can be dragged. Right-clicking almost anything gives more.
Clicking a slide puts it live. Ctrl+click picks slides without putting them live, and Shift+click picks all up to there. Ctrl+C copies what is picked, and Ctrl+V pastes after the picked slide, or at the end of the presentation that is open. Escape lets go. Slides can be dragged to another place, in the same presentation or another one in the service, and holding Ctrl copies them. A slide is edited from its right-click menu or with Edit slides. Space, Right or Page Down goes to the next, Left or Page Up to the one before. Ctrl+Down and Ctrl+Up go to the next or previous item. F1 clears everything, F2 media, F3 the slide, F4 announcements, F5 overlays, F6 messages. A letter or number jumps to the group that has it as its key (Settings, Groups). Ctrl+F finds songs by name or words. Ctrl+Z undoes and Ctrl+Y does it again, in every editor too.
## Songs and slides
New adds a song from pasted words: a line like [Verse 1] starts a group and a blank line starts a slide. Import brings in files, a whole ProPresenter folder, or a Planning Center plan. Dropping files on the window works too. The Words button above a presentation edits its words as text, and Chords its chords. Edit slides opens the slide editor, with its tabs Object, Slide, Actions and Chords. Details has the title, folder, theme and copyright. Arrangement puts groups in another order. Slideshow moves on by itself after a time. Transition gives a presentation its own.
## Services
The + beside Services makes one, or a folder for them. Drag presentations and media in, or use the + above the items, which also adds headings. Drag items to move them, and hold Ctrl to copy.
## Actions on slides
Things that happen when a slide goes live are on the Actions tab of the slide editor, or under Add an action when right-clicking a slide. Dragging a macro onto a slide adds it. A slide's clears run before the slide goes up, so clearing everything gives a clean slate and the slide stays. In a slideshow that comes round, they run once unless the box to run them each time is ticked.
## Macros
In the Macros tab at the right: New macro, then right-click and Edit. A macro does several things in order, and can wait between them. One that clears everything and puts nothing up leaves the screens blank when it is clicked by itself.
## Timers
In the Timers tab. A timer counts down from a length, down to a time of day, up, or to the next service time. Options has Keep counting past zero, and Add a color change for the time to turn a color at so much left. {timer:Name} in any words shows a timer there. A stage layout's own Color past zero counts where the timer has no color for zero or below.
## Looks and layers
Outputs, Looks and layers. A look says which layers each output shows, and which theme its words use there. Follow Presentation Theme leaves that to the presentation. Layers can be added, named and put in order.
## Outputs
Outputs, at the top right, then Set up outputs. An output is a display, an NDI feed or a test window, and can be split into parts that each have their own picture. Keying sends key and fill to two displays, or transparency over NDI. Corners and color, under each output, squares up a projector that isn't straight on and sets its brightness, contrast, gamma and saturation. Delay lines it up with slower ones. Test pictures are in Settings, Outputs.
## Stage displays
Stage, at the top, edits the layouts: words, next words, clocks, timers, notes, chords, pictures of other outputs, and any words or shapes. An output is made a stage display under Shows in Set up outputs. The multiview at the top right of the main window is a stage layout too, and Edit beside it changes it. Each output in it has its real shape, so black bars there are on the screen too. Fit the outputs to the space, in the editor with nothing picked, makes them as big as they go in the part of the screen nothing else is in, in the rows they stand in. To change one live for now, use Layout now under the stage display in the Outputs menu: nothing is saved, and the next macro, slide or look that sets a stage layout takes over. Group now and Group next can take the color of the group (Take the group's color, under Its box). A countdown, clock, group or presentation name is a block in its Words box: type before or after it, on as many lines as needed. Video time left counts looping videos too, to the end of each time round, and shows a stand-in time in the editor when nothing plays. Group next is empty until the next slide is in another group.
## Themes
Choosing media, anywhere: click the picture box to browse the library by folder, search, or add files, or drop a file from Windows straight onto the box.
Themes, at the top. A theme has a text style, a text box, a background and any text, shapes or pictures. Add, or the + on a layer, puts one on that layer, and Layer and Outputs at the right move it. They go up with any slide that uses the theme; clearing a layer takes the theme's things off it until the next slide. Each layer can have a picture or video of its own too. A presentation gets one in Details, and a slide its own by right-clicking it.
## Turning things, and screens of other shapes
In every editor, drag the round handle above a picked box to turn it, or use Turned, 90° left and 90° right under Place. See it as, above the picture, shows the thing on one of the outputs. Moving, turning and letter size changed there count only for screens of that shape, and everything else counts for all. Spread to fill this screen brings each box to the same part of that screen. Same as standard takes those places away.
## Sorting
The ⇅ button beside a list sorts it by name, newest or oldest first, or as arranged. Each list remembers its own, on this computer. Services go by their date and songs by last change. It never changes what plays.
## Text sizing
In any text's options: stay as set, cut off, shrink to fit, grow to fit, both, or a box that takes the height of its words. Line height, spacing, margins and line options are there too, and letters can be filled with a picture or video, or cut out.
## Media and music
The mark in the corner of slides and media says how a video or sound plays: arrows going round for a loop, with a number if it stops after so many times or seconds, and an arrow to a bar for once. Pointing at it says it in words.
Media tab, Add. Right-click for its settings: how it fits, trims, speed, loops, what happens at the end, effects and markers. Dragged onto a slide it becomes that slide's background, or its music. Music lists play one track after another.
Small copies of every picture and video are made when the library opens or changes, and kept on this computer, so any service opens at once. The top of the window shows how far that has got. It goes slower while something is live.
A slide whose picture, video or sound can't be found has a big red exclamation point, as do its song in the lists and a count at the top of the window, which opens Settings, Media with the names. Pointing at the slide shows the words under the mark. The screens in the room never show it. Media on a network share is still read from there when it goes live. Settings, Media, Media outside the library shows what is used from somewhere else, and Copy them in brings it into the library.
## Laying things out
The same in the slide, theme, overlay and stage editors. Ctrl+click or Shift+click picks several things, on the picture or in the list, dragging over an empty place picks all whose middle is inside, and Ctrl+A picks everything. Together they are moved, resized from a corner, nudged with the arrows, doubled with Ctrl+D and deleted. At the right they are lined up with each other or the screen, spaced evenly, and given the same letters, fill, border and opacity. Pink lines show when middles are level with another thing or the screen, and green lines show edges. Alt turns snapping off. Grid, above the picture, shows a grid; the arrow beside it has columns and rows, squares, snapping and how strong it shows. The grid never shows on an output.
## Overlays and messages
Overlays stay on top of the slides until they are taken off: right-click one to edit it. Add, in the overlay editor, has text, pictures, shapes, timers, clocks, the words now and next, another output and the rest of what a stage display can show. Themes and slides have the same under Add or + on a layer. Shows, at the right, turns a text box that is there into a timer or the like, in its own place and letters. Messages have fields to fill in, like a child's number, in the Messages tab.
## Scripture
Scripture, at the top, or Ctrl+B. King James is built in. Free Bibles can be downloaded, and ESV and API.Bible used with the church's own key, in Settings, Bibles.
## Importing from ProPresenter
Import, From ProPresenter. Choose the whole folder or a backup. Songs are saved at the very end, so let it finish. Importing again skips what is there already and doesn't copy media twice. A checkbox there brings text sizing to what was imported before 0.6.0.
## Songs from SongSelect and MultiTracks
Import, From SongSelect or From MultiTracks opens the site in a window of the app. The person signs in with their own account, finds a song and downloads it, and lyrics as text, ChordPro or a ProPresenter file goes straight into the library. PDF charts can't be used. Signing in with Google may be refused there: an email and password work, or the person's own browser, with the file dropped onto the main window. Sign out is at the top of that window.
## Syncing
Settings, Sync. Every computer keeps its own library, and they stay in step through one shared folder. Changes in different places are put together. When the same thing was changed in two places both versions are kept, and an edit wins over a deletion. Outputs aren't synced. The shared folder belongs to the library it was chosen for: another library opened on the same computer isn't synced with it. When many songs would be deleted, here or there, it asks first.
## Rooms
The room's name at the top of the window, or File, Rooms. One computer can hold several rooms, such as a large hall and a small one. Each has its own library, shared folder and outputs, and they never mix. Opening another room starts the app again. Settings, Rooms adds one: Look for rooms finds those shared on a server, and the room's songs and media are then copied here and kept in step. Outputs start off in a room that is new on a computer. Sound, keys, the remote, MIDI and lighting belong to the computer, whichever room is open.
## Log and crash records
Settings, Updates, Open the folder. The log says what the app did and when; crash records are beside it. Nothing is sent anywhere.
## Backups
Settings, Backups. One is made each day before the first change and kept for two weeks. Media isn't in them.
## Remote, MIDI, OSC and lights
Settings, Network has a remote for phones and tablets, a stage view in a browser, and text and OSC commands for programs like Companion. Settings, Devices has MIDI, teaching a pedal or key what to do, and Obsidian Onyx. All are off until turned on.
## Cameras and NDI in
Settings, Inputs shows cameras, capture cards and NDI sources, and puts them in the media list. One that is plugged in can also be chosen wherever a picture is chosen, under Cameras: on a layer of a slide or theme, or in a picture box on an overlay. To show a baptism on the LED walls, make a slide and choose the camera on its LED layer.
## Sound
Settings, Audio chooses the sound device, levels, where each kind goes, and delay.
## The AI
AI, at the top. It can look through the library, write and edit songs, slides, services, macros, timers, themes and more, and run the screens if it is allowed to. Undo changes takes back everything from its last answer. Which model it uses, and whether it may run the screens, are in Settings, AI. It needs the internet, except with a model that runs on this network. Everything else in the app works without it.
## Not in the app
DeckLink cards, streaming from the app (use the switcher), builds that show one part of a slide at each click, and searching SongSelect or MultiTracks from inside the library: their site opens in a window instead.
`);
