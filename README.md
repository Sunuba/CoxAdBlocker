# CoxAdBlocker

A Manifest V3 Chrome extension that blocks ads, trackers and distractions.

- Ads and trackers: EasyList + EasyPrivacy + a custom domain list
- YouTube ad blocking, with rules refreshed from uBlock Origin's lists
- Cookie consent pop-ups, newsletter / "don't leave" pop-ups, autoplay videos
- Automatic filter-list updates, block counter, per-site pause, custom filters

## Install (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.

The block counter uses `onRuleMatchedDebug`, which Chrome only provides to unpacked extensions.

## Layout

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest |
| `background.js`, `filters.js`, `yt-filters.js` | Service worker, list parser, YouTube rule extraction |
| `rules.json`, `easylist_*.json`, `easyprivacy.json`, `cookies.json`, `annoy.json` | Bundled network rulesets |
| `generic.css`, `cookies.css`, `annoy.css`, `*-domains.json` | Bundled element-hiding rules |
| `yt-main.js`, `yt-bridge.js` | YouTube ad handling |
| `distract-main.js`, `bridge.js` | Cookie / pop-up / autoplay handling |
| `popup.*`, `options.*`, `ui.css`, `common.js` | UI |

## Limitations

YouTube changes often; ad handling there may need updates. Rules beyond Chrome's guaranteed static-rule quota are enabled best effort.
