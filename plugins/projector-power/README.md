# Projector power

Turns projectors on and off from Stagehand, and shows whether each is on, off, warming up or cooling down.

1. Add each projector in the plugin's settings with its name and network address.
2. Leave **Speaks** on PJLink. Most makes have it, though on some it has to be turned on in the projector's network menu. For an Optoma without it, choose Optoma (Telnet).
3. The Plugins tab then has an On and an Off button for each projector, and for all of them together.

"Turn projectors on or off" is also an action, so a macro, a slide, a pedal or a key can do it. Off asks first in the panel, but not when a macro, slide or key does it.

On straight after Off can take a few minutes: a projector has to cool down first, and is told again until it comes on.

Some projectors leave the network when they are off, so nothing can tell them to come on. There are two ways round that:

- Type the projector's hardware (MAC) address in the plugin's settings. Its own web page or network menu shows it. On then sends a wake-on-LAN packet, and keeps sending it for up to five minutes until the projector is back. Not every projector wakes this way.
- Or look in the projector's menu for the setting that keeps its network port on in standby. Some makes call the other choice Eco.

The commands come from the published PJLink class 1 specification and Optoma's user manuals.

Tests: `node --test` in this folder.
