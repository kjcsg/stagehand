# Stagehand for phones and tablets

A web page for working on shared rooms: looking through songs and their slides, and making and changing services. It runs on the server the rooms' shared folders are on, so a room's own computer can be off. It can't run the screens: that is what the remote in the app is for.

To the rooms' computers, a change made here is one that came in through the shared folder. They take it at their next sync, which waits while something is on their outputs. The page takes the same lock they do, for a moment at each change, and keeps no copy of a library.

## Making it

    npm ci
    npm run web                                  # dist-web: one file, server.cjs, with nothing to install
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

`src/web` has the server and `web/page.html` the page. `node test/web-page.mjs` uses it on a phone-sized screen.
