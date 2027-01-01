# Companion

Presses buttons in [Bitfocus Companion](https://bitfocus.io/companion) from macros, slides, controls and the Plugins tab. Whatever Companion can control, Stagehand can then set off: a switcher, an LED wall processor, cameras, recorders.

1. In Companion, make a button for what you want and try it there.
2. In Stagehand, open Settings, Plugins, Companion, Set up. The address is `127.0.0.1` when Companion runs on the same computer. The port is the one in the address of Companion's own page, usually 8000.
3. Add the button, with its page, row and column, like `1/0/3`. Rows and columns count from 0.

Each button is then in the Plugins tab, and **Press a button** is under Add an action.

**Set a custom variable** changes one of Companion's custom variables, for use in its button texts and triggers. Make the variable in Companion first.

It uses Companion's [HTTP remote control](https://companion.free/user-guide/v4.3/remote-control/http-remote-control), in Companion 3.2 and later. Companion asks nobody for a password there, so keep both on a network you trust.
