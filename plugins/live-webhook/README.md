# Live webhook

Sends a small JSON message to a web address each time another song, or each slide, goes live. For Node-RED, Home Assistant, a lighting script, or anything else that can take a web request.

```json
{ "presentation": "Amazing Grace", "slide": 2, "of": 6, "group": "Verse 1" }
```

Set the address in Settings, Plugins. **Send a note** is an action for macros and slides, and sends `{ "note": "..." }`. Nothing is kept or tried again when the other program isn't there.
