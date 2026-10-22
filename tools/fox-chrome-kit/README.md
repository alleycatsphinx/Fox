# Fox Chrome Bridge — local prototype v0.1

A **working, zero-npm-dependency** browser-control sidecar for FOX. Uses Chrome's DevTools Protocol (CDP) through Node.js 22+ to capture PNG screenshots, inspect JavaScript errors, read DOM controls and canvas dimensions, retrieve runtime performance metrics, navigate, click, move the pointer, and send key presses. For later integration, it also exposes a **localhost-only, token-authenticated HTTP API** that an authorized Ouroboros action can call *on the same Mac*.

**Current scope:** Chrome interaction only. This is **not yet** an Ouroboros connector, a GPU memory inspector, an in-simulation autonomous agent, or a background process that ChatGPT can contact independently. Do not expose either port via Cloudflare or another tunnel. An agent should request specific local commands through your existing authenticated Ouroboros bridge.

## Setup on macOS

## Start with FOX (recommended)

Use `~/Development/Fox/Fox.command` to start the FOX web server, the isolated Chrome Beta window, and the authenticated Chrome kit sidecar together. While that Terminal window stays open, its supervisor checks every five seconds and can:

- Relaunch Chrome Beta if the dedicated browser process/window quits
- Reopen the FOX tab in the **verified FOX Chrome Beta profile** if that tab is closed while Chrome remains running
- Restart the Chrome kit API sidecar if it quits or stops responding
- Restart the FOX web server if it exits unexpectedly

Press **Control-C** in the FOX Terminal window to stop the supervisor plus the web server and sidecar it started; the Chrome Beta window is left open for you to close separately. The supervisor will not take over unrelated Chrome profiles or listeners on the kit's local ports. Multiple `Fox.command` launches will not create competing supervisors. For troubleshooting, logs are written under `tools/fox-chrome-kit/.local/`.

If Node.js stops working because a system library is missing, repair Node and start `Fox.command` again. The supervisor intentionally does not install or change system packages.

The kit's manual `Start Fox Chrome.command` remains available when you only want the browser/sidecar without the FOX supervisor.

1. Unzip this folder to a convenient location, e.g. `~/Development/Fox/fox-chrome-kit/`.
2. Ensure **Node.js 22+** is installed: `node --version`. No `npm install` necessary.
3. Make sure your FOX web server is running on `http://127.0.0.1:1337/` (or use `FOX_CHROME_URL=https://fox.secantastronomy.com/`).
4. In Terminal, from this folder:

```sh
./launch-chrome.sh
node server.mjs
```

Alternatively run `./Start\ Fox\ Chrome.command` in Terminal. Keep the terminal with the server open. A **separate Chrome window/profile** will be launched. It does not expose or modify your normal Chrome account/profile.

The launcher uses **Google Chrome Beta** (with your customized Ouroboros icon) so its FOX tabs are easy to recognize. It prefers `/Applications/Οὐροβόρος.app` (your renamed Chrome Beta bundle), then finds standard Beta app locations or other renamed Beta apps via the bundle identifier. To override that path, set `FOX_CHROME_APP`. If Spotlight does not index the renamed bundle, set `FOX_CHROME_BINARY` to its executable at `<app>/Contents/MacOS/Google Chrome Beta`. It never silently falls back to Stable Chrome.

On current Chrome (136+), remote debugging **requires a separate, non-default `--user-data-dir`**. The launcher continues to use `tools/fox-chrome-kit/.local/profile` and binds debugging to **127.0.0.1:9222**. Do not start debugging on your normal Chrome profile. Close any existing FOX Chrome window before restarting, so the old browser is not mistaken for Beta.

In another Terminal:

```sh
node foxctl.mjs status
node foxctl.mjs screenshot ./fox-frame.png
node foxctl.mjs events
node foxctl.mjs snapshot
node foxctl.mjs metrics
node foxctl.mjs click 400 300
node foxctl.mjs move 430 320
node foxctl.mjs key w
```

The screenshot is an actual PNG of the FOX page, not a reconstructed rendering. `events` includes console errors, uncaught exceptions, and failed network requests **after connection**. To see startup errors, start the bridge before reloading the FOX tab.

