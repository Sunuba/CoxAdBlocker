# CoxAdBlocker

A Manifest V3 Chrome extension that blocks ads, trackers and web distractions. It bundles EasyList, EasyPrivacy and uBlock Origin's cookie and annoyance lists, adds its own YouTube ad handling, and refreshes its lists automatically.

![CoxAdBlocker settings page](docs/settings.png)

*The settings page (sample numbers shown in the screenshot).*

## Features

| Area | What it does |
|---|---|
| **Ads and trackers** | Blocks network requests using EasyList, EasyPrivacy and a hand-written list of about 580 ad and tracker domains. Hides ad containers left behind on the page. |
| **YouTube** | Strips ad data from YouTube's player and feed responses, skips any ad that still starts (mute, fast-forward, press Skip), hides ad boxes and removes the "ad blockers are not allowed" wall. Field names and selectors are refreshed from uBlock Origin's lists. |
| **Cookie pop-ups** | Hides cookie banners (uBlock Origin cookie list), clicks "Reject" on common consent tools (OneTrust, Cookiebot, Didomi and others) and restores page scrolling. |
| **Newsletter and "don't leave" pop-ups** | Hides large take-over dialogs that ask you to subscribe, sign up or "wait before you go", with their dimmed backdrop. Ignores exit-intent triggers (the pointer leaving through the top of the window). Dialogs you open yourself and login dialogs are left alone. |
| **Autoplay** | Videos wait until you click on the page. Camera and call previews are not affected. |
| **Twitch** | Hides ad banners and overlays around the player. An experimental, off-by-default switch also swaps ad-carrying live streams for a clean copy of the same stream when one is available. |
| **Block element** | Pick any element on a page with the mouse, preview it, and block it for good. Saved as a custom filter you can edit or delete. |
| **Block counter** | The toolbar icon shows how many requests were blocked on the current page; the popup and settings page show the lifetime total. |
| **Per-site pause** | Switch blocking off for a site from the popup or the settings page. |
| **Custom filters** | Add your own rules in Adblock syntax or plain domains. |
| **Automatic updates** | Lists are re-downloaded in the background (6 hours, 12 hours, 24 hours or 3 days) or on demand. |

## Install

The extension is installed unpacked (it is not on the Chrome Web Store).

**Quick way:** download [`releases/CoxAdBlocker-0.9.1.zip`](releases/CoxAdBlocker-0.9.1.zip), unzip it, then follow steps 2-3 below and choose the unzipped `CoxAdBlocker` folder.

**From source:**

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder (the one containing `manifest.json`).
4. To update later, replace the folder and click the reload button on the extension's card.

> The block counter counts requests that Chrome reports as blocked (`webRequest.onErrorOccurred` with `net::ERR_BLOCKED_BY_CLIENT`), so it works the same for unpacked and packaged installs. Requests blocked by another extension fail the same way and would be counted too.

## Using it

**Toolbar popup**
- Big number: requests blocked on this page. Below it: total blocked.
- Top switch: turn CoxAdBlocker on or off everywhere.
- Site switch: turn it off for the current site (the tab reloads).
- **Block an element on this page** starts the element picker (see below).
- *Update lists* downloads the lists now; *Settings* opens the settings page.

**Settings page** (popup → Settings, or `chrome://extensions` → Details → Extension options)

| Section | Options |
|---|---|
| Overview | Total blocked, number of filter rules loaded, number of allowed sites |
| General | Master switch, YouTube ad blocking switch, reset the counter |
| Distractions | Cookie pop-ups, newsletter and "don't leave" pop-ups, autoplay (reload open pages after changing) |
| Twitch | Hide ad boxes (on), swap ad streams (experimental, off), counters for ad breaks swapped or not removed |
| Filter lists | Automatic updates on/off, update interval, update now, list versions and last update time |
| Allowed sites | Add or remove sites where blocking is paused |
| Custom filters | One rule per line, see below |

