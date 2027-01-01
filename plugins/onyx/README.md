# Onyx lighting

Runs cuelists in Obsidian Onyx from macros, slides, controls and the Plugins tab.

1. On the lighting computer, open the settings of Onyx Manager and turn on Telnet. Note its port, usually 2323.
2. In Stagehand, open Settings, Plugins, Onyx lighting, Set up, and type the lighting computer's address and that port.
3. The Plugins tab then lists the cuelists, each with **Go** and **Release**.

In a macro or on a slide, **Add an action, Onyx lighting** has Go, Go to a cue, Pause, Release, Set level, and releasing everything. Cuelists can be picked by name once Onyx has answered. **Read the cuelists** asks again after they change.

This was part of Stagehand itself before 0.12. An address that was set up then is carried over the first time the new version opens, and what is on slides and in macros keeps working as it is.

It uses the commands in [Onyx's manual](https://support.obsidiancontrol.com/Content/Onyx_Manual/Networking/Telnet_and_UDP_Commands.htm).
