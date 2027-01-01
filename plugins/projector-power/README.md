# Projector power

Turns projectors on and off from Stagehand, and shows whether each is on, off, warming up or cooling down.

1. Add each projector in the plugin's settings with its name and network address.
2. Leave **Speaks** on PJLink. Most makes have it, though on some it has to be turned on in the projector's network menu. For an Optoma without it, choose Optoma (Telnet).
3. The Plugins tab then has an On and an Off button for each projector, and for all of them together.

"Turn projectors on or off" is also an action, so a macro, a slide, a pedal or a key can do it. Off asks first in the panel, but not when a macro, slide or key does it.

If a projector can be turned off but not on again, look in its menu for the setting that keeps its network port on in standby. Some makes call the other choice Eco standby.

The commands come from the published PJLink class 1 specification and Optoma's user manuals.

Tests: `node --test` in this folder.