**Block element (picker)**
1. Click **Block an element on this page** in the popup. The popup closes.
2. Move the mouse over the page; the element under it is highlighted. Click the one to remove. A transparent layer covers the page while you pick, so links do not open and the site's own click handlers cannot interfere. Click a different element to change the selection.
3. A panel at the bottom shows the generated CSS selector and how many elements it matches. Use **Larger** (parent) and **Smaller** (back to the inner element) to adjust, or edit the selector by hand.
4. Press **Preview** to hide the element temporarily (**Undo preview** restores it). **Block** only becomes available after a preview.
5. **Block** saves the rule and hides the element now and on future visits. `Esc` or **Cancel** closes the picker without saving.

The rule is saved as `site.com##selector` in *Custom filters*, so it applies to the whole site (including subdomains) and can be edited or deleted there. Selectors prefer a stable id, then data attributes and non-generated class names, then a short parent path with `:nth-of-type`.

**Custom filters** accept:

```
! comment
ads.example.com                 plain domain (blocked with all subdomains)
||tracker.example.net^          Adblock syntax
@@||ok.example.com^             exception (allow)
example.com##.promo-box         hide an element on one site
```

## How it works

**Network blocking.** Chrome's `declarativeNetRequest` API blocks requests before they are made, so the extension never reads page traffic. The bundled lists were converted to Chrome rules and ship as static rulesets:

| Ruleset | Source | Rules |
|---|---|---|
| `ads` | Hand-written domain list | about 580 |
| `easylist_core`, `easylist_more` | EasyList | about 55,000 |
| `easyprivacy` | EasyPrivacy | about 57,000 |
| `cookies` | uBlock Origin "Cookie Notices" | about 50 |
| `annoy` | uBlock Origin "Other Annoyances" | about 140 |

Chrome guarantees 30,000 static rules per extension. `ads`, `easylist_core`, `cookies` and `annoy` stay inside that. `easylist_more` and `easyprivacy` go beyond it and are enabled best effort at runtime from the shared pool; if Chrome refuses one, the rest keep working.

**Element hiding.** The service worker injects CSS (`generic.css`, `cookies.css`, `annoy.css` and per-domain selectors) as a user-origin stylesheet when a page commits. Each selector is its own rule so one invalid selector cannot break the others.

**Automatic updates.** Chrome cannot change static rule files at runtime, so an update is applied as a *delta*: only the rules and selectors that are **not** already in the bundled copy are stored, as dynamic rules (network) and in extension storage (hiding), per category so the switches still work. Rules that a list later removes stay in the bundled copy until the extension itself is rebuilt. Updates need network access to `easylist.to` and `raw.githubusercontent.com`.

**YouTube.** `yt-main.js` runs in the page's own JS world at document start. It cleans `ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse` results and `fetch` responses; skips ads that still play; hides ad elements; and removes the ad-blocker wall. `yt-filters.js` reads YouTube-specific `json-prune` and `set` rules and CSS selectors out of uBlock Origin's lists and hands them to the page script as data. Only data is downloaded, never code.

**Element picker.** `picker.js` is injected on demand from the popup (via `chrome.scripting.executeScript`). It draws its UI in a shadow DOM so page styles cannot affect it, and sends the chosen selector to the service worker, which appends `host##selector` to the custom filters and re-applies them.

**Twitch.** `twitch-main.js` runs in the page's own JS world on twitch.tv. It hides ad boxes with CSS. With the experimental switch on it wraps `fetch` in the page and in Twitch's player web worker. When a live stream's media playlist contains ad markers, it requests the same channel through other player types (`embed`, `site`, `autoplay`, `picture-by-picture`) and returns the first playlist at the same quality without ads; if none is clean, the original is returned and the video is muted until the ad break ends. Break outcomes are reported from the player worker to the page over a `BroadcastChannel` and counted in Settings. Twitch changes its ad delivery often, so this is best effort.

**Distractions.** `distract-main.js` (page world) handles autoplay, exit-intent events, cookie-banner rejection and the pop-up heuristic. `bridge.js` (isolated world) passes your settings to it as attributes on `<html>`.

## Permissions

