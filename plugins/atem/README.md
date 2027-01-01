# ATEM switcher

Runs a Blackmagic ATEM switcher from macros, slides, controls and the Plugins tab, and shows there what is on air.

In Settings, Plugins, ATEM switcher, Set up, type the ATEM's address. ATEM Setup, which comes with the switcher, shows it. ATEM Software Control and hardware panels can go on being used at the same time.

**In the Plugins tab:** program and preview, Cut, Auto and Fade to black, the next transition, the upstream and downstream keys, aux outputs, media players, the ATEM's own macros, and sound. Choose which of them show in its settings.

**In macros and on slides:** all of those, and setting up wipes, keys, masks, key frames, color sources, multiview windows, names and SuperSource. Sources, stills and macros are picked by the names they have in the ATEM. To put lyrics on air with a slide, use **Downstream key: on or off**.

What a model doesn't have, such as a DVE, streaming or recording, is told when it is asked for. Not here: camera control, sending pictures to the media pool, the newer models' chroma key, and changing the video format. For those, and anything in several steps, record a macro in ATEM Software Control and run it with **Run an ATEM macro**.

It needs Stagehand 0.12 or later. Switchers that are only connected by USB can't be reached.

Blackmagic doesn't publish how its switchers talk over the network. This uses [atem-connection](https://github.com/Sofie-Automation/sofie-atem-connection), made by the Sofie project and under the MIT license, so a new version of the switcher's own software can need a new version of this. `library.js` is made by `plugins/atem-library.mjs`.
