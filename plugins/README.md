# Plugins for Stagehand

A plugin adds to what Stagehand can do: turn projectors on, tell another program what is live, run the lights in the lobby. This folder holds the plugins on Stagehand's list, and this page is how to make one.

## Using them

In Stagehand, open **Settings, Plugins**. **See the list** shows what is in this folder, and **Choose** adds one from a zip file. Before one is added you are told what it may do. Then:

- What it does is under **Add an action** for macros and slides, and in **Settings, Devices, Controls** for pedals, pads and a Stream Deck.
- What it shows is in the **Plugins** tab, beside Macros.
- Its settings are under **Set up**.

Plugins belong to the computer they are added on. They aren't synced. A macro that uses one does nothing for it on a computer without it.

| Plugin | What it does |
| --- | --- |
| [Projector power](projector-power) | Turns projectors on and off, and shows how each one is |
| [ATEM switcher](atem) | Runs a Blackmagic ATEM: sources, transitions, keys, aux, media, macros and sound |
| [Onyx lighting](onyx) | Starts, pauses and releases cuelists in Obsidian Onyx |
| [Companion](companion) | Presses buttons in Bitfocus Companion, for whatever it controls |
| [Schedule](schedule) | Runs macros at set days and times |
| [Live webhook](live-webhook) | Tells another program when another song or slide goes live |

## Making one

A plugin is a folder with two files. Nothing has to be installed or built.

`plugin.json` says what it is:

```json
{
  "id": "lobby-sign",
  "name": "Lobby sign",
  "version": "1.0.0",
  "api": 1,
  "author": "Your name",
  "description": "Puts a message on the sign in the lobby.",
  "license": "MIT",
  "network": ["settings"],
  "settings": [{ "id": "sign", "type": "address", "title": "The sign's address" }],
  "actions": [{ "id": "show", "title": "Show a message", "fields": [{ "id": "text", "type": "text", "title": "Message" }] }]
}
```

`main.js` does the work:

```js
export default function (stagehand) {
  stagehand.action('show', async ({ text }) => {
    const sign = await stagehand.connect({ host: stagehand.settings.sign, port: 9100 });
    await sign.send(`SHOW ${text}\r\n`);
    const answer = await sign.read({ until: '\r\n' });
    sign.close();
    if (answer !== 'OK') throw new Error(`the sign said "${answer}"`);
  });
}
```

To try it, choose its folder under **Settings, Plugins, Try a folder you're working on**. After a change, press **Read its files again**. The **Log** there has what it logs and what goes wrong.

[live-webhook](live-webhook) is a short one to start from. [`stagehand.d.ts`](stagehand.d.ts) lists everything a plugin is given, and an editor such as VS Code reads it to help as you type.

### plugin.json

| | |
| --- | --- |
| `id` | Small letters, numbers and hyphens. It is also the folder's name, and never changes |
| `name`, `version`, `author`, `description` | What people see. The version is like `1.0.0` |
| `license` | Needed to be on the list |
| `api` | `1`, or `2` to use `datagrams`, which needs Stagehand 0.12 |
| `main` | The file to start, if it isn't `main.js` |
| `network` | What it may connect to: `"settings"` for the addresses typed into its own settings, and names such as `"api.example.com"`. Without it, nothing |
| `show` | `"read"` to see what is live and the names in the library, `"run"` to run the screens as well |
| `settings` | Fields the person fills in |
| `actions` | What it can do in a macro: an `id`, a `title` and `fields` |

A field has an `id`, a `title`, a `type`, and if you like a `note` and a `default`. The types are:

| Type | |
| --- | --- |
| `text`, `number`, `switch` | A number can have `min`, `max` and `step`. In an action, text and numbers can have `"offers": "scenes"`: what the plugin last gave as `stagehand.offer('scenes', [{ id, title }])` is then there to pick from |
| `address` | A computer or web address. With `"network": ["settings"]`, the plugin may connect there |
| `password` | Kept locked to the computer's user account. In settings only |
| `choice` | From `options`, each an `id` and a `title`. Or `"from": "projectors"`, the rows of a list in the settings, with `"all": "Every projector"` to offer all of them, which gives `"all"` |
| `list` | Rows of the same `fields`, with `item` for what one is called. Each row has an `id` that stays the same. In settings only |

### What it can and can't do

Each plugin runs by itself, shut in. It has the language and its own files, which it can `import`, and the `stagehand` it is given. It has no files, no Node modules, no `fetch` and no window to draw in. If it stops, the screens don't.

Equipment that closes its network when it is off can often be turned on with `stagehand.wake(mac)`. Ask for the hardware address in a `text` setting: only those typed in there can be woken.

An `Error` thrown in an action or a button is shown to the operator with the plugin's name in front, so write it to be read during a service: "the sign didn't answer", not a code. Actions whose titles begin alike, such as "Sound: set a level" and "Sound: set a balance", share a menu.

Anything that takes the operator by surprise, such as turning something off, should have a `confirm` on its button.

Plugins can't yet draw on the screens, or add and change songs.

## Getting it on the list

1. Put its folder in this one, with a `README.md`. Tests are welcome, as `*.test.mjs`.
2. Run `node plugins/catalog.mjs`, which checks it and brings the list up to date, and `node --test --test-force-exit "plugins/*/*.test.mjs"`.
3. Open a pull request into `windows`.

For a new version, raise `version` and do the same. People are offered it in Settings, and are asked again if it wants to do more than before.

It is read before it goes on the list, so keep it readable: no packed or minified code. A library can be in a file of its own, as it was written, with its license and how the file was made. Say where you learned how equipment is talked to, use made-up addresses (`192.0.2.x`) in what you write, and keep other people's names, passwords and song lyrics out of it. Once it is on the list, it is used under the license in its `plugin.json`.

You can also share one yourself, without the list: zip the folder and hand it over, or put it on GitHub and people can add the zip from there. Stagehand tells them that nobody here has looked at it.