| Permission | Why |
|---|---|
| `declarativeNetRequest` | Block requests to ad and tracker servers |
| `webRequest` | Observe (never block or change) failed requests to count how many were blocked |
| `storage` | Settings, counters, downloaded rule deltas |
| `scripting`, `webNavigation` | Inject element-hiding CSS when pages load; start the element picker |
| `tabs` | Show the current site in the popup, reload after toggling |
| `alarms` | Schedule list updates |
| Host access (`<all_urls>`) | Element hiding and the page scripts run on every site; list downloads |

## Privacy

See the full [Privacy Policy](PRIVACY.md). In short: CoxAdBlocker has no server and sends no analytics. The only network requests it makes itself are the list downloads from `easylist.to` and `raw.githubusercontent.com`. Settings, counters and your custom filters stay in Chrome's local extension storage.

## Limitations

- **YouTube changes often.** Ad handling there is best effort and may need updates when YouTube changes how it delivers ads. Some ads built directly into the video stream cannot be removed. Blocking ads on YouTube is against YouTube's terms of service.
- **Autoplay blocking** counts a page as "clicked" after any click or key press on it, so a video that starts after your first click is allowed. In some automated browsers every page counts as already clicked and nothing is blocked.
- **Pop-up detection is heuristic.** It looks at large fixed or absolute elements whose text mentions subscribing, newsletters and similar. It can miss unusual pop-ups or hide a rare legitimate one; use per-site pause if a page misbehaves.
- **Cookie rejection** covers the common consent tools only. Other banners are hidden by the lists but not "rejected".
- **Twitch:** ad-box hiding is best effort (selectors may miss some). The stream swap is experimental and can fail, briefly drop video quality or show a black frame, because Twitch inserts ads on its own servers and changes how often. Blocking ads on Twitch goes against its terms of service.
- **Element picker:** works on normal web pages only (not `chrome://` pages or the Chrome Web Store). Rules apply to the whole site, not one page. On sites with randomly generated class names a saved selector can stop matching after a site update; pick the element again.
- **Web apps are skipped:** the distraction features (cookie, pop-up and autoplay handling) do not run on Outlook, Teams, Gmail, Google Docs, Drive, Calendar, Meet and Office pages. Ad and tracker blocking still applies there.
- Pages that rely on blocked trackers can break; pause the site from the popup.
- Only Chrome (and Chromium-based browsers with Manifest V3 support) is supported.

## Release notes

### 0.9.1

- **Twitch ad-break counters.** Settings → Twitch now shows how many ad breaks were swapped for a clean stream and how many could not be removed, with a Reset button. This is how to tell whether the experimental swap works on today's Twitch.
- **Mute fallback.** If no clean stream is available during an ad break, the video is muted until the break ends (or a clean stream is found), then restored. Only what the extension muted itself is unmuted.
- Verified against mock playlists only, not on live Twitch.

### 0.9.0

- **Twitch ad handling.** New Twitch section in Settings with two switches. *Hide Twitch ad boxes* (on by default) hides banners and overlays around the player. *Swap ad streams* (experimental, off by default) plays a clean copy of the same live stream when Twitch inserts an ad, if one is available. It was verified against mock playlists only, not on live Twitch, and may fail or change at any time.

### 0.8.5

- **Web apps are left alone.** The cookie, pop-up and autoplay scripts now do nothing on Outlook, Teams, Gmail, Google Docs, Drive, Calendar, Meet and Office pages. These apps have their own dialogs and event handling, and a script error thrown through the extension's code was listed on the extension's Errors page for Outlook.
- The exit-intent handling now passes every other event listener to the browser untouched (same arguments, same errors), through a Proxy so the function still looks native. Only mouse-leave listeners on the document, window or body are changed.

### 0.8.4

- **Element picker reworked.** It sometimes highlighted an element but would not select it, or opened the link under the pointer. The picker now covers the page with a transparent layer, so site click handlers and links never see your clicks. You can also click another element to change the selection. While picking, scrolling inside small scrollable boxes does not work (scrolling the page does), and content inside iframes cannot be picked.

### 0.8.3

- Fixed an "Uncaught SyntaxError: Identifier 'root' has already been declared" error in `bridge.js`. Two helper scripts used the same variable name and clashed on pages where both run (YouTube and other Google pages). The clash stopped the Distractions settings from reaching those pages. Both scripts are now isolated from each other.

