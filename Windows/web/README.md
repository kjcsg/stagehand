# Stagehand in a browser

A web page for working on shared rooms from any device. On a phone it starts with a room's services and songs. Edit everything, and any larger screen, opens Stagehand's own window: slides, themes, stage layouts, looks, media and, where a room's computer allows it, its outputs. It runs on the server the rooms' shared folders are on, so a room's own computer can be off. It can't run the screens: that is what the remote in the app is for.

To the rooms' computers, a change made here is one that came in through the shared folder. They take it at their next sync, which waits while something is on their outputs. The page takes the same lock they do, for a moment at each change, and keeps no copy of a library.

## What is different from the app

- What is put live shows only in that person's own preview. Each open window has its own undo.
- Pictures, videos, music and songs are sent from the device into the room's shared folder. Nothing there is ever written over.
- Outputs belong to a computer. On that computer, Settings, Sync has Let the web page change this computer's outputs, which is off at first. It then writes how its outputs are set up in `Computers` in the shared folder, and takes a change that was left there when nothing has been showing for two minutes. A change made for outputs that are different by now isn't used. No keys or passwords go there.
- The King James Bible is the only one. Backups, ProPresenter import, Planning Center, the AI, plugins and other equipment stay on the room's computer.
- A browser shows words in the fonts its device has, and can't play every video the app can, such as ProRes.
- 30 windows can be open at once, 6 for each person. Every open room is held in memory.

## Making it

    npm ci
    npm run web                                  # dist-web: server.cjs and the folder window, with nothing to install
    docker build -t stagehand-web dist-web

## Running it

    docker run -d --name stagehand-web --restart unless-stopped --user 99:100 \
      -p 57140:57140 \
      -v /path/to/the/folder/with/the/rooms:/rooms \
      -v /path/to/a/folder/for/its/people:/data \
      stagehand-web

- `--user` is who owns the files in the shared folder, by number: 99:100 is usual on Unraid. That user has to be able to write in both folders.
- `/rooms` is the folder the rooms' shared folders are in, up to three folders down. A room is there once its own computer has synced with it. Mount only that folder, not the whole server.
- `docker logs stagehand-web` has the code that the first person types to set it up. After that, People on the page adds others and says which rooms each may change.

Open `http://<the server>:57140`. There is no encryption of its own, so keep it on a network you trust or reach it through a VPN such as Tailscale, and don't open the port to the internet. Behind a proxy with HTTPS that sends `X-Forwarded-Proto`, the sign-in cookie is only sent over HTTPS.

Without Docker, `STAGEHAND_ROOMS=... STAGEHAND_DATA=... node dist-web/server.cjs` does the same, on Node 22 or later. `STAGEHAND_PORT` is the port.

A forgotten password: somebody who manages people gives a new one. If nobody can, stop it, delete `people.json` in the data folder, and set it up again. The rooms aren't touched.

The data folder has `people.json`, each person's own settings in `prefs`, and small pictures of media in `stills`, which can be deleted.

`src/web` has the server, `web/page.html` the first page, and `src/web/window.ts` what stands in for the app under its window. `node test/web-page.mjs`, `node test/web-window.mjs` and, with the app built too, `node test/web-outputs.mjs` use them.