**Optional, higher-risk JS evaluation:** stop the server and run `FOX_CHROME_ALLOW_EVAL=1 node server.mjs`. Then `node foxctl.mjs evaluate 'document.title'` works. This grants powerful code execution *inside the dedicated FOX page*; keep it disabled unless explicitly needed. Regardless of mode, target selection and navigation are restricted to FOX URLs.

For an unusual FOX dev port, set `FOX_CHROME_URL` to that exact URL when launching Chrome **and** the server. Example: `FOX_CHROME_URL=http://127.0.0.1:8081/ ./launch-chrome.sh` and `FOX_CHROME_URL=http://127.0.0.1:8081/ node server.mjs`.

## Local API (for a future Ouroboros bridge action)

The server listens at `http://127.0.0.1:9231`. It creates a random 256-bit token in `tools/fox-chrome-kit/.local/token`, with file permission 0600. Every API route except `/health` requires the `X-Fox-Token` header; tokens are **never embedded in a URL or sent to Chrome**. The included CLI reads it automatically. The server does not issue permissive CORS headers.

| Route | Method | Purpose |
|---|---|---|
| `/health` | GET | Local sidecar liveness |
| `/tabs` | GET | FOX tabs only |
| `/status` | GET | Attached tab and instrumentation state |
| `/screenshot` | GET | PNG image bytes |
| `/events?limit=50` | GET | Recent console, exception and network events |
| `/snapshot` | GET | FOX title, headings, buttons, canvases |
| `/metrics` | GET | Chrome Performance metrics |
| `/navigate` | POST JSON `{"url":"..."}` | Allowed FOX URL |
| `/click` | POST JSON `{"x":400,"y":300}` | Pointer click |
| `/move` | POST JSON `{"x":400,"y":300}` | Pointer move |
| `/key` | POST JSON `{"key":"w"}` | Key press/release |
| `/text` | POST JSON `{"text":"..."}` | Text insertion |
| `/evaluate` | POST JSON `{"expression":"..."}` | Page JavaScript (explicit opt-in only) |

No uncontrolled browser targets, shell commands, filesystem access, cookie export, or account credential access are exposed by this sidecar. Node process access, however, would allow local OS access independently, so treat the machine and other local processes as trusted.

### Integration seam

After Ouroboros is available, add a small authenticated action group to its terminal/HTTP bridge: `chrome.status`, `chrome.screenshot`, `chrome.events`, `chrome.snapshot`, `chrome.click`, `chrome.move`, `chrome.key`, and a guarded `chrome.evaluate`. The Ouroboros agent should use the **local** API, read the token locally, and never relay the Chrome debugging port, DevTools WS URL, or token to remote services. For efficient screenshot delivery, save the PNG to a local authorized artifact path or use a bounded image-attachment action.

The screenshot/DOM bridge can then be used to debug the missing FOX SDF raymarch and test the emitter/collector outlines. A later FOX-native GPU instrumentation layer can expose particle state and neighbor graph observations without depending on Chrome pixels.

## Diagnostics and shutdown

`node --test` runs the local regression tests. If Chrome isn't detected, run `curl http://127.0.0.1:9222/json/version` to verify Chrome started in debugging mode. The sidecar health route can be checked with `curl http://127.0.0.1:9231/health`.

`Ctrl-C` stops the HTTP sidecar. Close the dedicated FOX Chrome window to stop its DevTools port. Deleting `tools/fox-chrome-kit/.local/profile` clears the isolated browser state; **never delete your normal Chrome profile**.

Mac Chrome may not produce screenshots while minimized under some window systems. Keep the FOX Chrome window visible during initial tests. Browser hidden-page throttling can also affect simulation timing; full simulation-only background execution needs a separate future host.


## Ouroboros execution boundary

This bridge runs in a sandboxed development environment. Chrome itself may be
blocked from launching by the sandbox's macOS application-framework policy.
In that case, open **Start Fox Chrome.command** from a normal macOS Terminal
session. The project-local `.local` state directory makes the dedicated
Chrome profile and API token consistent between Terminal and Ouroboros
execution. The directory is Git-ignored, and the token is permission 0600.
The browser's debugging port and HTTP API remain loopback-only.