### 0.8.2

- Fixed an "Uncaught (in promise) Error: No tab with id" message in the service worker. It happened when a request was blocked for a tab that had already closed (or a prerender tab). The error was harmless, but is now handled.

### 0.8.1

- **Block counter rebuilt** so it works in installed (Chrome Web Store) extensions, not only unpacked ones. It now counts requests Chrome reports as blocked, using the `webRequest` permission in observe-only mode. The `declarativeNetRequestFeedback` permission is no longer needed.
- Removed the unused `meta.json` file.

### 0.8.0

**New**
- **Block element:** pick any element on a page with the mouse, preview it, then block it. Saved rules appear in Settings → Custom filters, where you can edit or delete them.
- **Cookie pop-ups:** hides cookie banners, clicks "Reject" on common consent tools and restores scrolling.
- **Newsletter and "don't leave" pop-ups:** hides sign-up and discount take-overs and exit-intent pop-ups.
- **Autoplay blocking:** videos wait until you click on the page.
- **Settings page:** new Distractions section with a switch for each of the above.

**Also included**
- Ad and tracker blocking with EasyList, EasyPrivacy and a built-in domain list
- YouTube ad handling, with rules refreshed from uBlock Origin's lists
- Automatic filter-list updates (6 hours, 12 hours, 24 hours or 3 days)
- Block counter, per-site pause and custom filters

**Known limitations**
- Installed unpacked only (not on the Chrome Web Store yet).
- YouTube changes often, so ad blocking there is best effort and may need updates.
- Autoplay blocking, pop-up detection and the element picker were not fully tested in a real Chrome browser before this release. Please report anything that misbehaves.
- See [Limitations](#limitations) for details.

To update from an earlier version, replace the old folder with the new one and click reload on the extension's card in `chrome://extensions`.

## Repository layout

| Path | Purpose |
|---|---|
| `manifest.json` | Extension manifest |
| `background.js` | Service worker: rulesets, updates, counter, CSS injection |
| `filters.js`, `yt-filters.js` | List parser (Adblock syntax → Chrome rules) and YouTube rule extraction |
| `yt-main.js`, `yt-bridge.js` | YouTube ad handling (page world / isolated world) |
| `distract-main.js`, `bridge.js` | Cookie, pop-up and autoplay handling |
| `picker.js` | Element picker injected from the popup |
| `twitch-main.js` | Twitch ad handling |
| `popup.*`, `options.*`, `ui.css`, `common.js` | User interface |
| `rules.json`, `easylist_core.json`, `easylist_more.json`, `easyprivacy.json`, `cookies.json`, `annoy.json` | Bundled network rulesets |
| `generic.css`, `cookies.css`, `annoy.css`, `cosmetic-domains.json`, `cookies-domains.json`, `annoy-domains.json` | Bundled element-hiding rules |
| `yt-rules.json` | Bundled YouTube rule snapshot |
| `icons/` | Extension icons |
| `tools/convert_list.py` | Converts a downloaded list into the bundled rule files |
| `docs/` | README images |
| `PRIVACY.md` | Privacy policy |
| `docs/store-listing.md` | Chrome Web Store listing text |
| `docs/store/` | Chrome Web Store screenshots and promo images |

## Rebuilding the bundled lists

```bash
curl -O https://easylist.to/easylist/easylist.txt
python3 tools/convert_list.py 29000 easylist.txt el   # el_a.json (first 29,000 rules), el_b.json (rest), el_generic.css, el_cosmetic.json
```

Copy the outputs over the matching bundled files (for example `el_a.json` → `easylist_core.json`, `el_b.json` → `easylist_more.json`), and reload the extension. `filters.js` implements the same conversion at runtime for the automatic updates.

## Credits

Filter lists are the work of their maintainers: [EasyList and EasyPrivacy](https://easylist.to/) and [uBlock Origin's uAssets](https://github.com/uBlockOrigin/uAssets). Each list is distributed under its own license; see their sites.
