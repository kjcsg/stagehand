# Security

Stagehand can be controlled over the network and by an AI, so reports are taken seriously.

This page is about Stagehand, the app in the `Windows` folder. For a problem in the original Mac app, see
[Churchfront Screens](https://github.com/Churchfront/churchfront-screens).

## Reporting a vulnerability

Please don't describe it in a public issue. On this repository's
[Security tab](https://github.com/kjcsg/stagehand/security), choose **Report a vulnerability**. Only the maintainers
see what you write there. If that button isn't there, open an issue that only says you have a security report, with
no details.

Include what you found, how to reproduce it, and the version, which is at the bottom of Settings.

## How the app is protected

- The remote, and control by TCP, UDP, OSC, RossTalk and MIDI, are off until they are turned on in Settings.
- The remote answers other computers only once it has a password. Five wrong ones in a minute shut that address out
  for a minute, and requests from other web pages are refused.
- TCP, UDP, OSC and RossTalk have no password. They answer only the same computer unless others are allowed, and then
  they should only be used on a network you trust.
- The AI asks before it deletes something or sends to other equipment. Running the screens asks each time unless that
  is changed in Settings.
- Keys and passwords are locked to the computer's user account by Windows or macOS. They are never in the library, the
  shared folder or this source.
