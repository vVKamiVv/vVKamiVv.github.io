# Terminal editor

Edit the SOS terminal's secrets, effects, typed words, sets and reactions, and try them in a live preview of the site.

## Open it

Double-click **Hub Terminal Editor** on the desktop. No shortcut yet? Run this once:

```powershell
powershell -ExecutionPolicy Bypass -File tools\terminal-editor\make-shortcut.ps1
```

Or run `node tools/terminal-editor/server.mjs` from the repo folder (Node 20 or newer).

The editor opens in your browser at `http://127.0.0.1:8791/tools/terminal-editor/`. It stops by itself about 30 seconds after you close its tab.

## Use it

- Pick a secret on the left, or press **+ New**.
- **What it prints:** plain lines in **Lines**. Anything with logic stays in **Code**.
- **Effect:** a list of steps from the effect library, or **Code**.
- **▶ Run** types it into the preview, unsaved edits included.
- **Save** (Ctrl+S) writes `app.js`. It won't save while a problem is listed.
- **Publish** commits the saved `app.js` and pushes it. The site updates a minute or two later. Other files you changed are left alone.

If you close the tab with unsaved edits, the editor offers them back next time.

## Good to know

- A secret keeps its name once saved. To change what people type, change its typed words.
- Some typed words are written as code, such as `trick` or `1`. The editor shows them under **Special words**; edit those in `app.js`.
- If `app.js` changed on disk after the editor read it, saving stops. **Reload, keep my changes** puts your edits on top of the new file.
- `node tools/terminal-editor/test.js` checks the editor's reading and writing against the real `app.js`.
